/**
 * Conception de circuits imprimés (fonctions pures, testées) : empreintes paramétriques, carte, netlist issue du
 * schéma électronique, chevelu (connexions restant à router), connectivité réelle par le cuivre, contrôle des règles
 * de conception (DRC). Unités : millimètres. Couches : F.Cu (dessus), B.Cu (dessous), Edge.Cuts (contour).
 * Dimensions d'empreintes : pas et entraxes normalisés des boîtiers (JEDEC : 2,54 mm, rangées DIP à 7,62 mm,
 * SOIC 1,27 mm) ; tailles de pastilles et de perçages = valeurs de conception par défaut, modifiables.
 */
import { nets as schematicNets, PART_INFO, type Graph } from "@/lib/spice/netlist";

export type Layer = "F.Cu" | "B.Cu";
export interface Pad { num: string; x: number; y: number; shape: "circle" | "rect" | "oval"; w: number; h: number; drill: number | null; smd?: boolean }
export interface Footprint { name: string; pads: Pad[]; body: [number, number, number, number]; description: string }
export interface Placed { ref: string; footprint: string; x: number; y: number; rot: 0 | 90 | 180 | 270; value?: string }
export interface Track { net: string; layer: Layer; width: number; points: [number, number][] }
export interface Via { net: string; x: number; y: number; diameter: number; drill: number }
export interface NetDef { name: string; pads: string[] }   // "R1.1"
export interface Rules { clearance: number; trackMin: number; drillMin: number; edgeClearance: number }
/** Plan de masse (zone de cuivre) : remplit la face entière, isolée des autres équipotentielles, reliée en plein à la sienne. */
export interface Zone { net: string; layer: Layer; clearance?: number; cell?: number }
export interface Board { width: number; height: number; components: Placed[]; nets: NetDef[]; tracks: Track[]; vias: Via[]; rules: Rules; zones?: Zone[] }
export const DEFAULT_RULES: Rules = { clearance: 0.2, trackMin: 0.25, drillMin: 0.3, edgeClearance: 0.5 };

const THT = (num: string, x: number, y: number, first = false, d = 0.9, s = 1.7): Pad => ({ num, x, y, shape: first ? "rect" : "circle", w: s, h: s, drill: d });
/** Bibliothèque d'empreintes paramétriques. */
export function footprint(name: string): Footprint {
  let m = /^DIP-(\d+)$/.exec(name);
  if (m) { const n = Number(m[1]), half = n / 2; const pads: Pad[] = []; for (let i = 0; i < half; i++) pads.push(THT(String(i + 1), 0, i * 2.54, i === 0)); for (let i = 0; i < half; i++) pads.push(THT(String(half + i + 1), 7.62, (half - 1 - i) * 2.54)); return { name, pads, body: [0.8, -1.3, 6.82, (half - 1) * 2.54 + 1.3], description: `Boîtier DIP ${n} broches, pas 2,54 mm, rangées à 7,62 mm` }; }
  m = /^PinHeader-1x(\d+)$/.exec(name);
  if (m) { const n = Number(m[1]); return { name, pads: Array.from({ length: n }, (_, i) => THT(String(i + 1), 0, i * 2.54, i === 0)), body: [-1.27, -1.27, 1.27, (n - 1) * 2.54 + 1.27], description: `Barrette ${n} broches, pas 2,54 mm` }; }
  m = /^Axial-P([\d.]+)$/.exec(name);
  if (m) { const p = Number(m[1]); return { name, pads: [THT("1", 0, 0, true), THT("2", p, 0)], body: [p / 2 - 3, -1.2, p / 2 + 3, 1.2], description: `Composant axial, entraxe ${p} mm` }; }
  m = /^Radial-P([\d.]+)$/.exec(name);
  if (m) { const p = Number(m[1]); return { name, pads: [THT("1", 0, 0, true), THT("2", p, 0)], body: [p / 2 - 2.5, -2.5, p / 2 + 2.5, 2.5], description: `Condensateur radial, entraxe ${p} mm` }; }
  if (name === "TO-92") { const o = (num: string, x: number): Pad => ({ num, x, y: 0, shape: num === "1" ? "rect" : "oval", w: 1.05, h: 1.5, drill: 0.75 }); return { name, pads: [o("1", 0), o("2", 1.27), o("3", 2.54)], body: [-1, -2.6, 3.54, 1.6], description: "TO-92 en ligne, pas 1,27 mm (pastilles ovales 1,05 × 1,5 mm)" }; }
  if (name === "TO-220") return { name, pads: [THT("1", 0, 0, true, 1.1, 2), THT("2", 2.54, 0, false, 1.1, 2), THT("3", 5.08, 0, false, 1.1, 2)], body: [-2.5, -3.5, 7.58, 1.5], description: "TO-220 vertical, pas 2,54 mm" };
  m = /^SOIC-(\d+)$/.exec(name);
  if (m) { const n = Number(m[1]), half = n / 2; const pads: Pad[] = []; for (let i = 0; i < half; i++) pads.push({ num: String(i + 1), x: 0, y: i * 1.27, shape: "rect", w: 1.55, h: 0.6, drill: null, smd: true }); for (let i = 0; i < half; i++) pads.push({ num: String(half + i + 1), x: 5.4, y: (half - 1 - i) * 1.27, shape: "rect", w: 1.55, h: 0.6, drill: null, smd: true }); return { name, pads, body: [0.9, -0.8, 4.5, (half - 1) * 1.27 + 0.8], description: `SOIC ${n} broches, pas 1,27 mm` }; }
  throw new Error(`Empreinte inconnue : ${name}`);
}
export const FOOTPRINTS = ["DIP-8", "DIP-14", "DIP-16", "PinHeader-1x2", "PinHeader-1x3", "PinHeader-1x4", "Axial-P10.16", "Axial-P7.62", "Radial-P2.54", "Radial-P5.08", "TO-92", "TO-220", "SOIC-8"];

