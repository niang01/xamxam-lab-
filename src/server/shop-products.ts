/**
 * Gestion des produits de la boutique : création, modification, médias (photos ordonnées avec image principale,
 * vidéo, fiches techniques PDF), fiche publique. Tous les fichiers sont stockés et servis par la plateforme
 * (base de données Neon), sans service tiers. Le type de chaque fichier est reconnu par sa signature.
 */
import { ApiFailure, type User } from "./api";
import { sql, sqlOne } from "./db";
import { audit } from "./audit";
import { listingStatusFor, productIssues, sniffMedia, MEDIA_LIMITS, type ProductInput, type Variant } from "@/lib/shop-product";

export const PRODUCT_FIELDS = ["title", "short_description", "description", "category", "condition", "shop_section", "subcategory", "manufacturer", "brand", "reference", "sku", "barcode",
  "price_xof", "promo_price_xof", "quantity", "location", "delivery", "specs", "variants", "related", "accessories", "datasheet_url", "component_id", "shop_status"] as const;
const JSON_FIELDS = new Set(["delivery", "specs", "variants", "related", "accessories"]);

export async function requireVendor(u: User) {
  if (!(await sqlOne("SELECT 1 FROM shop_vendors WHERE user_id=$1", [u.id]))) throw new ApiFailure(409, "Créez d'abord votre profil vendeur (onglet Vendeur)", "shop.err.vendor");
}
export async function ownProduct(u: User, id: string) {
  const l = await sqlOne<Record<string, unknown> & { seller_id: string }>("SELECT * FROM market_listings WHERE id=$1", [id]);
  if (!l || l.seller_id !== u.id) throw new ApiFailure(404, "Produit introuvable", "err.notFound");
  return l;
}

async function checkLinks(u: User, p: Partial<ProductInput>, self: string | null) {
  for (const k of ["related", "accessories"] as const) {
    const ids = (p[k] ?? []).filter((x) => x !== self);
    if (ids.length) {
      const n = (await sqlOne<{ n: number }>("SELECT COUNT(*)::int n FROM market_listings WHERE id = ANY($1)", [ids]))!.n;
      if (n !== ids.length) throw new ApiFailure(400, "Produit lié inconnu", "err.invalid");
    }
    if (p[k]) p[k] = ids;
  }
  if (p.component_id && !(await sqlOne("SELECT 1 FROM components WHERE id=$1", [p.component_id]))) throw new ApiFailure(400, "Composant inconnu", "err.invalid");
  if (p.sku && (await sqlOne("SELECT 1 FROM market_listings WHERE seller_id=$1 AND sku=$2 AND id IS DISTINCT FROM $3::uuid", [u.id, p.sku, self]))) throw new ApiFailure(409, `La référence SKU « ${p.sku} » est déjà utilisée par un autre de vos produits`, "shop.err.sku");
}

export async function createProduct(u: User, p: ProductInput): Promise<string> {
  await requireVendor(u);
  await checkLinks(u, p, null);
  const cols = [...PRODUCT_FIELDS, "seller_id", "status"];
  const vals = [...PRODUCT_FIELDS.map((k) => (JSON_FIELDS.has(k) ? JSON.stringify(p[k]) : p[k])), u.id, listingStatusFor(p.shop_status)];
  const r = (await sql<{ id: string }>(`INSERT INTO market_listings(${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`, vals))[0];
  await audit(u.id, "human", "shop.product.create", { kind: "market_listing", id: r.id }, { status: p.shop_status });
  return r.id;
}

export async function updateProduct(u: User, id: string, patch: Partial<ProductInput>) {
  await requireVendor(u);
  const cur = await ownProduct(u, id);
  const merged = { ...cur, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } as unknown as ProductInput;
  const issues = productIssues({ ...merged, price_xof: merged.price_xof == null ? null : Number(merged.price_xof), promo_price_xof: merged.promo_price_xof == null ? null : Number(merged.promo_price_xof) });
  if (issues.length) throw new ApiFailure(400, issues.map((i) => i.message).join(" ; "), "err.invalid");
  await checkLinks(u, patch, id);
  const sets: string[] = [], vals: unknown[] = [];
  for (const k of PRODUCT_FIELDS) if (patch[k] !== undefined) { vals.push(JSON_FIELDS.has(k) ? JSON.stringify(patch[k]) : patch[k]); sets.push(`${k}=$${vals.length}`); }
  if (patch.shop_status) { vals.push(listingStatusFor(patch.shop_status)); sets.push(`status=$${vals.length}`); }
  if (sets.length) { vals.push(id); await sql(`UPDATE market_listings SET ${sets.join(", ")}, updated_at=now() WHERE id=$${vals.length}`, vals); }
  await audit(u.id, "human", "shop.product.update", { kind: "market_listing", id }, { fields: Object.keys(patch) });
}

