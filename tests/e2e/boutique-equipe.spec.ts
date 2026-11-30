import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Boutique : équipe (gérant, préparateur, gestionnaire de stock), fournisseur, réception chiffrée, marge, préparation. */
test("boutique : équipe, fournisseur, réception et marge, commande expédiée par le préparateur", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const stamp = Date.now(), vp = page.viewportSize() ?? undefined;
  const user = async (email: string, profile: string) => { const ctx = await browser.newContext({ viewport: vp }); const p = await ctx.newPage(); await signup(p, email, profile); await p.click("button[data-lang=fr]"); return p; };
  // Comptes de l'équipe et client (créés d'abord : l'ajout se fait par l'adresse du compte)
  const prep = await user(`prep-${stamp}@e2e.local`, "student");
  const stocker = await user(`stock-${stamp}@e2e.local`, "student");
  const buyer = await user(`client-eq-${stamp}@e2e.local`, "student");

  await signup(page, `proprio-${stamp}@e2e.local`, "entrepreneur");
  await page.click("button[data-lang=fr]");
  expect((await page.request.put("/api/shop/vendor", { data: { business_name: `Atelier équipe ${stamp}` } })).status()).toBe(200);
  const title = `Capteur équipe ${stamp}`;
  const prod = await page.request.post("/api/shop/products", { data: { title, category: "component", condition: "new", shop_section: "electronique", price_xof: 4000, quantity: 2, delivery: ["pickup"], shop_status: "published" } });
  expect(prod.status(), await prod.text()).toBe(201);

  // Le propriétaire compose l'équipe
  await page.goto("/boutique/gestion");
  await page.click("[data-tab=team]");
  for (const [email, role] of [[`prep-${stamp}@e2e.local`, "preparer"], [`stock-${stamp}@e2e.local`, "stock"]]) {
    await page.fill("input[name=team-email]", email); await page.selectOption("select[name=team-role]", role); await page.click("[data-testid=team-add]");
    await expect(page.locator(`[data-member="${email}"]`)).toBeVisible();
  }

  // Le gestionnaire de stock : fournisseur puis réception de 3 pièces à 2 500 FCFA → stock 5, marge 1 500 FCFA (37,5 %)
  await stocker.goto("/boutique/equipe");
  await expect(stocker.getByTestId("shop-stock")).toBeVisible({ timeout: 30_000 });
  await expect(stocker.getByTestId("team-orders")).toHaveCount(0);
  await stocker.fill("input[name=sup-name]", "Composants Dakar"); await stocker.click("[data-testid=sup-add]");
  await expect(stocker.locator('[data-supplier="Composants Dakar"]')).toBeVisible();
  await stocker.reload();
  await stocker.selectOption("select[name=mv-listing]", { label: title });
  await stocker.selectOption("select[name=mv-kind]", "receipt");
  await stocker.fill("input[name=mv-qty]", "3"); await stocker.fill("input[name=mv-reason]", "Facture F-001");
  await stocker.selectOption("select[name=mv-supplier]", { label: "Composants Dakar" }); await stocker.fill("input[name=mv-cost]", "2500");
  await stocker.click("[data-testid=mv-save]");
  const row = stocker.locator(`[data-stock="${title}"]`);
  await expect(row.locator("[data-qty]")).toHaveText("5");
  await expect(row.locator("[data-margin]")).toContainText(/1.500 FCFA \(38 %\)/);   // (4 000 − 2 500) / 4 000 = 37,5 % arrondi
  await expect(stocker.getByTestId("stock-moves")).toContainText("Facture F-001");

  // Le client commande 2 pièces ; le propriétaire confirme ; le préparateur expédie (il ne peut pas confirmer)
  await buyer.goto("/boutique");
  await buyer.fill("input[name=shop-q]", title);
  await expect(buyer.locator(`[data-product="${title}"]`)).toBeVisible({ timeout: 30_000 });
  await buyer.locator(`[data-product="${title}"] [data-testid=add-to-cart]`).click();
  await buyer.click("[data-tab=panier]");
  await buyer.click("[data-testid=checkout]");
  await expect(buyer.getByTestId("shop-orders")).toBeVisible({ timeout: 30_000 });

  await prep.goto("/boutique/equipe");
  await expect(prep.getByTestId("team-orders").locator("[data-order=placed]")).toBeVisible({ timeout: 30_000 });
  await expect(prep.locator("[data-action=confirmed]")).toHaveCount(0);
  await expect(prep.getByTestId("shop-stock")).toHaveCount(0);
  await page.goto("/boutique?onglet=ventes");
  await page.locator("[data-testid=order-confirm]").first().click();
  await expect(page.locator("[data-order=confirmed]")).toBeVisible();
  await prep.reload();
  await prep.locator("[data-action=shipped]").click();
  await expect(prep.locator("[data-order=shipped]")).toBeVisible();
});
