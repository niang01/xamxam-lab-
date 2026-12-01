/**
 * Schéma développé (représentation normalisée, symboles CEI 60617, repérage des bornes selon CEI 61666 / usage
 * industriel) — fonctions pures, testées :
 *  - circuit de COMMANDE décrit comme une échelle : partie commune sous la barre d'alimentation, puis branches
 *    (« lignes ») entre le bus et la barre de retour ; éléments en série ou en parallèle ;
 *  - SIMULATION du circuit de commande : boutons, fins de course, relais thermique, contacts auxiliaires pilotés par
 *    les bobines, temporisations au travail, télérupteur ; point fixe à chaque instant (auto-maintien, verrouillages) ;
 *  - RENDU SVG (fond blanc, prêt à imprimer) : barres, colonnes numérotées, repères d'appareils et de bornes,
 *    renvois sous les bobines, circuit de PUISSANCE triphasé vertical (sectionneur, disjoncteur, contacteurs,
 *    relais thermique, moteur), cartouche.
 */

// ── Modèle du circuit de commande ─────────────────────────────────────────────────────────────────────────
/** Actionneur d'un contact : manuel (bouton, commutateur), fin de course, thermique, ou piloté par une bobine. */
export type Act = "push" | "switch" | "limit" | "thermal" | "aux" | "timer" | "estop";
export type El =
  | { k: "no" | "nc"; tag: string; t: [string, string]; act: Act; dev?: string; note?: string }
  | { k: "coil"; tag: string; t?: [string, string]; kind?: "contactor" | "relay" | "timer" | "impulse"; delay?: number; note?: string }
  | { k: "lamp"; tag: string; t?: [string, string]; note?: string }
  | { k: "fuse"; tag: string; t: [string, string] }
  | { k: "par"; lanes: El[][] };
export interface Control { supply: [string, string]; top: El[]; rungs: El[][]; titles?: string[] }

/** Entrées manuelles et physiques : boutons appuyés, commutateurs/fins de course actionnés, relais thermique déclenché. */
export interface Inputs { pressed: Set<string>; tripped: Set<string> }
export interface SimState { on: Set<string>; since: Map<string, number>; latched: Set<string>; lastCoil: Set<string> }

const isLoad = (e: El) => e.k === "coil" || e.k === "lamp";
/** Un contact est-il fermé ? (NO : fermé si actionné ; NF : fermé si non actionné). */
function actuated(e: Extract<El, { k: "no" | "nc" }>, inp: Inputs, st: SimState, now: number, delays: Map<string, number>): boolean {
  const dev = e.dev ?? e.tag;
  switch (e.act) {
    case "push": case "switch": case "limit": case "estop": return inp.pressed.has(dev);
    case "thermal": return inp.tripped.has(dev);
    case "aux": return st.on.has(dev);
    case "timer": { const t0 = st.since.get(dev); return st.on.has(dev) && t0 != null && now - t0 >= (delays.get(dev) ?? 0); }
  }
}
function closed(e: El, inp: Inputs, st: SimState, now: number, delays: Map<string, number>): boolean {
  if (e.k === "no") return actuated(e, inp, st, now, delays);
  if (e.k === "nc") return !actuated(e, inp, st, now, delays);
  if (e.k === "fuse") return true;
  if (e.k === "par") return e.lanes.some((l) => l.every((x) => closed(x, inp, st, now, delays)));
  return true;
}
/** Récepteurs (bobines, voyants) alimentés pour un état des contacts donné. */
function powered(c: Control, inp: Inputs, st: SimState, now: number, delays: Map<string, number>): Set<string> {
  const out = new Set<string>();
  if (!c.top.every((e) => closed(e, inp, st, now, delays))) return out;
  for (const r of c.rungs) {
    let ok = true;
    for (const e of r) {
      if (isLoad(e)) { if (ok) out.add(e.tag); continue; }
      if (!closed(e, inp, st, now, delays)) { ok = false; }
    }
  }
  return out;
}
function loads(c: Control): Extract<El, { k: "coil" }>[] {
  const all: Extract<El, { k: "coil" }>[] = [];
  const walk = (l: El[]) => { for (const e of l) { if (e.k === "coil") all.push(e); if (e.k === "par") e.lanes.forEach(walk); } };
  walk(c.top); c.rungs.forEach(walk); return all;
}
export function initialState(): SimState { return { on: new Set(), since: new Map(), latched: new Set(), lastCoil: new Set() }; }

