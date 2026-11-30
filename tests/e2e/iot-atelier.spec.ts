import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Atelier IoT : carte + composants câblés broche à broche, reliés à la simulation réelle (compilation avr-gcc, avr8js). */
test("atelier IoT : montage câblé, LED et relais commandés par le programme simulé, contrôles, enregistrement", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  await signup(page, `atelier-${stamp}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/lab/iot");
  await expect(page.locator("[data-testid=toolchain-ok]")).toBeVisible({ timeout: 30_000 });

  // 1. Clignotant : montage d'exemple D13 → R1 → LED → GND, sans erreur ; la LED du montage suit la broche 13
  await expect(page.locator("[data-wb-part=D1]")).toBeVisible();
  await expect(page.locator("[data-testid=wb-check]")).toContainText("Aucune erreur");
  await page.click("[data-testid=sim-compile]");
  await expect(page.locator("[data-testid=sim-run]")).toBeVisible({ timeout: 120_000 });
  await page.click("[data-testid=sim-run]");
  await expect(page.locator("[data-wb-part=D1]")).toHaveAttribute("data-on", "1", { timeout: 20_000 });
  await expect(page.locator("[data-wb-part=D1]")).toHaveAttribute("data-on", "0", { timeout: 20_000 });
  await page.click("[data-testid=sim-stop]");

  // 2. Seuil : potentiomètre sur A0, relais sur D7 ; tourner le potentiomètre commande le relais
  await page.selectOption("[data-testid=sim-sketch]", "seuil");
  await expect(page.locator("[data-wb-part=K1]")).toBeVisible();
  await page.click("[data-testid=sim-compile]");
  await expect(page.locator("[data-testid=sim-run]")).toBeVisible({ timeout: 120_000 });
  await page.click("[data-testid=sim-run]");
  await page.selectOption("select[name=wb-select-part]", { label: "RV1 — Potentiomètre 10 kΩ" });
  await page.locator("input[name=wb-pot]").fill("0.9");
  await expect(page.locator("[data-wb-part=K1]")).toHaveAttribute("data-on", "1", { timeout: 20_000 });
  await expect(page.locator("[data-testid=sim-serial]")).toContainText("relais=1", { timeout: 20_000 });
  await page.locator("input[name=wb-pot]").fill("0.2");
  await expect(page.locator("[data-wb-part=K1]")).toHaveAttribute("data-on", "0", { timeout: 20_000 });
  await page.click("[data-testid=sim-stop]");

  // 3. Enregistrement du montage et du programme, réouverture
  await page.fill("input[name=wb-title]", `Seuil ${stamp}`);
  await page.click("[data-testid=wb-save]");
  await expect(page.locator("[data-testid=wb-section]")).toContainText("Enregistré (version 1)");
  await page.reload();
  await page.selectOption("[data-testid=wb-open]", { label: `Seuil ${stamp} (v1)` });
  await expect(page.locator("[data-wb-part=K1]")).toBeVisible();
  await expect(page.locator("[data-wb-part=RV1]")).toBeVisible();
  await expect(page.locator("[data-testid=sim-editor]")).toContainText("SEUIL_HAUT");

  // 4. Câblage à la main : LED reliée directement à D7 et à la masse → erreur « résistance »
  await page.getByRole("button", { name: "Vider" }).click();
  await page.click("[data-wb-add=led]");
  await page.locator("[data-board-pin=D7]").dispatchEvent("pointerdown");
  await page.locator("[data-wb-pin='D1.A']").dispatchEvent("pointerdown");
  await page.locator("[data-wb-pin='D1.K']").dispatchEvent("pointerdown");
  await page.locator("[data-board-pin=GND]").first().dispatchEvent("pointerdown");
  await expect(page.locator("[data-wb-wire]")).toHaveCount(2);
  await expect(page.locator("[data-testid=wb-check]")).toContainText("aucune résistance de limitation");
  // Carte ESP32 : câblage vérifié, simulation non disponible (annoncé)
  await page.selectOption("select[name=wb-board]", "upesy-esp32-wroom-devkit");
  await expect(page.locator("[data-testid=workbench]")).toContainText("simulation non disponible");
});
