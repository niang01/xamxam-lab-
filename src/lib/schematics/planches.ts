/**
 * Planches normalisées hors schéma développé :
 *  - SCHÉMA UNIFILAIRE (CEI 60617, représentation unifilaire) : arborescence verticale de l'arrivée vers les départs,
 *    jeux de barres horizontaux, nombre de conducteurs indiqué par des traits obliques sur chaque liaison,
 *    repères d'appareils à gauche, caractéristiques (calibre, sensibilité, section) à droite ou sous le départ ;
 *  - SCHÉMA PNEUMATIQUE (ISO 1219-1 symboles, ISO 1219-2 disposition) : chaîne d'énergie du bas vers le haut —
 *    source, unité de conditionnement, distributeur, réducteurs de débit, vérin — orifices numérotés (1, 2, 4, 3, 5),
 *    pilotages 12 et 14, repérage 0Z1 / 1V1 / 1A1.
 * Aucune valeur n'est ajoutée au dessin : seuls les textes fournis par le générateur (calculés ou saisis) sont inscrits.
 */
import { Pen, S } from "./pen";

// ── Unifilaire ─────────────────────────────────────────────────────────────────────────────────────────────
export type SLSym = "network" | "meter" | "breaker" | "rcd" | "switch" | "fuse" | "surge" | "pv" | "mppt" | "inverter" | "battery" | "load" | "earth";
export interface SLNode { sym: SLSym; tag: string; text?: string[]; wires?: number; dc?: boolean; children?: SLNode[] }

const NH = 92, LEAF_W = 150;

function leaves(n: SLNode): number { return n.children?.length ? n.children.reduce((s, c) => s + leaves(c), 0) : 1; }

/** Nombre de conducteurs : traits obliques sur la liaison (convention unifilaire). */
function ticks(g: Pen, x: number, y: number, n?: number, dc?: boolean) {
  if (!n) return;
  for (let i = 0; i < n; i++) { const yy = y - (n - 1) * 2.5 + i * 5; g.line(x - 5, yy + 3, x + 5, yy - 3); }
  if (dc) g.text(x + 8, y + 3, "=", 9);
}

function symbol(g: Pen, x: number, y0: number, y1: number, n: SLNode, leaf = false) {
  const m = (y0 + y1) / 2;
  const blade = (cross: boolean, bar = false) => {
    g.line(x, y0, x, m - 12); g.line(x, m + 12, x, y1); g.line(x, m + 12, x - 11, m - 10);
    if (cross) { g.line(x - 4, m - 16, x + 4, m - 8); g.line(x + 4, m - 16, x - 4, m - 8); }
    if (bar) g.line(x - 5, m - 12, x + 5, m - 12);
  };
  switch (n.sym) {
    case "network": if (leaf) { g.line(x, y0, x, m); g.raw(`<path d="M${S(x - 9)} ${S(m)} L${S(x + 9)} ${S(m)} L${S(x)} ${S(m + 12)} Z" fill="white"/>`); break; }
      g.line(x, y0 + 16, x, y1); g.raw(`<path d="M${S(x - 9)} ${S(y0 + 4)} L${S(x + 9)} ${S(y0 + 4)} L${S(x)} ${S(y0 + 16)} Z" fill="white"/>`); break;
    case "meter": g.line(x, y0, x, m - 15); g.line(x, m + 15, x, y1); g.rect(x - 15, m - 15, 30, 30); g.text(x, m + 4, "Wh", 10, "middle"); break;
    case "breaker": blade(true); break;
    case "switch": blade(false, true); g.circle(x, m - 12, 2.5); break;
    case "rcd": blade(true); g.raw(`<ellipse cx="${S(x)}" cy="${S(m + 20)}" rx="10" ry="4" fill="none"/>`); g.dash(x - 6, m - 1, x - 14, m + 18); g.text(x - 16, m + 24, "ΔI", 8, "end"); break;
    case "fuse": g.line(x, y0, x, y1); g.rect(x - 5, m - 12, 10, 24); g.line(x, m - 12, x, m + 12); break;
    case "surge": g.line(x, y0, x, m - 12); g.rect(x - 6, m - 12, 12, 24); g.line(x, m - 8, x, m + 8); g.raw(`<path d="M${S(x - 3)} ${S(m + 3)} L${S(x)} ${S(m + 8)} L${S(x + 3)} ${S(m + 3)}" fill="none"/>`);
      g.line(x, m + 12, x, y1 - 6); [0, 1, 2].forEach((i) => g.line(x - 9 + i * 3, y1 - 6 + i * 3, x + 9 - i * 3, y1 - 6 + i * 3)); break;
    case "pv": g.line(x, m + 13, x, y1); g.rect(x - 18, m - 13, 36, 26); g.line(x - 18, m + 13, x + 18, m - 13);
      g.line(x - 26, m - 26, x - 18, m - 17); g.line(x - 20, m - 28, x - 12, m - 19); g.text(x - 12, m - 1, "+", 7, "middle"); g.text(x + 11, m + 10, "−", 7, "middle"); break;
    case "mppt": case "inverter": g.line(x, y0, x, m - 16); g.line(x, m + 16, x, y1); g.rect(x - 16, m - 16, 32, 32); g.line(x - 16, m + 16, x + 16, m - 16);
      g.text(x - 9, m - 4, "=", 10, "middle"); g.text(x + 9, m + 12, n.sym === "inverter" ? "~" : "=", 10, "middle"); break;
    case "battery": g.line(x, y0, x, m - 4); g.line(x, m + 4, x, y1); g.line(x - 14, m - 4, x + 14, m - 4); g.line(x - 7, m + 4, x + 7, m + 4, ` stroke-width="3"`); g.text(x + 16, m - 6, "+", 8); break;
    case "load": g.line(x, y0, x, m - 8); g.raw(`<path d="M${S(x - 7)} ${S(m - 8)} L${S(x + 7)} ${S(m - 8)} L${S(x)} ${S(m + 4)} Z" fill="black"/>`); break;
    case "earth": g.line(x, y0, x, m); [0, 1, 2].forEach((i) => g.line(x - 10 + i * 3.5, m + i * 4, x + 10 - i * 3.5, m + i * 4)); break;
  }
}