/**
 * Pas de simulation à l'instant `now` (secondes) : recherche du point fixe (les contacts auxiliaires dépendent des
 * bobines). Le télérupteur bascule sur chaque front montant de l'alimentation de sa bobine.
 */
export function step(c: Control, inp: Inputs, st: SimState, now: number): SimState {
  const coils = loads(c), delays = new Map(coils.filter((x) => x.delay != null).map((x) => [x.tag, x.delay!]));
  const impulse = new Set(coils.filter((x) => x.kind === "impulse").map((x) => x.tag));
  let s: SimState = { on: new Set(st.on), since: new Map(st.since), latched: new Set(st.latched), lastCoil: new Set(st.lastCoil) };
  for (let i = 0; i < 20; i++) {
    const p = powered(c, inp, s, now, delays);
    const on = new Set<string>();
    for (const tag of p) if (!impulse.has(tag)) on.add(tag);
    // Télérupteur : état mémorisé, inversé sur front montant de la bobine
    const latched = new Set(s.latched);
    for (const tag of impulse) { if (p.has(tag) && !st.lastCoil.has(tag)) { if (st.latched.has(tag)) latched.delete(tag); else latched.add(tag); } }
    for (const tag of latched) on.add(tag);
    const since = new Map(s.since);
    for (const tag of on) if (!s.on.has(tag) && !since.has(tag)) since.set(tag, now);
    for (const tag of [...since.keys()]) if (!on.has(tag)) since.delete(tag);
    const same = on.size === s.on.size && [...on].every((x) => s.on.has(x));
    s = { on, since, latched: impulse.size ? latched : s.latched, lastCoil: s.lastCoil };
    if (same) break;
  }
  s.lastCoil = new Set([...powered(c, inp, s, now, delays)].filter((x) => impulse.has(x)));
  return s;
}
/** Scénario : suite d'actions datées ; renvoie les récepteurs alimentés après chaque action (et après chaque attente). */
export type Action = { at: number; press?: string[]; release?: string[]; trip?: string[]; reset?: string[] };
export function runScenario(c: Control, actions: Action[]): { at: number; on: string[] }[] {
  const inp: Inputs = { pressed: new Set(), tripped: new Set() };
  let st = initialState(); const out: { at: number; on: string[] }[] = [];
  for (const a of [...actions].sort((x, y) => x.at - y.at)) {
    a.press?.forEach((x) => inp.pressed.add(x)); a.release?.forEach((x) => inp.pressed.delete(x));
    a.trip?.forEach((x) => inp.tripped.add(x)); a.reset?.forEach((x) => inp.tripped.delete(x));
    st = step(c, inp, st, a.at);
    out.push({ at: a.at, on: [...st.on].sort() });
  }
  return out;
}

// ── Rendu SVG ───────────────────────────────────────────────────────────────────────────────────────────────
const S = (n: number) => Math.round(n * 10) / 10;
const LANE = 74, EH = 64;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
class Pen {
  p: string[] = [];
  line(x1: number, y1: number, x2: number, y2: number, extra = "") { this.p.push(`<line x1="${S(x1)}" y1="${S(y1)}" x2="${S(x2)}" y2="${S(y2)}"${extra}/>`); }
  dash(x1: number, y1: number, x2: number, y2: number) { this.line(x1, y1, x2, y2, ` stroke-dasharray="4 3"`); }
  text(x: number, y: number, s: string, size = 10, anchor = "start", extra = "") { this.p.push(`<text x="${S(x)}" y="${S(y)}" font-size="${size}" text-anchor="${anchor}"${extra}>${esc(s)}</text>`); }
  vtext(x: number, y: number, s: string, size = 8) { this.p.push(`<text x="${S(x)}" y="${S(y)}" font-size="${size}" text-anchor="middle" transform="rotate(-90 ${S(x)} ${S(y)})">${esc(s)}</text>`); }
  raw(s: string) { this.p.push(s); }
  rect(x: number, y: number, w: number, h: number, fill = "white", extra = "") { this.p.push(`<rect x="${S(x)}" y="${S(y)}" width="${S(w)}" height="${S(h)}" fill="${fill}"${extra}/>`); }
  circle(x: number, y: number, r: number, extra = "") { this.p.push(`<circle cx="${S(x)}" cy="${S(y)}" r="${S(r)}" fill="white"${extra}/>`); }
}

