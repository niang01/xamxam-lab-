import { ok, readInput, endpoint, mustBeSignedIn, uuidParam } from "@/server/api";
import { productPatch } from "@/lib/shop-product";
import { productDetail, updateProduct } from "@/server/shop-products";

type Ctx = { params: Promise<{ id: string }> };
/** Fiche produit complète : photos ordonnées, vidéo, fiches PDF, variantes, produits liés et accessoires. */
export const GET = endpoint<Ctx>(async (req, ctx) => ok(await productDetail(await mustBeSignedIn(req), await uuidParam(ctx))));

export const PATCH = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  await updateProduct(u, await uuidParam(ctx), await readInput(req, productPatch));
  return ok({ ok: true });
});

/** « Supprimer » un produit = l'archiver : les commandes passées gardent leur historique. */
export const DELETE = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  await updateProduct(u, await uuidParam(ctx), { shop_status: "archived" });
  return ok({ ok: true });
});