/** Position absolue d'une pastille (rotation autour de l'origine de l'empreinte). */
export function padPos(c: Placed, p: Pad): [number, number] {
  const r = (c.rot * Math.PI) / 180;
  return [Math.round((c.x + p.x * Math.cos(r) - p.y * Math.sin(r)) * 1e4) / 1e4, Math.round((c.y + p.x * Math.sin(r) + p.y * Math.cos(r)) * 1e4) / 1e4];
}
export function padOf(b: Board, ref: string): { c: Placed; p: Pad; xy: [number, number] } | null {
  const [r, n] = ref.split("."); const c = b.components.find((x) => x.ref === r); if (!c) return null;
  const p = footprint(c.footprint).pads.find((x) => x.num === n); return p ? { c, p, xy: padPos(c, p) } : null;
}

/** Empreinte proposée pour chaque type de composant du schéma (modifiable). Ampli-op idéal → DIP-8 (2 = −, 3 = +, 6 = sortie). */
const DEFAULT_FP: Partial<Record<string, string>> = { R: "Axial-P10.16", C: "Radial-P2.54", L: "Axial-P10.16", D: "Axial-P7.62", Z: "Axial-P7.62", Q: "TO-92", QP: "TO-92", M: "TO-220", MP: "TO-220", OA: "DIP-8", V: "PinHeader-1x2", I: "PinHeader-1x2", AM: "PinHeader-1x2" };
const PIN_MAP: Partial<Record<string, string[]>> = { Q: ["1", "2", "3"], QP: ["1", "2", "3"], M: ["2", "1", "3"], MP: ["2", "1", "3"], OA: ["3", "2", "6"] };   // TO-92 : C B E (ordre courant, à vérifier sur la fiche) ; TO-220 MOSFET : G D S
/** Carte initiale à partir du schéma électronique : composants placés en grille, équipotentielles reportées. */
export function boardFromSchematic(g: Graph): Board {
  const nm = schematicNets(g), comps: Placed[] = [], netPads = new Map<string, string[]>();
  let i = 0;
  for (const p of g.parts) {
    const fp = DEFAULT_FP[p.type]; if (!fp) continue;
    comps.push({ ref: p.id, footprint: fp, x: 8 + (i % 4) * 18, y: 8 + Math.floor(i / 4) * 16, rot: 0, value: p.value }); i++;
    const map = PIN_MAP[p.type];
    for (let k = 0; k < PART_INFO[p.type].pins; k++) {
      const net = nm.get(`${p.id}:${k}`) ?? `n_${p.id}_${k}`, pad = map ? map[k] : String(k + 1);
      netPads.set(net, [...(netPads.get(net) ?? []), `${p.id}.${pad}`]);
    }
  }
  const nets = [...netPads.entries()].filter(([, pads]) => pads.length >= 2).map(([name, pads]) => ({ name: name === "0" ? "GND" : name, pads }));
  return { width: 80, height: 8 + Math.ceil(Math.max(1, i) / 4) * 16 + 6, components: comps, nets, tracks: [], vias: [], rules: { ...DEFAULT_RULES } };
}

