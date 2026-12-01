/** Comptes de test (e2e.local) : leurs articles sont invisibles des visiteurs réels, visibles d'un compte de test ; purge par l'administrateur. */
import { beforeAll, describe, expect, it } from "vitest";
import { call, register, type Session } from "./helpers";
import * as registerRoute from "@/app/api/auth/register/route";
import * as vendor from "@/app/api/shop/vendor/route";
import * as products from "@/app/api/shop/products/route";
import * as catalog from "@/app/api/shop/catalog/route";
import * as market from "@/app/api/market/listings/route";
import * as purge from "@/app/api/admin/test-accounts/route";
import { sql } from "@/server/db";

let testSeller: Session, testBuyer: Session, real: Session, admin: Session;
beforeAll(async () => {
  testSeller = await register(registerRoute.POST as never, "vendeur@e2e.local", "company");
  testBuyer = await register(registerRoute.POST as never, "acheteur@e2e.local", "student");
  real = await register(registerRoute.POST as never, "vraie-personne@test.local", "student");
  admin = await register(registerRoute.POST as never, "admin-tst@test.local", "engineer");
  await sql("UPDATE users SET is_admin=true WHERE email='admin-tst@test.local'");
  await call(vendor.PUT as never, "PUT", "/x", { session: testSeller, body: { business_name: "Atelier de test" } });
  expect((await call(products.POST as never, "POST", "/x", { session: testSeller, body: { title: "Capteur de test e2e", category: "component", condition: "new", shop_section: "electronique", price_xof: 1000, quantity: 3, delivery: ["pickup"], shop_status: "published", description: "Article créé par un parcours automatisé." } })).status).toBe(201);
});

describe("Comptes de test", () => {
  it("article d'un compte de test : invisible d'un visiteur réel (boutique, marketplace), visible d'un compte de test", async () => {
    const titles = async (s: Session) => ((await call(catalog.GET as never, "GET", "/x?q=e2e", { session: s })).json.items as { title: string }[]).map((x) => x.title);
    expect(await titles(real)).toEqual([]);
    expect(await titles(testBuyer)).toEqual(["Capteur de test e2e"]);
    const mk = async (s: Session) => ((await call(market.GET as never, "GET", "/x?q=e2e", { session: s })).json.items as { title: string }[]).length;
    expect(await mk(real)).toBe(0);
  });
  it("purge : réservée à l'administrateur, confirmation écrite exigée, comptes et données supprimés", async () => {
    expect((await call(purge.GET as never, "GET", "/x", { session: real })).status).toBe(403);
    expect((await call(purge.GET as never, "GET", "/x", { session: admin })).json).toMatchObject({ users: 2, listings: 1 });
    expect((await call(purge.DELETE as never, "DELETE", "/x", { session: admin, body: { confirm: "oui" } })).status).toBe(400);
    expect((await call(purge.DELETE as never, "DELETE", "/x", { session: admin, body: { confirm: "PURGER e2e.local" } })).json).toEqual({ deleted: 2 });
    expect((await sql("SELECT 1 FROM market_listings WHERE title='Capteur de test e2e'"))).toEqual([]);
    expect((await sql("SELECT 1 FROM users WHERE email='vraie-personne@test.local'"))).toHaveLength(1);
  });
});
