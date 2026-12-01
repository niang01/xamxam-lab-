/**
 * Boutique : panier, passage de commande (une commande par vendeur), suivi des états, stock décrémenté à la
 * confirmation du vendeur (jamais au-delà du stock déclaré), offres pour la nomenclature d'un projet.
 * Paiement : « à convenir avec le vendeur » tant qu'aucun prestataire n'est configuré (aucun encaissement simulé).
 */
import { ApiFailure, type User } from "./api";
import { getDb, sql, sqlOne } from "./db";
import { audit } from "./audit";
import { notify } from "./settings";
import { canTransition, orderTotal, type OrderStatus } from "@/lib/shop";
import { effectivePrice, type Variant } from "@/lib/shop-product";
import { discountAmount, discountIssue, type Discount } from "@/lib/shop-commerce";
import { pickVariant } from "./shop-products";
import { realSeller } from "./test-accounts";
import { actorFor } from "./shop-team";
import { can, canOrder } from "@/lib/shop-team";

export const LISTING_VISIBLE = "l.status='published' AND l.moderation='visible' AND l.shop_section IS NOT NULL";

export async function catalog(f: { q: string; section: string | null; maxPrice: number | null; sort?: "recent" | "price_asc" | "price_desc"; collection?: string | null; viewerEmail?: string | null }) {
  return sql(`SELECT l.id, l.title, l.description, l.short_description, l.category, l.condition, l.price_xof, l.promo_price_xof, l.quantity, l.brand, l.manufacturer, l.reference,
      (l.shop_status='unavailable') AS unavailable, jsonb_array_length(l.variants) AS variant_count, l.location, l.delivery, l.specs, l.shop_section, l.datasheet_url, l.component_id,
      l.seller_id, COALESCE(v.business_name, u.display_name) AS seller, COALESCE(v.verified, false) AS seller_verified,
      (SELECT id FROM listing_images i WHERE i.listing_id=l.id ORDER BY is_main DESC, position, created_at LIMIT 1) AS image_id, c.name AS component_name, c.symbol2d
    FROM market_listings l JOIN users u ON u.id=l.seller_id LEFT JOIN shop_vendors v ON v.user_id=l.seller_id LEFT JOIN components c ON c.id=l.component_id
    WHERE ${LISTING_VISIBLE} AND ${realSeller(f.viewerEmail ?? null)} AND ($1='' OR l.title ILIKE '%'||$1||'%' OR l.description ILIKE '%'||$1||'%' OR l.reference ILIKE '%'||$1||'%' OR l.sku ILIKE '%'||$1||'%' OR l.brand ILIKE '%'||$1||'%' OR l.barcode=$1) AND ($2::text IS NULL OR l.shop_section=$2) AND ($3::bigint IS NULL OR l.price_xof <= $3) AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM shop_collections sc WHERE sc.id=$4 AND sc.published AND sc.items ? l.id::text))
    ORDER BY ${f.sort === "price_asc" ? "l.price_xof ASC NULLS LAST," : f.sort === "price_desc" ? "l.price_xof DESC NULLS LAST," : "l.sponsored DESC,"} l.created_at DESC LIMIT 300`, [f.q, f.section, f.maxPrice, f.collection ?? null]);
}

export async function addToCart(u: User, listingId: string, qty: number, variant = "") {
  const l = await sqlOne<{ seller_id: string; quantity: number | null; shop_status: string | null; variants: Variant[] }>(`SELECT l.seller_id, l.quantity, l.shop_status, l.variants FROM market_listings l WHERE l.id=$1 AND ${LISTING_VISIBLE}`, [listingId]);
  if (!l || l.shop_status === "unavailable") throw new ApiFailure(404, "Article introuvable ou indisponible", "shop.err.unavailable");
  if (l.seller_id === u.id) throw new ApiFailure(400, "Vous ne pouvez pas acheter votre propre article", "shop.err.own");
  const v = pickVariant(l.variants ?? [], variant);
  const stock = v && v.quantity != null ? v.quantity : l.quantity;
  if (stock != null && qty > stock) throw new ApiFailure(409, `Stock déclaré insuffisant (${stock} disponible(s))`, "shop.err.stock");
  await sql("INSERT INTO shop_cart_items(user_id, listing_id, qty, variant) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, listing_id, variant) DO UPDATE SET qty=EXCLUDED.qty", [u.id, listingId, qty, variant]);
}

