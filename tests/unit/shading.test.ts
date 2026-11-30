import { describe, expect, it } from "vitest";
import { diffuseLoss, fieldPoints, hits, horizonMask, shadedFraction, shadingStudy, sunPosition, type Field } from "@/lib/studies/shading";

const F: Field = { cx: 0, cy: 0, z: 1, width: 4, length: 2, tilt: 15, azimuth: 0 };

describe("Ombrage 3D : géométrie solaire", () => {
  it("midi solaire à l'équinoxe sur l'équateur : soleil au zénith ; matin à l'est, après-midi à l'ouest", () => {
    expect(sunPosition(0, 81, 0).elevation).toBeGreaterThan(89);
    const am = sunPosition(14.7, 172, -45), pm = sunPosition(14.7, 172, 45);
    expect(am.azimuth).toBeLessThan(0); expect(pm.azimuth).toBeGreaterThan(0);
    expect(am.elevation).toBeCloseTo(pm.elevation, 6);
    // Hauteur à midi = 90 − |φ − δ| (Dakar, solstice de décembre : δ ≈ −23,45°)
    expect(sunPosition(14.7, 355, 0).elevation).toBeCloseTo(90 - (14.7 + 23.44), 0);
  });
  it("intersections : parallélépipède (y compris tourné) et cylindre", () => {
    const box = { kind: "box" as const, name: "mur", x: 0, y: -5, w: 10, d: 0.3, h: 6 };
    expect(hits([0, 0, 1], [0, -1, 0.5], box)).toBe(true);
    expect(hits([0, 0, 1], [0, -1, 2], box)).toBe(false);          // passe au-dessus (hauteur atteinte : 1 + 2,5 × 2 = 11 m > 6 m)
    expect(hits([0, 0, 1], [0, 1, 0.1], box)).toBe(false);          // direction opposée
    expect(hits([3, 0, 1], [0, -1, 0.5], box)).toBe(true);
    expect(hits([3, 0, 1], [0, -1, 0.5], { ...box, rot: 90 })).toBe(false);   // mur tourné de 90° : il ne barre plus le sud à x = 3 m
    expect(hits([0, 0, 1], [1, 0, 0.2], { kind: "cyl", name: "arbre", x: 6, y: 0, r: 1, h: 8 })).toBe(true);
  });
});

describe("Ombrage 3D : étude d'un champ", () => {
  it("sans obstacle : aucune perte", () => {
    const r = shadingStudy(14.7, F, []);
    expect(r.months.every((m) => m.beamLoss === 0 && m.diffuseLoss === 0)).toBe(true);
  });
  it("mur de 6 m à 5 m au sud (Dakar) : pertes plus fortes en décembre qu'en juin, masque d'horizon ≈ atan(5/5)", () => {
    const wall = { kind: "box" as const, name: "mur", x: 0, y: -5.15, w: 30, d: 0.3, h: 6 };
    const r = shadingStudy(14.7, F, [wall], Array(12).fill(0.6), Array(12).fill(1));
    const dec = r.months[11].beamLoss, jun = r.months[5].beamLoss;
    // À midi en décembre le soleil (51,9°) passe au-dessus du mur (45°) : ombre le matin et le soir seulement.
    expect(dec).toBeGreaterThan(0.2); expect(dec).toBeLessThan(0.6); expect(jun).toBeLessThan(dec);
    const south = r.mask.find((m) => m.azimuth === 0)!;
    expect(south.elevation).toBeGreaterThan(43); expect(south.elevation).toBeLessThan(46);   // atan((6−1)/5) = 45°
    expect(r.annualLoss).toBeGreaterThan(0); expect(r.annualLoss).toBeLessThan(1);
    expect(r.months[11].totalLoss).toBeCloseTo(0.6 * dec + 0.4 * r.months[11].diffuseLoss, 9);
  });
  it("points du champ sur le plan incliné ; diffus masqué croissant avec la hauteur de l'obstacle", () => {
    const pts = fieldPoints(F, 2, 2);
    expect(pts).toHaveLength(4); expect(Math.max(...pts.map((p) => p[2]))).toBeGreaterThan(1); expect(Math.min(...pts.map((p) => p[2]))).toBeLessThan(1);
    const low = diffuseLoss(F, horizonMask(F, [{ kind: "box", name: "m", x: 0, y: -5, w: 30, d: 0.3, h: 2 }]));
    const high = diffuseLoss(F, horizonMask(F, [{ kind: "box", name: "m", x: 0, y: -5, w: 30, d: 0.3, h: 8 }]));
    expect(high).toBeGreaterThan(low); expect(low).toBeGreaterThan(0);
    expect(shadedFraction(pts, [0, 0, -1], [])).toBe(1);   // soleil sous l'horizon
  });
});