/** Contact vertical (CEI 60617) entre y et y+EH : NO (lame écartée) ou NF (lame appuyée sur sa butée). */
function drawContact(g: Pen, x: number, y: number, e: Extract<El, { k: "no" | "nc" }>) {
  g.line(x, y, x, y + 22); g.line(x, y + 42, x, y + EH);
  if (e.k === "no") g.line(x, y + 42, x - 10, y + 24);
  else { g.line(x, y + 22, x + 6, y + 22); g.line(x, y + 42, x + 8, y + 20); }
  const mx = x - 5, my = y + 33;   // milieu de la lame : point d'attache de l'actionneur
  if (e.act === "push" || e.act === "estop") { g.dash(mx, my, x - 22, my); g.line(x - 22, my - 6, x - 22, my + 6); g.line(x - 22, my - 6, x - 26, my - 6); g.line(x - 22, my + 6, x - 26, my + 6); if (e.act === "estop") g.circle(x - 30, my, 4); }
  else if (e.act === "switch") { g.dash(mx, my, x - 22, my); g.line(x - 22, my - 6, x - 22, my + 6); g.line(x - 22, my - 6, x - 26, my - 2); }
  else if (e.act === "limit") { g.dash(mx, my, x - 20, my); g.line(x - 20, my, x - 26, my - 6); g.line(x - 20, my, x - 26, my + 6); }
  else if (e.act === "thermal") { g.dash(mx, my, x - 20, my); g.raw(`<path d="M${S(x - 20)} ${S(my)} h-4 v-5 h-4 v10 h-4 v-5" fill="none"/>`); }
  else if (e.act === "timer") { g.raw(`<path d="M${S(x - 16)} ${S(y + 28)} a6 6 0 0 ${e.k === "no" ? 1 : 0} 0 10" fill="none"/>`); g.dash(mx, my, x - 16, my); }
  g.text(x - 3, y + 16, e.t[0], 8, "end"); g.text(x - 3, y + 56, e.t[1], 8, "end");
  g.text(x + 10, y + 36, e.tag, 10, "start", ` font-weight="bold"`);
}
function drawLoad(g: Pen, x: number, y: number, e: El & { tag: string }, kind?: string) {
  g.line(x, y, x, y + 20); g.line(x, y + 44, x, y + EH);
  if (e.k === "lamp") { g.circle(x, y + 32, 11); g.line(x - 8, y + 24, x + 8, y + 40); g.line(x + 8, y + 24, x - 8, y + 40); }
  else { g.rect(x - 15, y + 20, 30, 24); if (kind === "timer") g.rect(x - 15, y + 20, 8, 24, "none"); if (kind === "impulse") g.line(x - 11, y + 40, x + 11, y + 24); }
  const t = (e as { t?: [string, string] }).t ?? (e.k === "lamp" ? ["X1", "X2"] : ["A1", "A2"]);
  g.text(x - 3, y + 14, t[0], 8, "end"); g.text(x - 3, y + 58, t[1], 8, "end");
  g.text(x + 20, y + 36, e.tag, 10, "start", ` font-weight="bold"`);
}
function drawFuse(g: Pen, x: number, y: number, e: Extract<El, { k: "fuse" }>) {
  g.line(x, y, x, y + 18); g.line(x, y + 46, x, y + EH); g.rect(x - 6, y + 18, 12, 28); g.line(x, y + 18, x, y + 46);
  g.text(x - 3, y + 14, e.t[0], 8, "end"); g.text(x - 3, y + 58, e.t[1], 8, "end"); g.text(x + 10, y + 36, e.tag, 10, "start", ` font-weight="bold"`);
}
const width = (l: El[]): number => Math.max(1, ...l.map((e) => (e.k === "par" ? e.lanes.reduce((s, ln) => s + width(ln), 0) : 1)));
const height = (l: El[]): number => l.reduce((s, e) => s + (e.k === "par" ? Math.max(...e.lanes.map(height)) + 20 : EH), 0);

