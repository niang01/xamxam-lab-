import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Vendeur : code promotionnel et collection créés dans « Gestion de la boutique » ; acheteur : collection, code appliqué
 *  au panier, commande remisée ; retour puis remboursement déclaré ; tableau de bord mis à jour. */
test("boutique : promotions, collections, commande remisée, remboursement déclaré, tableau de bord", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  await signup(page, `vendeur-com-${stamp}@e2e.local`, "entrepreneur");
  await page.click("button[data-lang=fr]");
  expect((await page.request.put("/api/shop/vendor", { data: { business_name: `Atelier ${stamp}` } })).status()).toBe(200);
  const prod = await page.request.post("/api/shop/products", { data: { title: `Kit solaire e2e ${stamp}`, category: "kit", condition: "new", shop_section: "enr", price_xof: 20000, quantity: 5, delivery: ["pickup"], shop_status: "published" } });
  expect(prod.status(), await prod.text()).toBe(201);

  await page.goto("/boutique/gestion");
  await expect(page.locator("[data-testid=sales-stats]")).toBeVisible({ timeout: 30_000 });
  await page.click("[data-tab=discounts]");
  await page.fill("input[name=code]", `PROMO${String(stamp).slice(-6)}`);
  await page.fill("input[name=value]", "10");
  await page.fill("input[name=min]", "5000");
  await page.click("[data-testid=discount-create]");
  await expect(page.locator(`[data-discount=PROMO${String(stamp).slice(-6)}]`)).toBeVisible();
  await page.click("[data-tab=collections]");
  await page.fill("input[name=coll-title]", `Solaire ${stamp}`);
  await page.getByLabel(`Kit solaire e2e ${stamp}`).check();
  await page.click("[data-testid=collection-save]");
  await expect(page.locator(`[data-collection="Solaire ${stamp}"]`)).toBeVisible();

  // Acheteur
  const ctx = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
  const buyer = await ctx.newPage();
  await signup(buyer, `client-com-${stamp}@e2e.local`, "student");
  await buyer.click("button[data-lang=fr]");
  await buyer.goto("/boutique");
  await buyer.locator(`[data-collection-chip="Solaire ${stamp}"]`).click();
  await expect(buyer.locator("[data-product]")).toHaveCount(1, { timeout: 30_000 });
  await buyer.locator(`[data-product="Kit solaire e2e ${stamp}"] [data-testid=add-to-cart]`).click();
  await buyer.click("[data-tab=panier]");
  await buyer.fill("input[name=promo]", `promo${String(stamp).slice(-6)}`);
  await buyer.click("[data-testid=promo-apply]");
  await expect(buyer.locator("[data-testid=total-after-discount]")).toContainText("18 000");
  await buyer.click("[data-testid=checkout]");
  await expect(buyer.locator("[data-order=placed]")).toHaveCount(1, { timeout: 30_000 });
  await expect(buyer.locator("[data-order=placed]")).toContainText("18 000");

  // Vendeur : confirmation, livraison ; acheteur : retour ; vendeur : retour accepté puis remboursement déclaré
  page.on("dialog", (d) => d.accept("Remboursé en espèces au magasin"));
  buyer.on("dialog", (d) => d.accept("Panneau fissuré"));
  await page.goto("/boutique?onglet=ventes");
  await page.click("[data-testid=order-confirm]");
  await expect(page.locator("[data-order=confirmed]")).toHaveCount(1, { timeout: 30_000 });
  await page.getByRole("button", { name: "Livrée", exact: true }).click();
  await expect(page.locator("[data-order=delivered]")).toHaveCount(1, { timeout: 30_000 });
  await buyer.reload(); await buyer.click("[data-tab=commandes]");
  await buyer.click("[data-testid=order-return]");
  await expect(buyer.locator("[data-order=return_requested]")).toHaveCount(1, { timeout: 30_000 });
  await page.reload(); await page.click("[data-tab=ventes]");
  await page.click("[data-testid=return-accept]");
  await page.click("[data-testid=order-refund]");
  await expect(page.locator("[data-order=refunded]")).toHaveCount(1, { timeout: 30_000 });

  await page.goto("/boutique/gestion");
  await expect(page.locator("[data-testid=stat-orders]")).toContainText("1");
  await page.click("[data-tab=customers]");
  await expect(page.locator("[data-testid=customers]")).toContainText(`client-com-${stamp}`);
  await ctx.close();
});
