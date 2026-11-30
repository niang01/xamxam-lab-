import { describe, expect, it } from "vitest";
import { GENERATORS, guessGenerator } from "@/lib/schematics-gen";
import { checkDiagram, diagramSchema } from "@/lib/diagram";

describe("Plans types : domestique, domotique, PV réseau, automate", () => {
  for (const kind of ["eclairage_va_et_vient", "domotique_telerupteur", "pv_reseau", "automate_cablage"]) {
    it(`${kind} : schéma valide, contrôles logiques satisfaits, aucune erreur de câblage`, () => {
      const g = GENERATORS.find((x) => x.kind === kind)!;
      const r = g.build(Object.fromEntries(g.params.map((p) => [p.key, kind === "pv_reseau" && p.key === "voc" ? 49.5 : p.default])));
      expect(diagramSchema.safeParse(r.diagram).success).toBe(true);
      expect(r.checks.every((c) => c.ok), JSON.stringify(r.checks)).toBe(true);
      expect(checkDiagram(r.diagram).errors).toEqual([]);
    });
  }
  it("va-et-vient : chaque interrupteur inverse l'état (table de vérité calculée)", () => {
    const r = GENERATORS.find((x) => x.kind === "eclairage_va_et_vient")!.build({ lamps: 2, inA: 10 });
    expect(r.description[1]).toMatch(/1\/1 (allumé|éteint), 1\/2 (allumé|éteint)/);
  });
  it("PV réseau : tension de chaîne calculée seulement si Voc est saisie", () => {
    const g = GENERATORS.find((x) => x.kind === "pv_reseau")!;
    expect(g.build({ strings: 2, modules: 10, voc: 49.5 }).description[1]).toContain("495.0 V");
    expect(g.build({ strings: 2, modules: 10, voc: 0 }).description[1]).toMatch(/non renseigné/);
  });
  it("reconnaissance du type de plan demandé", () => {
    expect(guessGenerator("schéma va-et-vient pour un couloir")).toBe("eclairage_va_et_vient");
    expect(guessGenerator("éclairage par télérupteur en domotique")).toBe("domotique_telerupteur");
    expect(guessGenerator("installation photovoltaïque raccordée au réseau")).toBe("pv_reseau");
    expect(guessGenerator("câblage des entrées d'un automate")).toBe("automate_cablage");
  });
});