/** Dessine une série verticale d'éléments (hors récepteurs) ; renvoie l'ordonnée de fin. Mémorise la colonne des contacts. */
function drawSeries(g: Pen, x: number, y: number, l: El[], col: number, refs: Map<string, string[]>): number {
  for (const e of l) {
    if (e.k === "par") {
      const top = y, h = Math.max(...e.lanes.map(height)) + 20;
      let lx = x; const xs: number[] = [];
      for (const ln of e.lanes) { xs.push(lx); const end = drawSeries(g, lx, y + 10, ln, col, refs); g.line(lx, end, lx, top + h - 10); g.line(lx, top, lx, top + 10); lx += width(ln) * LANE; }
      g.line(x, top, xs[xs.length - 1], top); g.line(x, top + h - 10, xs[xs.length - 1], top + h - 10); g.line(x, top + h - 10, x, top + h);
      y = top + h;
    } else if (e.k === "no" || e.k === "nc") {
      drawContact(g, x, y, e);
      if (e.act === "aux" || e.act === "timer") { const k = e.dev ?? e.tag; refs.set(k, [...(refs.get(k) ?? []), `${e.t[0]}-${e.t[1]}/${col || "commun"}`]); }
      y += EH;
    } else if (e.k === "fuse") { drawFuse(g, x, y, e); y += EH; }
  }
  return y;
}

export interface Sheet { title: string; subtitle?: string; power?: Power; control?: Control }
/** Circuit de puissance triphasé, décrit par étages verticaux (au-dessus du moteur). */
export type Stage = { k: "sect_fuse" | "breaker" | "motor_breaker" | "contactor" | "thermal"; tag: string } ;
export interface Power { lines: string[]; stages: Stage[]; motor: { tag: string; mode: "direct" | "reversing" | "star_delta" }; reverse?: { tag2: string }; starDelta?: { star: string; delta: string } }

