import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Imagerie NASA GIBS réelle autour d'un point (VIIRS NOAA-20, couleurs naturelles). */
test("Observation de la Terre : imagerie NASA GIBS", async ({ page }) => {
  test.setTimeout(180_000);
  await signup(page, `gibs-${Date.now()}@e2e.local`, "engineer");
  await page.click("button[data-lang=fr]");
  await page.goto("/earth");
  await page.fill("input[name=lat]", "14.79"); await page.fill("input[name=lon]", "-16.93");
  const g = page.locator("[data-testid=gibs]");
  // Aucun débordement horizontal (téléphone compris)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await g.locator("input[name=gibs-date]").fill("2026-11-20");
  await expect(g.locator("input[name=gibs-date]")).toHaveValue("2026-11-20");
  await g.locator("[data-testid=gibs-load]").click();
  const res = g.locator("[data-testid=gibs-result]");
  await expect(res).toBeVisible({ timeout: 90_000 });
  await expect(res).toHaveAttribute("data-empty", "0");
  await expect(res).toContainText("Global Imagery Browse Services");
  expect(await res.locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(768);
});
