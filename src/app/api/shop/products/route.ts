import { ok, readInput, endpoint, mustBeSignedIn, throttle } from "@/server/api";
import { productInput } from "@/lib/shop-product";
import { createProduct, myProducts } from "@/server/shop-products";

/** Mes produits (tous statuts) avec photo principale et nombre de photos. */
export const GET = endpoint(async (req) => ok({ items: await myProducts(await mustBeSignedIn(req)) }));

/** Création d'un produit par un vendeur (profil vendeur obligatoire). */
export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  throttle(req, "shop-product-create", 60, 60 * 60_000);
  return ok({ id: await createProduct(u, await readInput(req, productInput)) }, 201);
});
