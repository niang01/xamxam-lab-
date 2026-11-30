import { ok, endpoint, mustBeSignedIn } from "@/server/api";
import { sellerDashboard } from "@/server/shop";
import { salesSummary } from "@/lib/shop-commerce";

/** Tableau de bord des ventes du vendeur (montants déclarés : aucun encaissement par la plateforme). */
export const GET = endpoint(async (req) => {
  const d = await sellerDashboard(await mustBeSignedIn(req));
  return ok({ summary: salesSummary(d.orders as never), lowStock: d.lowStock, customers: d.customers, products: d.products, recent: d.orders.slice(0, 10) });
});