export async function myProducts(u: User) {
  return sql(`SELECT l.id, l.title, l.price_xof, l.promo_price_xof, l.quantity, l.status, l.shop_status, l.shop_section, l.sku, l.updated_at,
      (SELECT id FROM listing_images i WHERE i.listing_id=l.id ORDER BY is_main DESC, position, created_at LIMIT 1) AS image_id,
      (SELECT COUNT(*)::int FROM listing_images i WHERE i.listing_id=l.id) AS images
    FROM market_listings l WHERE l.seller_id=$1 ORDER BY l.updated_at DESC LIMIT 500`, [u.id]);
}

export async function mediaOf(id: string) {
  const images = await sql<{ id: string; is_main: boolean; position: number; width: number | null; height: number | null; mime: string }>("SELECT id, is_main, position, width, height, mime FROM listing_images WHERE listing_id=$1 ORDER BY is_main DESC, position, created_at", [id]);
  const files = await sql<{ id: string; kind: string; mime: string; name: string; size: number }>("SELECT id, kind, mime, name, size FROM listing_files WHERE listing_id=$1 ORDER BY kind, created_at", [id]);
  return { images, videos: files.filter((f) => f.kind === "video"), datasheets: files.filter((f) => f.kind === "datasheet") };
}

/** Fiche produit : visible par tous les connectés si publiée (ou indisponible), sinon par le vendeur seulement. */
export async function productDetail(u: User, id: string) {
  const p = await sqlOne<Record<string, unknown> & { seller_id: string; related: string[]; accessories: string[]; status: string; moderation: string; shop_status: string | null; shop_section: string | null }>(
    `SELECT l.*, COALESCE(v.business_name, us.display_name) AS seller, COALESCE(v.verified,false) AS seller_verified, c.name AS component_name
     FROM market_listings l JOIN users us ON us.id=l.seller_id LEFT JOIN shop_vendors v ON v.user_id=l.seller_id LEFT JOIN components c ON c.id=l.component_id WHERE l.id=$1`, [id]);
  const visible = p && p.status === "published" && p.moderation === "visible" && p.shop_section && p.shop_status !== "archived" && p.shop_status !== "draft";
  if (!p || (!visible && p.seller_id !== u.id)) throw new ApiFailure(404, "Produit introuvable", "err.notFound");
  const linked = async (ids: string[]) => (ids.length ? sql(`SELECT l.id, l.title, l.price_xof, l.promo_price_xof,
      (SELECT id FROM listing_images i WHERE i.listing_id=l.id ORDER BY is_main DESC, position, created_at LIMIT 1) AS image_id
    FROM market_listings l WHERE l.id = ANY($1) AND l.status='published' AND l.moderation='visible' AND l.shop_section IS NOT NULL AND COALESCE(l.shop_status,'published') IN ('published','unavailable')`, [ids]) : []);
  return { ...p, mine: p.seller_id === u.id, ...(await mediaOf(id)), related_items: await linked(p.related ?? []), accessory_items: await linked(p.accessories ?? []) };
}

