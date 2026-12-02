import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { boardFromSchematic, connectivity, drc, footprint, padOf, ratsnest, zoneFill, type Board } from "@/lib/pcb/board";
import { bomCsv, excellon, gerber, kicadPcb, type GerberLayer } from "@/lib/pcb/fab";
import { autoroute } from "@/lib/pcb/autoroute";
import type { Graph, Part } from "@/lib/spice/netlist";

const PY = process.env.XX_PYTHON ? path.resolve(process.env.XX_PYTHON) : path.resolve(".venv/bin/python");
const hasPy = existsSync(PY) && (() => { try { execFileSync(PY, ["-c", "import gerbonara, kiutils"]); return true; } catch { return false; } })();
const P = (id: string, type: Part["type"], value = ""): Part => ({ id, type, x: 0, y: 0, rot: 0, value });
const W = (a: string, ap: number, b: string, bp: number) => ({ a: { part: a, pin: ap }, b: { part: b, pin: bp } });
// Transistor NPN en commutation : alimentation (connecteur), RB, RC, Q1.
const G: Graph = { parts: [P("V1", "V", "DC 5"), P("RB", "R", "10k"), P("RC", "R", "1k"), P("Q1", "Q"), P("G1", "GND")],
  wires: [W("V1", 0, "RB", 0), W("RB", 1, "Q1", 1), W("V1", 0, "RC", 0), W("RC", 1, "Q1", 0), W("Q1", 2, "G1", 0), W("V1", 1, "G1", 0)] };

/** Routage simple : une piste en équerre par connexion du chevelu (couche alternée pour éviter les croisements). */
function autoRoute(b: Board): Board {
  let out: Board = { ...b, tracks: [] };
  for (let pass = 0; pass < 20; pass++) {
    const r = ratsnest(out); if (!r.length) break;
    const x = r[0], layer = out.tracks.length % 2 ? "B.Cu" : "F.Cu";
    out = { ...out, tracks: [...out.tracks, { net: x.net, layer, width: 0.4, points: [x.a, [x.c[0], x.a[1]], x.c] }] };
  }
  return out;
}

describe("Circuit imprimé : empreintes, netlist, chevelu, DRC", () => {
  it("empreintes : pas normalisés (DIP rangées 7,62 mm, pas 2,54 mm ; TO-92 1,27 mm) ; pastilles TO-92 isolées entre elles", () => {
    const dip = footprint("DIP-8");
    expect(dip.pads).toHaveLength(8); expect(dip.pads[4].x).toBeCloseTo(7.62); expect(dip.pads[1].y).toBeCloseTo(2.54);
    expect(footprint("TO-92").pads[1].x).toBeCloseTo(1.27);
    const b: Board = { width: 20, height: 20, components: [{ ref: "Q1", footprint: "TO-92", x: 5, y: 10, rot: 0 }], nets: [{ name: "a", pads: ["Q1.1"] }, { name: "b", pads: ["Q1.2"] }], tracks: [], vias: [], rules: { clearance: 0.2, trackMin: 0.25, drillMin: 0.3, edgeClearance: 0.5 } };
    expect(drc(b).filter((i) => i.level === "error")).toEqual([]);
  });
  it("netlist issue du schéma, chevelu, puis carte routée : connectivité complète, DRC sans erreur", () => {
    const b = boardFromSchematic(G);
    expect(b.components.map((c) => c.ref).sort()).toEqual(["Q1", "RB", "RC", "V1"]);
    expect(b.nets.find((n) => n.name === "GND")!.pads.sort()).toEqual(["Q1.3", "V1.2"]);
    expect(ratsnest(b).length).toBe(b.nets.reduce((s, n) => s + n.pads.length - 1, 0));
    const routed = autoRoute(b);
    expect(connectivity(routed).complete).toBe(true);
    const issues = drc(routed);
    expect(issues.filter((i) => /non routée/.test(i.text))).toEqual([]);
  });
  it("DRC : court-circuit entre équipotentielles, isolement, piste trop fine, bord de carte", () => {
    const b = boardFromSchematic(G);
    const a = padOf(b, "RB.1")!.xy, c = padOf(b, "RC.2")!.xy;
    const bad: Board = { ...b, tracks: [{ net: b.nets[0].name, layer: "F.Cu", width: 0.1, points: [a, c] }, { net: "x", layer: "F.Cu", width: 0.4, points: [[0.1, 1], [0.1, 5]] }] };
    const t = drc(bad).map((i) => i.text).join("\n");
    expect(t).toMatch(/< largeur minimale/); expect(t).toMatch(/Court-circuit|Isolement/); expect(t).toMatch(/bord de la carte/);
  });
});