// ── Géométrie ───────────────────────────────────────────────────────────────────────────────────────────────
type P2 = [number, number];
const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
export function pointSeg(p: P2, a: P2, b: P2) { const ab = sub(b, a), l = dot(ab, ab); const t = l ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l)) : 0; return Math.hypot(p[0] - (a[0] + t * ab[0]), p[1] - (a[1] + t * ab[1])); }
export function segSeg(a: P2, b: P2, c: P2, d: P2) {
  const cross = (o: P2, p: P2, q: P2) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}
/** Pastille vue comme une capsule (segment + rayon) : exacte pour les formes rondes et ovales, approchée pour les rectangles. */
function padCapsule(c: Placed, p: Pad): { a: P2; b: P2; r: number } {
  const r = Math.min(p.w, p.h) / 2, half = (Math.max(p.w, p.h) - Math.min(p.w, p.h)) / 2;
  const ax = p.w >= p.h ? [half, 0] : [0, half], rot = (c.rot * Math.PI) / 180;
  const rx = ax[0] * Math.cos(rot) - ax[1] * Math.sin(rot), ry = ax[0] * Math.sin(rot) + ax[1] * Math.cos(rot);
  const [x, y] = padPos(c, p);
  return { a: [x - rx, y - ry], b: [x + rx, y + ry], r };
}
const padLayers = (p: Pad): Layer[] => (p.smd ? ["F.Cu"] : ["F.Cu", "B.Cu"]);

/** Copper objects with their net, for connectivity and clearance checks. */
type Cu = { kind: "pad" | "seg" | "via"; net: string | null; layers: Layer[]; a: P2; b: P2; r: number; label: string; rect?: boolean };
function copper(b: Board): Cu[] {
  const netOf = new Map<string, string>(); for (const n of b.nets) for (const p of n.pads) netOf.set(p, n.name);
  const out: Cu[] = [];
  for (const c of b.components) for (const p of footprint(c.footprint).pads) { const k = padCapsule(c, p); out.push({ kind: "pad", net: netOf.get(`${c.ref}.${p.num}`) ?? null, layers: padLayers(p), a: k.a, b: k.b, r: k.r, label: `${c.ref}.${p.num}`, rect: p.shape === "rect" }); }
  b.tracks.forEach((t, i) => { for (let k = 0; k < t.points.length - 1; k++) out.push({ kind: "seg", net: t.net, layers: [t.layer], a: t.points[k], b: t.points[k + 1], r: t.width / 2, label: `piste ${i + 1}` }); });
  b.vias.forEach((v, i) => out.push({ kind: "via", net: v.net, layers: ["F.Cu", "B.Cu"], a: [v.x, v.y], b: [v.x, v.y], r: v.diameter / 2, label: `via ${i + 1}` }));
  return out;
}
const dist = (x: Cu, y: Cu) => segSeg(x.a, x.b, y.a, y.b) - x.r - y.r;

/** Connectivité par le cuivre : groupes de pastilles reliées ; connexions restant à router par équipotentielle. */
export function connectivity(b: Board): { unrouted: { net: string; from: string; to: string }[]; complete: boolean } {
  const cu = copper(b), parent = cu.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < cu.length; i++) for (let j = i + 1; j < cu.length; j++) {
    if (!cu[i].layers.some((l) => cu[j].layers.includes(l))) continue;
    if (cu[i].kind === "pad" && cu[j].kind === "pad") continue;
    if (dist(cu[i], cu[j]) <= 1e-6) parent[find(i)] = find(j);
  }
  // Plans de masse : chaque îlot conservé relie toutes les pastilles de son équipotentielle qu'il touche.
  for (const z of b.zones ?? []) for (const isl of zoneFill(b, z).islands) {
    const idx = isl.pads.map((p) => cu.findIndex((x) => x.kind === "pad" && x.label === p)).filter((i) => i >= 0);
    for (let k = 1; k < idx.length; k++) parent[find(idx[k])] = find(idx[0]);
  }
  const unrouted: { net: string; from: string; to: string }[] = [];
  for (const n of b.nets) {
    const idx = n.pads.map((p) => cu.findIndex((x) => x.kind === "pad" && x.label === p)).filter((i) => i >= 0);
    const groups = new Map<number, number[]>(); for (const i of idx) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);
    const gs = [...groups.values()];
    for (let k = 1; k < gs.length; k++) unrouted.push({ net: n.name, from: cu[gs[0][0]].label, to: cu[gs[k][0]].label });
  }
  return { unrouted, complete: unrouted.length === 0 };
}

