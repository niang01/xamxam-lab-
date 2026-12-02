/**
 * Routage automatique (fonction pure, déterministe) : routeur de Lee / A* sur grille, deux couches (F.Cu, B.Cu), vias.
 *  - Obstacles : tout cuivre d'une autre équipotentielle (pastilles, pistes, vias) et le bord de la carte, gonflés de
 *    l'isolement, de la demi-largeur de piste et d'une demi-diagonale de maille : un tracé passant par des centres de
 *    mailles libres respecte donc les règles par construction (vérifié ensuite par le DRC).
 *  - Connexions à router : celles que le contrôle de connectivité déclare manquantes, des plus courtes aux plus longues.
 *  - Départ et arrivée : pastilles des deux groupes déjà reliés de l'équipotentielle ; une pastille CMS n'est accessible
 *    que sur la face avant. Changement de couche par via (coût paramétrable) là où la via tient sur les deux faces.
 *  - Aucun arrachage-reroutage : une connexion impossible est signalée, jamais forcée.
 */
import { connectivity, footprint, padOf, padPos, type Board, type Layer, type Pad, type Placed, type Track, type Via } from "./board";

type P2 = [number, number];
export interface AutorouteOptions { grid?: number; width?: number; viaDiameter?: number; viaDrill?: number; viaCost?: number; layers?: Layer[]; maxCells?: number }
export interface AutorouteResult { board: Board; routed: { net: string; from: string; to: string; length: number; vias: number }[]; failed: { net: string; from: string; to: string; reason: string }[]; grid: number }

const LAYERS: Layer[] = ["F.Cu", "B.Cu"];
function segDist(p: P2, a: P2, b: P2) {
  const abx = b[0] - a[0], aby = b[1] - a[1], l = abx * abx + aby * aby;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / l)) : 0;
  return Math.hypot(p[0] - (a[0] + t * abx), p[1] - (a[1] + t * aby));
}
function padCapsule(c: Placed, p: Pad): { a: P2; b: P2; r: number } {
  const r = Math.min(p.w, p.h) / 2, half = (Math.max(p.w, p.h) - Math.min(p.w, p.h)) / 2;
  const ax = p.w >= p.h ? [half, 0] : [0, half], rot = (c.rot * Math.PI) / 180;
  const rx = ax[0] * Math.cos(rot) - ax[1] * Math.sin(rot), ry = ax[0] * Math.sin(rot) + ax[1] * Math.cos(rot);
  const [x, y] = padPos(c, p);
  // rectangle : rayon porté jusqu'aux coins (r·√2) pour rester du côté sûr
  const rr = p.shape === "rect" ? r * Math.SQRT2 : r;
  return { a: [x - rx, y - ry], b: [x + rx, y + ry], r: rr };
}

/** Grille d'occupation : pour chaque couche, maille bloquée pour une équipotentielle donnée (−1 = libre). */
class Grid {
  nx: number; ny: number; owner: Int32Array[]; viaOwner: Int32Array[];
  constructor(public b: Board, public g: number) { this.nx = Math.floor(b.width / g) + 1; this.ny = Math.floor(b.height / g) + 1; this.owner = LAYERS.map(() => new Int32Array(this.nx * this.ny).fill(-1)); this.viaOwner = LAYERS.map(() => new Int32Array(this.nx * this.ny).fill(-1)); }
  xy(i: number): P2 { return [(i % this.nx) * this.g, Math.floor(i / this.nx) * this.g]; }
  /** Marque comme bloqué (valeur −2 : bloqué pour tous ; sinon index d'équipotentielle propriétaire) autour d'une capsule. */
  mark(layer: number, a: P2, b: P2, r: number, net: number, track: number, via: number) {
    for (const [grid, inflate] of [[this.owner[layer], track], [this.viaOwner[layer], via]] as const) {
      const R = r + inflate, x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - R) / this.g)), x1 = Math.min(this.nx - 1, Math.ceil((Math.max(a[0], b[0]) + R) / this.g));
      const y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - R) / this.g)), y1 = Math.min(this.ny - 1, Math.ceil((Math.max(a[1], b[1]) + R) / this.g));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (segDist([x * this.g, y * this.g], a, b) >= R) continue;
        const k = y * this.nx + x, cur = grid[k];
        grid[k] = cur === -1 || cur === net ? net : -2;
      }
    }
  }
}