describe.skipIf(!hasPy)("Circuit imprimé : fichiers de fabrication relus par des outils libres indépendants (gerbonara, kiutils)", () => {
  it("Gerber (6 couches), Excellon, KiCad .kicad_pcb, nomenclature", () => {
    const b = autoRoute(boardFromSchematic(G));
    b.vias = [{ net: b.nets[0].name, x: 40, y: 20, diameter: 0.8, drill: 0.4 }];
    const dir = mkdtempSync(path.join(tmpdir(), "xx-pcb-"));
    try {
      const layers: [GerberLayer, string][] = [["F.Cu", "gtl"], ["B.Cu", "gbl"], ["F.Mask", "gts"], ["B.Mask", "gbs"], ["F.SilkS", "gto"], ["Edge.Cuts", "gm1"]];
      for (const [l, ext] of layers) writeFileSync(path.join(dir, `carte.${ext}`), gerber(b, l));
      writeFileSync(path.join(dir, "carte.drl"), excellon(b));
      writeFileSync(path.join(dir, "carte.kicad_pcb"), kicadPcb(b));
      const r = JSON.parse(execFileSync(PY, ["scripts/validation/pcb_check.py", dir]).toString());
      const pads = b.components.reduce((s, c) => s + footprint(c.footprint).pads.length, 0);
      expect(r["carte.gtl"].flashes).toBe(pads + 1);                         // pastilles traversantes + via
      expect(r["carte.gtl"].lines + r["carte.gbl"].lines).toBe(b.tracks.reduce((s, t) => s + t.points.length - 1, 0));
      expect(r["carte.gm1"].bbox[2] - r["carte.gm1"].bbox[0]).toBeCloseTo(b.width + 0.1, 3);   // contour + épaisseur du trait (0,1 mm)
      expect(r["carte.drl"].holes).toBe(pads + 1);
      expect(r["carte.kicad_pcb"]).toMatchObject({ footprints: 4, vias: 1, nets: b.nets.length + 1 });
      expect(r["carte.kicad_pcb"].segments).toBe(b.tracks.reduce((s, t) => s + t.points.length - 1, 0));
      expect(bomCsv(b)).toMatch(/RC;1k;Axial-P10.16;1/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 120_000);
  it("routage automatique et plan de masse : régions Gerber relues (nombre et surface), zone KiCad", () => {
    const routed = autoroute(boardFromSchematic(G), { grid: 0.127 }).board;
    const b = { ...routed, zones: [{ net: "GND", layer: "B.Cu" as const }] };
    const f = zoneFill(b, b.zones[0]);
    const dir = mkdtempSync(path.join(tmpdir(), "xx-pcb-z-"));
    try {
      writeFileSync(path.join(dir, "carte.gbl"), gerber(b, "B.Cu")); writeFileSync(path.join(dir, "carte.kicad_pcb"), kicadPcb(b));
      const r = JSON.parse(execFileSync(PY, ["scripts/validation/pcb_check.py", dir]).toString());
      expect(r["carte.gbl"].regions).toBe(f.rects.length);
      expect(r["carte.gbl"].region_area).toBeCloseTo(f.area, 1);
      expect(r["carte.kicad_pcb"].zones).toEqual([["GND", ["B.Cu"]]]);
      expect(r["carte.kicad_pcb"].segments).toBe(b.tracks.reduce((s, t) => s + t.points.length - 1, 0));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 120_000);
});
