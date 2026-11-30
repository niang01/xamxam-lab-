import { describe, expect, it } from "vitest";
import { addWaypoint, align, blocksInRect, copySelection, deleteBlocks, fitView, historyInit, historyPush, historyRedo, historyUndo, moveBlocks, moveWaypoint, normRect, paste, removeWaypoint, rotateBlocks, rulerTicks, snap, zoomAt } from "@/lib/editor-ops";
import { diagramSchema, diagramSvg, pinPoint, wirePoints, type Block, type Diagram } from "@/lib/diagram";
import { diagramDxf } from "@/lib/diagram-print";

const blk = (id: string, label: string, x: number, y: number, symbol = "QF"): Block => ({ id, name: "Disjoncteur", symbol, label, pins: ["1", "2"], x, y, rot: 0, params: {} });
const D: Diagram = { discipline: "general", blocks: [blk("a", "QF1", 0, 0), blk("b", "QF2", 200, 40), blk("c", "QF3", 500, 100)], wires: [{ a: { block: "a", pin: 1 }, b: { block: "b", pin: 0 } }, { a: { block: "b", pin: 1 }, b: { block: "c", pin: 0 } }], notes: [] };
let n = 0; const uid = () => `n${++n}`;

describe("Éditeur : historique", () => {
  it("annuler / rétablir, futur effacé par une nouvelle action", () => {
    let h = historyInit(1); h = historyPush(h, 2); h = historyPush(h, 3);
    h = historyUndo(h); expect(h.present).toBe(2); h = historyUndo(h); expect(h.present).toBe(1); expect(historyUndo(h)).toBe(h);
    h = historyRedo(h); expect(h.present).toBe(2);
    h = historyPush(h, 9); expect(h.future).toEqual([]); expect(historyRedo(h)).toBe(h);
  });
});

describe("Éditeur : sélection, presse-papiers, transformations", () => {
  it("sélection rectangulaire", () => { expect(blocksInRect(D, normRect(250, 200, -50, -50))).toEqual(["a", "b"]); });
  it("copier / coller : nouveaux repères, liaisons internes seulement, décalage", () => {
    const clip = copySelection(D, ["a", "b"]);
    expect(clip.wires).toHaveLength(1);
    const { diagram, ids } = paste(D, clip, 40, 40, uid);
    expect(diagram.blocks.slice(3).map((b) => [b.label, b.x, b.y])).toEqual([["QF4", 40, 40], ["QF5", 240, 80]]);
    expect(diagram.wires[2]).toMatchObject({ a: { block: ids[0], pin: 1 }, b: { block: ids[1], pin: 0 } });
    expect(diagramSchema.safeParse(diagram).success).toBe(true);
  });
  it("suppression avec liaisons ; déplacement ; rotation", () => {
    expect(deleteBlocks(D, ["b"]).wires).toEqual([]);
    expect(moveBlocks(D, ["a"], 10, -20).blocks[0]).toMatchObject({ x: 10, y: -20 });
    expect(rotateBlocks(rotateBlocks(D, ["a"], 270), ["a"], 180).blocks[0].rot).toBe(90);
  });
  it("alignement et répartition", () => {
    const l = align(D, ["a", "b", "c"], "left").blocks; expect(new Set(l.map((b) => b.x)).size).toBe(1);
    const t = align(D, ["a", "b"], "vcenter").blocks; expect(t[0].y).toBe(t[1].y);
    const dist = align({ ...D, blocks: [blk("a", "A1", 0, 0), blk("b", "A2", 50, 0), blk("c", "A3", 300, 0)] }, ["a", "b", "c"], "hdist").blocks;
    expect(dist.map((b) => b.x)).toEqual([0, 150, 300]);
    expect(align(D, ["a"], "left")).toBe(D);
    expect(snap(23, 10)).toBe(20); expect(snap(23.4, 1)).toBe(23);
  });
});

describe("Éditeur : fils à angles éditables", () => {
  it("point de passage ajouté, déplacé, supprimé ; repris dans SVG et DXF", () => {
    let d = addWaypoint(D, 0, 100, 150);
    expect(d.wires[0].via).toEqual([{ x: 100, y: 150 }]);
    const pts = wirePoints(d.blocks[0], 1, d.blocks[1], 0, d.wires[0].via);
    expect(pts).toEqual([pinPoint(d.blocks[0], 1), [100, 150], pinPoint(d.blocks[1], 0)]);
    d = addWaypoint(d, 0, 180, 60); expect(d.wires[0].via).toHaveLength(2);
    d = moveWaypoint(d, 0, 0, 110, 160); expect(d.wires[0].via![0]).toEqual({ x: 110, y: 160 });
    expect(diagramSvg(d)).toContain("110,160");
    expect(diagramDxf(d, "t")).toContain("LIAISONS");
    d = removeWaypoint(d, 0, 0); expect(d.wires[0].via).toHaveLength(1);
    expect(moveBlocks(d, ["a", "b"], 5, 5).wires[0].via![0].x).toBe(d.wires[0].via![0].x + 5);
  });
});

describe("Éditeur : vue et règles", () => {
  it("zoom centré, cadrage, graduations", () => {
    const v = zoomAt({ x: 0, y: 0, w: 800, h: 600 }, 0.5, 400, 300); expect(v).toEqual({ x: 200, y: 150, w: 400, h: 300 });
    const f = fitView(D, 2); expect(f.w / f.h).toBeCloseTo(2); expect(f.x).toBeLessThan(0);
    const r = rulerTicks(-37, 800); expect(r.step).toBe(100); expect(r.ticks[0]).toBe(0);
    expect(rulerTicks(0, 3).step).toBe(0.2);
  });
});
