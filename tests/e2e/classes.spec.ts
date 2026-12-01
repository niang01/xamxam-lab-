import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Classe virtuelle : planifiée par le formateur, l'inscrit est notifié et la rejoint ; vidéo de pair à pair (caméras factices). */
test("classe virtuelle : planification, notification, salle ouverte, vidéo entre formateur et apprenant", async ({ browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now(), opts = { viewport: { width: 1280, height: 900 }, permissions: ["camera", "microphone"] };
  const ctxT = await browser.newContext(opts), ctxL = await browser.newContext(opts);
  const tp = await ctxT.newPage(), lp = await ctxL.newPage();
  await signup(tp, `vc-prof-${stamp}@e2e.local`, "teacher");
  await signup(lp, `vc-eleve-${stamp}@e2e.local`, "student");
  for (const p of [tp, lp]) await p.click("button[data-lang=fr]");
  const course = await tp.request.post("/api/courses", { data: { title: `Automatismes ${stamp}`, domain: "Automatisme", level: "student", lang: "fr", lessons: [{ title: "Grafcet", body: "…", module: "Module 1" }], quiz: [], published: true } });
  const cid = (await course.json()).id as string;
  expect((await lp.request.post(`/api/courses/${cid}/enroll`, { data: {} })).ok()).toBeTruthy();

  // Planification dans l'interface : début dans 5 minutes (heure locale du navigateur)
  await tp.goto("/fad");
  const start = new Date(Date.now() + 5 * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  await tp.selectOption("select[name=vc-course]", cid);
  await tp.fill("input[name=vc-title]", "Séance Grafcet");
  await tp.fill("input[name=vc-date]", `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`);
  await tp.fill("input[name=vc-time]", `${pad(start.getHours())}:${pad(start.getMinutes())}`);
  await tp.getByTestId("vc-save").click();
  await expect(tp.locator('[data-class="Séance Grafcet"]')).toContainText("Salle ouverte");

  // L'apprenant est notifié et voit la séance
  const notes = await (await lp.request.get("/api/notifications")).json();
  expect(JSON.stringify(notes)).toContain("Classe virtuelle : Séance Grafcet");
  await lp.goto("/fad");
  await expect(lp.locator('[data-class="Séance Grafcet"]')).toContainText("Salle ouverte");
  const [ics] = await Promise.all([lp.waitForEvent("download"), lp.locator('[data-class="Séance Grafcet"]').getByTestId("vc-ics").click()]);
  expect(ics.suggestedFilename()).toMatch(/\.ics$/);

  // Les deux entrent : vidéo reçue de part et d'autre
  for (const p of [tp, lp]) { await p.locator('[data-class="Séance Grafcet"]').getByTestId("vc-enter").click(); await p.getByTestId("meet-join").click(); await expect(p.getByTestId("local-video")).toBeVisible(); }
  for (const p of [tp, lp]) await expect.poll(async () => p.getByTestId("remote-video").first().evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 30_000 }).toBeGreaterThan(0);
  await Promise.all([ctxT.close(), ctxL.close()]);
});