const PH = 30;
function drawPowerStage(g: Pen, x0: number, y: number, s: Stage, phases = 3) {
  const xs = Array.from({ length: phases }, (_, i) => x0 + i * PH);
  const terms = [["1", "2"], ["3", "4"], ["5", "6"]];
  if (s.k === "thermal") {
    xs.forEach((x, i) => { g.line(x, y, x, y + 24); g.raw(`<path d="M${S(x)} ${S(y + 24)} h-6 v12 h6 v-0" fill="none"/>`); g.line(x, y + 36, x, y + EH); g.text(x - 3, y + 14, terms[i][0], 8, "end"); g.text(x - 3, y + 58, terms[i][1], 8, "end"); });
    g.raw(`<rect x="${S(x0 - 14)}" y="${S(y + 18)}" width="${S((phases - 1) * PH + 22)}" height="24" fill="none" stroke-dasharray="3 2"/>`);
  } else {
    xs.forEach((x, i) => {
      g.line(x, y, x, y + 22); g.line(x, y + 42, x, y + EH); g.line(x, y + 42, x - 10, y + 24);
      if (s.k === "contactor") g.raw(`<path d="M${S(x - 4)} ${S(y + 22)} a4 4 0 0 0 8 0" fill="none"/>`);
      if (s.k === "sect_fuse") { g.line(x - 4, y + 22, x + 4, y + 22); g.raw(`<rect x="${S(x - 7.5)}" y="${S(y + 27)}" width="6" height="11" fill="white" transform="rotate(-29 ${S(x - 5)} ${S(y + 33)})"/>`); }
      if (s.k === "breaker" || s.k === "motor_breaker") { g.line(x - 3, y + 19, x + 3, y + 25); g.line(x + 3, y + 19, x - 3, y + 25); }
      g.text(x - 3, y + 14, terms[i % 3][0], 8, "end"); g.text(x - 3, y + 58, terms[i % 3][1], 8, "end");
    });
    g.dash(x0 - 5, y + 33, xs[xs.length - 1] - 5, y + 33);
    if (s.k === "sect_fuse" || s.k === "breaker" || s.k === "motor_breaker") { g.dash(x0 - 5, y + 33, x0 - 26, y + 33); g.line(x0 - 26, y + 27, x0 - 26, y + 39); if (s.k === "sect_fuse") g.circle(x0 - 30, y + 45, 4); }
    if (s.k === "motor_breaker") { g.raw(`<path d="M${S(x0 - 26)} ${S(y + 44)} h-4 v-5 h-4 v10 h-4 v-5" fill="none"/>`); }
  }
  g.text(x0 - 34, y + 36, s.tag, 11, "end", ` font-weight="bold"`);
}
function drawMotor(g: Pen, x0: number, y: number, tag: string, six = false) {
  const R = 38, cx = x0 + PH, cy = y + 20 + R;
  if (!six) [0, 1, 2].forEach((i) => { const x = x0 + i * PH; g.line(x, y, x, cy - Math.sqrt(Math.max(0, R ** 2 - (x - cx) ** 2))); g.text(x + 3, y + 12, ["U", "V", "W"][i], 8); });
  g.circle(cx, cy, R); g.text(cx, cy - 2, "M", 18, "middle", ` font-weight="bold"`); g.text(cx, cy + 18, "3~", 12, "middle");
  g.text(cx + R + 8, cy + 4, tag, 11, "start", ` font-weight="bold"`);
  g.line(cx - R, cy, cx - 50, cy); g.line(cx - 50, cy, cx - 50, cy + 28); [0, 1, 2].forEach((i) => g.line(cx - 58 + i * 4, cy + 28 + i * 4, cx - 42 - i * 4, cy + 28 + i * 4)); g.text(cx - 64, cy + 24, "PE", 8, "end");
}