export async function cart(u: User) {
  const rows = await sql<{ listing_id: string; qty: number; variant: string; title: string; price_xof: number | null; promo_price_xof: number | null; variants: Variant[]; quantity: number | null; seller_id: string; seller: string; delivery: string[]; available: boolean }>(
    `SELECT c.listing_id, c.qty, c.variant, l.title, l.price_xof, l.promo_price_xof, l.variants, l.quantity, l.seller_id, COALESCE(v.business_name, us.display_name) AS seller, l.delivery,
       (l.status='published' AND l.moderation='visible' AND l.shop_section IS NOT NULL AND l.shop_status IS DISTINCT FROM 'unavailable') AS available
     FROM shop_cart_items c JOIN market_listings l ON l.id=c.listing_id JOIN users us ON us.id=l.seller_id LEFT JOIN shop_vendors v ON v.user_id=l.seller_id
     WHERE c.user_id=$1 ORDER BY c.created_at`, [u.id]);
  // Prix appliqué : variante, sinon promotion, sinon prix normal (déclarés par le vendeur).
  const items = rows.map(({ promo_price_xof, variants, ...i }) => ({ ...i, list_price_xof: i.price_xof == null ? null : Number(i.price_xof),
    price_xof: effectivePrice({ price_xof: i.price_xof == null ? null : Number(i.price_xof), promo_price_xof: promo_price_xof == null ? null : Number(promo_price_xof), variants: variants ?? [] }, i.variant) }));
  const t = orderTotal(items.map((i) => ({ qty: i.qty, unit_price_xof: i.price_xof == null ? null : Number(i.price_xof) })));
  return { items, total_xof: t.total, has_unpriced: t.hasUnpriced };
}

/** Code promotionnel d'un vendeur applicable à un montant chiffré (erreur explicite sinon). */
export async function sellerDiscount(sellerId: string, codes: string[], pricedTotal: number): Promise<(Discount & { id: string }) | null> {
  if (!codes.length) return null;
  const d = await sqlOne<Discount & { id: string }>("SELECT * FROM shop_discounts WHERE seller_id=$1 AND code = ANY($2)", [sellerId, codes]);
  if (!d) return null;
  const issue = discountIssue({ ...d, value: Number(d.value), min_total_xof: Number(d.min_total_xof) }, pricedTotal);
  if (issue) throw new ApiFailure(409, `Code ${d.code} : ${issue}`, "shop.err.discount");
  return d;
}

