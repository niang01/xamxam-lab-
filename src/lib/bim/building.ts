/**
 * Maquette de bâtiment (BIM) — fonctions pures, testées : niveaux, murs (axe, épaisseur, hauteur), portes et fenêtres
 * logées dans les murs, dalles (contour polygonal), escaliers droits, toiture (terrasse ou deux versants).
 * Calculs : longueurs, surfaces et volumes (métrés), contrôles géométriques (ouverture hors du mur, chevauchements),
 * vérification d'un escalier par la relation de Blondel 2h + g (règle d'usage : 0,60 à 0,64 m, à confirmer selon le
 * règlement applicable), cotations. Exports : IFC4 (STEP, ISO 10303-21) et DXF R12.
 * Unités : mètres. Repère : x vers l'est, y vers le nord, z vers le haut.
 */

export type XY = [number, number];
export interface Level { id: string; name: string; elevation: number; height: number }
export interface Wall { id: string; level: string; a: XY; b: XY; thickness: number; height: number; name?: string }
export interface Opening { id: string; wall: string; kind: "door" | "window"; offset: number; width: number; height: number; sill: number }
export interface Slab { id: string; level: string; points: XY[]; thickness: number }
export interface Stair { id: string; level: string; x: number; y: number; rot: number; width: number; risers: number; going: number }
export interface Roof { kind: "flat" | "gable"; thickness: number; overhang: number; pitch: number }
export interface Building { name: string; levels: Level[]; walls: Wall[]; openings: Opening[]; slabs: Slab[]; stairs: Stair[]; roof: Roof | null }

export const len = (w: { a: XY; b: XY }) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export function levelOf(b: Building, id: string): Level { const l = b.levels.find((x) => x.id === id); if (!l) throw new Error(`Niveau inconnu : ${id}`); return l; }

/** Bâtiment d'exemple : rez-de-chaussée 10 × 8 m, murs de 0,20 m, une porte, deux fenêtres, dalle, toiture terrasse. */
export function sampleBuilding(): Building {
  const L = "rdc";
  const walls: Wall[] = [
    { id: "M1", level: L, a: [0, 0], b: [10, 0], thickness: 0.2, height: 2.8 },
    { id: "M2", level: L, a: [10, 0], b: [10, 8], thickness: 0.2, height: 2.8 },
    { id: "M3", level: L, a: [10, 8], b: [0, 8], thickness: 0.2, height: 2.8 },
    { id: "M4", level: L, a: [0, 8], b: [0, 0], thickness: 0.2, height: 2.8 },
  ];
  return {
    name: "Bâtiment", levels: [{ id: L, name: "Rez-de-chaussée", elevation: 0, height: 2.8 }], walls,
    openings: [
      { id: "P1", wall: "M1", kind: "door", offset: 4.5, width: 0.9, height: 2.1, sill: 0 },
      { id: "F1", wall: "M2", kind: "window", offset: 2, width: 1.2, height: 1.2, sill: 0.9 },
      { id: "F2", wall: "M3", kind: "window", offset: 3, width: 1.2, height: 1.2, sill: 0.9 },
    ],
    slabs: [{ id: "D1", level: L, points: [[-0.1, -0.1], [10.1, -0.1], [10.1, 8.1], [-0.1, 8.1]], thickness: 0.2 }],
    stairs: [], roof: { kind: "flat", thickness: 0.2, overhang: 0.3, pitch: 0 },
  };
}

/** Aire d'un polygone (formule du lacet). */
export function polygonArea(p: XY[]): number { let s = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; s += x1 * y2 - x2 * y1; } return Math.abs(s) / 2; }

