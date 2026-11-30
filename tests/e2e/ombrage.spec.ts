import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Logiciel photovoltaïque : étude d'ombrage 3D (calcul géométrique réel, scène 3D, masque d'horizon). */
test("PV : ombrage 3D — sans obstacle aucune perte, mur au sud → pertes, masque d'horizon, scène 3D", async ({ page }) => {
  test.setTimeout(120_000);
  await signup(page, `ombrage-${Date.now()}@e2e.local`);
  await page.click("button[data-lang=fr]");
  await page.goto("/dimensionnement/photovoltaique");
  const card = page.getByTestId("shading-study");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await card.locator("input[name=sh-lat]").fill("14.7");
  await card.locator("input[name=sh-lon]").fill("-17.45");
  await expect(card.getByTestId("sh-results")).toBeVisible();
  await expect(card.locator("[data-month='12']")).toContainText("0.0 %");
  await expect(card.getByTestId("shading-3d").locator("canvas")).toBeVisible();
  // Mur de 6 m de haut, 30 m de large, à 5 m au sud du champ
  await card.getByTestId("sh-add-box").click();
  await card.locator("input[name=ob-0-y]").fill("-5.15");
  await card.locator("input[name=ob-0-h]").fill("6");
  await card.locator("[data-obstacle='0'] input[aria-label=largeur]").fill("30");
  await card.locator("[data-obstacle='0'] input[aria-label=profondeur]").fill("0.3");
  const dec = card.locator("[data-month='12'] td").nth(1);
  await expect(dec).not.toHaveText("0.0 %");
  const decLoss = parseFloat((await dec.textContent())!);
  const junLoss = parseFloat((await card.locator("[data-month='6'] td").nth(1).textContent())!);
  expect(decLoss).toBeGreaterThan(junLoss);
  await expect(card.getByTestId("sh-mask")).toBeVisible();
  await expect(card.getByTestId("sh-annual")).toContainText("NASA POWER");
});