/** Chevelu : arbre couvrant minimal (Prim) entre les pastilles de chaque équipotentielle non encore reliées. */
export function ratsnest(b: Board): { net: string; a: P2; c: P2 }[] {
  const out: { net: string; a: P2; c: P2 }[] = [];
  for (const u of connectivity(b).unrouted) { const a = padOf(b, u.from)?.xy, c = padOf(b, u.to)?.xy; if (a && c) out.push({ net: u.net, a, c }); }
  return out;
}

export interface DrcIssue { level: "error" | "warning"; text: string; at?: P2 }
/** Contrôle des règles de conception : isolements, largeur de piste, perçages, distance au bord, pistes reliant des équipotentielles différentes. */
export function drc(b: Board): DrcIssue[] {
  const out: DrcIssue[] = [], cu = copper(b), R = b.rules;
  for (const t of b.tracks) if (t.width < R.trackMin) out.push({ level: "error", text: `Piste de ${t.width} mm < largeur minimale ${R.trackMin} mm (${t.net})`, at: t.points[0] });
  for (const v of b.vias) if (v.drill < R.drillMin) out.push({ level: "error", text: `Via : perçage ${v.drill} mm < ${R.drillMin} mm`, at: [v.x, v.y] });
  for (let i = 0; i < cu.length; i++) for (let j = i + 1; j < cu.length; j++) {
    const x = cu[i], y = cu[j];
    if (!x.layers.some((l) => y.layers.includes(l))) continue;
    if (x.kind === "pad" && y.kind === "pad" && x.label.split(".")[0] === y.label.split(".")[0] && x.net === y.net) continue;
    const d = dist(x, y);
    if (x.net != null && x.net === y.net) continue;
    if (d <= 1e-6) out.push({ level: "error", text: `Court-circuit : ${x.label} (${x.net ?? "sans équipotentielle"}) touche ${y.label} (${y.net ?? "sans équipotentielle"})`, at: x.a });
    else if (d < R.clearance - 1e-9) out.push({ level: "error", text: `Isolement ${d.toFixed(3)} mm < ${R.clearance} mm entre ${x.label} et ${y.label}`, at: x.a });
  }
  for (const x of cu) for (const pt of [x.a, x.b]) {
    const e = Math.min(pt[0], pt[1], b.width - pt[0], b.height - pt[1]) - x.r;
    if (e < R.edgeClearance) { out.push({ level: "error", text: `${x.label} à ${Math.max(0, e).toFixed(2)} mm du bord de la carte (< ${R.edgeClearance} mm)`, at: pt }); break; }
  }
  for (const u of connectivity(b).unrouted) out.push({ level: "warning", text: `Connexion non routée : ${u.net} (${u.from} → ${u.to})` });
  return out;
}

// ── Plans de masse ──────────────────────────────────────────────────────────────────────────────────────────
export interface ZoneFill { zone: Zone; cell: number; rects: [number, number, number, number][]; islands: { pads: string[]; cells: number }[]; removedIslands: number; area: number }
const fillCache = new WeakMap<Board, Map<string, ZoneFill>>();
/**
 * Remplissage d'une zone sur une grille de mailles carrées (par défaut 0,1 mm) : une maille est cuivrée si TOUT son carré
 * respecte l'isolement vis-à-vis du cuivre des autres équipotentielles (et des pastilles sans équipotentielle) et la
 * distance au bord ; liaison pleine (sans rayons thermiques) avec le cuivre de l'équipotentielle ; îlots qui ne touchent
 * aucun cuivre de l'équipotentielle supprimés. Résultat : rectangles (fusion des mailles par lignes puis par colonnes).
 */
