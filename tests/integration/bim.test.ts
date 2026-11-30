import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { check, ifcGuid, polygonArea, quantities, roofGeometry, sampleBuilding, stairCheck, stairProfile, stepString, toDxf, toIfc, wallDimensions, type Building } from "@/lib/bim/building";

const PY = process.env.XX_PYTHON ? path.resolve(process.env.XX_PYTHON) : path.resolve(".venv/bin/python");
const hasPy = existsSync(PY) && (() => { try { execFileSync(PY, ["-c", "import ifcopenshell, ezdxf, _pytest"]); return true; } catch { return false; } })();

/** Rez-de-chaussée d'exemple + étage identique, escalier de 16 contremarches, toiture à deux versants à 30°. */
function twoStoreys(): Building {
  const b = sampleBuilding();
  b.levels.push({ id: "r1", name: "Étage 1", elevation: 3.0, height: 2.8 });
  b.walls.push(...b.walls.map((w) => ({ ...w, id: `${w.id}e`, level: "r1" })));
  b.stairs.push({ id: "E1", level: "rdc", x: 1, y: 1, rot: 0, width: 1, risers: 16, going: 0.28 });
  b.roof = { kind: "gable", thickness: 0.2, overhang: 0.4, pitch: 30 };
  return b;
}

describe("Maquette de bâtiment : métrés, contrôles, escalier, toiture", () => {
  it("métré des murs : surfaces et volumes, ouvertures déduites", () => {
    const q = quantities(sampleBuilding());
    // M1 : 10 m × 2,80 m − porte 0,90 × 2,10 = 26,11 m² ; volume × 0,20 m
    expect(q.walls[0]).toEqual({ id: "M1", length: 10, grossArea: 28, openingsArea: 1.89, netArea: 26.11, volume: 5.222 });
    expect(q.totals).toMatchObject({ wallLength: 36, doors: 1, windows: 2, slabArea: 83.64 });
    expect(q.totals.roofArea).toBeCloseTo(10.8 * 8.8, 6);   // terrasse : emprise 10,2 × 8,2 m + débords de 0,30 m
  });
  it("contrôles : ouverture hors du mur, chevauchement, niveau inconnu ; aucun défaut sur l'exemple", () => {
    expect(check(sampleBuilding())).toEqual([]);
    const b = sampleBuilding();
    b.openings.push({ id: "F9", wall: "M1", kind: "window", offset: 4.8, width: 1, height: 1, sill: 0.5 }, { id: "F8", wall: "M2", kind: "window", offset: 7.5, width: 1, height: 1, sill: 2.5 });
    const t = check(b).map((i) => i.text).join(" | ");
    expect(t).toMatch(/F9 et P1 se chevauchent dans M1/); expect(t).toMatch(/F8 : dépasse la longueur/); expect(t).toMatch(/F8 : dépasse la hauteur/);
  });
  it("escalier : hauteur de marche, relation de Blondel, profil fermé", () => {
    const b = twoStoreys(), s = b.stairs[0], c = stairCheck(b, s);
    expect(c).toMatchObject({ riser: 0.175, blondel: 0.63, run: 4.2 });
    expect(check(b)).toEqual([]);
    const p = stairProfile(b, s);
    expect(Math.max(...p.map((x) => x[1]))).toBeCloseTo(2.8, 9);
    b.stairs[0] = { ...s, risers: 12 };   // h = 0,233 m → 2h + g = 0,747 m : signalé
    expect(check(b)[0].text).toMatch(/hors de la plage d'usage 0,60–0,64 m/);
  });
  it("toiture à deux versants : faîtage et égout calculés", () => {
    const r = roofGeometry(twoStoreys())!;
    expect(r.ridge).toBeCloseTo(5.8 + 4.1 * Math.tan(Math.PI / 6), 9);
    expect(r.area).toBeCloseTo(2 * (4.5 / Math.cos(Math.PI / 6)) * 11, 9);
  });
  it("cotations, GUID IFC et chaînes STEP", () => {
    expect(wallDimensions(sampleBuilding(), "rdc")[0]).toMatchObject({ text: "10.00 m" });
    const g = ifcGuid("x"); expect(g).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/); expect(ifcGuid("x")).toBe(g); expect(ifcGuid("y")).not.toBe(g);
    expect(stepString("Rez-de-chaussée l'été")).toBe("'Rez-de-chauss\\X2\\00E9\\X0\\e l''\\X2\\00E9\\X0\\t\\X2\\00E9\\X0\\'");
    expect(polygonArea([[0, 0], [4, 0], [4, 3]])).toBe(6);
  });
});

describe.skipIf(!hasPy)("Maquette IFC4 et plan DXF relus par des outils libres indépendants (ifcopenshell, ezdxf)", () => {
  it("IFC4 valide (schéma et règles EXPRESS), géométrie recalculée = métré ; DXF sans erreur d'audit", () => {
    const b = twoStoreys(), dir = mkdtempSync(path.join(tmpdir(), "xx-bim-"));
    try {
      writeFileSync(path.join(dir, "b.ifc"), toIfc(b, { timestamp: "2026-11-30T00:00:00" }));
      writeFileSync(path.join(dir, "b.dxf"), toDxf(b, "rdc"));
      const r = JSON.parse(execFileSync(PY, ["scripts/validation/bim_check.py", path.join(dir, "b.ifc"), path.join(dir, "b.dxf")], { maxBuffer: 1 << 24 }).toString());
      expect(r.ifc.schema).toBe("IFC4");
      expect(r.ifc.errors).toEqual([]);
      expect(r.ifc.types).toMatchObject({ IfcProject: 1, IfcBuildingStorey: 2, IfcWall: 8, IfcOpeningElement: 3, IfcDoor: 1, IfcWindow: 2, IfcSlab: 1, IfcStair: 1, IfcRoof: 1, IfcRelVoidsElement: 3, IfcRelFillsElement: 3 });
      expect(r.ifc.storeys).toEqual({ "Rez-de-chaussée": 0, "Étage 1": 3 });
      // Volumes recalculés par ifcopenshell (ouvertures soustraites) = métré
      for (const w of quantities(b).walls) expect(r.ifc.elements[w.id].volume).toBeCloseTo(w.volume, 3);
      expect(r.ifc.elements.M1e).toMatchObject({ zmin: 3, zmax: 5.8 });
      expect(r.ifc.elements.D1.volume).toBeCloseTo(polygonArea(b.slabs[0].points) * 0.2, 3);
      expect(r.ifc.elements.E1.volume).toBeCloseTo(polygonArea(stairProfile(b, b.stairs[0])) * 1, 3);
      expect(r.ifc.elements.E1.zmax).toBeCloseTo(2.8, 4);
      const roof = Object.values(r.ifc.elements as Record<string, { type: string; zmax: number }>).find((x) => x.type === "IfcRoof")!;
      expect(roof.zmax).toBeCloseTo(roofGeometry(b)!.ridge + 0.2 / Math.cos(Math.PI / 6), 3);
      expect(r.dxf.errors).toBe(0);
      expect(r.dxf.layers).toMatchObject({ PORTES: { ARC: 1 }, COTES: { LINE: 4, TEXT: 4 }, ESCALIERS: { LINE: 18 } });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
