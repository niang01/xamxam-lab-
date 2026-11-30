import { beforeAll, describe, expect, it } from "vitest";
import { call, register, type Session } from "./helpers";
import * as registerRoute from "@/app/api/auth/register/route";
import * as vendor from "@/app/api/shop/vendor/route";
import * as products from "@/app/api/shop/products/route";
import * as discounts from "@/app/api/shop/discounts/route";
import * as discount from "@/app/api/shop/discounts/[id]/route";
import * as check from "@/app/api/shop/discounts/check/route";
import * as collections from "@/app/api/shop/collections/route";
import * as collection from "@/app/api/shop/collections/[id]/route";
import * as catalog from "@/app/api/shop/catalog/route";
import * as cart from "@/app/api/shop/cart/route";
import * as checkout from "@/app/api/shop/checkout/route";
import * as order from "@/app/api/shop/orders/[id]/route";
import * as dashboard from "@/app/api/shop/dashboard/route";
import { discountAmount, discountIssue, salesSummary } from "@/lib/shop-commerce";

let seller: Session, other: Session, buyer: Session, p1 = "", p2 = "", q1 = "";
const prod = (title: string, price: number, extra = {}) => ({ title, category: "component", condition: "new", shop_section: "electronique", price_xof: price, quantity: 10, delivery: ["pickup"], shop_status: "published", ...extra });

beforeAll(async () => {
  seller = await register(registerRoute.POST as never, "vendeur-commerce@test.local", "company");
  other = await register(registerRoute.POST as never, "autre-vendeur@test.local", "company");
  buyer = await register(registerRoute.POST as never, "client-commerce@test.local", "student");
  for (const s of [seller, other]) await call(vendor.PUT as never, "PUT", "/x", { session: s, body: { business_name: s === seller ? "Électro A" : "Électro B" } });
  p1 = (await call(products.POST as never, "POST", "/x", { session: seller, body: prod("Arduino Uno commerce", 10000) })).json.id as string;
  p2 = (await call(products.POST as never, "POST", "/x", { session: seller, body: prod("Capteur commerce", 2500) })).json.id as string;
  q1 = (await call(products.POST as never, "POST", "/x", { session: other, body: prod("Relais commerce", 1500) })).json.id as string;
});

describe("Boutique : règles commerciales", () => {
  it("remise : pourcentage arrondi, montant plafonné, conditions", () => {
    expect(discountAmount({ kind: "percent", value: 15 }, 12_345)).toBe(1851);
    expect(discountAmount({ kind: "amount", value: 5000 }, 3000)).toBe(3000);
    const d = { code: "X", kind: "percent" as const, value: 10, min_total_xof: 5000, starts_at: null, ends_at: "2026-01-01T00:00:00Z", max_uses: 2, uses: 0, active: true };
    expect(discountIssue(d, 10_000, new Date("2025-12-01"))).toBeNull();
    expect(discountIssue(d, 10_000, new Date("2026-02-01"))).toBe("Code expiré");
    expect(discountIssue(d, 4000, new Date("2025-12-01"))).toMatch(/Montant minimal/);
    expect(discountIssue({ ...d, uses: 2 }, 10_000, new Date("2025-12-01"))).toBe("Code épuisé");
  });
  it("synthèse des ventes : livré déclaré moins remboursé", () => {
    const s = salesSummary([
      { status: "delivered", total_xof: 10000, discount_xof: 0, refund_xof: null, has_unpriced: false, created_at: "2026-11-01T10:00:00Z", items: [{ title: "A", qty: 2, unit_price_xof: 5000 }] },
      { status: "refunded", total_xof: 3000, discount_xof: 0, refund_xof: 3000, has_unpriced: false, created_at: "2026-11-02T10:00:00Z", items: [{ title: "B", qty: 1, unit_price_xof: 3000 }] },
      { status: "cancelled", total_xof: 999, discount_xof: 0, refund_xof: null, has_unpriced: false, created_at: "2026-11-02T10:00:00Z", items: [] },
      { status: "placed", total_xof: 2000, discount_xof: 0, refund_xof: null, has_unpriced: false, created_at: "2026-11-03T10:00:00Z", items: [] },
    ]);
    expect(s).toMatchObject({ orders: 4, inProgress: 1, revenueDeclared: 10000, refunded: 3000, averageBasket: 5000 });
    expect(s.topProducts[0]).toEqual({ title: "A", qty: 2, amount: 10000 });
  });
});

