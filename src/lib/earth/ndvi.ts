/**
 * NDVI Sentinel-2 (niveau 2A, réflectance de surface) — fonctions pures :
 *  - fenêtre de pixels autour d'un point à partir de la transformation affine de la tuile (proj:transform) ;
 *  - réflectance = valeur numérique × échelle + décalage (métadonnées « raster:bands » de chaque bande) ; une réflectance
 *    négative rend le pixel inexploitable (exclu) ;
 *  - NDVI = (PIR − R) / (PIR + R) avec B08 (PIR, 10 m) et B04 (rouge, 10 m) ;
 *  - masque de scène SCL (20 m, rééchantillonné au plus proche) : pixels sans donnée, saturés, ombres de nuages,
 *    nuages (probabilité moyenne et forte) et cirrus exclus. Aucune valeur n'est complétée.
 */
/** Classes SCL exclues (ESA, Sen2Cor) : 0 sans donnée, 1 saturé ou défectueux, 3 ombre de nuage, 8 et 9 nuages, 10 cirrus. */
export const SCL_EXCLUDED = new Set([0, 1, 3, 8, 9, 10]);

export interface Affine { a: number; b: number; c: number; d: number; e: number; f: number }
/** proj:transform STAC [a, b, c, d, e, f] : x = a·col + b·ligne + c ; y = d·col + e·ligne + f. */
export const affine = (t: number[]): Affine => ({ a: t[0], b: t[1], c: t[2], d: t[3], e: t[4], f: t[5] });

/** Fenêtre [col0, ligne0, col1, ligne1) couvrant un carré de demi-côté `half` mètres autour de (x, y), bornée à l'image. */
export function windowAround(t: Affine, shape: [number, number], x: number, y: number, half: number): [number, number, number, number] | null {
  if (t.b !== 0 || t.d !== 0) throw new Error("Transformation tournée non prise en charge");
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6;   // arrondi : évite les erreurs d'arrondi flottant aux bords de pixel
  const col = (v: number) => r6((v - t.c) / t.a), row = (v: number) => r6((v - t.f) / t.e);
  const c0 = Math.max(0, Math.floor(col(x - half))), c1 = Math.min(shape[1], Math.ceil(col(x + half)));
  const r0 = Math.max(0, Math.floor(row(y + half))), r1 = Math.min(shape[0], Math.ceil(row(y - half)));
  return c1 > c0 && r1 > r0 ? [c0, r0, c1, r1] : null;
}

export interface Band { data: ArrayLike<number>; scale: number; offset: number; nodata: number | null }
export interface NdviResult {
  width: number; height: number; values: Float32Array;   // NaN = pixel exclu
  valid: number; total: number; excludedScl: number;
  mean: number | null; min: number | null; max: number | null; p10: number | null; median: number | null; p90: number | null;
}

/** NDVI pixel par pixel. `scl` : classes déjà ramenées sur la grille 10 m (même taille), ou null si indisponible. */
export function computeNdvi(width: number, height: number, red: Band, nir: Band, scl: ArrayLike<number> | null): NdviResult {
  const N = width * height, out = new Float32Array(N); let valid = 0, excl = 0;
  const vals: number[] = [];
  for (let i = 0; i < N; i++) {
    const dr = red.data[i], dn = nir.data[i];
    if ((red.nodata !== null && dr === red.nodata) || (nir.nodata !== null && dn === nir.nodata)) { out[i] = NaN; continue; }
    if (scl && SCL_EXCLUDED.has(scl[i])) { out[i] = NaN; excl++; continue; }
    const r = dr * red.scale + red.offset, n = dn * nir.scale + nir.offset;
    if (r < 0 || n < 0 || n + r <= 0) { out[i] = NaN; continue; }   // réflectance négative : pixel non exploitable
    const v = (n - r) / (n + r);
    out[i] = v; vals.push(v); valid++;
  }
  vals.sort((x, y) => x - y);
  const q = (p: number) => (vals.length ? vals[Math.min(vals.length - 1, Math.floor(p * (vals.length - 1) + 0.5))] : null);
  const mean = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  return { width, height, values: out, valid, total: N, excludedScl: excl, mean, min: vals[0] ?? null, max: vals.length ? vals[vals.length - 1] : null, p10: q(0.1), median: q(0.5), p90: q(0.9) };
}

/** Rééchantillonnage au plus proche d'une grille (ex. SCL 20 m → 10 m) : facteur entier `k`, décalage en pixels source. */
export function upsampleNearest(src: ArrayLike<number>, sw: number, k: number, offX: number, offY: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = src[Math.floor((y + offY) / k) * sw + Math.floor((x + offX) / k)];
  return out;
}

/** Couleur d'affichage (rampe brun → jaune → vert) ; pixel exclu : transparent. Choix de présentation, sans seuil agronomique. */
export function ndviColor(v: number): [number, number, number, number] {
  if (!Number.isFinite(v)) return [0, 0, 0, 0];
  const stops: [number, [number, number, number]][] = [[-0.2, [120, 80, 50]], [0.1, [200, 170, 110]], [0.3, [240, 230, 120]], [0.5, [140, 200, 90]], [0.8, [20, 110, 40]]];
  if (v <= stops[0][0]) return [...stops[0][1], 255];
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const [x0, c0] = stops[i - 1], [x1, c1] = stops[i], t = (v - x0) / (x1 - x0);
    return [Math.round(c0[0] + t * (c1[0] - c0[0])), Math.round(c0[1] + t * (c1[1] - c0[1])), Math.round(c0[2] + t * (c1[2] - c0[2])), 255];
  }
  return [...stops[stops.length - 1][1], 255];
}
