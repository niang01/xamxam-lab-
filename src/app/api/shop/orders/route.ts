import { ok, endpoint, mustBeSignedIn } from "@/server/api";
import { orders } from "@/server/shop";
import { requireShop } from "@/server/shop-team";

/** Mes commandes (acheteur) ou les ventes d'une boutique (vendeur, ou membre de son équipe : ?boutique=<vendeur>). */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const sp = new URL(req.url).searchParams;
  if (sp.get("role") !== "seller") return ok({ items: await orders(u, "buyer") });
  const shop = sp.get("boutique");
  if (shop && !/^[0-9a-f-]{36}$/i.test(shop)) return ok({ items: [] });
  const { sellerId } = await requireShop(u, shop, "orders.view");
  return ok({ items: await orders(u, "seller", sellerId) });
});