/** Téléversement d'un média (photo, vidéo ou fiche PDF), contrôlé par signature, taille et nombre. */
export async function addMedia(u: User, id: string, file: File, meta: { w?: number; h?: number }) {
  await ownProduct(u, id);
  const b = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMedia(b);
  if (!mime) throw new ApiFailure(400, "Format non accepté (photos PNG, JPEG, WebP ; vidéo MP4, WebM ; fiche PDF)", "shop.err.image");
  if (mime.startsWith("image/")) {
    if (b.length > MEDIA_LIMITS.imageBytes) throw new ApiFailure(413, "Photo trop lourde (1,2 Mo maximum après réduction)", "shop.err.image");
    const n = (await sqlOne<{ n: number; m: number | null; main: number }>("SELECT COUNT(*)::int n, MAX(position) m, COUNT(*) FILTER (WHERE is_main)::int main FROM listing_images WHERE listing_id=$1", [id]))!;
    if (n.n >= MEDIA_LIMITS.images) throw new ApiFailure(409, `${MEDIA_LIMITS.images} photos au maximum`, "shop.err.image");
    const dim = (x?: number) => (x && Number.isFinite(x) && x > 0 && x < 20000 ? Math.round(x) : null);
    const r = (await sql<{ id: string }>("INSERT INTO listing_images(listing_id, mime, data, position, is_main, width, height) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [id, mime, Buffer.from(b), (n.m ?? -1) + 1, n.main === 0, dim(meta.w), dim(meta.h)]))[0];
    return { id: r.id, kind: "image" as const };
  }
  const kind = mime === "application/pdf" ? "datasheet" : "video";
  const lim = kind === "video" ? [MEDIA_LIMITS.videos, MEDIA_LIMITS.videoBytes, "Vidéo trop lourde (8 Mo maximum)", "1 vidéo au maximum"] as const : [MEDIA_LIMITS.datasheets, MEDIA_LIMITS.pdfBytes, "Fiche PDF trop lourde (4 Mo maximum)", "3 fiches PDF au maximum"] as const;
  if (b.length > lim[1]) throw new ApiFailure(413, lim[2], "shop.err.image");
  if ((await sqlOne<{ n: number }>("SELECT COUNT(*)::int n FROM listing_files WHERE listing_id=$1 AND kind=$2", [id, kind]))!.n >= lim[0]) throw new ApiFailure(409, lim[3], "shop.err.image");
  const name = (file.name || (kind === "video" ? "video" : "fiche.pdf")).replace(/[^\w.\- ()À-ÿ]/g, "_").slice(0, 120);
  const r = (await sql<{ id: string }>("INSERT INTO listing_files(listing_id, kind, mime, name, size, data) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [id, kind, mime, name, b.length, Buffer.from(b)]))[0];
  return { id: r.id, kind };
}

/** Nouvel ordre des photos et image principale (toutes les photos du produit doivent être citées). */
export async function orderImages(u: User, id: string, order: string[], main: string | null) {
  await ownProduct(u, id);
  const ids = (await sql<{ id: string }>("SELECT id FROM listing_images WHERE listing_id=$1", [id])).map((r) => r.id);
  if (order.length !== ids.length || new Set(order).size !== order.length || !order.every((x) => ids.includes(x))) throw new ApiFailure(400, "Ordre des photos incomplet", "err.invalid");
  const m = main && ids.includes(main) ? main : order[0] ?? null;
  await sql("UPDATE listing_images SET is_main=false WHERE listing_id=$1", [id]);
  for (const [i, img] of order.entries()) await sql("UPDATE listing_images SET position=$2, is_main=$3 WHERE id=$1", [img, i, img === m]);
}

async function ownImage(u: User, imageId: string) {
  const r = await sqlOne<{ listing_id: string; is_main: boolean }>("SELECT i.listing_id, i.is_main FROM listing_images i JOIN market_listings l ON l.id=i.listing_id WHERE i.id=$1 AND l.seller_id=$2", [imageId, u.id]);
  if (!r) throw new ApiFailure(404, "Image introuvable", "err.notFound");
  return r;
}
/** Remplacement d'une photo (recadrée ou nouvelle) : même place, même rôle d'image principale. */
export async function replaceImage(u: User, imageId: string, file: File, meta: { w?: number; h?: number }) {
  await ownImage(u, imageId);
  const b = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMedia(b);
  if (!mime?.startsWith("image/")) throw new ApiFailure(400, "Format d'image non accepté (PNG, JPEG, WebP)", "shop.err.image");
  if (b.length > MEDIA_LIMITS.imageBytes) throw new ApiFailure(413, "Photo trop lourde (1,2 Mo maximum après réduction)", "shop.err.image");
  await sql("UPDATE listing_images SET mime=$2, data=$3, width=$4, height=$5, created_at=now() WHERE id=$1", [imageId, mime, Buffer.from(b), meta.w ? Math.round(meta.w) : null, meta.h ? Math.round(meta.h) : null]);
}
/** Suppression d'une photo ; si c'était l'image principale, la suivante le devient. */
export async function deleteImage(u: User, imageId: string) {
  const r = await ownImage(u, imageId);
  await sql("DELETE FROM listing_images WHERE id=$1", [imageId]);
  if (r.is_main) await sql("UPDATE listing_images SET is_main=true WHERE id=(SELECT id FROM listing_images WHERE listing_id=$1 ORDER BY position, created_at LIMIT 1)", [r.listing_id]);
}
export async function deleteFile(u: User, fileId: string) {
  const r = await sql("DELETE FROM listing_files f USING market_listings l WHERE f.id=$1 AND l.id=f.listing_id AND l.seller_id=$2 RETURNING f.id", [fileId, u.id]);
  if (!r.length) throw new ApiFailure(404, "Fichier introuvable", "err.notFound");
}

/** Variante d'un produit (libellé exact) ; erreur si le produit en déclare et qu'aucune n'est choisie. */
export function pickVariant(variants: Variant[], label: string): Variant | null {
  if (!variants.length) { if (label) throw new ApiFailure(400, "Ce produit n'a pas de variante", "shop.err.variant"); return null; }
  const v = variants.find((x) => x.label === label);
  if (!v) throw new ApiFailure(400, "Choisissez une variante (couleur, taille, capacité…)", "shop.err.variant");
  return v;
}
