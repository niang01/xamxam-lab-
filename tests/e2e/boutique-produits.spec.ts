import { expect, test, type Page } from "@playwright/test";
import { signup } from "./helpers";

/** Photo PNG de couleur unie produite par le navigateur (taille d'une photo d'appareil, réduite ensuite par l'application). */
async function photo(page: Page, color: string, w = 2400, h = 1800): Promise<Buffer> {
  const b64 = await page.evaluate(([c, W, H]) => { const cv = document.createElement("canvas"); cv.width = W as number; cv.height = H as number; const x = cv.getContext("2d")!; x.fillStyle = c as string; x.fillRect(0, 0, W as number, H as number); x.fillStyle = "#000"; x.fillRect(0, 0, (W as number) / 4, (H as number) / 4); return cv.toDataURL("image/png").split(",")[1]; }, [color, w, h] as const);
  return Buffer.from(b64, "base64");
}
/** Couleur du pixel central d'une image servie par l'application. */
async function centre(page: Page, url: string) {
  return page.evaluate(async (u) => { const img = new Image(); img.src = u; await img.decode(); const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext("2d")!; x.drawImage(img, 0, 0); const d = x.getImageData(Math.floor(c.width * 0.7), Math.floor(c.height * 0.7), 1, 1).data; return [d[0], d[1], d[2]]; }, url);
}

test("boutique : ajouter un produit avec plusieurs photos, photo prise à la caméra, recadrage, ordre, image principale, PDF, persistance", async ({ page }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  await signup(page, `vendeur-prod-${stamp}@e2e.local`, "entrepreneur");
  await page.click("button[data-lang=fr]");
  expect((await page.request.put("/api/shop/vendor", { data: { business_name: "Atelier e2e" } })).status()).toBe(200);
  const red = await photo(page, "#e11d48"), green = await photo(page, "#16a34a"), blue = await photo(page, "#2563eb", 1800, 2400);

  await page.goto("/boutique?onglet=vendeur");
  await page.click("[data-testid=vendor-add-product]");
  await expect(page.locator("[data-testid=product-editor]")).toBeVisible({ timeout: 30_000 });
  await page.fill("input[name=title]", `Régulateur MPPT e2e ${stamp}`);
  await page.fill("input[name=short_description]", "Régulateur de charge solaire");
  await page.selectOption("select[name=shop_section]", "regulateurs");
  await page.selectOption("select[name=category]", "equipment");
  await page.fill("input[name=price]", "85000");
  await page.fill("input[name=promo_price]", "79000");
  await page.fill("input[name=quantity]", "4");
  await page.fill("input[name=sku]", `MPPT-${stamp}`);

  // Plusieurs photos depuis l'appareil (téléphone ou ordinateur)
  await page.setInputFiles("[data-testid=photo-input]", [{ name: "rouge.png", mimeType: "image/png", buffer: red }, { name: "vert.png", mimeType: "image/png", buffer: green }, { name: "bleu.png", mimeType: "image/png", buffer: blue }]);
  const thumbs = page.locator("[data-testid=media-thumbs] > li");
  await expect(thumbs).toHaveCount(3, { timeout: 30_000 });
  // Réduction automatique : 2400×1800 → 1600×1200
  await expect(page.locator("[data-testid=media-preview] figcaption")).toHaveText("1600 × 1200 px");

  // Photo prise avec la caméra (autorisation accordée ; caméra de test du navigateur)
  await page.click("[data-testid=open-camera]");
  await expect(page.locator("[data-testid=camera-video]")).toBeVisible();
  await page.waitForFunction(() => ((document.querySelector("[data-testid=camera-video]") as HTMLVideoElement | null)?.videoWidth ?? 0) > 0, undefined, { timeout: 20_000 });
  await page.click("[data-testid=camera-shoot]");
  await expect(page.locator("[data-testid=camera-done]")).toContainText("1");
  await page.click("[data-testid=camera-done]");
  await expect(thumbs).toHaveCount(4, { timeout: 30_000 });

  // La photo bleue (3e) devient l'image principale ; la verte (2e devenue 3e) est supprimée
  await thumbs.nth(2).locator("[data-testid=set-main]").click();
  await expect(thumbs.first()).toHaveAttribute("data-main", "true");
  await thumbs.nth(2).locator("[data-testid=delete-photo]").click();
  await expect(thumbs).toHaveCount(3);

  // Recadrage de la photo rouge (2e) : zone tracée au doigt ou à la souris
  await thumbs.nth(1).locator("[data-testid=crop]").click();
  const area = page.locator("[data-testid=crop-area]");
  await expect(area).toBeVisible({ timeout: 20_000 });
  const bb = (await area.boundingBox())!;
  await page.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height * 0.5); await page.mouse.down();
  await page.mouse.move(bb.x + bb.width * 0.95, bb.y + bb.height * 0.95, { steps: 5 }); await page.mouse.up();
  await expect(page.locator("[data-testid=crop-rect]")).toBeVisible();
  await page.click("[data-testid=crop-apply]");
  await expect(page.locator("[data-testid=crop-dialog]")).toHaveCount(0, { timeout: 20_000 });

  // Fiche technique PDF
  await page.setInputFiles("[data-testid=add-docs] input", { name: "fiche-mppt.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") });
  await expect(page.locator("[data-doc=datasheet]")).toHaveCount(1);

  // Publication : produit créé puis médias envoyés dans l'ordre choisi
  await page.click("[data-testid=product-publish]");
  await expect(page).toHaveURL(/\/boutique\/produits\/[0-9a-f-]{36}\?cree=1/, { timeout: 60_000 });
  const id = /produits\/([0-9a-f-]{36})/.exec(page.url())![1];
  await expect(thumbs).toHaveCount(3, { timeout: 30_000 });

  // Persistance : rechargement, ordre et image principale conservés (bleue en tête, rouge recadrée ensuite)
  await page.reload();
  await expect(thumbs).toHaveCount(3, { timeout: 30_000 });
  const media = (await (await page.request.get(`/api/shop/products/${id}/media`)).json()) as { images: { id: string; is_main: boolean; width: number; height: number }[]; datasheets: unknown[] };
  expect(media.images[0].is_main).toBe(true);
  expect(media.images[0]).toMatchObject({ width: 1200, height: 1600 });
  expect(media.datasheets).toHaveLength(1);
  const [r, , b] = await centre(page, `/api/shop/images/${media.images[0].id}`);
  expect(b).toBeGreaterThan(200); expect(r).toBeLessThan(80);
  const red2 = await centre(page, `/api/shop/images/${media.images[1].id}`);
  expect(red2[0]).toBeGreaterThan(200);
  expect(media.images[1].width).toBeLessThan(1600);   // recadrée

  // Fiche publique : galerie, prix promotionnel, fiche PDF
  await page.click("[data-testid=product-view]");
  await expect(page.locator("[data-testid=gallery-thumbs] li")).toHaveCount(3, { timeout: 30_000 });
  await expect(page.locator("[data-testid=product-price]")).toContainText("79 000");
  await expect(page.locator("[data-testid=product-datasheets]")).toContainText("fiche-mppt.pdf");
  // Catalogue de la boutique : photo principale et lien vers la fiche
  await page.goto("/boutique");
  await page.fill("input[name=shop-q]", `MPPT e2e ${stamp}`);
  await expect(page.locator(`[data-product-link="Régulateur MPPT e2e ${stamp}"]`)).toBeVisible({ timeout: 30_000 });
});