export function zoneFill(b: Board, z: Zone): ZoneFill {
  const key = JSON.stringify([z, b.tracks.length, b.vias.length, b.components.length, b.width, b.height]); let m = fillCache.get(b); if (!m) { m = new Map(); fillCache.set(b, m); }
  const hit = m.get(key); if (hit) return hit;
  const g = z.cell ?? 0.1, clr = Math.max(z.clearance ?? b.rules.clearance, b.rules.clearance), half = g * Math.SQRT1_2;
  const nx = Math.floor(b.width / g), ny = Math.floor(b.height / g), N = nx * ny;
  const state = new Uint8Array(N);   // 0 libre, 1 interdit, 2 cuivre de l'équipotentielle
  const cx = (i: number) => (i + 0.5) * g;
  const edge = b.rules.edgeClearance + half;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (Math.min(cx(x), cx(y), b.width - cx(x), b.height - cx(y)) < edge) state[y * nx + x] = 1;
  for (const o of copper(b)) {
    if (!o.layers.includes(z.layer)) continue;
    // pastille rectangulaire d'une autre équipotentielle : rayon porté jusqu'aux coins (r·√2), côté sûr
    const mine = o.net === z.net, R = mine ? o.r : (o.rect ? o.r * Math.SQRT2 : o.r) + clr + half;
    const x0 = Math.max(0, Math.floor((Math.min(o.a[0], o.b[0]) - R) / g)), x1 = Math.min(nx - 1, Math.ceil((Math.max(o.a[0], o.b[0]) + R) / g));
    const y0 = Math.max(0, Math.floor((Math.min(o.a[1], o.b[1]) - R) / g)), y1 = Math.min(ny - 1, Math.ceil((Math.max(o.a[1], o.b[1]) + R) / g));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * nx + x, d = pointSeg([cx(x), cx(y)], o.a, o.b);
      if (mine) { if (d <= o.r && state[k] === 0) state[k] = 2; }
      else if (d < R) state[k] = 1;
    }
  }
  // îlots (4-connexité) : conservés s'ils contiennent du cuivre de l'équipotentielle
  const label = new Int32Array(N).fill(-1); const islands: ZoneFill["islands"] = []; let removed = 0; const keep = new Uint8Array(N);
  const padAt = new Map<number, string[]>();
  for (const o of copper(b)) if (o.kind === "pad" && o.net === z.net && o.layers.includes(z.layer)) {
    const k = Math.min(ny - 1, Math.max(0, Math.floor(((o.a[1] + o.b[1]) / 2) / g))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(((o.a[0] + o.b[0]) / 2) / g)));
    padAt.set(k, [...(padAt.get(k) ?? []), o.label]);
  }
  for (let s0 = 0; s0 < N; s0++) {
    if (state[s0] === 1 || label[s0] >= 0) continue;
    const stack = [s0], cells: number[] = []; label[s0] = s0; let touches = false; const pads: string[] = [];
    while (stack.length) {
      const k = stack.pop()!; cells.push(k); if (state[k] === 2) touches = true;
      const ps = padAt.get(k); if (ps) pads.push(...ps);
      const x = k % nx, y = (k - x) / nx;
      for (const n of [x > 0 ? k - 1 : -1, x < nx - 1 ? k + 1 : -1, y > 0 ? k - nx : -1, y < ny - 1 ? k + nx : -1]) if (n >= 0 && state[n] !== 1 && label[n] < 0) { label[n] = s0; stack.push(n); }
    }
    if (!touches) { removed++; continue; }
    for (const k of cells) keep[k] = 1;
    islands.push({ pads: [...new Set(pads)], cells: cells.length });
  }
  // rectangles : segments par ligne, fusion verticale des segments identiques
  const rects: [number, number, number, number][] = []; let open = new Map<string, [number, number, number, number]>();
  for (let y = 0; y <= ny; y++) {
    const runs: [number, number][] = [];
    if (y < ny) for (let x = 0; x < nx; ) { if (!keep[y * nx + x]) { x++; continue; } const x0 = x; while (x < nx && keep[y * nx + x]) x++; runs.push([x0, x]); }
    const next = new Map<string, [number, number, number, number]>();
    for (const [x0, x1] of runs) { const kk = `${x0},${x1}`, o = open.get(kk); if (o) { o[3] = (y + 1) * g; next.set(kk, o); open.delete(kk); } else next.set(kk, [x0 * g, y * g, x1 * g, (y + 1) * g]); }
    for (const r of open.values()) rects.push(r);
    open = next;
  }
  const area = rects.reduce((s2, r) => s2 + (r[2] - r[0]) * (r[3] - r[1]), 0);
  const out: ZoneFill = { zone: z, cell: g, rects: rects.map((r) => r.map((v) => Math.round(v * 1e4) / 1e4) as [number, number, number, number]), islands, removedIslands: removed, area };
  m.set(key, out);
  return out;
}
