import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Espaces par filière : outils existants, manque affiché, lien vers la bibliothèque filtrée. */
test("espaces par filière : outils, manque déclaré, bibliothèque filtrée", async ({ page }) => {
  await signup(page, `espaces-${Date.now()}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/espaces");
  await expect(page.locator("[data-testid^=ws-]").filter({ hasText: "Génie civil" }).getByRole("link", { name: "Bâtiment (BIM)" })).toBeVisible();
  await expect(page.getByTestId("ws-logiciel").getByTestId("ws-missing")).toContainText("non disponible");
  await page.getByTestId("ws-enr").getByRole("link", { name: "Bibliothèque de composants" }).click();
  await expect(page).toHaveURL(/components\?filiere=enr/);
  await expect(page.locator("select[name=filiere]")).toHaveValue("enr");
});
