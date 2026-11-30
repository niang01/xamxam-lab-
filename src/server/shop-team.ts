/**
 * Équipe, fournisseurs et stock d'une boutique (accès base). Toute action vérifie le rôle de la personne dans la
 * boutique visée : propriétaire (vendeur) ou membre de l'équipe avec la permission requise.
 */
import { z } from "zod";
import { ApiFailure, type User } from "./api";
import { sql, sqlOne } from "./db";
import { audit } from "./audit";
import { notify } from "./settings";
import { can, type Actor, type Perm, type StaffRole } from "@/lib/shop-team";

/** Rôle de l'utilisateur dans la boutique du vendeur `sellerId` (null : aucun lien). */
export async function actorFor(u: User, sellerId: string): Promise<Actor | null> {
  if (u.id === sellerId) return "owner";
  const r = await sqlOne<{ role: StaffRole }>("SELECT role FROM shop_staff WHERE seller_id=$1 AND user_id=$2", [sellerId, u.id]);
  return r?.role ?? null;
}
/** Boutique visée (par défaut la sienne) et contrôle de la permission. */
export async function requireShop(u: User, sellerId: string | null, p: Perm): Promise<{ sellerId: string; actor: Actor }> {
  const sid = sellerId ?? u.id, actor = await actorFor(u, sid);
  if (!actor) throw new ApiFailure(404, "Boutique introuvable", "err.notFound");
  if (!can(actor, p)) throw new ApiFailure(403, "Votre rôle dans cette boutique ne permet pas cette action", "err.forbidden");
  return { sellerId: sid, actor };
}

export async function team(sellerId: string) {
  return sql(`SELECT s.user_id, s.role, s.created_at, u.display_name, u.email FROM shop_staff s JOIN users u ON u.id=s.user_id WHERE s.seller_id=$1 ORDER BY s.created_at`, [sellerId]);
}
export async function addStaff(owner: User, email: string, role: StaffRole) {
  const v = await sqlOne<{ id: string }>("SELECT id FROM users WHERE lower(email)=lower($1)", [email]);
  if (!v) throw new ApiFailure(404, "Aucun compte avec cette adresse : la personne doit d'abord créer son compte", "shop.team.noAccount");
  if (v.id === owner.id) throw new ApiFailure(400, "Le vendeur est déjà propriétaire de sa boutique", "shop.team.self");
  await sql("INSERT INTO shop_staff(seller_id, user_id, role, added_by) VALUES ($1,$2,$3,$1) ON CONFLICT (seller_id, user_id) DO UPDATE SET role=EXCLUDED.role", [owner.id, v.id, role]);
  await notify(v.id, "market", "Boutique : vous faites partie d'une équipe", `Rôle : ${role}`, "/boutique/gestion");
  await audit(owner.id, "human", "shop.staff.add", { kind: "user", id: v.id }, { role });
  return { user_id: v.id, role };
}
export async function removeStaff(owner: User, userId: string) {
  await sql("DELETE FROM shop_staff WHERE seller_id=$1 AND user_id=$2", [owner.id, userId]);
  await audit(owner.id, "human", "shop.staff.remove", { kind: "user", id: userId });
}
/** Boutiques où l'utilisateur travaille (hors la sienne). */
export async function myShops(u: User) {
  return sql(`SELECT s.seller_id, s.role, COALESCE(v.business_name, w.display_name) AS shop_name FROM shop_staff s JOIN users w ON w.id=s.seller_id
    LEFT JOIN shop_vendors v ON v.user_id=s.seller_id WHERE s.user_id=$1 ORDER BY shop_name`, [u.id]);
}

