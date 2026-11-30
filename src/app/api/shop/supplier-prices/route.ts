import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn } from "@/server/api";
import { notePrice, requireShop } from "@/server/shop-team";

const shopOf = (req: Request) => { const s = new URL(req.url).searchParams.get("boutique"); return s && /^[0-9a-f-]{36}$/i.test(s) ? s : null; };
/** Prix d'achat relevé chez un fournisseur (devis, facture…) : saisi par l'équipe, daté, source obligatoire. */
export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const { sellerId } = await requireShop(u, shopOf(req), "suppliers");
  const b = await readInput(req, z.object({ supplier_id: z.uuid(), listing_id: z.uuid(), unit_cost_xof: z.number().int().min(0).max(1_000_000_000_000),
    min_qty: z.number().int().positive().nullable().default(null), lead_days: z.number().int().min(0).max(3650).nullable().default(null), source: z.string().trim().min(2).max(200) }));
  return ok(await notePrice(sellerId, u, b), 201);
});
