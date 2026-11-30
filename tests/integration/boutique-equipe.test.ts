import { beforeAll, describe, expect, it } from "vitest";
import { call, register as reg0, type Session } from "./helpers";
import { sqlOne } from "@/server/db";
import * as registerRoute from "@/app/api/auth/register/route";
import * as vendor from "@/app/api/shop/vendor/route";
import * as products from "@/app/api/shop/products/route";
import * as cart from "@/app/api/shop/cart/route";
import * as checkout from "@/app/api/shop/checkout/route";
import * as orders from "@/app/api/shop/orders/route";
import * as order from "@/app/api/shop/orders/[id]/route";
import * as teamR from "@/app/api/shop/team/route";
import * as member from "@/app/api/shop/team/[userId]/route";
import * as suppliersR from "@/app/api/shop/suppliers/route";
import * as stock from "@/app/api/shop/stock/route";
import * as prices from "@/app/api/shop/supplier-prices/route";
import { can, canOrder, margin } from "@/lib/shop-team";

type S = Session & { email: string; userId: string };
async function register(h: never, email: string, profile: string): Promise<S> {
  const s = await reg0(h, email, profile);
  return { ...s, email, userId: (await sqlOne<{ id: string }>("SELECT id FROM users WHERE email=$1", [email]))!.id };
}
let owner: S, manager: S, preparer: S, stocker: S, buyer: S, outsider: S, p1 = "", orderId = "";
const prod = (title: string, price: number) => ({ title, category: "component", condition: "new", shop_section: "electronique", price_xof: price, quantity: 3, delivery: ["pickup"], shop_status: "published", description: "Produit de test pour l'équipe." });

beforeAll(async () => {
  owner = await register(registerRoute.POST as never, "proprio-equipe@test.local", "company");
  manager = await register(registerRoute.POST as never, "gerant-equipe@test.local", "company");
  preparer = await register(registerRoute.POST as never, "preparateur-equipe@test.local", "student");
  stocker = await register(registerRoute.POST as never, "stock-equipe@test.local", "student");
  buyer = await register(registerRoute.POST as never, "client-equipe@test.local", "student");
  outsider = await register(registerRoute.POST as never, "exterieur-equipe@test.local", "student");
  await call(vendor.PUT as never, "PUT", "/x", { session: owner, body: { business_name: "Atelier Équipe" } });
  const r = await call(products.POST as never, "POST", "/x", { session: owner, body: prod("Capteur équipe", 4000) });
  p1 = r.json.id as string;
});

describe("Boutique : rôles de l'équipe (fonctions pures)", () => {
  it("permissions par rôle et marge sans estimation", () => {
    expect(can("owner", "team")).toBe(true); expect(can("manager", "team")).toBe(false);
    expect(can("preparer", "stock")).toBe(false); expect(can("stock", "orders.view")).toBe(false);
    expect(canOrder("preparer", "shipped")).toBe(true); expect(canOrder("preparer", "confirmed")).toBe(false); expect(canOrder("manager", "refunded")).toBe(true);
    expect(margin(4000, 2500)).toEqual({ amount: 1500, rate: 0.375 }); expect(margin(4000, null)).toBeNull(); expect(margin(null, 10)).toBeNull();
  });
});

