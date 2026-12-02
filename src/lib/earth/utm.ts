/**
 * Projection géographique (WGS 84) → UTM (Transverse Mercator, série de Krüger à l'ordre 6 : précision
 * millimétrique dans la zone). Codes EPSG 326zz (hémisphère nord) et 327zz (sud), utilisés par les tuiles Sentinel-2.
 */
const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
const n = f / (2 - f), n2 = n * n, n3 = n2 * n, n4 = n3 * n, n5 = n4 * n, n6 = n5 * n;
const A = (a / (1 + n)) * (1 + n2 / 4 + n4 / 64 + n6 / 256);
const alpha = [
  n / 2 - (2 / 3) * n2 + (5 / 16) * n3 + (41 / 180) * n4 - (127 / 288) * n5 + (7891 / 37800) * n6,
  (13 / 48) * n2 - (3 / 5) * n3 + (557 / 1440) * n4 + (281 / 630) * n5 - (1983433 / 1935360) * n6,
  (61 / 240) * n3 - (103 / 140) * n4 + (15061 / 26880) * n5 + (167603 / 181440) * n6,
  (49561 / 161280) * n4 - (179 / 168) * n5 + (6601661 / 7257600) * n6,
  (34729 / 80640) * n5 - (3418889 / 1995840) * n6,
  (212378941 / 319334400) * n6,
];

/** Zone UTM d'une longitude (zones standard, sans les exceptions de Norvège et du Svalbard). */
export const utmZone = (lon: number) => Math.min(60, Math.floor((lon + 180) / 6) + 1);

/** EPSG 326zz / 327zz → { zone, south } ; null si le code n'est pas UTM WGS 84. */
export function parseUtmEpsg(epsg: number): { zone: number; south: boolean } | null {
  if (epsg > 32600 && epsg <= 32660) return { zone: epsg - 32600, south: false };
  if (epsg > 32700 && epsg <= 32760) return { zone: epsg - 32700, south: true };
  return null;
}

/** Coordonnées UTM (m) d'un point dans une zone donnée. */
export function toUtm(lat: number, lon: number, zone: number, south: boolean): { e: number; n: number } {
  const lon0 = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);
  const phi = lat * (Math.PI / 180), lam = lon * (Math.PI / 180) - lon0;
  const e2 = 2 * Math.sqrt(n) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e2 * Math.atanh(e2 * Math.sin(phi)));
  const xi1 = Math.atan2(t, Math.cos(lam)), eta1 = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let xi = xi1, eta = eta1;
  for (let j = 1; j <= 6; j++) { xi += alpha[j - 1] * Math.sin(2 * j * xi1) * Math.cosh(2 * j * eta1); eta += alpha[j - 1] * Math.cos(2 * j * xi1) * Math.sinh(2 * j * eta1); }
  return { e: 500000 + k0 * A * eta, n: (south ? 10000000 : 0) + k0 * A * xi };
}
