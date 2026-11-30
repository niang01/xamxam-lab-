import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn } from "@/server/api";
import { moveStock, requireShop, stockView } from "@/server/shop-team";

const shopOf = (req: Request) => { const s = new URL(req.url).searchParams.get("boutique"); return s && /^[0-9a-f-]{36}$/i.test(s) ? s : null; };
/** Stock de la boutique : produits, prix d'achat relevés, mouvements (propriétaire, gérant, gestionnaire de stock). */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const { sellerId } = await requireShop(u, shopOf(req), "stock");
  return ok(await stockView(sellerId));
});
/** Mouvement de stock tracé : réception (avec fournisseur et coût d'achat facultatifs), inventaire, perte, correction. */
export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const { sellerId } = await requireShop(u, shopOf(req), "stock");
  const b = await readInput(req, z.object({ listing_id: z.uuid(), delta: z.number().int().min(-100000).max(100000).refine((v) => v !== 0, "Quantité non nulle"),
    kind: z.enum(["receipt", "inventory", "loss", "correction"]), reason: z.string().trim().min(2).max(300), supplier_id: z.uuid().nullable().default(null),
    unit_cost_xof: z.number().int().min(0).max(1_000_000_000_000).nullable().default(null) }));
  return ok(await moveStock(sellerId, u, b), 201);
});
