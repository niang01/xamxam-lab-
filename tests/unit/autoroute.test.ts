/** Routage automatique : connexions complètes, DRC sans erreur, vias aux croisements, échec signalé (jamais forcé). */
import { describe, expect, it } from "vitest";
import { boardFromSchematic, connectivity, drc, type Board } from "@/lib/pcb/board";
import { autoroute } from "@/lib/pcb/autoroute";
import type { Graph, Part } from "@/lib/spice/netlist";

const P = (id: string, type: Part["type"], value = ""): Part => ({ id, type, x: 0, y: 0, rot: 0, value });
const W = (a: string, ap: number, b: string, bp: number) => ({ a: { part: a, pin: ap }, b: { part: b, pin: bp } });
const G: Graph = { parts: [P("V1", "V", "DC 5"), P("RB", "R", "10k"), P("RC", "R", "1k"), P("Q1", "Q"), P("G1", "GND")],
  wires: [W("V1", 0, "RB", 0), W("RB", 1, "Q1", 1), W("V1", 0, "RC", 0), W("RC", 1, "Q1", 0), W("Q1", 2, "G1", 0), W("V1", 1, "G1", 0)] };
const rules = { clearance: 0.2, trackMin: 0.25, drillMin: 0.3, edgeClearance: 0.5 };
const errors = (b: Board) => drc(b).filter((i) => i.level === "error");

describe("Routage automatique", () => {
  it("carte issue d'un schéma : toutes les connexions routées, DRC sans erreur", () => {
    const b = boardFromSchematic(G);
    const r = autoroute(b, { grid: 0.127 });
    expect(r.failed).toEqual([]);
    expect(connectivity(r.board).complete).toBe(true);
    expect(errors(r.board)).toEqual([]);
    expect(r.routed.length).toBe(connectivity(b).unrouted.length);
  });
  it("deux DIP-8 aux connexions croisées : routage double face avec vias, DRC sans erreur", () => {
    const b: Board = { width: 40, height: 30, rules, tracks: [], vias: [], components: [
      { ref: "U1", footprint: "DIP-8", x: 6, y: 8, rot: 0 }, { ref: "U2", footprint: "DIP-8", x: 26, y: 8, rot: 0 }],
      nets: [{ name: "A", pads: ["U1.5", "U2.4"] }, { name: "B", pads: ["U1.6", "U2.3"] }, { name: "C", pads: ["U1.7", "U2.2"] }, { name: "D", pads: ["U1.8", "U2.1"] }, { name: "E", pads: ["U1.1", "U2.8"] }] };
    const r = autoroute(b, { grid: 0.127 });
    expect(r.failed).toEqual([]);
    expect(connectivity(r.board).complete).toBe(true);
    expect(errors(r.board)).toEqual([]);
    expect(r.board.tracks.every((t) => t.width >= rules.trackMin)).toBe(true);
  });
  it("connexion impossible (pastille encerclée par une autre équipotentielle sur les deux faces) : signalée, carte sans erreur", () => {
    const ring = (layer: "F.Cu" | "B.Cu") => ({ net: "X", layer, width: 0.5, points: [[3, 3], [9, 3], [9, 9], [3, 9], [3, 3]] as [number, number][] });
    const b: Board = { width: 30, height: 20, rules, vias: [], tracks: [ring("F.Cu"), ring("B.Cu")], components: [
      { ref: "J1", footprint: "PinHeader-1x2", x: 6, y: 5, rot: 0 }, { ref: "J2", footprint: "PinHeader-1x2", x: 20, y: 5, rot: 0 }],
      nets: [{ name: "S", pads: ["J1.1", "J2.1"] }, { name: "X", pads: [] }] };
    const r = autoroute(b, { grid: 0.127 });
    expect(r.failed).toHaveLength(1); expect(r.failed[0].net).toBe("S");
    expect(errors(r.board)).toEqual([]);
  });
});

import { zoneFill, footprint, padPos, segSeg } from "@/lib/pcb/board";
import { gerber } from "@/lib/pcb/fab";

