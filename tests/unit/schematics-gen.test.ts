import { describe, expect, it } from "vitest";
import { GENERATORS, conducts, generatorByKind, guessGenerator, motorCurrent, resolveParams } from "@/lib/schematics-gen";
import { checkDiagram, diagramSchema } from "@/lib/diagram";

describe("Génération de schémas techniques", () => {
  for (const g of GENERATORS) {
    it(`${g.kind} : schéma valide, sans erreur, contrôles de logique satisfaits`, () => {
      const { values, errors } = resolveParams(g, {});
      expect(errors).toEqual([]);
      const r = g.build(values);
      expect(diagramSchema.safeParse(r.diagram).success).toBe(true);
      expect(checkDiagram(r.diagram).errors).toEqual([]);
      expect(r.checks.length).toBeGreaterThan(0);
      // Les contrôles « interdits » (court-circuits en cas de fermeture simultanée) sont formulés comme alertes de verrouillage.
      for (const c of r.checks) expect(c.ok, c.text).toBe(true);
    });
  }
  it("démarrage direct : supprimer l'auto-maintien ou le relais thermique est détecté", () => {
    const g = generatorByKind("demarrage_direct")!;
    const r = g.build(resolveParams(g, {}).values);
    const d = r.diagram;
    const rest: [string, string][] = [["Q1_1314.13", "Q1_1314.14"], ["F1_9596.95", "F1_9596.96"], ["S1_1112.11", "S1_1112.12"]];
    expect(conducts(d, "CMD.L", "KM1_bob.A1", [...rest, ["KM1_1314.13", "KM1_1314.14"]])).toBe(true);
    const broken = { ...d, wires: d.wires.filter((w) => w.a.block !== "KM1_1314" && w.b.block !== "KM1_1314") };
    expect(conducts(broken, "CMD.L", "KM1_bob.A1", [...rest, ["KM1_1314.13", "KM1_1314.14"]])).toBe(false);
    expect(r.sheet?.control).toBeTruthy();
    expect(r.checks.filter((c) => c.text.startsWith("Simulation de la commande")).length).toBeGreaterThanOrEqual(3);
  });
  it("courant d'emploi et bornes des paramètres", () => {
    expect(motorCurrent(5500, 400, 0.85, 0.88)).toBeCloseTo(10.61, 2);
    const g = generatorByKind("demarrage_direct")!;
    expect(resolveParams(g, { pkW: 0 }).errors[0]).toMatch(/entre 0.1 et 500 kW/);
    expect(resolveParams(g, { pkW: "abc" }).errors[0]).toMatch(/nombre attendu/);
    const r = g.build(resolveParams(g, { pkW: 11 }).values);
    expect(r.description[0]).toMatch(/Ib = .* = 21\.\d\d A \(calcul\)\. Calibre normalisé immédiatement supérieur : 25 A — suggestion à valider/);
  });
  it("reconnaissance de la demande", () => {
    expect(guessGenerator("Dessiner le schéma de commande d'un démarrage direct")).toBe("demarrage_direct");
    expect(guessGenerator("schéma étoile-triangle")).toBe("etoile_triangle");
    expect(guessGenerator("schéma unifilaire photovoltaïque")).toBe("unifilaire_pv");
    expect(guessGenerator("schéma d'un monte-charge")).toBe("monte_charge");
    expect(guessGenerator("bonjour")).toBeNull();
  });
});