export interface Issue { level: "error" | "warning"; text: string; ref?: string }
/** Contrôles géométriques et réglementaires d'usage (sans seuil normatif inventé). */
export function check(b: Building): Issue[] {
  const out: Issue[] = [];
  for (const w of b.walls) {
    if (len(w) < 1e-6) out.push({ level: "error", text: `${w.id} : mur de longueur nulle`, ref: w.id });
    if (!(w.thickness > 0) || !(w.height > 0)) out.push({ level: "error", text: `${w.id} : épaisseur et hauteur doivent être positives`, ref: w.id });
    if (!b.levels.some((l) => l.id === w.level)) out.push({ level: "error", text: `${w.id} : niveau inconnu`, ref: w.id });
  }
  for (const o of b.openings) {
    const w = b.walls.find((x) => x.id === o.wall);
    if (!w) { out.push({ level: "error", text: `${o.id} : mur hôte introuvable`, ref: o.id }); continue; }
    if (o.offset < 0 || o.offset + o.width > len(w) + 1e-9) out.push({ level: "error", text: `${o.id} : dépasse la longueur du mur ${w.id}`, ref: o.id });
    if (o.sill < 0 || o.sill + o.height > w.height + 1e-9) out.push({ level: "error", text: `${o.id} : dépasse la hauteur du mur ${w.id}`, ref: o.id });
    for (const p of b.openings) if (p.id < o.id && p.wall === o.wall && p.offset < o.offset + o.width && o.offset < p.offset + p.width && p.sill < o.sill + o.height && o.sill < p.sill + p.height)
      out.push({ level: "error", text: `${p.id} et ${o.id} se chevauchent dans ${w.id}`, ref: o.id });
  }
  for (const s of b.slabs) if (s.points.length < 3 || polygonArea(s.points) < 1e-6) out.push({ level: "error", text: `${s.id} : contour de dalle invalide`, ref: s.id });
  for (const s of b.stairs) { const c = stairCheck(b, s); if (c.blondel < 0.6 || c.blondel > 0.64) out.push({ level: "warning", text: `${s.id} : 2h + g = ${c.blondel.toFixed(3)} m, hors de la plage d'usage 0,60–0,64 m (relation de Blondel)`, ref: s.id }); }
  return out;
}

/** Escalier droit : hauteur de marche h = hauteur d'étage / nombre de contremarches ; giron g ; relation de Blondel. */
export function stairCheck(b: Building, s: Stair): { riser: number; going: number; blondel: number; run: number; rise: number } {
  const rise = levelOf(b, s.level).height, riser = rise / s.risers;
  return { riser: r3(riser), going: s.going, blondel: r3(2 * riser + s.going), run: r3(s.going * (s.risers - 1)), rise };
}

/** Profil latéral d'une volée droite (u le long de la montée, v vers le haut) : marches, bande d'arrivée d'un giron
 * (appui sur le palier, choix de modélisation), sous-face parallèle à la pente (bloc plein si moins de 3 contremarches). */
export function stairProfile(b: Building, s: Stair): XY[] {
  const c = stairCheck(b, s), prof: XY[] = [[0, 0]];
  for (let i = 1; i <= s.risers; i++) { prof.push([(i - 1) * s.going, i * c.riser]); if (i < s.risers) prof.push([i * s.going, i * c.riser]); }
  prof.push([c.run + s.going, s.risers * c.riser]);
  if (s.risers >= 3) prof.push([c.run + s.going, (s.risers - 1) * c.riser], [s.going, 0]); else prof.push([c.run + s.going, 0]);
  return prof;
}

