/**
 * Opérations d'édition des schémas (fonctions pures, testées) : historique annuler / rétablir, sélection multiple et
 * par rectangle, copier / coller / dupliquer, suppression, déplacement, rotation, alignement et répartition,
 * points de passage des fils, cadrage de la vue, graduations des règles.
 */
import { blockHeight, BLOCK_W, nextLabel, pinPoint, type Block, type Diagram } from "./diagram";

// ── Historique ─────────────────────────────────────────────────────────────────────────────────────────────
export type History<T> = { past: T[]; present: T; future: T[] };
export const HISTORY_LIMIT = 200;
export const historyInit = <T>(present: T): History<T> => ({ past: [], present, future: [] });
/** Nouvel état : l'ancien passe dans le passé (borné), le futur est effacé. Identique = rien ne change. */
export function historyPush<T>(h: History<T>, next: T): History<T> {
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] };
}
export function historyUndo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}
export function historyRedo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}

// ── Sélection ──────────────────────────────────────────────────────────────────────────────────────────────
export type Rect = { x: number; y: number; w: number; h: number };
export function normRect(x0: number, y0: number, x1: number, y1: number): Rect {
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
}
/** Blocs dont le centre est dans le rectangle (sélection au lasso rectangulaire). */
export function blocksInRect(d: Diagram, r: Rect): string[] {
  return d.blocks.filter((b) => b.x >= r.x && b.x <= r.x + r.w && b.y >= r.y && b.y <= r.y + r.h).map((b) => b.id);
}

// ── Presse-papiers ─────────────────────────────────────────────────────────────────────────────────────────
export type Clip = { blocks: Block[]; wires: Diagram["wires"] };
/** Copie : blocs sélectionnés et liaisons internes à la sélection (les liaisons vers l'extérieur ne sont pas copiées). */
export function copySelection(d: Diagram, ids: string[]): Clip {
  const set = new Set(ids);
  return { blocks: d.blocks.filter((b) => set.has(b.id)), wires: d.wires.filter((w) => set.has(w.a.block) && set.has(w.b.block)) };
}
/** Collage décalé : nouveaux identifiants, nouveaux repères (QF1 → QF2…), liaisons internes reconstituées. */
export function paste(d: Diagram, clip: Clip, dx = 40, dy = 40, uid: () => string = () => Math.random().toString(36).slice(2, 10)): { diagram: Diagram; ids: string[] } {
  const map = new Map<string, string>();
  let out: Diagram = d;
  const ids: string[] = [];
  for (const b of clip.blocks) {
    const id = uid(); map.set(b.id, id); ids.push(id);
    const nb: Block = { ...b, id, label: nextLabel(out, b.symbol), x: b.x + dx, y: b.y + dy, params: { ...b.params } };
    out = { ...out, blocks: [...out.blocks, nb] };
  }
  const wires = clip.wires.map((w) => ({ ...w, a: { ...w.a, block: map.get(w.a.block)! }, b: { ...w.b, block: map.get(w.b.block)! }, via: w.via?.map((v) => ({ x: v.x + dx, y: v.y + dy })) }));
  return { diagram: { ...out, wires: [...out.wires, ...wires] }, ids };
}
/** Suppression des blocs et de toutes leurs liaisons. */
export function deleteBlocks(d: Diagram, ids: string[]): Diagram {
  const set = new Set(ids);
  return { ...d, blocks: d.blocks.filter((b) => !set.has(b.id)), wires: d.wires.filter((w) => !set.has(w.a.block) && !set.has(w.b.block)) };
}

