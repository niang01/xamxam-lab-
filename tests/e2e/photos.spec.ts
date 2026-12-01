import { expect, test, type Page } from "@playwright/test";
import { signup } from "./helpers";

/** Photo PNG unie produite par le navigateur (taille d'une photo d'appareil, réduite ensuite par l'application). */
async function photo(page: Page, color: string): Promise<Buffer> {
  const b64 = await page.evaluate((c) => { const cv = document.createElement("canvas"); cv.width = 1600; cv.height = 1200; const x = cv.getContext("2d")!; x.fillStyle = c; x.fillRect(0, 0, 1600, 1200); return cv.toDataURL("image/png").split(",")[1]; }, color);
  return Buffer.from(b64, "base64");
}

/** Photos : proposition sur une fiche de la bibliothèque (modérée par l'administrateur), photos d'une annonce de la marketplace. */
test("photos : bibliothèque (proposition, modération, publication) et annonce de la marketplace", async ({ browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  const memberCtx = await browser.newContext(); const adminCtx = await browser.newContext();
  const member = await memberCtx.newPage(); const admin = await adminCtx.newPage();
  await signup(member, `photographe-${stamp}@e2e.local`, "technician");
  await member.click("button[data-lang=fr]");

  // Bibliothèque : importer une photo, déclarer l'origine, envoyer → en attente de contrôle
  await member.goto("/components");
  await member.selectOption("select[name=discipline]", "hydraulique");
  await member.locator("[data-component='Électrovanne'] button").first().click();
  const panel = member.locator("[data-testid=component-photos]").first();
  await expect(panel).toBeVisible({ timeout: 20_000 });
  // Aucun débordement horizontal (téléphone compris)
  expect(await member.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await panel.locator("[data-testid=cph-file]").setInputFiles({ name: "electrovanne.png", mimeType: "image/png", buffer: await photo(member, "#0ea5e9") });
  await expect(panel.locator("[data-testid=cph-form]")).toBeVisible();
  await expect(panel.locator("[data-testid=cph-send]")).toBeDisabled();
  await panel.locator("input[name=cph-exact]").check(); await panel.locator("input[name=cph-rights]").check();
  await panel.locator("input[name=cph-caption]").fill(`Électrovanne ${stamp}`);
  await panel.locator("[data-testid=cph-send]").click();
  await expect(panel.locator("[data-photo-status=pending]")).toHaveCount(1, { timeout: 20_000 });

  // Administrateur : publication depuis la file de modération
  await signup(admin, test.info().project.name === "telephone" ? "admin-photos-telephone@e2e.local" : "admin-photos@e2e.local");
  await admin.click("button[data-lang=fr]");
  await admin.goto("/admin");
  await admin.click("[data-testid=admin-tab-other]");
  const mod = admin.locator("[data-testid=photo-moderation] li", { hasText: `Électrovanne ${stamp}` });
  await expect(mod).toBeVisible({ timeout: 20_000 });
  await mod.locator("[data-testid=mod-approve]").click();
  await expect(mod).toHaveCount(0);

  // La photo est publiée sur la fiche, avec auteur et licence
  await member.reload();
  await member.selectOption("select[name=discipline]", "hydraulique");
  await member.locator("[data-component='Électrovanne'] button").first().click();
  await expect(member.locator("[data-testid=component-photos] [data-photo-status=approved]", { hasText: `Électrovanne ${stamp}` })).toContainText("CC-BY-4.0", { timeout: 20_000 });

  // Prise de vue directe (caméra simulée sur le profil téléphone) : l'image prise ouvre le formulaire de proposition
  await member.locator("[data-testid=component-photos] [data-testid=cph-camera]").first().click();
  await expect(member.locator("[data-testid=camera-dialog]")).toBeVisible();
  if (test.info().project.name === "telephone") {
    await expect(member.locator("[data-testid=camera-video]")).toBeVisible();
    await member.waitForFunction(() => ((document.querySelector("[data-testid=camera-video]") as HTMLVideoElement | null)?.videoWidth ?? 0) > 0, undefined, { timeout: 20_000 });
    await member.click("[data-testid=camera-shoot]");
    await expect(member.locator("[data-testid=cph-form]")).toBeVisible({ timeout: 20_000 });
  } else {
    await member.click("[data-testid=camera-done]");
  }

  // Marketplace : le vendeur ajoute une photo à son annonce ; elle apparaît sur la carte
  await member.goto("/marketplace");
  await member.click("[data-tab=new]");
  await member.fill("input[name=title]", `Pince ampèremétrique ${stamp}`);
  await member.selectOption("select[name=category]", "tool");
  await member.selectOption("select[name=condition]", "used");
  await member.fill("input[name=price]", "25000");
  await member.fill("input[name=quantity]", "1");
  await member.fill("textarea[name=description]", "Pince d'occasion, étui fourni.");
  await member.check("input[name=delivery-pickup]");
  await member.click("[data-testid=publish]");
  const media = member.locator("[data-testid=listing-media]");
  await expect(media).toBeVisible({ timeout: 20_000 });
  await media.locator("[data-testid=photo-input]").setInputFiles({ name: "pince.png", mimeType: "image/png", buffer: await photo(member, "#f59e0b") });
  await expect(member.locator("[data-testid=listing-gallery] img").first()).toBeVisible({ timeout: 20_000 });
  await member.goto("/marketplace?onglet=mine");
  await expect(member.locator("[data-testid=listing-card]", { hasText: `Pince ampèremétrique ${stamp}` }).locator("[data-testid=listing-photo]")).toBeVisible({ timeout: 20_000 });
  await memberCtx.close(); await adminCtx.close();
});
