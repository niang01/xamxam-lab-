import { ok, readInput, endpoint, mustBeSignedIn, ApiFailure } from "@/server/api";
import { sql, sqlOne } from "@/server/db";
import { audit } from "@/server/audit";
import { requireVendor } from "@/server/shop-products";
import { discountInput } from "@/lib/shop-commerce";

/** Codes promotionnels du vendeur. */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  return ok({ items: await sql("SELECT * FROM shop_discounts WHERE seller_id=$1 ORDER BY created_at DESC", [u.id]) });
});

export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  await requireVendor(u);
  const d = await readInput(req, discountInput);
  if (await sqlOne("SELECT 1 FROM shop_discounts WHERE seller_id=$1 AND code=$2", [u.id, d.code])) throw new ApiFailure(409, `Le code ${d.code} existe déjà`, "shop.err.discount");
  const r = (await sql<{ id: string }>("INSERT INTO shop_discounts(seller_id, code, kind, value, min_total_xof, starts_at, ends_at, max_uses, active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
    [u.id, d.code, d.kind, d.value, d.min_total_xof, d.starts_at, d.ends_at, d.max_uses, d.active]))[0];
  await audit(u.id, "human", "shop.discount.create", { kind: "shop_discount", id: r.id }, { code: d.code });
  return ok({ id: r.id }, 201);
});