export async function checkout(u: User, o: { delivery_method: "pickup" | "shipping" | "digital" | "onsite"; delivery_address: string | null; phone: string | null; note: string | null; codes?: string[] }) {
  const codes = [...new Set((o.codes ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean))];
  const c = await cart(u);
  if (!c.items.length) throw new ApiFailure(400, "Panier vide", "shop.err.empty");
  const unavailable = c.items.filter((i) => !i.available);
  if (unavailable.length) throw new ApiFailure(409, `Articles devenus indisponibles : ${unavailable.map((i) => i.title).join(", ")}`, "shop.err.unavailable");
  const bySeller = new Map<string, typeof c.items>();
  for (const i of c.items) bySeller.set(i.seller_id, [...(bySeller.get(i.seller_id) ?? []), i]);
  for (const [, lines] of bySeller) {
    const bad = lines.find((l) => l.delivery.length && !l.delivery.includes(o.delivery_method));
    if (bad) throw new ApiFailure(409, `Mode de remise non proposé par le vendeur pour « ${bad.title} »`, "shop.err.delivery");
  }
  if (o.delivery_method === "shipping" && !o.delivery_address) throw new ApiFailure(400, "Adresse de livraison requise", "shop.err.address");
  // Codes : chacun doit correspondre à un vendeur du panier et s'appliquer à sa commande (vérifié avant toute écriture).
  const discounts = new Map<string, Discount & { id: string }>();
  for (const [seller, lines] of bySeller) {
    const t = orderTotal(lines.map((l) => ({ qty: l.qty, unit_price_xof: l.price_xof == null ? null : Number(l.price_xof) })));
    const d = await sellerDiscount(seller, codes, t.total);
    if (d) discounts.set(seller, d);
  }
  const unknown = codes.filter((k) => ![...discounts.values()].some((d) => d.code === k));
  if (unknown.length) throw new ApiFailure(409, `Code inconnu pour les vendeurs de ce panier : ${unknown.join(", ")}`, "shop.err.discount");
  const ids: string[] = [];
  const db = await getDb();
  for (const [seller, lines] of bySeller) {
    const t = orderTotal(lines.map((l) => ({ qty: l.qty, unit_price_xof: l.price_xof == null ? null : Number(l.price_xof) })));
    const d = discounts.get(seller);
    let off = 0;
    if (d) {
      const used = await sql("UPDATE shop_discounts SET uses=uses+1 WHERE id=$1 AND (max_uses IS NULL OR uses < max_uses) RETURNING id", [d.id]);
      if (!used.length) throw new ApiFailure(409, `Code ${d.code} : code épuisé`, "shop.err.discount");
      off = discountAmount({ kind: d.kind, value: Number(d.value) }, t.total);
    }
    const order = (await db.query<{ id: string }>(`INSERT INTO shop_orders(buyer_id, seller_id, delivery_method, delivery_address, phone, note, total_xof, has_unpriced, discount_code, discount_xof) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [u.id, seller, o.delivery_method, o.delivery_address, o.phone, o.note, t.hasUnpriced && t.total === 0 ? null : t.total - off, t.hasUnpriced, d?.code ?? null, off])).rows[0];
    for (const l of lines) await sql("INSERT INTO shop_order_items(order_id, listing_id, title, qty, unit_price_xof, variant) VALUES ($1,$2,$3,$4,$5,$6)", [order.id, l.listing_id, l.variant ? `${l.title} — ${l.variant}` : l.title, l.qty, l.price_xof, l.variant]);
    await sql("INSERT INTO shop_order_events(order_id, status, by_user, note) VALUES ($1,'placed',$2,'Commande passée')", [order.id, u.id]);
    await notify(seller, "market", "Nouvelle commande", `Commande de ${lines.length} article(s) à confirmer.`, "/boutique?onglet=ventes");
    await audit(u.id, "human", "shop.order.place", { kind: "shop_order", id: order.id }, { seller, lines: lines.length });
    ids.push(order.id);
  }
  await sql("DELETE FROM shop_cart_items WHERE user_id=$1", [u.id]);
  return ids;
}

/** Changement d'état (rôle vérifié) ; à la confirmation, le stock déclaré est décrémenté ou la confirmation refusée. */
export async function transition(u: User, orderId: string, to: OrderStatus, note: string | null, refundXof: number | null = null) {
  const o = await sqlOne<{ id: string; status: OrderStatus; buyer_id: string; seller_id: string }>("SELECT id, status, buyer_id, seller_id FROM shop_orders WHERE id=$1", [orderId]);
  if (!o) throw new ApiFailure(404, "Commande introuvable", "err.notFound");
  // Vendeur, client, ou membre de l'équipe de la boutique (agit côté vendeur selon son rôle).
  let role: "seller" | "buyer";
  if (o.seller_id === u.id) role = "seller";
  else if (o.buyer_id === u.id) role = "buyer";
  else {
    const actor = await actorFor(u, o.seller_id);
    if (!actor || !can(actor, "orders.view")) throw new ApiFailure(404, "Commande introuvable", "err.notFound");
    if (!canOrder(actor, to)) throw new ApiFailure(403, "Votre rôle dans cette boutique ne permet pas cette action", "err.forbidden");
    role = "seller";
  }
  if (!canTransition(o.status, to, role)) throw new ApiFailure(409, `Transition impossible : ${o.status} → ${to}`, "shop.err.transition");
  const items = await sql<{ listing_id: string | null; qty: number; title: string; variant: string }>("SELECT listing_id, qty, title, variant FROM shop_order_items WHERE order_id=$1", [orderId]);
  if (to === "confirmed") {
    for (const it of items) {
      if (!it.listing_id) continue;
      if (it.variant && !(await variantStock(it.listing_id, it.variant, -it.qty))) throw new ApiFailure(409, `Stock insuffisant pour « ${it.title} » : mettez le stock à jour ou refusez la commande`, "shop.err.stock");
      const r = await sql("UPDATE market_listings SET quantity = quantity - $2, status = CASE WHEN quantity - $2 = 0 THEN 'sold' ELSE status END, updated_at=now() WHERE id=$1 AND (quantity IS NULL OR quantity >= $2) RETURNING id", [it.listing_id, it.qty]);
      if (!r.length) throw new ApiFailure(409, `Stock insuffisant pour « ${it.title} » : mettez le stock à jour ou refusez la commande`, "shop.err.stock");
    }
  }
  if (["return_requested", "return_refused", "refunded"].includes(to) && !note?.trim()) throw new ApiFailure(400, to === "refunded" ? "Indiquez comment le remboursement a été effectué" : "Motif obligatoire", "shop.err.reason");
  if (to === "refunded") await sql("UPDATE shop_orders SET refund_xof=COALESCE($2, total_xof) WHERE id=$1", [orderId, refundXof]);
  if (to === "cancelled" && o.status === "confirmed" || to === "returned") {
    for (const it of items) if (it.listing_id && it.variant) await variantStock(it.listing_id, it.variant, it.qty);
    for (const it of items) if (it.listing_id) await sql("UPDATE market_listings SET quantity = quantity + $2, status = CASE WHEN status='sold' THEN 'published' ELSE status END WHERE id=$1 AND quantity IS NOT NULL", [it.listing_id, it.qty]);
  }
  await sql("UPDATE shop_orders SET status=$2, updated_at=now() WHERE id=$1", [orderId, to]);
  await sql("INSERT INTO shop_order_events(order_id, status, by_user, note) VALUES ($1,$2,$3,$4)", [orderId, to, u.id, note]);
  await notify(role === "seller" ? o.buyer_id : o.seller_id, "market", "Commande mise à jour", `Nouvel état : ${to}`, "/boutique?onglet=commandes");
  await audit(u.id, "human", `shop.order.${to}`, { kind: "shop_order", id: orderId });
}

/** Stock d'une variante suivie (quantité non nulle) : ajout ou retrait ; faux si le retrait dépasse le stock déclaré. */
async function variantStock(listingId: string, label: string, delta: number): Promise<boolean> {
  const l = await sqlOne<{ variants: Variant[] }>("SELECT variants FROM market_listings WHERE id=$1", [listingId]);
  const vs = l?.variants ?? [], v = vs.find((x) => x.label === label);
  if (!v || v.quantity == null) return true;
  if (v.quantity + delta < 0) return false;
  v.quantity += delta;
  await sql("UPDATE market_listings SET variants=$2, updated_at=now() WHERE id=$1", [listingId, JSON.stringify(vs)]);
  return true;
}

export async function orders(u: User, role: "buyer" | "seller", sellerId?: string) {
  const rows = await sql<{ id: string }>(`SELECT o.*, b.display_name AS buyer_name, COALESCE(v.business_name, s.display_name) AS seller_name FROM shop_orders o
    LEFT JOIN users b ON b.id=o.buyer_id LEFT JOIN users s ON s.id=o.seller_id LEFT JOIN shop_vendors v ON v.user_id=o.seller_id
    WHERE ${role === "buyer" ? "o.buyer_id" : "o.seller_id"}=$1 ORDER BY o.created_at DESC LIMIT 200`, [role === "seller" && sellerId ? sellerId : u.id]);
  const ids = rows.map((r) => r.id);
  const items = ids.length ? await sql<{ order_id: string }>("SELECT * FROM shop_order_items WHERE order_id = ANY($1)", [ids]) : [];
  const events = ids.length ? await sql<{ order_id: string }>("SELECT * FROM shop_order_events WHERE order_id = ANY($1) ORDER BY id", [ids]) : [];
  return rows.map((r) => ({ ...r, items: items.filter((i) => i.order_id === r.id), events: events.filter((e) => e.order_id === r.id) }));
}

/** Offres de la boutique pour une liste de composants (bibliothèque) : par identifiant puis par nom. */
export async function offersFor(names: string[]) {
  const out: Record<string, unknown[]> = {};
  for (const n of names) {
    out[n] = await sql(`SELECT l.id, l.title, l.price_xof, l.quantity, COALESCE(v.business_name, u.display_name) AS seller, COALESCE(v.verified,false) AS seller_verified
      FROM market_listings l JOIN users u ON u.id=l.seller_id LEFT JOIN shop_vendors v ON v.user_id=l.seller_id
      WHERE ${LISTING_VISIBLE} AND ${realSeller(null)} AND (l.component_id = (SELECT id FROM components WHERE name=$1 AND mpn='generic' LIMIT 1) OR l.title ILIKE '%'||$1||'%')
      ORDER BY l.price_xof NULLS LAST LIMIT 5`, [n]);
  }
  return out;
}

/** Tableau de bord du vendeur : commandes, chiffre déclaré, produits, stocks bas, clients. */
export async function sellerDashboard(u: User) {
  const list = await orders(u, "seller");
  const lowStock = await sql(`SELECT id, title, quantity FROM market_listings WHERE seller_id=$1 AND quantity IS NOT NULL AND quantity <= 2 AND COALESCE(shop_status,'published') NOT IN ('archived') AND status IN ('published','sold') ORDER BY quantity, title LIMIT 20`, [u.id]);
  const customers = await sql(`SELECT b.id, b.display_name, COUNT(*)::int AS orders, COALESCE(SUM(o.total_xof) FILTER (WHERE o.status IN ('delivered','return_refused','returned','refunded')),0)::bigint AS delivered_xof, MAX(o.created_at) AS last_order
    FROM shop_orders o JOIN users b ON b.id=o.buyer_id WHERE o.seller_id=$1 GROUP BY b.id, b.display_name ORDER BY last_order DESC LIMIT 200`, [u.id]);
  const products = await sql<{ n: number; shop_status: string | null }>(`SELECT COALESCE(shop_status, CASE WHEN status='published' THEN 'published' ELSE 'draft' END) AS shop_status, COUNT(*)::int n FROM market_listings WHERE seller_id=$1 GROUP BY 1`, [u.id]);
  return { orders: list, lowStock, customers, products: Object.fromEntries(products.map((p) => [p.shop_status, p.n])) };
}