/** Rendu complet : puissance à gauche, commande à droite, cartouche en bas. */
export function sheetSvg(sh: Sheet, meta: { date?: string; folio?: string } = {}): string {
  const g = new Pen();
  let xRight = 40;
  const top = 104;
  if (sh.power) {
    const P = sh.power, x0 = 110;
    g.text(x0 + PH, 36, "Circuit de puissance", 12, "middle", ` font-weight="bold"`);
    P.lines.forEach((l, i) => { const x = x0 + i * PH; g.vtext(x - 8, top + 4, l, 9); });
    let y = top;
    for (const [i, s] of P.stages.entries()) {
      // Inverseur : deux contacteurs côte à côte avec permutation de L1 et L3
      if (P.reverse && s.k === "contactor" && i === P.stages.findIndex((z) => z.k === "contactor")) {
        const x2 = x0 + 150;
        [0, 1, 2].forEach((k) => { g.line(x0 + k * PH, y + 6 + k * 4, x2 + k * PH, y + 6 + k * 4); g.circle(x0 + k * PH, y + 6 + k * 4, 2, ` fill="black"`); });
        drawPowerStage(g, x0, y + 20, s); drawPowerStage(g, x2, y + 20, { k: "contactor", tag: P.reverse.tag2 });
        g.line(x2, y + 6, x2, y + 20); g.line(x2 + PH, y + 10, x2 + PH, y + 20); g.line(x2 + 2 * PH, y + 14, x2 + 2 * PH, y + 20);
        // sorties : L1↔L3 permutées sur KM2
        const yb = y + 20 + EH, yj = yb + 20;
        [0, 1, 2].forEach((k) => { g.line(x0 + k * PH, yb, x0 + k * PH, yj + 14); });
        [0, 1, 2].forEach((k) => { const tgt = x0 + (2 - k) * PH; g.line(x2 + k * PH, yb, x2 + k * PH, yj + 4 * k); g.line(x2 + k * PH, yj + 4 * k, tgt, yj + 4 * k); g.circle(tgt, yj + 4 * k, 2, ` fill="black"`); });
        y = yj + 14; continue;
      }
      drawPowerStage(g, x0, y, s); y += EH;
    }
    if (P.starDelta) {
      // Moteur 6 bornes : U1 V1 W1 depuis F1 ; KM3 (triangle) : U1→W2… ; KM2 (étoile) : U2-V2-W2 réunies
      const R = 42, cx = x0 + PH, cy = y + 90, edge = (x: number) => Math.sqrt(R ** 2 - (x - cx) ** 2);
      [0, 1, 2].forEach((k) => { const x = x0 + k * PH; g.line(x, y, x, cy - edge(x)); g.text(x + 3, cy - edge(x) - 4, ["U1", "V1", "W1"][k], 7); });
      g.circle(cx, cy, R); g.text(cx, cy - 2, "M", 18, "middle", ` font-weight="bold"`); g.text(cx, cy + 18, "3~", 12, "middle"); g.text(cx - R - 8, cy + 4, sh.power.motor.tag, 11, "end", ` font-weight="bold"`);
      // dérivations vers KM3
      const xk3 = x0 + 140, xk2 = x0 + 260, yk = y + 10;
      [0, 1, 2].forEach((k) => { g.line(x0 + k * PH, y + 6 + k * 6, xk3 + k * PH, y + 6 + k * 6); g.circle(x0 + k * PH, y + 6 + k * 6, 2, ` fill="black"`); g.line(xk3 + k * PH, y + 6 + k * 6, xk3 + k * PH, yk + 24); });
      drawPowerStage(g, xk3, yk + 24, { k: "contactor", tag: sh.power.starDelta?.delta ?? "KM3" });
      // sorties KM3 → W2 U2 V2 (bornes basses du moteur, renvoyées sous le moteur)
      const yo = yk + 24 + EH, ym = cy + R + 24;
      [0, 1, 2].forEach((k) => { const x = x0 + k * PH; g.line(xk3 + k * PH, yo, xk3 + k * PH, ym + k * 8); g.line(xk3 + k * PH, ym + k * 8, x, ym + k * 8); g.circle(x, ym + k * 8, 2, ` fill="black"`); g.line(x, cy + edge(x), x, ym + k * 8); g.text(x + 3, cy + edge(x) + 12, ["W2", "U2", "V2"][k], 7); });
      // KM2 : point étoile
      [0, 1, 2].forEach((k) => { g.line(x0 + k * PH, ym + k * 8, x0 + k * PH, ym + 34); g.line(x0 + k * PH, ym + 34, xk2 + k * PH, ym + 34 - 0); });
      drawPowerStage(g, xk2, ym + 34 - 64 + 64, { k: "contactor", tag: sh.power.starDelta?.star ?? "KM2" });
      const yst = ym + 34 + EH;
      g.line(xk2, yst, xk2 + 2 * PH, yst); [0, 1, 2].forEach((k) => g.circle(xk2 + k * PH, yst, 2, ` fill="black"`));
      y = yst + 20;
      xRight = xk2 + 3 * PH + 60;
    } else {
      drawMotor(g, x0, y, sh.power.motor.tag);
      y += 130;
      xRight = (P.reverse ? x0 + 150 + 3 * PH : x0 + 3 * PH) + 90;
    }
  }
  let hMax = 0;
  if (sh.control) {
    const C = sh.control, x0 = xRight + 40;
    const totalW = C.rungs.reduce((s, r) => s + width(r), 0) * LANE;
    g.text(x0 + totalW / 2, 36, "Circuit de commande", 12, "middle", ` font-weight="bold"`);
    const refs = new Map<string, string[]>();
    // barre supérieure (phase protégée) et bus après la partie commune
    g.text(x0 - 10, top + 4, C.supply[0], 9, "end");
    g.line(x0, top, x0 + Math.max(totalW - LANE, 0), top);
    const yBus = drawSeries(g, x0, top, C.top, 0, refs);
    g.line(x0, yBus, x0 + Math.max(totalW - LANE, 0), yBus);
    // colonnes : coordonnée x et hauteur
    let x = x0; const rungX: number[] = [];
    const tallest = Math.max(...C.rungs.map((r) => height(r.filter((e) => !isLoad(e)))));
    const yLoad = yBus + tallest + 16, yBottom = yLoad + EH + 20;
    C.rungs.forEach((r, i) => {
      rungX.push(x); g.text(x, top - 52, String(i + 1), 9, "middle", ` fill="#475569"`);
      // fonction de la colonne (en-tête, sur deux lignes au plus)
      const words = (C.titles?.[i] ?? "").split(" "); const lines: string[] = [""];
      for (const w of words) { if ((lines[lines.length - 1] + " " + w).trim().length > 14 && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = (lines[lines.length - 1] + " " + w).trim(); }
      lines.slice(0, 2).forEach((l, k) => g.text(x, top - 38 + k * 9, l, 7, "middle", ` fill="#334155"`));
      x += width(r) * LANE;
    });
    C.rungs.forEach((r, i) => {
      const rx = rungX[i];
      const end = drawSeries(g, rx, yBus, r.filter((e) => !isLoad(e)), i + 1, refs);
      g.line(rx, end, rx, yLoad);
      const l = r.find(isLoad) as (El & { tag: string; kind?: string }) | undefined;
      if (l) { drawLoad(g, rx, yLoad, l, (l as { kind?: string }).kind); g.line(rx, yLoad + EH, rx, yBottom); }
      else g.line(rx, yLoad, rx, yBottom);
    });
    g.line(x0, yBottom, x0 + Math.max(totalW - LANE, 0), yBottom); g.text(x0 - 10, yBottom + 4, C.supply[1], 9, "end");
    // renvois sous les bobines
    C.rungs.forEach((r, i) => { const l = r.find((e) => e.k === "coil") as Extract<El, { k: "coil" }> | undefined; if (!l) return; (refs.get(l.tag) ?? []).forEach((s, k) => g.text(rungX[i] + 4, yBottom + 16 + k * 10, s, 7, "start", ` fill="#334155"`)); });
    hMax = yBottom + 60; xRight = x0 + totalW + 40;
  }
  const W = Math.max(xRight + 20, 760), H = Math.max(hMax, 520) + 90;
  // cadre et cartouche (tracés en premier, sans remplissage) : titre, désignations, identification
  const frame = [`<rect x="10" y="10" width="${S(W - 20)}" height="${S(H - 20)}" fill="none" stroke-width="1.5"/>`, `<line x1="10" y1="${S(H - 80)}" x2="${S(W - 10)}" y2="${S(H - 80)}"/>`, `<line x1="10" y1="${S(H - 30)}" x2="${S(W - 10)}" y2="${S(H - 30)}"/>`];
  const cart = new Pen();
  cart.text(20, H - 60, sh.title, 12, "start", ` font-weight="bold"`);
  if (sh.subtitle) cart.text(20, H - 42, sh.subtitle, 9);
  cart.text(20, H - 15, "XAM-XAM LAB · schéma développé (symboles CEI 60617)", 9);
  cart.text(W - 20, H - 15, `${meta.date ?? ""}${meta.folio ? ` · folio ${meta.folio}` : ""}`, 9, "end");
  g.p.unshift(...frame); g.p.push(...cart.p);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S(W)} ${S(H)}" font-family="Arial, Helvetica, sans-serif" stroke="black" stroke-width="1.2" fill="black" data-sheet="developpe">`
    + `<rect width="${S(W)}" height="${S(H)}" fill="white" stroke="none"/>`
    + g.p.join("").replace(/<text /g, '<text stroke="none" ') + `</svg>`;
}