describe("Boutique : promotions, collections, tableau de bord, remboursement", () => {
  it("codes promo : création contrôlée, vérification sur le panier, application à la commande du bon vendeur", async () => {
    expect((await call(discounts.POST as never, "POST", "/x", { session: seller, body: { code: "bad code", kind: "percent", value: 10 } })).status).toBe(400);
    expect((await call(discounts.POST as never, "POST", "/x", { session: seller, body: { code: "TROP", kind: "percent", value: 95 } })).status).toBe(400);
    const id = (await call(discounts.POST as never, "POST", "/x", { session: seller, body: { code: "rentree10", kind: "percent", value: 10, min_total_xof: 5000, max_uses: 1 } })).json.id as string;
    expect((await call(discounts.POST as never, "POST", "/x", { session: seller, body: { code: "RENTREE10", kind: "amount", value: 100 } })).status).toBe(409);
    await call(cart.POST as never, "POST", "/x", { session: buyer, body: { items: [{ listing_id: p1, qty: 1 }, { listing_id: p2, qty: 2 }, { listing_id: q1, qty: 1 }] } });
    expect((await call(check.POST as never, "POST", "/x", { session: buyer, body: { code: "inconnu" } })).status).toBe(404);
    const c = await call(check.POST as never, "POST", "/x", { session: buyer, body: { code: "rentree10" } });
    expect(c.json).toMatchObject({ code: "RENTREE10", seller: "Électro A", discount_xof: 1500 });
    await call(discount.PATCH as never, "PATCH", "/x", { session: seller, params: { id }, body: { active: false } });
    expect((await call(checkout.POST as never, "POST", "/x", { session: buyer, body: { delivery_method: "pickup", codes: ["RENTREE10"] } })).json.key).toBe("shop.err.discount");
    await call(discount.PATCH as never, "PATCH", "/x", { session: seller, params: { id }, body: { active: true } });
    const r = await call(checkout.POST as never, "POST", "/x", { session: buyer, body: { delivery_method: "pickup", codes: ["rentree10"] } });
    expect(r.status).toBe(201);
    const mine = (await call(dashboard.GET as never, "GET", "/x", { session: seller })).json as { recent: { id: string; total_xof: number; discount_xof: number; discount_code: string }[] };
    expect(mine.recent[0]).toMatchObject({ discount_code: "RENTREE10" });
    expect(Number(mine.recent[0].discount_xof)).toBe(1500); expect(Number(mine.recent[0].total_xof)).toBe(13500);
    const theirs = (await call(dashboard.GET as never, "GET", "/x", { session: other })).json as { recent: { discount_xof: number; total_xof: number }[] };
    expect(Number(theirs.recent[0].discount_xof)).toBe(0); expect(Number(theirs.recent[0].total_xof)).toBe(1500);
    // Code épuisé (1 utilisation)
    await call(cart.POST as never, "POST", "/x", { session: buyer, body: { items: [{ listing_id: p1, qty: 1 }] } });
    expect((await call(checkout.POST as never, "POST", "/x", { session: buyer, body: { delivery_method: "pickup", codes: ["RENTREE10"] } })).json.error).toMatch(/épuisé/);
    await call(cart.DELETE as never, "DELETE", "/x", { session: buyer });
  });

  it("collections : seuls les produits du vendeur, filtre du catalogue", async () => {
    const id = (await call(collections.POST as never, "POST", "/x", { session: seller, body: { title: "Kit de démarrage", items: [p1, q1] } })).json.id as string;
    const pub = (await call(collections.GET as never, "GET", "/x", { session: buyer })).json.items as { id: string; items: string[] }[];
    expect(pub.find((c) => c.id === id)?.items).toEqual([p1]);
    const cat = (await call(catalog.GET as never, "GET", `/api/shop/catalog?collection=${id}`, { session: buyer })).json.items as { id: string }[];
    expect(cat.map((x) => x.id)).toEqual([p1]);
    expect((await call(collection.PATCH as never, "PATCH", "/x", { session: other, params: { id }, body: { title: "Volée", items: [] } })).status).toBe(404);
    await call(collection.PATCH as never, "PATCH", "/x", { session: seller, params: { id }, body: { title: "Kit de démarrage", items: [p1, p2], published: false } });
    expect(((await call(collections.GET as never, "GET", "/x", { session: buyer })).json.items as { id: string }[]).some((c) => c.id === id)).toBe(false);
  });

  it("remboursement déclaré après retour, tableau de bord (chiffre, clients, stock bas)", async () => {
    const dash0 = (await call(dashboard.GET as never, "GET", "/x", { session: seller })).json as { recent: { id: string }[] };
    const id = dash0.recent[0].id;
    for (const [s, st, note] of [[seller, "confirmed", null], [seller, "delivered", null], [buyer, "return_requested", "Carte défectueuse"], [seller, "returned", null]] as const)
      expect((await call(order.POST as never, "POST", "/x", { session: s, params: { id }, body: { status: st, note } })).status).toBe(200);
    expect((await call(order.POST as never, "POST", "/x", { session: seller, params: { id }, body: { status: "refunded" } })).json.key).toBe("shop.err.reason");
    expect((await call(order.POST as never, "POST", "/x", { session: buyer, params: { id }, body: { status: "refunded", note: "x" } })).status).toBe(409);
    expect((await call(order.POST as never, "POST", "/x", { session: seller, params: { id }, body: { status: "refunded", note: "Remboursé en espèces au magasin", refund_xof: 13500 } })).status).toBe(200);
    const d = (await call(dashboard.GET as never, "GET", "/x", { session: seller })).json as { summary: { refunded: number; byStatus: Record<string, number> }; customers: { display_name: string; orders: number }[] };
    expect(d.summary.refunded).toBe(13500); expect(d.summary.byStatus.refunded).toBe(1);
    expect(d.customers[0]).toMatchObject({ orders: 1 });
  });
});