/** Dessine l'arborescence ; renvoie l'encombrement (largeur, hauteur). */
export function singleLineBody(g: Pen, root: SLNode, x0: number, y0: number): { w: number; h: number } {
  let slot = 0, maxY = y0;
  const place = (n: SLNode, depth: number): number => {
    const y = y0 + depth * NH;
    let x: number;
    if (n.children?.length) {
      const xs = n.children.map((c) => place(c, depth + 1));
      x = (xs[0] + xs[xs.length - 1]) / 2;
      if (xs.length > 1) { g.line(xs[0], y + NH, xs[xs.length - 1], y + NH, ` stroke-width="2.4"`); }
    } else { x = x0 + 40 + slot * LEAF_W + LEAF_W / 2; slot++; }
    // liaison vers le haut (conducteurs) puis symbole
    if (depth > 0) { g.line(x, y, x, y + 14); ticks(g, x, y + 8, n.wires, n.dc); }
    symbol(g, x, y + 14, y + NH - (n.children?.length ? 0 : 22), n, !n.children?.length);
    g.text(x - (n.sym === "pv" || n.sym === "mppt" || n.sym === "inverter" || n.sym === "meter" ? 26 : 18), y + NH / 2 + 4, n.tag, 10, "end", ` font-weight="bold"`);
    const lines = n.text ?? [];
    if (n.children?.length) lines.forEach((t, k) => g.text(x + 20, y + NH / 2 - 4 + k * 10, t, 8));
    else { lines.forEach((t, k) => g.text(x, y + NH - 8 + k * 10, t, 8, "middle")); maxY = Math.max(maxY, y + NH + lines.length * 10); }
    maxY = Math.max(maxY, y + NH);
    return x;
  };
  place(root, 0);
  return { w: x0 + 40 + Math.max(slot, 1) * LEAF_W + 40, h: maxY + 20 };
}

// ── Pneumatique ────────────────────────────────────────────────────────────────────────────────────────────
export interface Pneumatic {
  cylinder: string; valve: string; sol14: string; sol12: string; frl: string; source: string;
  flow?: [string, string]; sensors?: [string, string];
}