export interface Quantities {
  walls: { id: string; length: number; grossArea: number; openingsArea: number; netArea: number; volume: number }[];
  totals: { wallLength: number; wallNetArea: number; wallVolume: number; slabArea: number; slabVolume: number; doors: number; windows: number; roofArea: number | null };
  notes: string[];
}
/** Métré : surfaces sur une face, volumes à l'axe (les recouvrements aux angles sont comptés deux fois, signalé). */
export function quantities(b: Building): Quantities {
  const walls = b.walls.map((w) => {
    const L = len(w), op = b.openings.filter((o) => o.wall === w.id).reduce((s, o) => s + o.width * o.height, 0);
    return { id: w.id, length: r3(L), grossArea: r3(L * w.height), openingsArea: r3(op), netArea: r3(L * w.height - op), volume: r3((L * w.height - op) * w.thickness) };
  });
  const slabArea = b.slabs.reduce((s, x) => s + polygonArea(x.points), 0), slabVolume = b.slabs.reduce((s, x) => s + polygonArea(x.points) * x.thickness, 0);
  const roof = roofGeometry(b);
  return {
    walls,
    totals: { wallLength: r3(walls.reduce((s, w) => s + w.length, 0)), wallNetArea: r3(walls.reduce((s, w) => s + w.netArea, 0)), wallVolume: r3(walls.reduce((s, w) => s + w.volume, 0)),
      slabArea: r3(slabArea), slabVolume: r3(slabVolume), doors: b.openings.filter((o) => o.kind === "door").length, windows: b.openings.filter((o) => o.kind === "window").length,
      roofArea: roof ? r3(roof.area) : null },
    notes: ["Longueurs de murs mesurées à l'axe : les recouvrements aux angles sont comptés dans chaque mur", "Surfaces de murs sur une face, ouvertures déduites"],
  };
}

/** Emprise des murs du niveau le plus haut (rectangle englobant), base de la toiture. */
export function footprintBox(b: Building) {
  if (!b.walls.length) return null;
  const top = [...b.levels].sort((x, y) => y.elevation - x.elevation)[0];
  const ws = b.walls.filter((w) => w.level === top.id); if (!ws.length) return null;
  const xs = ws.flatMap((w) => [w.a[0], w.b[0]]), ys = ws.flatMap((w) => [w.a[1], w.b[1]]), t = Math.max(...ws.map((w) => w.thickness)) / 2;
  return { x0: Math.min(...xs) - t, y0: Math.min(...ys) - t, x1: Math.max(...xs) + t, y1: Math.max(...ys) + t, z: top.elevation + top.height, level: top };
}
/** Toiture : terrasse (dalle débordante) ou deux versants (faîtage parallèle à x). Aire = surface de couverture. */
export function roofGeometry(b: Building) {
  const f = footprintBox(b); if (!f || !b.roof) return null;
  const o = b.roof.overhang, x0 = f.x0 - o, x1 = f.x1 + o, y0 = f.y0 - o, y1 = f.y1 + o;
  if (b.roof.kind === "flat") return { kind: "flat" as const, x0, x1, y0, y1, z: f.z, ridge: f.z, area: (x1 - x0) * (y1 - y0) };
  const half = (f.y1 - f.y0) / 2, a = (b.roof.pitch * Math.PI) / 180, ridge = f.z + half * Math.tan(a);
  const slope = (half + o) / Math.cos(a);   // longueur de rampant, débord compris
  return { kind: "gable" as const, x0, x1, y0, y1, z: f.z, ridge, area: 2 * slope * (x1 - x0), eaveDrop: o * Math.tan(a), yr: (f.y0 + f.y1) / 2 };
}

/** Cotations des murs (longueur à l'axe), placées du côté opposé au centre du niveau (à l'extérieur du bâtiment). */
export function wallDimensions(b: Building, levelId: string, offset = 0.6) {
  const ws = b.walls.filter((w) => w.level === levelId);
  const cx = ws.reduce((s, w) => s + w.a[0] + w.b[0], 0) / (2 * ws.length || 1), cy = ws.reduce((s, w) => s + w.a[1] + w.b[1], 0) / (2 * ws.length || 1);
  return ws.map((w) => {
    const L = len(w); let nx = -(w.b[1] - w.a[1]) / L, ny = (w.b[0] - w.a[0]) / L;
    const mx = (w.a[0] + w.b[0]) / 2, my = (w.a[1] + w.b[1]) / 2;
    if (nx * (cx - mx) + ny * (cy - my) > 0) { nx = -nx; ny = -ny; }
    const d = w.thickness / 2 + offset;
    return { id: w.id, a: [w.a[0] + nx * d, w.a[1] + ny * d] as XY, b: [w.b[0] + nx * d, w.b[1] + ny * d] as XY, text: `${L.toFixed(2)} m` };
  });
}

