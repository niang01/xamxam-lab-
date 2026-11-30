import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/**
 * Essais en ÉMULATION (aucun matériel) : un port série factice remplace navigator.serial.
 * Modbus : esclave émulé ci-dessous (CRC écrit indépendamment de l'application). MAVLink : trames produites par
 * pymavlink 2.4.50 (enregistrées), plus une trame volontairement corrompue.
 */
const FAKE_SERIAL = (mode: "modbus" | "mavlink", frames: string[]) => `(() => {
  const crc = (b) => { let c = 0xffff; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c & 1) ? (c >>> 1) ^ 0xa001 : c >>> 1; } return c; };
  const withCrc = (b) => { const c = crc(b); return new Uint8Array([...b, c & 255, c >> 8]); };
  let push;
  const port = {
    async open() {}, async close() {}, async setSignals() {},
    readable: new ReadableStream({ start(ctrl) { push = (b) => ctrl.enqueue(b); if (${JSON.stringify(mode)} === "mavlink") setTimeout(() => { for (const h of ${JSON.stringify(frames)}) push(new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)))); }, 200); } }),
    writable: new WritableStream({ write(req) {
      // Esclave 1 : registres de maintien 0..9 = 100 + adresse ; au-delà : exception 02 (adresse invalide)
      const fc = req[1], addr = (req[2] << 8) | req[3], n = (req[4] << 8) | req[5];
      if (req[0] !== 1) return;
      if (fc === 3 && addr + n <= 10) { const out = [1, 3, n * 2]; for (let i = 0; i < n; i++) { const v = 100 + addr + i; out.push(v >> 8, v & 255); } setTimeout(() => push(withCrc(out)), 30); }
      else setTimeout(() => push(withCrc([1, fc | 0x80, 2])), 30);
    } }),
  };
  Object.defineProperty(navigator, "serial", { value: { requestPort: async () => port }, configurable: true });
})();`;

test("Modbus RTU (émulation) : lecture de registres et exception décodées", async ({ page }) => {
  await page.addInitScript(FAKE_SERIAL("modbus", []));
  await signup(page, `modbus-${Date.now()}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/lab/iot");
  await page.getByTestId("mb-connect").click();
  await page.fill("input[name=mb-address]", "2"); await page.fill("input[name=mb-count]", "3");
  await page.getByTestId("mb-send").click();
  await expect(page.locator("[data-mb-result]").first()).toHaveText("Registres : 102, 103, 104");
  await page.fill("input[name=mb-address]", "50");
  await page.getByTestId("mb-send").click();
  await expect(page.locator("[data-mb-result]").first()).toContainText("Exception 2 : Adresse de donnée invalide");
  await expect(page.getByTestId("mb-log")).toContainText("01 03 00 02 00 03");
});

test("MAVLink (émulation, trames pymavlink) : télémétrie décodée, trame corrompue rejetée", async ({ page }) => {
  const frames = ["fd09000001010100000000000000020cd1040365d7", "fd1c0000020101210000881300001897c508f8a396f5a8610000e02e000000000000000050460295",
    "fd1f000003010101000000000000000000000000000000003831ffff00000000000000000000000057da79", "fd09000004010100000000000000020cd1040365d8"];   // la dernière : CRC altéré
  await page.addInitScript(FAKE_SERIAL("mavlink", frames));
  await signup(page, `mavlink-${Date.now()}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/drones");
  await page.getByTestId("mav-connect").click();
  await expect(page.locator("[data-mav=autopilot]")).toHaveText("PX4 · sys 1");
  await expect(page.locator("[data-mav=armed]")).toHaveText("Oui");
  await expect(page.locator("[data-mav=position]")).toHaveText("14.7167000, -17.4677000");
  await expect(page.locator("[data-mav=alt]")).toHaveText("12.0 m");
  await expect(page.locator("[data-mav=battery]")).toHaveText("12.60 V · 87 %");
  await expect(page.getByTestId("mav-stats")).toContainText("3 messages valides · 1 CRC incorrects");
});