// ── Fournisseurs et prix d'achat ─────────────────────────────────────────────────────────────────────────
/** Saisie d'un fournisseur (API). */
export const supplierSchema = z.object({
  name: z.string().trim().min(2).max(120), contact: z.string().trim().max(120).nullable().default(null), phone: z.string().trim().max(40).nullable().default(null),
  email: z.email().max(200).nullable().default(null), address: z.string().trim().max(300).nullable().default(null), note: z.string().trim().max(1000).nullable().default(null),
});
export interface SupplierIn { name: string; contact: string | null; phone: string | null; email: string | null; address: string | null; note: string | null }
export async function suppliers(sellerId: string) { return sql("SELECT * FROM shop_suppliers WHERE seller_id=$1 ORDER BY name", [sellerId]); }
export async function createSupplier(sellerId: string, by: User, s: SupplierIn) {
  const r = (await sql<{ id: string }>("INSERT INTO shop_suppliers(seller_id, name, contact, phone, email, address, note) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id", [sellerId, s.name, s.contact, s.phone, s.email, s.address, s.note]))[0];
  await audit(by.id, "human", "shop.supplier.create", { kind: "shop_supplier", id: r.id });
  return r;
}
export async function updateSupplier(sellerId: string, id: string, s: SupplierIn) {
  const r = await sql("UPDATE shop_suppliers SET name=$3, contact=$4, phone=$5, email=$6, address=$7, note=$8 WHERE id=$1 AND seller_id=$2 RETURNING id", [id, sellerId, s.name, s.contact, s.phone, s.email, s.address, s.note]);
  if (!r.length) throw new ApiFailure(404, "Fournisseur introuvable", "err.notFound");
}
export async function deleteSupplier(sellerId: string, id: string) { await sql("DELETE FROM shop_suppliers WHERE id=$1 AND seller_id=$2", [id, sellerId]); }
async function ownListing(sellerId: string, listingId: string) {
  const l = await sqlOne<{ id: string; quantity: number | null }>("SELECT id, quantity FROM market_listings WHERE id=$1 AND seller_id=$2", [listingId, sellerId]);
  if (!l) throw new ApiFailure(404, "Produit introuvable dans cette boutique", "err.notFound");
  return l;
}
async function ownSupplier(sellerId: string, id: string) {
  if (!(await sqlOne("SELECT 1 FROM shop_suppliers WHERE id=$1 AND seller_id=$2", [id, sellerId]))) throw new ApiFailure(404, "Fournisseur introuvable", "err.notFound");
}
export async function notePrice(sellerId: string, by: User, p: { supplier_id: string; listing_id: string; unit_cost_xof: number; min_qty: number | null; lead_days: number | null; source: string }) {
  await ownSupplier(sellerId, p.supplier_id); await ownListing(sellerId, p.listing_id);
  return (await sql<{ id: string }>("INSERT INTO shop_supplier_prices(seller_id, supplier_id, listing_id, unit_cost_xof, min_qty, lead_days, source, noted_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
    [sellerId, p.supplier_id, p.listing_id, p.unit_cost_xof, p.min_qty, p.lead_days, p.source, by.id]))[0];
}

// ── Stock ────────────────────────────────────────────────────────────────────────────────────────────────
/** Produits de la boutique avec stock, dernier prix d'achat relevé (par fournisseur) et derniers mouvements. */
export async function stockView(sellerId: string) {
  const items = await sql<{ id: string }>(`SELECT l.id, l.title, l.price_xof, l.quantity, l.status FROM market_listings l WHERE l.seller_id=$1 AND l.status IN ('published','sold','draft') ORDER BY l.title LIMIT 500`, [sellerId]);
  const prices = await sql(`SELECT DISTINCT ON (p.listing_id, p.supplier_id) p.listing_id, p.supplier_id, s.name AS supplier, p.unit_cost_xof, p.min_qty, p.lead_days, p.source, p.noted_at
    FROM shop_supplier_prices p JOIN shop_suppliers s ON s.id=p.supplier_id WHERE p.seller_id=$1 ORDER BY p.listing_id, p.supplier_id, p.noted_at DESC`, [sellerId]);
  const moves = await sql(`SELECT m.id, m.listing_id, m.delta, m.kind, m.reason, m.quantity_after, m.created_at, s.name AS supplier, u.display_name AS by_name
    FROM shop_stock_moves m LEFT JOIN shop_suppliers s ON s.id=m.supplier_id LEFT JOIN users u ON u.id=m.by_user WHERE m.seller_id=$1 ORDER BY m.created_at DESC LIMIT 100`, [sellerId]);
  return { items, prices, moves };
}
/** Mouvement de stock : la quantité suivie ne devient jamais négative ; un produit sans stock suivi le devient à la réception. */
export async function moveStock(sellerId: string, by: User, m: { listing_id: string; delta: number; kind: "receipt" | "inventory" | "loss" | "correction"; reason: string; supplier_id: string | null; unit_cost_xof: number | null }) {
  const l = await ownListing(sellerId, m.listing_id);
  if (m.supplier_id) await ownSupplier(sellerId, m.supplier_id);
  if (m.kind === "receipt" && m.delta < 0) throw new ApiFailure(400, "Une réception augmente le stock", "shop.stock.sign");
  if (m.kind === "loss" && m.delta > 0) throw new ApiFailure(400, "Une perte diminue le stock", "shop.stock.sign");
  const after = (l.quantity ?? 0) + m.delta;
  if (after < 0) throw new ApiFailure(409, `Stock insuffisant : ${l.quantity ?? 0} en stock`, "shop.err.stock");
  await sql("UPDATE market_listings SET quantity=$2, status = CASE WHEN $2 = 0 AND status='published' THEN 'sold' WHEN $2 > 0 AND status='sold' THEN 'published' ELSE status END, updated_at=now() WHERE id=$1", [m.listing_id, after]);
  await sql("INSERT INTO shop_stock_moves(seller_id, listing_id, delta, kind, reason, supplier_id, by_user, quantity_after) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [sellerId, m.listing_id, m.delta, m.kind, m.reason, m.supplier_id, by.id, after]);
  if (m.kind === "receipt" && m.supplier_id && m.unit_cost_xof != null)
    await notePrice(sellerId, by, { supplier_id: m.supplier_id, listing_id: m.listing_id, unit_cost_xof: m.unit_cost_xof, min_qty: null, lead_days: null, source: `Réception : ${m.reason}` });
  await audit(by.id, "human", "shop.stock.move", { kind: "market_listing", id: m.listing_id }, { delta: m.delta, kind: m.kind });
  return { quantity: after };
}
