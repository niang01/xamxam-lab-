import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Éditeur professionnel : bibliothèque → feuille, annuler / rétablir, copier / coller, déplacer, pivoter, relier,
 *  angle de fil, sélection rectangulaire, alignement, texte, zoom, main, plein écran, enregistrement, réouverture, brouillon. */
test("éditeur de schémas : espace de travail professionnel complet", async ({ page }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  await signup(page, `editeur-${stamp}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/schemas");
  const blocks = page.locator("[data-block]");
  await page.selectOption("select[name=palette-discipline]", "cartes");
  await page.click("[data-palette='Carte ESP32']");
  await page.selectOption("select[name=palette-discipline]", "iot");
  await page.click("[data-palette='Module relais']");
  await expect(blocks).toHaveCount(2);

  // Annuler / rétablir (barre d'outils et clavier)
  await page.click("[data-testid=undo]"); await expect(blocks).toHaveCount(1);
  await page.click("[data-testid=redo]"); await expect(blocks).toHaveCount(2);
  const canvas = page.locator("[data-testid=diagram-canvas]");
  await canvas.click({ position: { x: 30, y: 300 } });   // focus sur la feuille, sélection vidée
  await page.keyboard.press("Control+z"); await expect(blocks).toHaveCount(1);
  await page.keyboard.press("Control+y"); await expect(blocks).toHaveCount(2);

  // Déplacement à la souris (le bloc suit le pointeur, aimanté)
  const k1 = page.locator("[data-block=K1] rect").first();
  const b0 = (await k1.boundingBox())!;
  await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2); await page.mouse.down();
  await page.mouse.move(b0.x + b0.width / 2 + 60, b0.y + b0.height / 2 + 40, { steps: 6 }); await page.mouse.up();
  const b1 = (await k1.boundingBox())!;
  expect(b1.x - b0.x).toBeGreaterThan(20);
  await expect(page.locator("[data-testid=block-props]")).toBeVisible();
  // Rotation (R) : 90°
  await page.keyboard.press("r");
  await expect(page.locator("[data-block=K1] > g").first()).toHaveAttribute("transform", /rotate\(90 /);
  await page.keyboard.press("Control+z");
  await expect(page.locator("[data-block=K1] > g").first()).toHaveAttribute("transform", /rotate\(0 /);

  // Liaison broche à broche, puis angle ajouté au fil (double-clic) et déplacé
  await page.locator("[data-pin='MCU1.GND']").dispatchEvent("pointerdown");
  await page.locator("[data-pin='K1.GND']").dispatchEvent("pointerdown");
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  await page.locator("[data-wire='0']").dblclick();
  await expect(page.locator("[data-via]")).toHaveCount(1);
  await expect(page.locator("[data-testid=wire-props]")).toBeVisible();
  const pts0 = await page.locator("[data-wire='0']").getAttribute("points");
  const v = (await page.locator("[data-via]").boundingBox())!;
  await page.mouse.move(v.x + 5, v.y + 5); await page.mouse.down(); await page.mouse.move(v.x + 5, v.y + 80, { steps: 5 }); await page.mouse.up();
  expect(await page.locator("[data-wire='0']").getAttribute("points")).not.toBe(pts0);

  // Copier / coller (Ctrl+A, Ctrl+C, Ctrl+V) : nouveaux repères et liaison interne recopiée
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+a"); await page.keyboard.press("Control+c"); await page.keyboard.press("Control+v");
  await expect(blocks).toHaveCount(4); await expect(page.locator("[data-wire]")).toHaveCount(2);
  await expect(page.locator("[data-block=K2]")).toHaveCount(1);
  await page.keyboard.press("Delete"); await expect(blocks).toHaveCount(2);

  // Sélection rectangulaire puis alignement à gauche (menu Disposer)
  await page.click("[data-testid=fit]");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const bottom = Math.min(box.y + box.height, page.viewportSize()!.height) - 25;
  await page.mouse.move(box.x + 40, box.y + 40); await page.mouse.down(); await page.mouse.move(box.x + box.width - 25, bottom, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("[data-testid=multi-props]")).toContainText("2 éléments");
  await page.click("[data-menu=arrange]"); await page.click("[data-testid=align-left]");
  const xs = await page.locator("[data-block] > g > rect").evaluateAll((els) => els.map((e) => Number(e.getAttribute("x"))));
  expect(new Set(xs).size).toBe(1);

  // Texte (outil T)
  page.once("dialog", (d) => d.accept("Coffret TGBT"));
  await page.keyboard.press("Escape"); await page.keyboard.press("t");
  await canvas.click({ position: { x: 120, y: 80 } });
  await expect(page.locator("[data-note]")).toContainText("Coffret TGBT");

  // Zoom (+) et outil main (H) : la vue change
  const vb0 = await canvas.getAttribute("viewBox");
  await page.keyboard.press("v"); await page.keyboard.press("+");
  await expect(canvas).not.toHaveAttribute("viewBox", vb0!);
  const vb1 = await canvas.getAttribute("viewBox");
  await page.keyboard.press("h");
  await canvas.scrollIntoViewIfNeeded();
  const hb = (await canvas.boundingBox())!;
  await page.mouse.move(hb.x + 60, hb.y + 140); await page.mouse.down(); await page.mouse.move(hb.x + 200, hb.y + 60, { steps: 5 }); await page.mouse.up();
  await expect(canvas).not.toHaveAttribute("viewBox", vb1!);
  await page.click("[data-testid=fit]");
  await expect(page.locator("[data-testid=rulers]")).toBeVisible();

  // Plein écran puis retour
  await page.click("[data-testid=fullscreen]");
  await expect(page.locator("[data-testid=editor-workspace]")).toHaveAttribute("data-full", "true");
  await page.click("[data-testid=fullscreen]");
  await expect(page.locator("[data-testid=editor-workspace]")).not.toHaveAttribute("data-full", "true");

  // Brouillon local : la page rechargée propose de reprendre le travail non enregistré
  await page.waitForTimeout(1500);
  await page.reload();
  await page.click("[data-testid=draft-resume]");
  await expect(blocks).toHaveCount(2); await expect(page.locator("[data-note]")).toHaveCount(1);

  // Enregistrement et réouverture (angle du fil conservé)
  await page.fill("input[name=diagram-title]", `Coffret ${stamp}`);
  await page.click("[data-testid=diagram-save]");
  await expect(page.getByText("Enregistré (version 1)").first()).toBeVisible({ timeout: 30_000 });
  const list = (await (await page.request.get("/api/diagrams")).json()) as { items: { id: string; title: string }[] };
  const sid = list.items.find((x) => x.title === `Coffret ${stamp}`)!.id;
  const g = (await (await page.request.get(`/api/diagrams/${sid}`)).json()) as { graph: { blocks: unknown[]; wires: { via?: unknown[] }[]; notes: unknown[] } };
  expect(g.graph.blocks).toHaveLength(2); expect(g.graph.wires[0].via).toHaveLength(1); expect(g.graph.notes).toHaveLength(1);
  await page.goto(`/schemas?schema=${sid}`);
  await expect(blocks).toHaveCount(2, { timeout: 30_000 }); await expect(page.locator("[data-wire]")).toHaveCount(1);
});

/** Schéma développé (cours d'électricité industrielle) : génération du monte-charge, contrôles par simulation, planche, SVG. */
test("éditeur : schéma développé du monte-charge (planche, simulation, export SVG)", async ({ page }) => {
  test.setTimeout(120_000);
  await signup(page, `developpe-${Date.now()}@e2e.local`, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/schemas?generer=monte_charge");
  const res = page.locator("[data-testid=gen-result]");
  await expect(res).toContainText("Simulation de la commande", { timeout: 30_000 });
  await expect(res.locator("li", { hasText: "✗" })).toHaveCount(0);
  await expect(page.locator("[data-block]").first()).toBeVisible();
  await page.click("[data-testid=sheet-open]");
  const view = page.locator("[data-testid=sheet-svg-view] svg[data-sheet=developpe]");
  await expect(view).toBeVisible();
  await expect(view).toContainText("S4"); await expect(view).toContainText("KM2");
  const dl = page.waitForEvent("download");
  await page.click("[data-testid=sheet-svg]");
  expect((await dl).suggestedFilename()).toMatch(/\.svg$/);
});