/** Circuit vérin double effet / distributeur 5/2 bistable, disposition ISO 1219-2 (énergie de bas en haut). */
export function pneumaticBody(g: Pen, p: Pneumatic, x0: number, y0: number): { w: number; h: number } {
  const cx = x0 + 260;
  // Vérin double effet (tige à droite) — orifices A (fond) et B (tête)
  const cy = y0 + 40, L = cx - 110, R = cx + 70;
  g.rect(L, cy, R - L, 40); g.line(cx - 70, cy, cx - 70, cy + 40, ` stroke-width="3"`);
  g.line(cx - 70, cy + 17, R + 60, cy + 17); g.line(cx - 70, cy + 23, R + 60, cy + 23); g.line(R + 60, cy + 17, R + 60, cy + 23);
  g.text(L - 8, cy + 24, p.cylinder, 11, "end", ` font-weight="bold"`);
  const xA = L + 14, xB = R - 14;
  if (p.sensors) {
    g.line(R + 2, cy - 18, R + 2, cy - 4); g.text(R + 2, cy - 22, p.sensors[0], 8, "middle");
    g.line(R + 60, cy - 18, R + 60, cy - 4); g.text(R + 60, cy - 22, p.sensors[1], 8, "middle");
  }
  // Réducteurs de débit unidirectionnels (étranglement + clapet en parallèle) sur A et B
  const yF = cy + 90;
  const flowValve = (x: number, tag: string) => {
    g.raw(`<rect x="${S(x - 26)}" y="${S(yF - 22)}" width="52" height="44" fill="none" stroke-dasharray="4 3"/>`);
    g.line(x - 10, yF - 22, x - 10, yF + 22);
    g.raw(`<path d="M${S(x - 16)} ${S(yF - 10)} Q${S(x - 10)} ${S(yF)} ${S(x - 16)} ${S(yF + 10)} M${S(x - 4)} ${S(yF - 10)} Q${S(x - 10)} ${S(yF)} ${S(x - 4)} ${S(yF + 10)}" fill="none"/>`);
    g.line(x - 10, yF - 22, x + 12, yF - 22); g.line(x - 10, yF + 22, x + 12, yF + 22); g.line(x + 12, yF - 22, x + 12, yF - 6); g.line(x + 12, yF + 22, x + 12, yF + 10);
    g.circle(x + 12, yF + 2, 5); g.raw(`<path d="M${S(x + 5)} ${S(yF + 10)} L${S(x + 12)} ${S(yF + 4)} L${S(x + 19)} ${S(yF + 10)}" fill="none"/>`);
    g.raw(`<path d="M${S(x - 18)} ${S(yF - 14)} L${S(x - 2)} ${S(yF + 14)}" fill="none" marker-end="url(#pa)"/>`);
    g.text(x + 30, yF + 4, tag, 10, "start", ` font-weight="bold"`);
  };
  // Distributeur 5/2 : case gauche (pilotage 14) P→A, B→R ; case droite (pilotage 12, raccordée) P→B, A→S
  const yV = yF + 90, W = 54, vx = cx - W, vy = yV;
  const q = (sx: number) => ({ p4: sx + 14, p2: sx + 40, p5: sx + 10, p1: sx + 27, p3: sx + 44 });
  g.rect(vx - W, vy, W, W); g.rect(vx, vy, W, W);
  const arrow = (x1: number, y1: number, x2: number, y2: number) => g.raw(`<line x1="${S(x1)}" y1="${S(y1)}" x2="${S(x2)}" y2="${S(y2)}" marker-end="url(#pa)"/>`);
  const tee = (x: number, y: number, up: boolean) => { g.line(x, y, x, y + (up ? -10 : 10)); g.line(x - 5, y + (up ? -10 : 10), x + 5, y + (up ? -10 : 10)); };
  const L1 = q(vx - W), R1 = q(vx);
  arrow(L1.p1, vy + W, L1.p4, vy); arrow(L1.p2, vy, L1.p3, vy + W); tee(L1.p5, vy + W, true);
  arrow(R1.p1, vy + W, R1.p2, vy); arrow(R1.p4, vy, R1.p5, vy + W); tee(R1.p3, vy + W, true);
  // pilotages électriques (bobines) : 14 à gauche, 12 à droite
  const sol = (x: number, label: string, tag: string, left: boolean) => { g.rect(x, vy + 14, 16, 26); g.line(x, vy + 40, x + 16, vy + 14); g.text(x + 8, vy + 56, label, 8, "middle"); g.text(left ? x - 4 : x + 20, vy + 31, tag, 9, left ? "end" : "start", ` font-weight="bold"`); };
  sol(vx - W - 16, "14", p.sol14, true); sol(vx + W, "12", p.sol12, false);
  g.text(vx - W - 40, vy - 6, p.valve, 11, "end", ` font-weight="bold"`);
  // orifices (case raccordée = droite) et échappements
  const yb = vy + W;
  [["4", R1.p4, vy, -1], ["2", R1.p2, vy, -1], ["5", R1.p5, yb, 1], ["1", R1.p1, yb, 1], ["3", R1.p3, yb, 1]].forEach(([t, x, y, d]) => g.text((x as number) + 4, (y as number) + (d as number) * 10 + ((d as number) > 0 ? 4 : 0), t as string, 8));
  const exhaust = (x: number) => { g.line(x, yb, x, yb + 16); g.raw(`<path d="M${S(x - 7)} ${S(yb + 16)} L${S(x + 7)} ${S(yb + 16)} L${S(x)} ${S(yb + 28)} Z" fill="white"/>`); };
  exhaust(R1.p5); exhaust(R1.p3);
  // liaisons : 4 → réducteur A → fond du vérin ; 2 → réducteur B → tête du vérin
  const xfa = cx - 120, xfb = cx + 40;
  flowValve(xfa, p.flow?.[0] ?? ""); flowValve(xfb, p.flow?.[1] ?? "");
  g.line(R1.p4, vy, R1.p4, vy - 24); g.line(R1.p4, vy - 24, xfa, vy - 24); g.line(xfa, vy - 24, xfa, yF + 22);
  g.line(xfa, yF - 22, xfa, yF - 40); g.line(xfa, yF - 40, xA, yF - 40); g.line(xA, yF - 40, xA, cy + 40);
  g.line(R1.p2, vy, R1.p2, vy - 14); g.line(R1.p2, vy - 14, xfb, vy - 14); g.line(xfb, vy - 14, xfb, yF + 22);
  g.line(xfb, yF - 22, xfb, yF - 30); g.line(xfb, yF - 30, xB, yF - 30); g.line(xB, yF - 30, xB, cy + 40);
  g.text(xA + 4, cy + 54, "A", 8); g.text(xB + 4, cy + 54, "B", 8);
  // Unité de conditionnement (filtre, régulateur avec manomètre) et source
  const yZ = yb + 70, xz = R1.p1;
  g.line(xz, yb, xz, yZ - 22);
  g.raw(`<rect x="${S(xz - 50)}" y="${S(yZ - 22)}" width="100" height="44" fill="none" stroke-dasharray="4 3"/>`);
  g.raw(`<path d="M${S(xz - 30)} ${S(yZ - 12)} L${S(xz - 18)} ${S(yZ)} L${S(xz - 30)} ${S(yZ + 12)} L${S(xz - 42)} ${S(yZ)} Z" fill="white"/>`); g.dash(xz - 42, yZ, xz - 18, yZ);
  g.rect(xz - 8, yZ - 12, 22, 24); g.raw(`<line x1="${S(xz - 4)}" y1="${S(yZ + 8)}" x2="${S(xz + 10)}" y2="${S(yZ - 8)}" marker-end="url(#pa)"/>`);
  g.circle(xz + 34, yZ, 8); g.line(xz + 30, yZ + 4, xz + 38, yZ - 4);
  g.text(xz + 58, yZ + 4, p.frl, 11, "start", ` font-weight="bold"`);
  g.line(xz, yZ + 22, xz, yZ + 62);
  const yS = yZ + 76;
  g.circle(xz, yS, 14); g.raw(`<path d="M${S(xz - 7)} ${S(yS + 4)} L${S(xz + 7)} ${S(yS + 4)} L${S(xz)} ${S(yS - 8)} Z" fill="white"/>`);
  g.text(xz + 22, yS + 4, p.source, 11, "start", ` font-weight="bold"`);
  g.raw(`<defs><marker id="pa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>`);
  return { w: cx + 260, h: yS + 40 };
}