/** Contour (4 sommets) d'un mur en plan. */
export function wallOutline(w: Wall): XY[] {
  const L = len(w), ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L, nx = -uy * w.thickness / 2, ny = ux * w.thickness / 2;
  return [[w.a[0] + nx, w.a[1] + ny], [w.b[0] + nx, w.b[1] + ny], [w.b[0] - nx, w.b[1] - ny], [w.a[0] - nx, w.a[1] - ny]];
}
/** Point le long d'un mur. */
export function along(w: Wall, d: number): XY { const L = len(w); return [w.a[0] + ((w.b[0] - w.a[0]) * d) / L, w.a[1] + ((w.b[1] - w.a[1]) * d) / L]; }

// ── IFC4 (ISO 10303-21) ───────────────────────────────────────────────────────────────────────────────────────
const B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
/** GlobalId IFC (22 caractères) déterministe, dérivé d'une graine (FNV-1a 128 bits). */
export function ifcGuid(seed: string): string {
  let h = 0x6c62272e07bb014262b821756295c58dn; const P = 0x0000000001000000000000000000013bn, M = (1n << 128n) - 1n;
  for (const c of new TextEncoder().encode(seed)) { h ^= BigInt(c); h = (h * P) & M; }
  let s = ""; for (let i = 0; i < 22; i++) { s = B64[Number(h & 63n)] + s; h >>= 6n; }
  return s;
}
/** Chaîne STEP : apostrophes doublées, caractères non ASCII en \X2\…\X0\. */
export function stepString(s: string): string {
  let o = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === "'") o += "''"; else if (ch === "\\") o += "\\\\"; else if (c >= 0x20 && c < 0x7f) o += ch;
    else { const u = c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 0x3ff)] : [c]; o += "\\X2\\" + u.map((x) => x.toString(16).toUpperCase().padStart(4, "0")).join("") + "\\X0\\"; }
  }
  return `'${o}'`;
}
const f = (v: number) => { const s = (Math.round(v * 1e6) / 1e6).toString(); return /[.eE]/.test(s) ? s : s + "."; };

