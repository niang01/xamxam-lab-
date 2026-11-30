import { ok, readInput, endpoint, mustBeSignedIn, uuidParam } from "@/server/api";
import { deleteSupplier, requireShop, supplierSchema, updateSupplier } from "@/server/shop-team";

type Ctx = { params: Promise<{ id: string }> };
const shopOf = (req: Request) => { const s = new URL(req.url).searchParams.get("boutique"); return s && /^[0-9a-f-]{36}$/i.test(s) ? s : null; };
export const PUT = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const { sellerId } = await requireShop(u, shopOf(req), "suppliers");
  await updateSupplier(sellerId, await uuidParam(ctx), await readInput(req, supplierSchema));
  return ok({ ok: true });
});
export const DELETE = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const { sellerId } = await requireShop(u, shopOf(req), "suppliers");
  await deleteSupplier(sellerId, await uuidParam(ctx));
  return ok({ ok: true });
});
