/**
 * Étude d'ombrage 3D d'un champ photovoltaïque (fonctions pures, testées) — analyse GÉOMÉTRIQUE et SOLAIRE :
 *  - position du soleil heure par heure (déclinaison de Cooper, angle horaire en temps solaire vrai ; Duffie & Beckman) ;
 *  - obstacles en 3D : parallélépipèdes (bâtiments, murs, acrotères) et cylindres (arbres, poteaux, réservoirs) ;
 *  - champ de modules échantillonné en points sur son plan (inclinaison, orientation, hauteur) ;
 *  - pour chaque heure et chaque point, rayon vers le soleil : point ombré s'il coupe un obstacle ;
 *  - pertes sur le direct pondérées par cos θ (incidence sur le plan des modules) ; pertes sur le diffus par le
 *    masque d'horizon (ciel isotrope vu depuis le centre du champ) ; masque d'horizon par azimut.
 * Repère : x vers l'est, y vers le nord, z vers le haut (mètres). Azimut solaire : 0 = sud, est négatif, ouest positif.
 * C'est une estimation par modèle géométrique : pas de prise en compte du câblage électrique des chaînes (une ombre
 * partielle peut couper une chaîne entière selon les diodes de dérivation), signalé dans les hypothèses.
 */
import { MEAN_DAYS, cosIncidence, declination } from "./solar-geometry";

const RAD = Math.PI / 180;
export type Box = { kind: "box"; name: string; x: number; y: number; w: number; d: number; h: number; z0?: number; rot?: number };
export type Cyl = { kind: "cyl"; name: string; x: number; y: number; r: number; h: number; z0?: number };
export type Obstacle = Box | Cyl;
export interface Field { cx: number; cy: number; z: number; width: number; length: number; tilt: number; azimuth: number }
type V = [number, number, number];

/** Position du soleil : hauteur et azimut (0 = sud, est < 0) pour une latitude, un jour et un angle horaire. */
export function sunPosition(latDeg: number, n: number, omegaDeg: number): { elevation: number; azimuth: number; vector: V } {
  const d = declination(n) * RAD, p = latDeg * RAD, w = omegaDeg * RAD;
  const sinH = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(w);
  const h = Math.asin(Math.max(-1, Math.min(1, sinH)));
  // Vecteur unitaire vers le soleil (x est, y nord, z haut) dans le repère local.
  const east = -Math.cos(d) * Math.sin(w);
  const north = Math.cos(p) * Math.sin(d) - Math.sin(p) * Math.cos(d) * Math.cos(w);
  const up = sinH;
  const az = Math.atan2(-east, -north) / RAD;   // 0 = sud, est négatif, ouest positif
  return { elevation: h / RAD, azimuth: az, vector: [east, north, up] };
}

/** Points d'échantillonnage du champ (grille nu × nv) sur le plan incliné. */
export function fieldPoints(f: Field, nu = 8, nv = 4): V[] {
  const g = f.azimuth * RAD, b = f.tilt * RAD;
  // Axe horizontal du champ (le long des rangées) et axe dans la pente (vers le haut du module).
  // Face du champ tournée vers l'azimut γ : direction horizontale f = (−sin γ, −cos γ).
  const ux: V = [Math.cos(g), -Math.sin(g), 0];                                          // le long des rangées (⊥ f)
  const vy: V = [Math.sin(g) * Math.cos(b), Math.cos(g) * Math.cos(b), Math.sin(b)];    // dans la pente, vers le haut du module
  const out: V[] = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u = ((i + 0.5) / nu - 0.5) * f.width, v = ((j + 0.5) / nv - 0.5) * f.length;
    out.push([f.cx + u * ux[0] + v * vy[0], f.cy + u * ux[1] + v * vy[1], f.z + u * ux[2] + v * vy[2]]);
  }
  return out;
}

/** Intersection d'un rayon (origine o, direction s, t > 0) avec un obstacle. */
export function hits(o: V, s: V, ob: Obstacle): boolean {
  const z0 = ob.z0 ?? 0;
  if (ob.kind === "cyl") {
    const ox = o[0] - ob.x, oy = o[1] - ob.y, a = s[0] ** 2 + s[1] ** 2;
    if (a < 1e-12) return Math.hypot(ox, oy) <= ob.r && o[2] < z0 + ob.h && s[2] > 0 && o[2] >= z0 ? true : false;
    const bq = 2 * (ox * s[0] + oy * s[1]), c = ox ** 2 + oy ** 2 - ob.r ** 2, disc = bq * bq - 4 * a * c;
    if (disc < 0) return false;
    const sq = Math.sqrt(disc);
    for (const t of [(-bq - sq) / (2 * a), (-bq + sq) / (2 * a)]) { if (t <= 1e-6) continue; const z = o[2] + t * s[2]; if (z >= z0 && z <= z0 + ob.h) return true; }
    return false;
  }
  // Parallélépipède éventuellement tourné autour de z : passage dans son repère, puis méthode des « slabs ».
  const r = -(ob.rot ?? 0) * RAD, c = Math.cos(r), si = Math.sin(r);
  const lx = (o[0] - ob.x) * c - (o[1] - ob.y) * si, ly = (o[0] - ob.x) * si + (o[1] - ob.y) * c;
  const dx = s[0] * c - s[1] * si, dy = s[0] * si + s[1] * c;
  const lo: V = [-ob.w / 2, -ob.d / 2, z0], hi: V = [ob.w / 2, ob.d / 2, z0 + ob.h], O: V = [lx, ly, o[2]], D: V = [dx, dy, s[2]];
  let tmin = 1e-6, tmax = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(D[k]) < 1e-12) { if (O[k] < lo[k] || O[k] > hi[k]) return false; continue; }
    let t1 = (lo[k] - O[k]) / D[k], t2 = (hi[k] - O[k]) / D[k]; if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return false;
  }
  return true;
}

