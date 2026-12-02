import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Atelier IoT — lot 3 : modules simulés (servo, DHT22 + LCD), débogueur, cartes Mega et non simulées. */
test("IoT : servo, station météo DHT22/LCD, débogueur pas à pas, Mega 2560, carte représentée", async ({ page }) => {
  test.setTimeout(300_000);
  await signup(page, `iotcartes-${Date.now()}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/lab/iot");
  await expect(page.locator("[data-testid=toolchain-ok]")).toBeVisible({ timeout: 30_000 });
  // Attend la réponse de CETTE compilation (le journal peut encore afficher la précédente sur un serveur lent).
  const compile = async () => {
    const done = page.waitForResponse((r) => r.url().includes("/api/iot/compile") && r.request().method() === "POST", { timeout: 120_000 });
    await page.click("[data-testid=sim-compile]"); await done;
    await expect(page.locator("[data-testid=sim-log]")).toContainText("Compilation réussie", { timeout: 30_000 });
  };

  // Servo : balayage, l'angle affiché change
  await page.selectOption("[data-testid=sim-sketch]", "servo_balayage");
  await expect(page.locator("[data-wb-part=SV1]")).toBeVisible();
  await compile(); await page.click("[data-testid=sim-run]");
  await expect(page.locator("[data-servo-angle]")).toHaveAttribute("data-servo-angle", /^\d+$/, { timeout: 20_000 });
  const a1 = await page.locator("[data-servo-angle]").getAttribute("data-servo-angle");
  await expect.poll(async () => page.locator("[data-servo-angle]").getAttribute("data-servo-angle"), { timeout: 20_000 }).not.toBe(a1);
  await page.click("[data-testid=sim-stop]");

  // Station météo : valeurs DHT22 imposées → affichées par le LCD
  await page.selectOption("[data-testid=sim-sketch]", "station_meteo");
  await page.selectOption("select[name=wb-select-part]", { label: "TH1 — Capteur de température et d'humidité DHT22 (module)" });
  await page.fill("input[name=wb-dht-t]", "27.5"); await page.fill("input[name=wb-dht-h]", "64");
  await compile(); await page.click("[data-testid=sim-run]");
  await expect(page.locator("[data-lcd-line='0']")).toContainText("T=27.5 C", { timeout: 30_000 });
  await expect(page.locator("[data-lcd-line='1']")).toContainText("HR=64.0 %");
  await expect(page.locator("[data-testid=sim-serial]")).toContainText("t=27.5 h=64.0");
  await page.click("[data-testid=sim-stop]");

  // Écran OLED SSD1306 (bibliothèques Adafruit) : température du LM35 affichée, barre proportionnelle
  await page.selectOption("[data-testid=sim-sketch]", "oled_temperature");
  await page.selectOption("select[name=wb-select-part]", { label: "U1 — Capteur de température LM35" });
  await page.fill("input[name=wb-temp]", "25");
  await compile(); await page.click("[data-testid=sim-run]");
  await expect(page.locator("[data-oled-on]")).toHaveAttribute("data-oled-on", "1", { timeout: 30_000 });
  await expect(page.locator("[data-testid=sim-serial]")).toContainText(/t=2[45]\.\d/, { timeout: 30_000 });
  await expect.poll(async () => Number(await page.locator("[data-oled-lit]").getAttribute("data-oled-lit")), { timeout: 20_000 }).toBeGreaterThan(300);
  await page.click("[data-testid=sim-stop]");

  // Débogueur : clignotant, pause puis ligne suivante
  await page.selectOption("[data-testid=sim-sketch]", "clignotant");
  await compile(); await page.click("[data-testid=sim-run]");
  await page.click("[data-testid=dbg-pause]");
  await expect(page.locator("[data-testid=debugger]")).toContainText("PC 0x");
  await page.click("[data-testid=dbg-step]");
  await expect(page.locator("[data-testid=dbg-line]")).toHaveText(/^\d+$/);
  await page.click("[data-testid=dbg-continue]");
  await page.click("[data-testid=sim-stop]");

  // Mega 2560 : compilation pour l'ATmega2560
  await page.selectOption("select[name=wb-board]", "arduino-mega-2560");
  await compile();
  await expect(page.locator("[data-testid=sim-log]")).toContainText("Arduino Mega 2560");
  // Téléversement sans port série (navigateur de test) : message explicite, aucun succès simulé
  await page.click("[data-testid=sim-upload]");
  await expect(page.locator("[data-testid=upload-status]")).toContainText(/Web Serial|STK500v2/);
  // Carte représentée (ESP8266) : câblage vérifié, simulation annoncée indisponible
  await page.selectOption("select[name=wb-board]", "nodemcu-esp8266");
  await expect(page.locator("[data-testid=sim-board-note]")).toBeVisible();
});
