import { expect, test, type Page } from "@playwright/test";
import { signup } from "./helpers";

/** Coordonnées écran d'un point du plan (mètres, y vers le nord). */
async function at(page: Page, x: number, y: number) {
  await page.getByTestId("bim-canvas").scrollIntoViewIfNeeded();
  return page.evaluate(([px, py]) => { const s = document.querySelector("[data-testid=bim-canvas]") as SVGSVGElement; const p = new DOMPoint(px, -py).matrixTransform(s.getScreenCTM()!); return [p.x, p.y] as [number, number]; }, [x, y]);
}
async function click(page: Page, x: number, y: number) { const [sx, sy] = await at(page, x, y); await page.mouse.click(sx, sy); }

/** Bâtiment (BIM) : tracé de murs, porte, escalier, niveau, toiture, métré, 3D, exports IFC/DXF, enregistrement. */
test("bâtiment : murs, ouvertures, escalier, niveaux, toiture, métré, 3D, IFC et DXF, enregistrement", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  await signup(page, `bim-${stamp}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/lab/batiment");
  await expect(page.locator("[data-wall]")).toHaveCount(4);
  await expect(page.locator("[data-dim]")).toHaveCount(4);
  await expect(page.locator("[data-q=wallLength]")).toHaveText("36.00 m");
  await expect(page.getByTestId("bim-status")).toContainText("Aucune erreur");

  // Mur de refend de (5 ; 0) à (5 ; 8) : accroche sur le mur sud et le mur nord
  await page.getByTestId("bim-tool-wall").click();
  await click(page, 5, 0); await click(page, 5, 8); await page.keyboard.press("Escape");
  await expect(page.locator("[data-wall]")).toHaveCount(5);
  await expect(page.locator("[data-q=wallLength]")).toHaveText("44.00 m");

  // Porte dans le refend, puis annuler / rétablir
  await page.getByTestId("bim-tool-door").click();
  await click(page, 5, 4.05);   // milieu de porte à 4,05 m : origine 3,60 m (pas de 10 cm)
  await expect(page.locator("[data-q=openings]")).toHaveText("2 / 2");
  await expect(page.locator("input[name=o-offset]")).toHaveValue("3.6");
  await page.getByTestId("bim-undo").click(); await expect(page.locator("[data-q=openings]")).toHaveText("1 / 2");
  await page.getByTestId("bim-redo").click(); await expect(page.locator("[data-q=openings]")).toHaveText("2 / 2");

  // Escalier : relation de Blondel affichée
  await page.getByTestId("bim-tool-stair").click();
  await click(page, 1, 1);
  await expect(page.getByTestId("bim-blondel")).toContainText("h = 0.175 m · g = 0.280 m · 2h + g = 0.630 m");

  // Toiture à deux versants, étage supplémentaire (murs recopiés), vue 3D
  await page.selectOption("select[name=roof-kind]", "gable");
  await page.getByTestId("bim-add-level").click();
  await expect(page.locator("[data-wall]")).toHaveCount(5);
  await expect(page.locator("[data-q=wallLength]")).toHaveText("88.00 m");
  await page.getByTestId("bim-view-3d").click();
  await expect(page.locator("[data-testid=bim-3d] canvas")).toBeVisible();
  await page.getByTestId("bim-view-2d").click();

  // Exports
  const [ifc] = await Promise.all([page.waitForEvent("download"), page.getByTestId("bim-ifc").click()]);
  expect(ifc.suggestedFilename()).toMatch(/\.ifc$/);
  const ifcText = await (await import("node:fs/promises")).readFile(await ifc.path(), "utf8");
  expect(ifcText).toContain("FILE_SCHEMA(('IFC4'));");
  expect(ifcText.match(/IFCWALL\(/g)).toHaveLength(10);
  expect(ifcText).toContain("IFCSTAIR(");
  const [dxf] = await Promise.all([page.waitForEvent("download"), page.getByTestId("bim-dxf").click()]);
  expect(dxf.suggestedFilename()).toMatch(/\.dxf$/);

  // Enregistrement puis relecture par l'API
  await page.fill("input[name=bim-title]", `Maison ${stamp}`);
  await page.getByTestId("bim-save").click();
  await expect(page.getByText("Enregistré (version 1)")).toBeVisible();
  const list = await (await page.request.get("/api/batiments")).json();
  const saved = await (await page.request.get(`/api/batiments/${list.items[0].id}`)).json();
  expect(saved.building.walls).toHaveLength(10);
  expect(saved.building.levels).toHaveLength(2);
  expect(saved.building.roof.kind).toBe("gable");
});
