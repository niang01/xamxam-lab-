import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Laboratoire d'électronique : espace de travail professionnel, instruments sur simulations ngspice réelles. */
test("électronique : ampli inverseur à l'oscilloscope, transistor au multimètre, générateur, édition, enregistrement", async ({ page }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  await signup(page, `electro-${stamp}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/lab/electronics");
  const examples = page.locator("select[aria-label='Exemples pédagogiques']");
  const parts = page.locator("[data-testid=schematic-canvas] [data-part]");

  // 1. Amplificateur inverseur (sinus 0,5 V crête, 1 kHz) : oscilloscope, sortie 10 V crête à crête, 1 kHz
  await examples.selectOption("inverting");
  await expect(page.getByTestId("erc")).toContainText("Aucune erreur");
  await page.selectOption("select[name=analysis]", "tran");
  await page.getByTestId("simulate").click();
  await expect(page.getByTestId("oscilloscope")).toBeVisible({ timeout: 60_000 });
  const out = page.locator("[data-measure='v(out)']");
  // Crête à crête ≈ 10 V (gain 10/(1+11/100 000) avec le gain fini du modèle), efficace 5/√2, 1 kHz
  await expect(out).toContainText(/9\.99\d V/);
  await expect(out).toContainText("3.535 V");
  await expect(out).toContainText("1 kHz");

  // 2. Transistor NPN : multimètre (tension collecteur, courant de l'ampèremètre)
  await examples.selectOption("npn");
  await page.selectOption("select[name=analysis]", "op");
  await page.getByTestId("simulate").click();
  await expect(page.getByTestId("multimeter")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("[data-dmm='i(va1)']")).toContainText("mA");
  await expect(page.locator("[data-dmm='v(col)']")).toContainText(/mV/);

  // 3. Édition : ajout, annuler / rétablir, copier / coller, générateur de fonctions
  const n0 = await parts.count();
  await page.locator("[data-add=R]").click();
  await expect(parts).toHaveCount(n0 + 1);
  await page.getByTestId("el-undo").click(); await expect(parts).toHaveCount(n0);
  await page.getByTestId("el-redo").click(); await expect(parts).toHaveCount(n0 + 1);
  await page.locator("[data-part=RB] > g").first().dispatchEvent("pointerdown");
  await page.getByTestId("el-copy").click(); await page.getByTestId("el-paste").click();
  await expect(parts).toHaveCount(n0 + 2);
  await page.locator("[data-part=V1] > g").first().dispatchEvent("pointerdown");
  await expect(page.getByTestId("function-generator")).toBeVisible();
  await page.selectOption("select[name=gen-kind]", "square");
  await page.fill("input[name=gen-amp]", "2.5"); await page.fill("input[name=gen-offset]", "2.5"); await page.fill("input[name=gen-freq]", "1000");
  await page.getByTestId("gen-apply").click();
  await expect(page.locator("input[name=part-value]")).toHaveValue(/^PULSE\(0 5 0 /);
  // 4. Plein écran aller-retour
  await page.getByTestId("el-fullscreen").click();
  await expect(page.getByTestId("electronics-workspace")).toHaveAttribute("data-full", "true");
  await page.getByTestId("el-fullscreen").click();

  // 5. Enregistrement puis réouverture (modèle du transistor conservé)
  await page.fill("input[name=schema-title]", `NPN ${stamp}`);
  await page.getByTestId("save-schematic").click();
  await expect(page.getByText("Enregistré.")).toBeVisible();
  await expect(page).toHaveURL(/schema=/);
  await page.reload();
  await expect(page.locator("[data-testid=schematic-canvas] [data-part=Q1]")).toBeVisible({ timeout: 30_000 });
  await page.locator("[data-part=Q1] > g").first().dispatchEvent("pointerdown");
  await expect(page.locator("input[name=part-model]")).toHaveValue("BF=100");
});