describe("Plan de masse", () => {
  const routedBoard = () => {
    const b = boardFromSchematic(G);
    return { ...autoroute(b, { grid: 0.127 }).board, zones: [{ net: "GND", layer: "B.Cu" as const }] };
  };
  it("isolement respecté partout (contrôle indépendant de chaque rectangle) et distance au bord", () => {
    const b = routedBoard(), f = zoneFill(b, b.zones![0]);
    expect(f.rects.length).toBeGreaterThan(0); expect(f.area).toBeGreaterThan(0);
    const others: { a: [number, number]; c: [number, number]; r: number }[] = [];
    for (const c of b.components) for (const p of footprint(c.footprint).pads) {
      const net = b.nets.find((n) => n.pads.includes(`${c.ref}.${p.num}`))?.name;
      if (net === "GND" || p.smd) continue;
      // forme exacte : cercle ; ovale = capsule ; rectangle = capsule de rayon min/√2 qui contient ses quatre coins
      const [x, y] = padPos(c, p), long = Math.max(p.w, p.h), short = Math.min(p.w, p.h), half = (long - short) / 2;
      const horiz = (p.w >= p.h) !== (c.rot % 180 !== 0);
      const a: [number, number] = horiz ? [x - half, y] : [x, y - half], e: [number, number] = horiz ? [x + half, y] : [x, y + half];
      others.push({ a, c: e, r: p.shape === "rect" ? short / Math.SQRT2 : short / 2 });
    }
    for (const t of b.tracks) if (t.net !== "GND" && t.layer === "B.Cu") for (let i = 0; i < t.points.length - 1; i++) others.push({ a: t.points[i], c: t.points[i + 1], r: t.width / 2 });
    for (const v of b.vias) if (v.net !== "GND") others.push({ a: [v.x, v.y], c: [v.x, v.y], r: v.diameter / 2 });
    for (const [x0, y0, x1, y1] of f.rects) {
      for (const o of others) {
        // distance minimale rectangle–capsule : bords du rectangle contre le segment de la capsule
        const edges: [[number, number], [number, number]][] = [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]];
        const inside = o.a[0] >= x0 && o.a[0] <= x1 && o.a[1] >= y0 && o.a[1] <= y1;
        const d = inside ? -1 : Math.min(...edges.map(([p, q]) => segSeg(p, q, o.a, o.c))) - o.r;
        expect(d, `rectangle ${x0},${y0} — obstacle ${o.a}`).toBeGreaterThanOrEqual(b.rules.clearance - 1e-9);
      }
      expect(Math.min(x0, y0, b.width - x1, b.height - y1)).toBeGreaterThanOrEqual(b.rules.edgeClearance - 1e-9);
    }
  });
  it("connectivité : les pastilles GND touchées par le plan sont reliées ; Gerber avec régions", () => {
    const b0 = boardFromSchematic(G);
    const withZone = { ...b0, zones: [{ net: "GND", layer: "B.Cu" as const }] };
    expect(connectivity(b0).unrouted.some((u) => u.net === "GND")).toBe(true);
    expect(connectivity(withZone).unrouted.some((u) => u.net === "GND")).toBe(false);
    const g = gerber(withZone, "B.Cu");
    expect((g.match(/G36\*/g) ?? []).length).toBe(zoneFill(withZone, withZone.zones[0]).rects.length);
    expect(gerber(withZone, "F.Cu")).not.toMatch(/G36/);
  });
  it("îlot isolé (aucun cuivre de l'équipotentielle) supprimé", () => {
    const wall = (y: number) => ({ net: "X", layer: "B.Cu" as const, width: 0.5, points: [[0, y], [30, y]] as [number, number][] });
    const b: Board = { width: 30, height: 20, rules, vias: [], tracks: [wall(10)], components: [{ ref: "J1", footprint: "PinHeader-1x2", x: 5, y: 3, rot: 0 }],
      nets: [{ name: "GND", pads: ["J1.1"] }, { name: "X", pads: [] }], zones: [{ net: "GND", layer: "B.Cu" }] };
    const f = zoneFill(b, b.zones![0]);
    expect(f.removedIslands).toBe(1);
    expect(Math.max(...f.rects.map((r) => r[3]))).toBeLessThan(10);
  });
});
