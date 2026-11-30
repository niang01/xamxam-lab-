import { ok, readInput, endpoint, mustBeSignedIn } from "@/server/api";
import { createSupplier, requireShop, supplierSchema, suppliers } from "@/server/shop-team";

const shopOf = (req: Request) => { const s = new URL(req.url).searchParams.get("boutique"); return s && /^[0-9a-f-]{36}$/i.test(s) ? s : null; };
/** Fournisseurs de la boutique (propriétaire, gérant, gestionnaire de stock). */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const { sellerId } = await requireShop(u, shopOf(req), "suppliers");
  return ok({ items: await suppliers(sellerId) });
});
export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const { sellerId } = await requireShop(u, shopOf(req), "suppliers");
  return ok(await createSupplier(sellerId, u, await readInput(req, supplierSchema)), 201);
});
