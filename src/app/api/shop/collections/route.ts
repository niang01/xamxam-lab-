import { realSeller } from "@/server/test-accounts";
import { ok, readInput, endpoint, mustBeSignedIn } from "@/server/api";
import { sql } from "@/server/db";
import { requireVendor } from "@/server/shop-products";
import { collectionInput } from "@/lib/shop-commerce";


/** Collections publiées (tous) ou les miennes (?mine=1). */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const mine = new URL(req.url).searchParams.get("mine") === "1";
  return ok({ items: await sql(`SELECT c.id, c.title, c.description, c.items, c.published, COALESCE(v.business_name, us.display_name) AS seller FROM shop_collections c JOIN users us ON us.id=c.seller_id LEFT JOIN shop_vendors v ON v.user_id=c.seller_id
    WHERE ${mine ? "c.seller_id=$1" : `c.published AND jsonb_array_length(c.items) > 0 AND $1::uuid IS NOT NULL AND ${realSeller(u.email, "c.seller_id")}`} ORDER BY c.updated_at DESC LIMIT 200`, [u.id]) });
});

export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  await requireVendor(u);
  const b = await readInput(req, collectionInput);
  const own = b.items.length ? (await sql<{ id: string }>("SELECT id FROM market_listings WHERE seller_id=$1 AND id = ANY($2)", [u.id, b.items])).map((r) => r.id) : [];
  const r = (await sql<{ id: string }>("INSERT INTO shop_collections(seller_id, title, description, items, published) VALUES ($1,$2,$3,$4,$5) RETURNING id", [u.id, b.title, b.description, JSON.stringify(b.items.filter((i) => own.includes(i))), b.published]))[0];
  return ok({ id: r.id }, 201);
});