describe("Boutique : équipe, fournisseurs, prix d'achat, stock, commandes", () => {
  it("équipe : ajout par adresse de compte, rôles, boutiques où l'on travaille", async () => {
    expect((await call(teamR.POST as never, "POST", "/x", { session: owner, body: { email: "inconnu@test.local", role: "manager" } })).status).toBe(404);
    for (const [s, role] of [[manager, "manager"], [preparer, "preparer"], [stocker, "stock"]] as const)
      expect((await call(teamR.POST as never, "POST", "/x", { session: owner, body: { email: s.email, role } })).status).toBe(201);
    const t = await call(teamR.GET as never, "GET", "/x", { session: owner });
    expect((t.json.team as { role: string }[]).map((x) => x.role).sort()).toEqual(["manager", "preparer", "stock"]);
    const mine = await call(teamR.GET as never, "GET", "/x", { session: preparer });
    expect(mine.json.shops).toMatchObject([{ seller_id: owner.userId, role: "preparer", shop_name: "Atelier Équipe" }]);
  });
  it("fournisseurs et stock : gestionnaire de stock autorisé, préparateur et personne extérieure refusés", async () => {
    const q = `/x?boutique=${owner.userId}`;
    expect((await call(suppliersR.POST as never, "POST", q, { session: preparer, body: { name: "Fournisseur X" } })).status).toBe(403);
    expect((await call(suppliersR.GET as never, "GET", q, { session: outsider })).status).toBe(404);
    const sup = (await call(suppliersR.POST as never, "POST", q, { session: stocker, body: { name: "Composants Dakar", phone: "+221 00 000 00 00" } })).json.id as string;
    // Réception de 5 pièces au coût d'achat relevé sur facture
    const mv = await call(stock.POST as never, "POST", q, { session: stocker, body: { listing_id: p1, delta: 5, kind: "receipt", reason: "Facture F-001", supplier_id: sup, unit_cost_xof: 2500 } });
    expect(mv.status).toBe(201); expect(mv.json.quantity).toBe(8);
    expect((await call(stock.POST as never, "POST", q, { session: stocker, body: { listing_id: p1, delta: -20, kind: "loss", reason: "Casse" } })).status).toBe(409);
    expect((await call(stock.POST as never, "POST", q, { session: stocker, body: { listing_id: p1, delta: 2, kind: "loss", reason: "Casse" } })).status).toBe(400);
    expect((await call(prices.POST as never, "POST", q, { session: manager, body: { supplier_id: sup, listing_id: p1, unit_cost_xof: 2400, source: "Devis D-17", lead_days: 7 } })).status).toBe(201);
    const v = await call(stock.GET as never, "GET", q, { session: manager });
    expect(v.json.items).toMatchObject([{ id: p1, quantity: 8 }]);
    expect((v.json.prices as { unit_cost_xof: number; source: string }[])[0]).toMatchObject({ unit_cost_xof: 2400, source: "Devis D-17" });
    expect((v.json.moves as { kind: string; quantity_after: number }[])[0]).toMatchObject({ kind: "receipt", quantity_after: 8 });
    expect((await call(stock.GET as never, "GET", q, { session: preparer })).status).toBe(403);
  });
  it("commandes : le préparateur expédie mais ne confirme pas ; le gérant confirme ; le gestionnaire de stock ne voit pas les ventes", async () => {
    await call(cart.POST as never, "POST", "/x", { session: buyer, body: { items: [{ listing_id: p1, qty: 2 }] } });
    orderId = ((await call(checkout.POST as never, "POST", "/x", { session: buyer, body: { delivery_method: "pickup" } })).json.orders as string[])[0];
    const q = `/x?role=seller&boutique=${owner.userId}`;
    expect((await call(orders.GET as never, "GET", q, { session: preparer })).json.items).toHaveLength(1);
    expect((await call(orders.GET as never, "GET", q, { session: stocker })).status).toBe(403);
    expect((await call(order.POST as never, "POST", "/x", { session: preparer, params: { id: orderId }, body: { status: "confirmed" } })).status).toBe(403);
    expect((await call(order.POST as never, "POST", "/x", { session: outsider, params: { id: orderId }, body: { status: "confirmed" } })).status).toBe(404);
    expect((await call(order.POST as never, "POST", "/x", { session: manager, params: { id: orderId }, body: { status: "confirmed" } })).status).toBe(200);
    expect((await call(order.POST as never, "POST", "/x", { session: preparer, params: { id: orderId }, body: { status: "shipped" } })).status).toBe(200);
    const o = (await call(orders.GET as never, "GET", "/x?role=seller", { session: owner })).json.items as { status: string; events: { status: string; by_user: string }[] }[];
    expect(o[0].status).toBe("shipped");
    expect(o[0].events.find((e) => e.status === "shipped")!.by_user).toBe(preparer.userId);   // traçabilité : qui a expédié
    // Stock décrémenté à la confirmation (8 − 2)
    expect(((await call(stock.GET as never, "GET", `/x?boutique=${owner.userId}`, { session: owner })).json.items as { quantity: number }[])[0].quantity).toBe(6);
  });
  it("retrait d'un membre : il perd l'accès", async () => {
    expect((await call(member.DELETE as never, "DELETE", "/x", { session: owner, params: { userId: preparer.userId } })).status).toBe(200);
    expect((await call(orders.GET as never, "GET", `/x?role=seller&boutique=${owner.userId}`, { session: preparer })).status).toBe(404);
  });
});