/** Fraction ombrée du champ pour une direction du soleil (0 à 1). */
export function shadedFraction(points: V[], sun: V, obstacles: Obstacle[]): number {
  if (sun[2] <= 0) return 1;
  let n = 0; for (const p of points) if (obstacles.some((ob) => hits(p, sun, ob))) n++;
  return n / points.length;
}

/** Masque d'horizon vu du centre du champ : hauteur angulaire maximale des obstacles par azimut (pas en degrés). */
export function horizonMask(f: Field, obstacles: Obstacle[], step = 5): { azimuth: number; elevation: number }[] {
  const out: { azimuth: number; elevation: number }[] = [];
  const o: V = [f.cx, f.cy, f.z];
  for (let az = -180; az < 180; az += step) {
    let lo = 0, hi = 89.9;
    const dir = (el: number): V => { const e = el * RAD, a = az * RAD; return [-Math.cos(e) * Math.sin(a), -Math.cos(e) * Math.cos(a), Math.sin(e)]; };
    if (!obstacles.some((ob) => hits(o, dir(0.05), ob))) { out.push({ azimuth: az, elevation: 0 }); continue; }
    for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (obstacles.some((ob) => hits(o, dir(mid), ob))) lo = mid; else hi = mid; }
    out.push({ azimuth: az, elevation: Math.round(lo * 10) / 10 });
  }
  return out;
}

/** Part du ciel diffus isotrope masquée, vue par le plan des modules (intégration numérique sur l'hémisphère). */
export function diffuseLoss(f: Field, mask: { azimuth: number; elevation: number }[]): number {
  const b = f.tilt * RAD, g = f.azimuth * RAD;
  const n: V = [-Math.sin(b) * Math.sin(g), -Math.sin(b) * Math.cos(g), Math.cos(b)];   // normale du plan (vers le ciel)
  let seen = 0, blocked = 0;
  const step = mask.length ? 360 / mask.length : 5;
  for (const m of mask) for (let el = 0.5; el < 90; el += 1) {
    const e = el * RAD, a = m.azimuth * RAD;
    const s: V = [-Math.cos(e) * Math.sin(a), -Math.cos(e) * Math.cos(a), Math.sin(e)];
    const cos = s[0] * n[0] + s[1] * n[1] + s[2] * n[2];
    if (cos <= 0) continue;
    const w = cos * Math.cos(e) * step;   // élément d'angle solide × cos θ
    seen += w; if (el <= m.elevation) blocked += w;
  }
  return seen > 0 ? blocked / seen : 0;
}

export interface ShadingResult {
  months: { month: number; beamLoss: number; diffuseLoss: number; totalLoss: number | null; hours: { hour: number; elevation: number; azimuth: number; shaded: number }[] }[];
  mask: { azimuth: number; elevation: number }[];
  annualLoss: number | null;
  assumptions: string[];
}
/**
 * Étude complète : jour moyen de chaque mois, pas de `stepMin` minutes en temps solaire vrai. Les pertes totales
 * mensuelles sont pondérées par la part du direct (`beamShare` par mois, issue du calcul d'irradiation du plan) ;
 * sans cette donnée, seules les pertes sur le direct et sur le diffus sont données séparément.
 */
export function shadingStudy(lat: number, f: Field, obstacles: Obstacle[], beamShare?: number[], weights?: number[], stepMin = 15): ShadingResult {
  const pts = fieldPoints(f);
  const mask = horizonMask(f, obstacles);
  const dl = diffuseLoss(f, mask);
  const months = MEAN_DAYS.map((n, m) => {
    let num = 0, den = 0;
    const hours: ShadingResult["months"][number]["hours"] = [];
    for (let minutes = 0; minutes < 24 * 60; minutes += stepMin) {
      const omega = (minutes / 60 - 12) * 15;
      const sp = sunPosition(lat, n, omega);
      if (sp.elevation <= 0) continue;
      const cos = cosIncidence(lat, declination(n), f.tilt, f.azimuth, omega);
      if (cos <= 0) continue;
      const sh = shadedFraction(pts, sp.vector, obstacles);
      num += cos * sh; den += cos;
      if (minutes % 60 === 0) hours.push({ hour: minutes / 60, elevation: Math.round(sp.elevation * 10) / 10, azimuth: Math.round(sp.azimuth * 10) / 10, shaded: Math.round(sh * 1000) / 1000 });
    }
    const beamLoss = den > 0 ? num / den : 0;
    const share = beamShare?.[m];
    return { month: m + 1, beamLoss, diffuseLoss: dl, totalLoss: share != null ? share * beamLoss + (1 - share) * dl : null, hours };
  });
  const ok = months.every((x) => x.totalLoss != null) && weights?.length === 12;
  const annualLoss = ok ? months.reduce((s, x, i) => s + x.totalLoss! * weights![i], 0) / Math.max(1e-9, weights!.reduce((a, b) => a + b, 0)) : null;
  return { months, mask, annualLoss, assumptions: [
    "Jour moyen de chaque mois (Klein), temps solaire vrai, soleil au centre du disque",
    "Direct : fraction de points du champ ombrés, pondérée par cos θ ; diffus : ciel isotrope masqué par l'horizon vu du centre du champ",
    "Les pertes électriques dues au câblage des chaînes et aux diodes de dérivation ne sont pas modélisées (elles peuvent être plus élevées qu'une perte proportionnelle à la surface ombrée)",
    "Obstacles saisis par l'utilisateur (dimensions et positions à relever sur le site)",
  ] };
}
