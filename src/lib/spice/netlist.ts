/**
 * Schéma (éditeur 2D) → netlist SPICE + vérification électrique (ERC). Fonctions pures, testées.
 * Les valeurs saisies sont filtrées : aucune directive SPICE (lignes commençant par « . », retours à la ligne,
 * inclusions) ne peut être injectée depuis l'interface.
 */
export type PartType = "R" | "C" | "L" | "V" | "I" | "D" | "GND" | "Z" | "Q" | "QP" | "M" | "MP" | "OA" | "AM" | "LBL";
export const PART_TYPES = ["R", "C", "L", "V", "I", "D", "GND", "Z", "Q", "QP", "M", "MP", "OA", "AM", "LBL"] as const;

/** Familles de la bibliothèque (palette de l'éditeur). */
export const PART_GROUPS: { label: string; types: PartType[] }[] = [
  { label: "Passifs", types: ["R", "C", "L"] },
  { label: "Sources et générateurs", types: ["V", "I"] },
  { label: "Semi-conducteurs", types: ["D", "Z", "Q", "QP", "M", "MP"] },
  { label: "Circuits intégrés", types: ["OA"] },
  { label: "Mesure et repérage", types: ["AM", "LBL", "GND"] },
];

export const PART_INFO: Record<PartType, { pins: number; label: string; defaultValue: string; unitHint: string; pinNames?: string[]; modelKind?: "D" | "NPN" | "PNP" | "NMOS" | "PMOS"; modelHint?: string }> = {
  R: { pins: 2, label: "Résistance", defaultValue: "1k", unitHint: "Ω (ex. 1k, 4.7k, 220)" },
  C: { pins: 2, label: "Condensateur", defaultValue: "1u", unitHint: "F (ex. 100n, 1u)" },
  L: { pins: 2, label: "Bobine", defaultValue: "1m", unitHint: "H (ex. 10u, 1m)" },
  V: { pins: 2, label: "Source de tension", defaultValue: "DC 5", unitHint: "DC 5 · PULSE(0 5 0 1u 1u 1m 2m) · SIN(0 1 1k) · DC 0 AC 1" },
  I: { pins: 2, label: "Source de courant", defaultValue: "DC 1m", unitHint: "A (ex. DC 1m)" },
  D: { pins: 2, label: "Diode (modèle par défaut ngspice)", defaultValue: "", unitHint: "anode = broche 1, cathode = broche 2" },
  GND: { pins: 1, label: "Masse (nœud 0)", defaultValue: "", unitHint: "" },
  Z: { pins: 2, label: "Diode Zener", defaultValue: "5.1", unitHint: "tension Zener BV en volts (fiche du composant)", pinNames: ["Anode", "Cathode"], modelKind: "D", modelHint: "autres paramètres du modèle de diode (IS, N, RS, IBV…)" },
  Q: { pins: 3, label: "Transistor NPN", defaultValue: "", unitHint: "", pinNames: ["C (collecteur)", "B (base)", "E (émetteur)"], modelKind: "NPN", modelHint: "paramètres du modèle Gummel-Poon du fabricant (BF, IS, VAF…) ; vide = modèle par défaut de ngspice" },
  QP: { pins: 3, label: "Transistor PNP", defaultValue: "", unitHint: "", pinNames: ["C (collecteur)", "B (base)", "E (émetteur)"], modelKind: "PNP", modelHint: "paramètres du modèle du fabricant ; vide = modèle par défaut de ngspice" },
  M: { pins: 3, label: "MOSFET canal N", defaultValue: "", unitHint: "", pinNames: ["D (drain)", "G (grille)", "S (source, substrat relié)"], modelKind: "NMOS", modelHint: "paramètres niveau 1 (VTO, KP, LAMBDA…) de la fiche ; vide = valeurs par défaut de ngspice" },
  MP: { pins: 3, label: "MOSFET canal P", defaultValue: "", unitHint: "", pinNames: ["D (drain)", "G (grille)", "S (source, substrat relié)"], modelKind: "PMOS", modelHint: "paramètres niveau 1 (VTO négatif, KP…) ; vide = valeurs par défaut de ngspice" },
  OA: { pins: 3, label: "Amplificateur opérationnel idéal", defaultValue: "100k", unitHint: "gain en boucle ouverte (modèle idéal : source commandée, sans saturation ni limite de bande)", pinNames: ["+ (non inverseuse)", "− (inverseuse)", "Sortie"] },
  AM: { pins: 2, label: "Ampèremètre", defaultValue: "", unitHint: "mesure du courant de la broche 1 vers la broche 2 (source de 0 V)" },
  LBL: { pins: 1, label: "Étiquette de nœud (point de mesure)", defaultValue: "out", unitHint: "nom du nœud (lettres, chiffres, _) ; deux étiquettes de même nom sont reliées" },
};
/** Position des broches par rapport au centre du symbole (rotation 0). */
export const PIN_OFFSETS: Record<PartType, [number, number][]> = {
  R: [[-40, 0], [40, 0]], C: [[-40, 0], [40, 0]], L: [[-40, 0], [40, 0]], V: [[-40, 0], [40, 0]], I: [[-40, 0], [40, 0]], D: [[-40, 0], [40, 0]], Z: [[-40, 0], [40, 0]], AM: [[-40, 0], [40, 0]],
  GND: [[0, -20]], LBL: [[-20, 0]],
  Q: [[20, -40], [-40, 0], [20, 40]], QP: [[20, -40], [-40, 0], [20, 40]], M: [[20, -40], [-40, 0], [20, 40]], MP: [[20, -40], [-40, 0], [20, 40]],
  OA: [[-40, -20], [-40, 20], [40, 0]],
};
const MODEL_PARAMS = /^(\s*[A-Za-z][A-Za-z0-9]{0,9}\s*=\s*[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?(meg|[fpnumkgt])?\s*)*$/i;
/** Paramètres de modèle saisis (NOM=valeur…) : seule forme acceptée, aucune directive possible. */
export const validModel = (m: string | undefined) => !m || (m.length <= 300 && !/[\n\r()*;]/.test(m) && MODEL_PARAMS.test(m));

export interface Part { id: string; type: PartType; x: number; y: number; rot: number; value: string; model?: string }
export interface WireEnd { part: string; pin: number }
export interface Wire { a: WireEnd; b: WireEnd }
export interface Graph { parts: Part[]; wires: Wire[] }

export type Analysis =
  | { kind: "op" }
  | { kind: "tran"; step: string; stop: string }
  | { kind: "dc"; source: string; start: string; stop: string; step: string }
  | { kind: "ac"; points: number; fstart: string; fstop: string };

export interface Issue { level: "error" | "warning"; message: string; part?: string }

const NUM = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?(meg|[fpnumkgt])?[a-z]*$/i;
const SOURCE = /^(dc\s+\S+(\s+ac\s+\S+)?|ac\s+\S+|\S+|(pulse|sin|pwl|exp)\s*\([0-9eE+\-.\sa-zA-Z,]*\)(\s+ac\s+\S+)?|dc\s+\S+\s+(pulse|sin)\s*\([0-9eE+\-.\sa-zA-Z,]*\))$/i;

export function validValue(type: PartType, v: string): boolean {
  if (/[\n\r;*]/.test(v) || v.trim().startsWith(".")) return false;
  const s = v.trim();
  if (type === "D" || type === "GND" || type === "Q" || type === "QP" || type === "M" || type === "MP" || type === "AM") return true;
  if (type === "LBL") return validId(s);
  if (type === "V" || type === "I") return SOURCE.test(s) && s.split(/\s+|[(),]/).filter(Boolean).every((t) => /^(dc|ac|pulse|sin|pwl|exp)$/i.test(t) || NUM.test(t));
  return NUM.test(s);
}

export const validId = (id: string) => /^[A-Za-z][A-Za-z0-9_]{0,15}$/.test(id);

/** Calcule les nœuds électriques (union-find). La masse impose le nœud « 0 ». */
export function nets(g: Graph): Map<string, string> {
  const parent = new Map<string, string>();
  const key = (p: string, i: number) => `${p}:${i}`;
  const find = (k: string): string => { let r = k; while (parent.get(r) !== r) r = parent.get(r)!; let c = k; while (parent.get(c) !== r) { const n = parent.get(c)!; parent.set(c, r); c = n; } return r; };
  for (const p of g.parts) for (let i = 0; i < PART_INFO[p.type].pins; i++) parent.set(key(p.id, i), key(p.id, i));
  for (const w of g.wires) {
    const a = key(w.a.part, w.a.pin), b = key(w.b.part, w.b.pin);
    if (parent.has(a) && parent.has(b)) parent.set(find(a), find(b));
  }
  const byLabel = new Map<string, string>();
  for (const p of g.parts) if (p.type === "LBL" && validId(p.value.trim())) {
    const k = key(p.id, 0), name = p.value.trim().toLowerCase();
    if (byLabel.has(name)) parent.set(find(k), find(byLabel.get(name)!)); else byLabel.set(name, k);
  }
  const groundRoots = new Set(g.parts.filter((p) => p.type === "GND").map((p) => find(key(p.id, 0))));
  const names = new Map<string, string>();
  for (const [name, k] of byLabel) if (!groundRoots.has(find(k)) && !names.has(find(k))) names.set(find(k), name === "0" ? "n_0" : name);
  let n = 1;
  const out = new Map<string, string>();
  for (const k of parent.keys()) {
    const r = find(k);
    if (!names.has(r)) names.set(r, groundRoots.has(r) ? "0" : `n${n++}`);
    out.set(k, names.get(r)!);
  }
  return out;
}

export function erc(g: Graph): Issue[] {
  const issues: Issue[] = [];
  const ids = new Set<string>();
  for (const p of g.parts) {
    if (!validId(p.id)) issues.push({ level: "error", message: `Identifiant invalide « ${p.id} »`, part: p.id });
    if (ids.has(p.id)) issues.push({ level: "error", message: `Identifiant en double « ${p.id} »`, part: p.id });
    ids.add(p.id);
    if (!validValue(p.type, p.value)) issues.push({ level: "error", message: `Valeur invalide pour ${p.id} : « ${p.value} » (${PART_INFO[p.type].unitHint})`, part: p.id });
    if (!validModel(p.model)) issues.push({ level: "error", message: `Paramètres de modèle invalides pour ${p.id} (forme attendue : NOM=valeur NOM=valeur)`, part: p.id });
  }
  if (!g.parts.some((p) => p.type === "GND")) issues.push({ level: "error", message: "Aucune masse : placez une masse (référence 0 V)" });
  if (!g.parts.some((p) => p.type === "V" || p.type === "I")) issues.push({ level: "error", message: "Aucune source : le circuit n'est pas alimenté" });
  const nm = nets(g);
  const count = new Map<string, number>();
  const connected = new Set<string>();
  for (const w of g.wires) { connected.add(`${w.a.part}:${w.a.pin}`); connected.add(`${w.b.part}:${w.b.pin}`); }
  for (const p of g.parts) {
    if (p.type === "GND" || p.type === "LBL") continue;
    for (let i = 0; i < PART_INFO[p.type].pins; i++) {
      const k = `${p.id}:${i}`;
      if (!connected.has(k)) issues.push({ level: "error", message: `Broche ${i + 1} de ${p.id} non connectée`, part: p.id });
      const n = nm.get(k)!;
      count.set(n, (count.get(n) ?? 0) + 1);
    }
    if (p.type === "OA" && nm.get(`${p.id}:2`) === "0") issues.push({ level: "error", message: `Sortie de l'amplificateur ${p.id} reliée à la masse`, part: p.id });
    if (PART_INFO[p.type].pins === 2 && p.type !== "AM" && nm.get(`${p.id}:0`) === nm.get(`${p.id}:1`)) {
      issues.push({ level: p.type === "V" ? "error" : "warning", message: p.type === "V" ? `Source ${p.id} en court-circuit (ses deux broches sur le même nœud)` : `${p.id} court-circuité (ses deux broches sur le même nœud)`, part: p.id });
    }
  }
  for (const p of g.parts) if (p.type === "LBL") { const n = nm.get(`${p.id}:0`)!; count.set(n, (count.get(n) ?? 0) + 1); }
  for (const [n, c] of count) if (c < 2 && n !== "0") issues.push({ level: "warning", message: `Nœud ${n} relié à une seule broche (flottant)` });
  return issues;
}

const modelName = (p: Part) => `M_${p.id}`;
const lineOf = (p: Part, n: (i: number) => string) => {
  const a = n(0), b = n(1);
  switch (p.type) {
    case "R": case "C": case "L": return `${p.type}${p.id} ${a} ${b} ${p.value.trim()}`;
    case "V": case "I": return `${p.type}${p.id} ${a} ${b} ${p.value.trim()}`;
    case "D": return `D${p.id} ${a} ${b} ${p.model?.trim() ? modelName(p) : "DDEFAULT"}`;
    case "Z": return `D${p.id} ${a} ${b} ${modelName(p)}`;
    case "Q": case "QP": return `Q${p.id} ${n(0)} ${n(1)} ${n(2)} ${modelName(p)}`;
    case "M": case "MP": return `M${p.id} ${n(0)} ${n(1)} ${n(2)} ${n(2)} ${modelName(p)}`;
    case "OA": return `E${p.id} ${n(2)} 0 ${n(0)} ${n(1)} ${p.value.trim()}`;
    case "AM": return `V${p.id} ${a} ${b} DC 0`;
    default: return null;
  }
};
/** Carte de modèle d'un composant (paramètres saisis par l'utilisateur, sinon valeurs par défaut de ngspice). */
function modelLine(p: Part): string | null {
  const params = (p.model ?? "").trim();
  switch (p.type) {
    case "D": return params ? `.model ${modelName(p)} D(${params})` : null;
    case "Z": return `.model ${modelName(p)} D(BV=${p.value.trim()}${params ? ` ${params}` : ""})`;
    case "Q": return `.model ${modelName(p)} NPN(${params})`;
    case "QP": return `.model ${modelName(p)} PNP(${params})`;
    case "M": return `.model ${modelName(p)} NMOS(LEVEL=1${params ? ` ${params}` : ""})`;
    case "MP": return `.model ${modelName(p)} PMOS(LEVEL=1${params ? ` ${params}` : ""})`;
    default: return null;
  }
}

export function analysisLine(an: Analysis): string {
  const ok = (s: string) => NUM.test(s.trim());
  switch (an.kind) {
    case "op": return ".op";
    case "tran": if (!ok(an.step) || !ok(an.stop)) throw new Error("Pas ou durée de simulation invalide"); return `.tran ${an.step} ${an.stop}`;
    case "dc": if (!validId(an.source) || ![an.start, an.stop, an.step].every(ok)) throw new Error("Balayage DC invalide"); return `.dc V${an.source} ${an.start} ${an.stop} ${an.step}`;
    case "ac": if (!Number.isInteger(an.points) || an.points < 1 || an.points > 1000 || !ok(an.fstart) || !ok(an.fstop)) throw new Error("Analyse AC invalide"); return `.ac dec ${an.points} ${an.fstart} ${an.fstop}`;
  }
}

/** Génère la netlist (refuse si l'ERC contient des erreurs). */
export function toNetlist(g: Graph, an: Analysis, title = "XAM-XAM LAB"): { netlist: string; issues: Issue[] } {
  const issues = erc(g);
  if (issues.some((i) => i.level === "error")) return { netlist: "", issues };
  const nm = nets(g);
  const lines = [`* ${title.replace(/[\n\r]/g, " ").slice(0, 80)}`];
  for (const p of g.parts) {
    const l = lineOf(p, (i) => nm.get(`${p.id}:${i}`) ?? "0");
    if (l) lines.push(l);
  }
  for (const p of g.parts) { const m = modelLine(p); if (m) lines.push(m); }
  if (g.parts.some((p) => p.type === "D" && !p.model?.trim())) lines.push(".model DDEFAULT D");
  lines.push(analysisLine(an), ".end");
  return { netlist: lines.join("\n"), issues };
}
