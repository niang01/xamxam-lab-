import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Édition simultanée : deux membres du projet voient en direct les notes, formes et le compte rendu de l'autre. */
test("tableau blanc partagé : note, cadre et compte rendu synchronisés entre deux membres", async ({ browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now(), vp = { width: 1280, height: 900 };
  const ctxA = await browser.newContext({ viewport: vp }), ctxB = await browser.newContext({ viewport: vp });
  const a = await ctxA.newPage(), b = await ctxB.newPage();
  await signup(b, `co-b-${stamp}@e2e.local`, "student");
  await signup(a, `co-a-${stamp}@e2e.local`, "engineer");
  for (const p of [a, b]) await p.click("button[data-lang=fr]");
  const pid = (await (await a.request.post("/api/projects", { data: { title: "Atelier partagé" } })).json()).id as string;
  expect((await a.request.post(`/api/projects/${pid}/members`, { data: { email: `co-b-${stamp}@e2e.local`, role: "editor" } })).status()).toBe(200);
  for (const p of [a, b]) { await p.goto(`/collab?projet=${pid}`); await expect(p.getByTestId("cb-canvas")).toBeVisible({ timeout: 30_000 }); }

  // A pose une note et un cadre
  const box = (await a.getByTestId("cb-canvas").boundingBox())!;
  await a.getByTestId("cb-tool-note").click();
  await a.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await a.fill("textarea[name=cb-text]", "Choisir le régulateur");
  await a.getByTestId("cb-tool-rect").click();
  await a.getByTestId("cb-canvas").scrollIntoViewIfNeeded();
  const box2 = (await a.getByTestId("cb-canvas").boundingBox())!;   // la saisie a pu faire défiler la page
  await a.mouse.move(box2.x + box2.width * 0.5, box2.y + box2.height * 0.5); await a.mouse.down();
  await a.mouse.move(box2.x + box2.width * 0.7, box2.y + box2.height * 0.7, { steps: 5 }); await a.mouse.up();
  await expect(a.getByTestId("cb-count")).toHaveText("2 élément(s)");

  // B les voit sans recharger, puis écrit dans le compte rendu pendant que A écrit aussi
  await expect(b.locator('[data-text="Choisir le régulateur"]')).toBeVisible({ timeout: 15_000 });
  await expect(b.getByTestId("cb-count")).toHaveText("2 élément(s)", { timeout: 15_000 });
  await b.locator("textarea[name=cb-notes]").pressSequentially("Décision B. ");
  await a.locator("textarea[name=cb-notes]").pressSequentially("Action A. ");
  // Convergence : les deux textes sont identiques et contiennent les deux saisies
  await expect(async () => {
    const [ta, tb] = [await a.locator("textarea[name=cb-notes]").inputValue(), await b.locator("textarea[name=cb-notes]").inputValue()];
    expect(ta).toBe(tb); expect(ta).toContain("Décision B."); expect(ta).toContain("Action A.");
  }).toPass({ timeout: 20_000 });
  // B supprime la note : elle disparaît chez A
  await b.locator('[data-text="Choisir le régulateur"]').dispatchEvent("pointerdown");
  await b.getByTestId("cb-delete").click();
  await expect(a.locator('[data-text="Choisir le régulateur"]')).toHaveCount(0, { timeout: 15_000 });
  await expect(a.getByTestId("cb-count")).toHaveText("1 élément(s)", { timeout: 15_000 });
});
