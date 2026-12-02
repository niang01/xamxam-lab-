import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** NDVI Sentinel-2 réel (catalogue Earth Search, images AWS Open Data) : recherche de scènes, calcul, statistiques, source. */
test("Observation de la Terre : NDVI Sentinel-2 sur un point", async ({ page }) => {
  test.setTimeout(240_000);
  await signup(page, `ndvi-${Date.now()}@e2e.local`, "engineer");
  await page.click("button[data-lang=fr]");
  await page.goto("/earth");
  await page.fill("input[name=lat]", "14.79"); await page.fill("input[name=lon]", "-16.93");
  const card = page.locator("[data-testid=s2-ndvi]");
  await card.locator("input[name=s2-from]").fill("2026-10-01"); await card.locator("input[name=s2-to]").fill("2026-11-30");
  await card.locator("[data-testid=s2-search]").click();
  const first = card.locator("[data-s2-scene]").first();
  await expect(first).toBeVisible({ timeout: 90_000 });
  await first.click();
  const res = card.locator("[data-testid=s2-result]");
  await expect(res).toBeVisible({ timeout: 120_000 });
  const median = Number(await res.locator("[data-s2-stat=median]").textContent());
  expect(median).toBeGreaterThanOrEqual(-1); expect(median).toBeLessThanOrEqual(1);
  await expect(res).toContainText("Contient des données Copernicus Sentinel modifiées");
  await expect(res.locator("img[alt=NDVI]")).toBeVisible();
});
