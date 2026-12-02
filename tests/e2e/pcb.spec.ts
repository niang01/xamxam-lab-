import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Circuit imprimé : carte depuis un schéma enregistré, routage manuel d'une connexion, DRC, exports, enregistrement. */
test("PCB : création depuis le schéma, routage, DRC, Gerber et KiCad, enregistrement", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  await signup(page, `pcb-${stamp}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  const graph = {
    parts: [{ id: "V1", type: "V", x: 160, y: 220, rot: 90, value: "DC 5" }, { id: "R1", type: "R", x: 300, y: 140, rot: 0, value: "1k" }, { id: "R2", type: "R", x: 400, y: 220, rot: 90, value: "2k" }, { id: "G1", type: "GND", x: 280, y: 360, rot: 0, value: "" }],
    wires: [{ a: { part: "V1", pin: 0 }, b: { part: "R1", pin: 0 } }, { a: { part: "R1", pin: 1 }, b: { part: "R2", pin: 0 } }, { a: { part: "R2", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "V1", pin: 1 }, b: { part: "G1", pin: 0 } }],
  };
  const r = await page.request.post("/api/schematics", { data: { title: `Diviseur ${stamp}`, lab: "electronics", graph } });
  expect(r.ok()).toBeTruthy();
  const { id } = await r.json();

  await page.goto("/lab/electronics/pcb");
  await page.selectOption("select[name=pcb-schematic]", id);
  await expect(page.locator("[data-pcb-comp]")).toHaveCount(3);
  await expect(page.getByTestId("pcb-status")).toContainText("3 connexion(s) à router");

  // Routage manuel R1.2 → R2.1 sur la face supérieure
  await page.getByTestId("pcb-tool-route").click();
  for (const pad of ["R1.2", "R2.1"]) {
    await page.locator(`[data-pad="${pad}"]`).scrollIntoViewIfNeeded();
    const b = (await page.locator(`[data-pad="${pad}"]`).boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    if (pad === "R1.2") await expect(page.getByRole("button", { name: "Terminer la piste" })).toBeEnabled();
  }
  await expect(page.locator("[data-track]")).toHaveCount(1);
  await expect(page.getByTestId("pcb-status")).toContainText("2 connexion(s) à router");
  await expect(page.getByTestId("pcb-drc")).toBeVisible();

  // Routage automatique des connexions restantes, puis plan de masse GND sur la face arrière
  await page.getByTestId("pcb-autoroute").click();
  await expect(page.getByTestId("pcb-status")).toContainText("DRC ✓", { timeout: 30_000 });
  await expect(page.getByTestId("pcb-status")).not.toContainText("à router");
  await expect(page.getByText(/Routage automatique : 2 connexion\(s\) routée\(s\)/)).toBeVisible();
  const routedTracks = await page.locator("[data-track]").count();
  expect(routedTracks).toBeGreaterThan(1);
  await page.selectOption("select[name=pcb-zone-net]", "GND");
  await page.selectOption("select[name=pcb-zone-layer]", "B.Cu");
  await page.getByTestId("pcb-zone-add").click();
  await expect(page.locator("[data-zone='GND-B.Cu'] rect").first()).toBeAttached();
  await expect(page.getByTestId("pcb-status")).toContainText("DRC ✓");

  // Exports de fabrication
  const [zip] = await Promise.all([page.waitForEvent("download"), page.getByTestId("pcb-gerber").click()]);
  expect(zip.suggestedFilename()).toMatch(/fabrication\.zip$/);
  const [kc] = await Promise.all([page.waitForEvent("download"), page.getByTestId("pcb-kicad").click()]);
  expect(kc.suggestedFilename()).toMatch(/\.kicad_pcb$/);

  // Enregistrement puis relecture par l'API
  await page.getByTestId("pcb-save").click();
  await expect(page.getByText("Enregistré (version 1)")).toBeVisible();
  const list = await (await page.request.get("/api/pcb")).json();
  expect(list.items.length).toBe(1);
  const saved = await (await page.request.get(`/api/pcb/${list.items[0].id}`)).json();
  expect(saved.board.tracks).toHaveLength(routedTracks);
  expect(saved.board.zones).toEqual([{ net: "GND", layer: "B.Cu" }]);
});
