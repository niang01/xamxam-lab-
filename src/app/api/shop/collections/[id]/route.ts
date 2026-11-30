import { ok, readInput, endpoint, mustBeSignedIn, uuidParam, ApiFailure } from "@/server/api";
import { sql } from "@/server/db";
import { collectionInput } from "@/lib/shop-commerce";

type Ctx = { params: Promise<{ id: string }> };
/** Modification d'une collection : seuls les produits du vendeur y sont admis. */
export const PATCH = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, collectionInput);
  const own = b.items.length ? (await sql<{ id: string }>("SELECT id FROM market_listings WHERE seller_id=$1 AND id = ANY($2)", [u.id, b.items])).map((r) => r.id) : [];
  const r = await sql("UPDATE shop_collections SET title=$3, description=$4, items=$5, published=$6, updated_at=now() WHERE id=$1 AND seller_id=$2 RETURNING id",
    [await uuidParam(ctx), u.id, b.title, b.description, JSON.stringify(b.items.filter((i) => own.includes(i))), b.published]);
  if (!r.length) throw new ApiFailure(404, "Collection introuvable", "err.notFound");
  return ok({ ok: true });
});

export const DELETE = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const r = await sql("DELETE FROM shop_collections WHERE id=$1 AND seller_id=$2 RETURNING id", [await uuidParam(ctx), u.id]);
  if (!r.length) throw new ApiFailure(404, "Collection introuvable", "err.notFound");
  return ok({ ok: true });
});