class Heap { a: [number, number][] = []; push(v: [number, number]) { const a = this.a; a.push(v); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop()!; if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; } }

export function autoroute(board: Board, opts: AutorouteOptions = {}): AutorouteResult {
  const R = board.rules;
  const width = Math.max(opts.width ?? R.trackMin, R.trackMin);
  const viaDrill = Math.max(opts.viaDrill ?? 0.4, R.drillMin), viaD = Math.max(opts.viaDiameter ?? viaDrill + 0.4, viaDrill + 0.2);
  const g = opts.grid ?? 0.25, viaCost = opts.viaCost ?? 12, layers = (opts.layers ?? LAYERS).map((l) => LAYERS.indexOf(l));
  const b: Board = { ...board, tracks: [...board.tracks], vias: [...board.vias] };
  const nets = b.nets.map((n) => n.name), netIdx = new Map(nets.map((n, i) => [n, i]));
  const padNet = new Map<string, number>(); b.nets.forEach((n, i) => n.pads.forEach((p) => padNet.set(p, i)));
  const margin = g * Math.SQRT1_2;   // demi-diagonale de maille
  const trackInfl = R.clearance + width / 2 + margin, viaInfl = R.clearance + viaD / 2 + margin;
  const grid = new Grid(b, g);
  if (grid.nx * grid.ny > (opts.maxCells ?? 2_000_000)) throw new Error("Carte trop grande pour cette maille de routage");
  // bord de la carte
  for (let L = 0; L < 2; L++) for (const [arr, r] of [[grid.owner[L], R.edgeClearance + width / 2 + margin], [grid.viaOwner[L], R.edgeClearance + viaD / 2 + margin]] as const)
    for (let k = 0; k < arr.length; k++) { const [x, y] = grid.xy(k); if (Math.min(x, y, b.width - x, b.height - y) < r) arr[k] = -2; }
  const addPad = (c: Placed, p: Pad) => { const k = padCapsule(c, p), net = padNet.get(`${c.ref}.${p.num}`) ?? -3; for (const L of p.smd ? [0] : [0, 1]) grid.mark(L, k.a, k.b, k.r, net, trackInfl, viaInfl); };
  const addTrack = (t: Track) => { const net = netIdx.get(t.net) ?? -3; for (let i = 0; i < t.points.length - 1; i++) grid.mark(LAYERS.indexOf(t.layer), t.points[i], t.points[i + 1], t.width / 2, net, trackInfl, viaInfl); };
  const addVia = (v: Via) => { const net = netIdx.get(v.net) ?? -3; for (const L of [0, 1]) grid.mark(L, [v.x, v.y], [v.x, v.y], v.diameter / 2, net, trackInfl, viaInfl); };
  for (const c of b.components) for (const p of footprint(c.footprint).pads) addPad(c, p);
  b.tracks.forEach(addTrack); b.vias.forEach(addVia);

  const todo = connectivity(b).unrouted.map((u) => {
    const a = padOf(b, u.from)!, c = padOf(b, u.to)!;
    return { ...u, d: Math.hypot(a.xy[0] - c.xy[0], a.xy[1] - c.xy[1]) };
  }).sort((x, y) => x.d - y.d);
  const routed: AutorouteResult["routed"] = [], failed: AutorouteResult["failed"] = [];
  const N = grid.nx * grid.ny;
  const free = (L: number, k: number, net: number) => { const o = grid.owner[L][k]; return o === -1 || o === net; };
  const viaFree = (k: number, net: number) => [0, 1].every((L) => { const o = grid.viaOwner[L][k]; return o === -1 || o === net; });

  for (const u of todo) {
    const net = netIdx.get(u.net)!;
    // groupes actuels (le routage précédent a pu les relier)
    const cur = connectivity(b).unrouted.find((x) => x.net === u.net && (x.from === u.from || x.to === u.to || x.from === u.to || x.to === u.from));
    if (!cur) continue;
    const pa = padOf(b, cur.from)!, pb = padOf(b, cur.to)!;
    const cells = (pp: { c: Placed; p: Pad; xy: P2 }) => {
      const k = padCapsule(pp.c, pp.p), out: number[] = [];
      const r = Math.min(pp.p.w, pp.p.h) / 2;
      const x0 = Math.max(0, Math.floor((pp.xy[0] - pp.p.w) / g)), x1 = Math.min(grid.nx - 1, Math.ceil((pp.xy[0] + pp.p.w) / g));
      const y0 = Math.max(0, Math.floor((pp.xy[1] - pp.p.h) / g)), y1 = Math.min(grid.ny - 1, Math.ceil((pp.xy[1] + pp.p.h) / g));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (segDist([x * g, y * g], k.a, k.b) <= r * 0.999) out.push(y * grid.nx + x);
      return out;
    };
    const srcL = pa.p.smd ? [0] : [0, 1], dstL = pb.p.smd ? [0] : [0, 1];
    const target = new Set<number>(); for (const L of dstL) if (layers.includes(L)) for (const k of cells(pb)) target.add(L * N + k);
    const tx = pb.xy[0], ty = pb.xy[1];
    const dist = new Float64Array(2 * N).fill(Infinity), prev = new Int32Array(2 * N).fill(-1), heap = new Heap();
    for (const L of srcL) if (layers.includes(L)) for (const k of cells(pa)) { if (!free(L, k, net)) continue; const s = L * N + k; dist[s] = 0; const [x, y] = grid.xy(k); heap.push([Math.hypot(x - tx, y - ty), s]); }
    let end = -1;
    while (heap.size) {
      const [, s] = heap.pop(); if (target.has(s)) { end = s; break; }
      const L = Math.floor(s / N), k = s % N, x = k % grid.nx, y = Math.floor(k / grid.nx), d0 = dist[s];
      const step = (ns: number, cost: number) => { if (d0 + cost < dist[ns]) { dist[ns] = d0 + cost; prev[ns] = s; const nk = ns % N; const [px, py] = grid.xy(nk); heap.push([dist[ns] + Math.hypot(px - tx, py - ty) / g, ns]); } };
      for (const [dx, dy, c] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]] as const) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= grid.nx || Y >= grid.ny) continue;
        const nk = Y * grid.nx + X; if (free(L, nk, net)) step(L * N + nk, c);
      }
      const oL = 1 - L; if (layers.includes(oL) && free(oL, k, net) && viaFree(k, net)) step(oL * N + k, viaCost);
    }
    if (end < 0) { failed.push({ net: u.net, from: cur.from, to: cur.to, reason: "aucun chemin libre respectant les règles" }); continue; }
    // reconstitution : suite de (couche, maille) → pistes par couche et vias
    const path: { L: number; p: P2 }[] = [];
    for (let s = end; s >= 0; s = prev[s]) path.push({ L: Math.floor(s / N), p: grid.xy(s % N) });
    path.reverse();
    const newTracks: Track[] = [], newVias: Via[] = [];
    let run: P2[] = [pa.xy, path[0].p], runL = path[0].L;
    const flush = () => {
      const pts = run.filter((q, i) => i === 0 || q[0] !== run[i - 1][0] || q[1] !== run[i - 1][1]);
      const simp = pts.filter((q, i) => i === 0 || i === pts.length - 1 || Math.abs((q[0] - pts[i - 1][0]) * (pts[i + 1][1] - q[1]) - (q[1] - pts[i - 1][1]) * (pts[i + 1][0] - q[0])) > 1e-9);
      if (simp.length >= 2) newTracks.push({ net: u.net, layer: LAYERS[runL], width, points: simp.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]) });
    };
    for (let i = 1; i < path.length; i++) {
      if (path[i].L !== runL) { flush(); newVias.push({ net: u.net, x: path[i].p[0], y: path[i].p[1], diameter: viaD, drill: viaDrill }); run = [path[i].p]; runL = path[i].L; }
      else run.push(path[i].p);
    }
    run.push(pb.xy); flush();
    b.tracks.push(...newTracks); b.vias.push(...newVias);
    newTracks.forEach(addTrack); newVias.forEach(addVia);
    routed.push({ net: u.net, from: cur.from, to: cur.to, length: newTracks.reduce((s, t) => s + t.points.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - t.points[i][0], q[1] - t.points[i][1]), 0), 0), vias: newVias.length });
  }
  return { board: b, routed, failed, grid: g };
}