// ── Transformations ────────────────────────────────────────────────────────────────────────────────────────
/** Déplacement des blocs (et des points de passage des liaisons internes). */
export function moveBlocks(d: Diagram, ids: string[], dx: number, dy: number): Diagram {
  if (!dx && !dy) return d;
  const set = new Set(ids);
  return { ...d, blocks: d.blocks.map((b) => (set.has(b.id) ? { ...b, x: b.x + dx, y: b.y + dy } : b)),
    wires: d.wires.map((w) => (w.via && set.has(w.a.block) && set.has(w.b.block) ? { ...w, via: w.via.map((v) => ({ x: v.x + dx, y: v.y + dy })) } : w)) };
}
type Rot = Block["rot"];
/** Rotation de chaque bloc sur lui-même (90, 180 ou 270°). */
export function rotateBlocks(d: Diagram, ids: string[], by: 90 | 180 | 270): Diagram {
  const set = new Set(ids);
  return { ...d, blocks: d.blocks.map((b) => (set.has(b.id) ? { ...b, rot: (((b.rot + by) % 360) as Rot) } : b)) };
}
export type Align = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "hdist" | "vdist";
/** Alignement (bords ou centres de l'emprise) et répartition régulière des centres (3 blocs au moins). */
export function align(d: Diagram, ids: string[], mode: Align): Diagram {
  const sel = d.blocks.filter((b) => ids.includes(b.id));
  if (sel.length < 2 || ((mode === "hdist" || mode === "vdist") && sel.length < 3)) return d;
  const half = (b: Block) => (b.rot % 180 ? [blockHeight(b) / 2, BLOCK_W / 2] : [BLOCK_W / 2, blockHeight(b) / 2]);
  const left = Math.min(...sel.map((b) => b.x - half(b)[0])), right = Math.max(...sel.map((b) => b.x + half(b)[0]));
  const top = Math.min(...sel.map((b) => b.y - half(b)[1])), bottom = Math.max(...sel.map((b) => b.y + half(b)[1]));
  const pos = new Map<string, { x: number; y: number }>();
  if (mode === "hdist" || mode === "vdist") {
    const k = mode === "hdist" ? "x" : "y";
    const sorted = [...sel].sort((a, b) => a[k] - b[k]), a0 = sorted[0][k], a1 = sorted[sorted.length - 1][k];
    sorted.forEach((b, i) => pos.set(b.id, { ...b, [k]: Math.round(a0 + ((a1 - a0) * i) / (sorted.length - 1)) }));
  } else {
    for (const b of sel) {
      const [hw, hh] = half(b);
      const x = mode === "left" ? left + hw : mode === "right" ? right - hw : mode === "hcenter" ? (left + right) / 2 : b.x;
      const y = mode === "top" ? top + hh : mode === "bottom" ? bottom - hh : mode === "vcenter" ? (top + bottom) / 2 : b.y;
      pos.set(b.id, { x: Math.round(x), y: Math.round(y) });
    }
  }
  return { ...d, blocks: d.blocks.map((b) => (pos.has(b.id) ? { ...b, ...pos.get(b.id)! } : b)) };
}
export const snap = (v: number, step: number) => (step > 1 ? Math.round(v / step) * step : Math.round(v));

// ── Points de passage des fils ─────────────────────────────────────────────────────────────────────────────
/** Ajoute un point de passage à l'endroit cliqué, inséré dans le segment le plus proche du tracé actuel. */
export function addWaypoint(d: Diagram, wire: number, x: number, y: number): Diagram {
  const w = d.wires[wire]; if (!w) return d;
  const a = d.blocks.find((b) => b.id === w.a.block), b = d.blocks.find((bb) => bb.id === w.b.block); if (!a || !b) return d;
  const pts = [pinPoint(a, w.a.pin), ...(w.via ?? []).map((v) => [v.x, v.y] as [number, number]), pinPoint(b, w.b.pin)];
  let best = 0, bestD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) { const dd = segDist(x, y, pts[i], pts[i + 1]); if (dd < bestD) { bestD = dd; best = i; } }
  const via = [...(w.via ?? [])]; via.splice(best, 0, { x: Math.round(x), y: Math.round(y) });
  return { ...d, wires: d.wires.map((ww, i) => (i === wire ? { ...ww, via } : ww)) };
}
export function moveWaypoint(d: Diagram, wire: number, k: number, x: number, y: number): Diagram {
  return { ...d, wires: d.wires.map((w, i) => (i === wire && w.via?.[k] ? { ...w, via: w.via.map((v, j) => (j === k ? { x: Math.round(x), y: Math.round(y) } : v)) } : w)) };
}
export function removeWaypoint(d: Diagram, wire: number, k: number): Diagram {
  return { ...d, wires: d.wires.map((w, i) => (i === wire && w.via ? { ...w, via: w.via.filter((_, j) => j !== k) } : w)) };
}
function segDist(px: number, py: number, [x1, y1]: [number, number], [x2, y2]: [number, number]) {
  const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// ── Vue ────────────────────────────────────────────────────────────────────────────────────────────────────
export type View = { x: number; y: number; w: number; h: number };
/** Zoom centré sur un point (molette, pincement) ; f < 1 rapproche. Bornes : 1/20 à 20 × la vue par défaut. */
export function zoomAt(v: View, f: number, cx: number, cy: number): View {
  const w = Math.min(16000, Math.max(40, v.w * f)), k = w / v.w, h = v.h * k;
  return { x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, w, h };
}
/** Vue englobant tout le schéma (marge 10 %), proportions de l'écran conservées. */
export function fitView(d: Diagram, aspect: number): View {
  const pts: [number, number][] = [...d.blocks.flatMap((b) => [[b.x - BLOCK_W, b.y - blockHeight(b)], [b.x + BLOCK_W, b.y + blockHeight(b)]] as [number, number][]), ...d.notes.map((n) => [n.x, n.y] as [number, number])];
  if (!pts.length) return { x: -400, y: -400 / aspect, w: 800, h: 800 / aspect };
  const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0])), minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
  let w = (maxX - minX) * 1.1, h = (maxY - minY) * 1.1;
  if (w / h > aspect) h = w / aspect; else w = h * aspect;
  return { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2, w, h };
}
/** Graduations d'une règle : pas « rond » (1, 2, 5 × 10ⁿ) donnant environ `target` graduations sur la longueur. */
export function rulerTicks(start: number, length: number, target = 10): { step: number; ticks: number[] } {
  const raw = length / target, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  const ticks: number[] = [];
  for (let v = Math.ceil(start / step) * step; v <= start + length; v += step) ticks.push(Math.round(v * 1e6) / 1e6 + 0);
  return { step, ticks };
}