export function toIfc(b: Building, opts: { fileName?: string; timestamp?: string } = {}): string {
  const L: string[] = []; let n = 0;
  const e = (s: string) => { n++; L.push(`#${n}=${s};`); return `#${n}`; };
  const g = (k: string) => `'${ifcGuid(`${b.name}/${k}`)}'`;
  const pt = (x: number, y: number, z?: number) => e(z == null ? `IFCCARTESIANPOINT((${f(x)},${f(y)}))` : `IFCCARTESIANPOINT((${f(x)},${f(y)},${f(z)}))`);
  const dir = (x: number, y: number, z?: number) => e(z == null ? `IFCDIRECTION((${f(x)},${f(y)}))` : `IFCDIRECTION((${f(x)},${f(y)},${f(z)}))`);
  const ax3 = (o: [number, number, number], z?: [number, number, number], x?: [number, number, number]) => e(`IFCAXIS2PLACEMENT3D(${pt(...o)},${z ? dir(...z) : "$"},${x ? dir(...x) : "$"})`);
  const lp = (rel: string | null, a: string) => e(`IFCLOCALPLACEMENT(${rel ?? "$"},${a})`);

  const org = e(`IFCORGANIZATION($,'XAM-XAM LAB',$,$,$)`);
  const person = e(`IFCPERSON($,$,'',$,$,$,$,$)`);
  const po = e(`IFCPERSONANDORGANIZATION(${person},${org},$)`);
  const app = e(`IFCAPPLICATION(${org},'1.0','XAM-XAM LAB','XAMXAM')`);
  const oh = e(`IFCOWNERHISTORY(${po},${app},$,.NOCHANGE.,$,$,$,0)`);
  const units = e(`IFCUNITASSIGNMENT((${e("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)")},${e("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)")},${e("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)")},${e("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)")}))`);
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax3([0, 0, 0])},$)`);
  const body = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const project = e(`IFCPROJECT(${g("project")},${oh},${stepString(b.name)},$,$,$,$,(${ctx}),${units})`);
  const sitePl = lp(null, ax3([0, 0, 0]));
  const site = e(`IFCSITE(${g("site")},${oh},'Site',$,$,${sitePl},$,$,.ELEMENT.,$,$,$,$,$)`);
  const bldPl = lp(sitePl, ax3([0, 0, 0]));
  const bld = e(`IFCBUILDING(${g("building")},${oh},${stepString(b.name)},$,$,${bldPl},$,$,.ELEMENT.,$,$,$)`);
  e(`IFCRELAGGREGATES(${g("agg-project")},${oh},$,$,${project},(${site}))`);
  e(`IFCRELAGGREGATES(${g("agg-site")},${oh},$,$,${site},(${bld}))`);
  const zUp: [number, number, number] = [0, 0, 1];
  const solid = (profile: string, pos: string, depth: number) => e(`IFCEXTRUDEDAREASOLID(${profile},${pos},${dir(0, 0, 1)},${f(depth)})`);
  const shape = (items: string[]) => e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${items.join(",")}))`)}))`);
  const rect = (cx: number, cy: number, x: number, y: number) => e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${e(`IFCAXIS2PLACEMENT2D(${pt(cx, cy)},$)`)},${f(x)},${f(y)})`);
  const poly = (p: XY[]) => e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${e(`IFCPOLYLINE((${[...p, p[0]].map(([x, y]) => pt(x, y)).join(",")}))`)})`);

  const storeys: string[] = [];
  for (const lv of b.levels) {
    const stPl = lp(bldPl, ax3([0, 0, lv.elevation]));
    const st = e(`IFCBUILDINGSTOREY(${g(`storey/${lv.id}`)},${oh},${stepString(lv.name)},$,$,${stPl},$,$,.ELEMENT.,${f(lv.elevation)})`);
    storeys.push(st);
    const contained: string[] = [];
    for (const w of b.walls.filter((x) => x.level === lv.id)) {
      const Lw = len(w), ux = (w.b[0] - w.a[0]) / Lw, uy = (w.b[1] - w.a[1]) / Lw;
      const wPl = lp(stPl, ax3([w.a[0], w.a[1], 0], zUp, [ux, uy, 0]));
      const wall = e(`IFCWALL(${g(`wall/${w.id}`)},${oh},${stepString(w.name ?? w.id)},$,$,${wPl},${shape([solid(rect(Lw / 2, 0, Lw, w.thickness), ax3([0, 0, 0]), w.height)])},${stepString(w.id)},.STANDARD.)`);
      contained.push(wall);
      for (const o of b.openings.filter((x) => x.wall === w.id)) {
        const oPl = lp(wPl, ax3([o.offset, 0, o.sill]));
        const op = e(`IFCOPENINGELEMENT(${g(`opening/${o.id}`)},${oh},${stepString(`Réservation ${o.id}`)},$,$,${oPl},${shape([solid(rect(o.width / 2, 0, o.width, w.thickness + 0.1), ax3([0, 0, 0]), o.height)])},$,.OPENING.)`);
        e(`IFCRELVOIDSELEMENT(${g(`void/${o.id}`)},${oh},$,$,${wall},${op})`);
        const fPl = lp(oPl, ax3([0, 0, 0]));
        const fill = shape([solid(rect(o.width / 2, 0, o.width, Math.min(0.06, w.thickness)), ax3([0, 0, 0]), o.height)]);
        const el = o.kind === "door"
          ? e(`IFCDOOR(${g(`door/${o.id}`)},${oh},${stepString(`Porte ${o.id}`)},$,$,${fPl},${fill},${stepString(o.id)},${f(o.height)},${f(o.width)},.DOOR.,.SINGLE_SWING_LEFT.,$)`)
          : e(`IFCWINDOW(${g(`window/${o.id}`)},${oh},${stepString(`Fenêtre ${o.id}`)},$,$,${fPl},${fill},${stepString(o.id)},${f(o.height)},${f(o.width)},.WINDOW.,.SINGLE_PANEL.,$)`);
        e(`IFCRELFILLSELEMENT(${g(`fill/${o.id}`)},${oh},$,$,${op},${el})`);
        contained.push(el);
      }
    }
    for (const s of b.slabs.filter((x) => x.level === lv.id)) {
      const sPl = lp(stPl, ax3([0, 0, -s.thickness]));
      contained.push(e(`IFCSLAB(${g(`slab/${s.id}`)},${oh},${stepString(`Dalle ${s.id}`)},$,$,${sPl},${shape([solid(poly(s.points), ax3([0, 0, 0]), s.thickness)])},${stepString(s.id)},.FLOOR.)`));
    }
    for (const s of b.stairs.filter((x) => x.level === lv.id)) {
      const a = (s.rot * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
      const prof = stairProfile(b, s);
      const stPl2 = lp(stPl, ax3([s.x, s.y, 0], [dy, -dx, 0], [dx, dy, 0]));
      contained.push(e(`IFCSTAIR(${g(`stair/${s.id}`)},${oh},${stepString(`Escalier ${s.id}`)},$,$,${stPl2},${shape([solid(poly(prof), ax3([0, 0, 0]), s.width)])},${stepString(s.id)},.STRAIGHT_RUN_STAIR.)`));
    }
    const rg = roofGeometry(b);
    if (rg && b.roof && lv.id === footprintBox(b)!.level.id) {
      const t = b.roof.thickness;
      let items: string[], rPl: string;
      if (rg.kind === "flat") { rPl = lp(stPl, ax3([0, 0, lv.height])); items = [solid(rect((rg.x0 + rg.x1) / 2, (rg.y0 + rg.y1) / 2, rg.x1 - rg.x0, rg.y1 - rg.y0), ax3([0, 0, 0]), t)]; }
      else {
        // Deux versants : profils dans le plan (y, z) extrudés selon x.
        const zr = rg.ridge - lv.elevation, ze = lv.height - (rg.eaveDrop ?? 0), dz = t / Math.cos((b.roof.pitch * Math.PI) / 180);
        rPl = lp(stPl, ax3([rg.x0, 0, 0], [1, 0, 0], [0, 1, 0]));
        const south = poly([[rg.y0, ze], [rg.yr!, zr], [rg.yr!, zr + dz], [rg.y0, ze + dz]]), north = poly([[rg.yr!, zr], [rg.y1, ze], [rg.y1, ze + dz], [rg.yr!, zr + dz]]);
        items = [solid(south, ax3([0, 0, 0]), rg.x1 - rg.x0), solid(north, ax3([0, 0, 0]), rg.x1 - rg.x0)];
      }
      contained.push(e(`IFCROOF(${g("roof")},${oh},'Toiture',$,$,${rPl},${shape(items)},$,${rg.kind === "flat" ? ".FLAT_ROOF." : ".GABLE_ROOF."})`));
    }
    if (contained.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${g(`contain/${lv.id}`)},${oh},$,$,(${contained.join(",")}),${st})`);
  }
  if (storeys.length) e(`IFCRELAGGREGATES(${g("agg-building")},${oh},$,$,${bld},(${storeys.join(",")}))`);
  const name = opts.fileName ?? "batiment.ifc", ts = opts.timestamp ?? new Date().toISOString().slice(0, 19);
  return ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME(${stepString(name)},'${ts}',(''),('XAM-XAM LAB'),'XAM-XAM LAB','XAM-XAM LAB','');`, "FILE_SCHEMA(('IFC4'));", "ENDSEC;", "DATA;", ...L, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");
}

// ── DXF R12 (ASCII) ──────────────────────────────────────────────────────────────────────────────────────────
/** Plan d'un niveau en DXF R12 : calques MURS, PORTES, FENETRES, ESCALIERS, COTES, TEXTES (mètres). */
export function toDxf(b: Building, levelId: string): string {
  const L: string[] = [];
  const g = (c: number, v: string | number) => L.push(String(c), typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(4)) : v);
  const ascii = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "?");
  const line = (lay: string, [x1, y1]: XY, [x2, y2]: XY) => { g(0, "LINE"); g(8, lay); g(10, x1); g(20, y1); g(30, 0); g(11, x2); g(21, y2); g(31, 0); };
  const text = (lay: string, [x, y]: XY, h: number, s: string) => { g(0, "TEXT"); g(8, lay); g(10, x); g(20, y); g(30, 0); g(40, h); g(1, ascii(s)); };
  const arc = (lay: string, [x, y]: XY, r: number, a0: number, a1: number) => { g(0, "ARC"); g(8, lay); g(10, x); g(20, y); g(30, 0); g(40, r); g(50, a0); g(51, a1); };
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 6); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, 6);
  for (const [nm, c] of [["MURS", 7], ["PORTES", 3], ["FENETRES", 5], ["ESCALIERS", 6], ["COTES", 1], ["TEXTES", 2]] as const) { g(0, "LAYER"); g(2, nm); g(70, 0); g(62, c); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB"); g(0, "ENDSEC"); g(0, "SECTION"); g(2, "ENTITIES");
  for (const w of b.walls.filter((x) => x.level === levelId)) {
    const ops = b.openings.filter((o) => o.wall === w.id).sort((p, q) => p.offset - q.offset);
    const o4 = wallOutline(w), Lw = len(w), ux = (w.b[0] - w.a[0]) / Lw, uy = (w.b[1] - w.a[1]) / Lw, nx = -uy * w.thickness / 2, ny = ux * w.thickness / 2;
    // Faces du mur interrompues au droit des ouvertures
    const cuts: [number, number][] = []; let d = 0; for (const o of ops) { if (o.offset > d) cuts.push([d, o.offset]); d = Math.max(d, o.offset + o.width); } if (d < Lw) cuts.push([d, Lw]);
    for (const [s, t] of cuts) for (const sg of [1, -1]) { const p = along(w, s), q = along(w, t); line("MURS", [p[0] + sg * nx, p[1] + sg * ny], [q[0] + sg * nx, q[1] + sg * ny]); }
    line("MURS", o4[0], o4[3]); line("MURS", o4[1], o4[2]);
    for (const o of ops) {
      const p = along(w, o.offset), q = along(w, o.offset + o.width);
      for (const pt of [p, q]) line(o.kind === "door" ? "PORTES" : "MURS", [pt[0] + nx, pt[1] + ny], [pt[0] - nx, pt[1] - ny]);
      if (o.kind === "window") { line("FENETRES", p, q); line("FENETRES", [p[0] + nx / 2, p[1] + ny / 2], [q[0] + nx / 2, q[1] + ny / 2]); }
      else { const a = (Math.atan2(uy, ux) * 180) / Math.PI; line("PORTES", p, [p[0] - uy * o.width, p[1] + ux * o.width]); arc("PORTES", p, o.width, a, a + 90); }
      text("TEXTES", [(p[0] + q[0]) / 2 + nx * 3, (p[1] + q[1]) / 2 + ny * 3], 0.15, `${o.id} ${o.width.toFixed(2)}x${o.height.toFixed(2)}`);
    }
  }
  for (const s of b.stairs.filter((x) => x.level === levelId)) {
    const a = (s.rot * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), run = s.going * (s.risers - 1);
    const P = (u: number, v: number): XY => [s.x + dx * u + dy * v, s.y + dy * u - dx * v];
    line("ESCALIERS", P(0, 0), P(run, 0)); line("ESCALIERS", P(0, s.width), P(run, s.width));
    for (let i = 0; i < s.risers; i++) line("ESCALIERS", P(i * s.going, 0), P(i * s.going, s.width));
    text("TEXTES", P(run / 2, s.width / 2), 0.15, `${s.id} ${s.risers} CM`);
  }
  for (const c of wallDimensions(b, levelId)) { line("COTES", c.a, c.b); text("COTES", [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2 + 0.1], 0.2, c.text); }
  const lv = b.levels.find((l) => l.id === levelId); if (lv) text("TEXTES", [0, -2], 0.3, `${b.name} - ${lv.name}`);
  g(0, "ENDSEC"); g(0, "EOF");
  return L.join("\n") + "\n";
}
