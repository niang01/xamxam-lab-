/**
 * NDVI Sentinel-2 : projection UTM (références pyproj 3.7, calcul indépendant), fenêtre de pixels, NDVI et masque SCL,
 * chaîne complète (catalogue STAC → lecture HTTP Range des GeoTIFF → NDVI) avec un fetchImpl explicite servant de vrais
 * fichiers GeoTIFF générés en mémoire. La lecture réelle a été recoupée avec GDAL/rasterio (RAPPORT_DE_TESTS.md).
 */
import { describe, expect, it } from "vitest";
import { parseUtmEpsg, toUtm, utmZone } from "@/lib/earth/utm";
import { affine, computeNdvi, upsampleNearest, windowAround } from "@/lib/earth/ndvi";
import { ndviAt, searchScenes } from "@/server/integrations/sentinel2";

describe("Projection UTM", () => {
  // Références : pyproj Transformer EPSG:4326 → EPSG:326zz/327zz (always_xy).
  const refs: [number, number, number, number, number][] = [
    [14.79, -16.93, 32628, 292275.078, 1635992.631], [-1.2921, 36.8219, 32737, 257634.502, 9857079.966],
    [48.8584, 2.2945, 32631, 448252.001, 5411954.91], [60.0, 5.0, 32631, 611544.042, 6653097.435], [-33.9249, 18.4241, 32734, 261881.599, 6243182.355],
  ];
  it("coordonnées identiques à pyproj au millimètre", () => {
    for (const [lat, lon, epsg, e, n] of refs) {
      const z = parseUtmEpsg(epsg)!; const r = toUtm(lat, lon, z.zone, z.south);
      expect(Math.abs(r.e - e), `${lat},${lon}`).toBeLessThan(0.002); expect(Math.abs(r.n - n), `${lat},${lon}`).toBeLessThan(0.002);
    }
    expect(utmZone(-16.93)).toBe(28); expect(parseUtmEpsg(4326)).toBeNull();
  });
});

describe("NDVI", () => {
  it("fenêtre centrée sur le point, bornée à l'image", () => {
    const t = affine([10, 0, 199980, 0, -10, 1700040]);
    expect(windowAround(t, [10980, 10980], 292275.078, 1635992.631, 250)).toEqual([9204, 6379, 9255, 6430]);
    expect(windowAround(t, [10980, 10980], 100000, 1635992, 250)).toBeNull();
    expect(windowAround(t, [10980, 10980], 199990, 1700030, 100)).toEqual([0, 0, 11, 11]);
  });
  it("réflectance (échelle, décalage), masque SCL, pixels sans donnée ou négatifs exclus, statistiques", () => {
    const band = (d: number[], offset = 0) => ({ data: d, scale: 1e-4, offset, nodata: 0 });
    // pixel 0 : R=0,1 PIR=0,5 → 0,6667 ; 1 : nuage (SCL 9) ; 2 : sans donnée ; 3 : R=0,2 PIR=0,2 → 0 ; 4 : PIR négatif après décalage
    const r = computeNdvi(5, 1, band([2000, 2000, 0, 3000, 3000], -0.1), band([6000, 6000, 6000, 3000, 500], -0.1), [4, 9, 4, 5, 4]);
    expect(r.values[0]).toBeCloseTo(0.6667, 4); expect(Number.isNaN(r.values[1])).toBe(true); expect(Number.isNaN(r.values[2])).toBe(true);
    expect(r.values[3]).toBeCloseTo(0, 6); expect(Number.isNaN(r.values[4])).toBe(true);
    expect(r).toMatchObject({ valid: 2, total: 5, excludedScl: 1 });
    expect(r.mean).toBeCloseTo(0.3333, 4);
    expect(computeNdvi(1, 1, band([0]), band([0]), null).mean).toBeNull();
  });
  it("rééchantillonnage SCL 20 m → 10 m au plus proche, avec décalage", () => {
    expect(Array.from(upsampleNearest([1, 2, 3, 4], 2, 2, 1, 0, 3, 2))).toEqual([1, 2, 2, 1, 2, 2]);
  });
});

describe("Chaîne Sentinel-2 (fetchImpl explicite, GeoTIFF réels en mémoire)", () => {
  // Tuile fictive de 40 × 40 pixels (10 m) en zone 28N, autour du point (14.79, -16.93) ; SCL 20 × 20 (20 m).
  const P = toUtm(14.79, -16.93, 28, false), e0 = P.e - 200, n0 = P.n + 200;   // tuile alignée sur le point (fenêtre exacte)
  const W = 40;
  const red = new Uint16Array(W * W).fill(1000), nir = new Uint16Array(W * W).fill(3000);   // NDVI = 0,5
  const scl = new Uint8Array(20 * 20).fill(4); for (let x = 0; x < 20; x++) scl[x] = 9;     // première ligne SCL nuageuse
  /** TIFF 6.0 minimal (petit-boutiste, une bande, une bande de lignes, sans compression) : 8 ou 16 bits non signés. */
  const tif = (d: Uint16Array | Uint8Array, w: number, bits: 8 | 16) => {
    const tags: [number, number, number][] = [[256, 3, w], [257, 3, w], [258, 3, bits], [259, 3, 1], [262, 3, 1], [273, 4, 0], [277, 3, 1], [278, 3, w], [279, 4, d.byteLength], [284, 3, 1], [339, 3, 1]];
    const ifd = 8, data = ifd + 2 + tags.length * 12 + 4, buf = new ArrayBuffer(data + d.byteLength), v = new DataView(buf);
    v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, ifd, true); v.setUint16(ifd, tags.length, true);
    tags.forEach(([tag, type, val], i) => { const o = ifd + 2 + i * 12; v.setUint16(o, tag, true); v.setUint16(o + 2, type, true); v.setUint32(o + 4, 1, true); if (type === 3) v.setUint16(o + 8, val, true); else v.setUint32(o + 8, tag === 273 ? data : val, true); });
    new Uint8Array(buf, data).set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
    return new Uint8Array(buf);
  };
  const files: Record<string, Uint8Array> = { "B04.tif": tif(red, W, 16), "B08.tif": tif(nir, W, 16), "SCL.tif": tif(scl, 20, 8) };
  const base = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/28/P/BB/2026/11/S2A_TEST_L2A/";
  const asset = (f: string, res: number, w: number, extra: object = {}) => ({ href: base + f, "proj:transform": [res, 0, e0, 0, -res, n0], "proj:shape": [w, w], ...extra });
  const item = (applied: boolean, host = base) => ({ id: "S2A_TEST_L2A", properties: { datetime: "2026-11-19T11:47:32Z", "eo:cloud_cover": 1.2, platform: "sentinel-2a", "proj:epsg": 32628, "earthsearch:boa_offset_applied": applied },
    assets: { red: { ...asset("B04.tif", 10, W, { "raster:bands": [{ nodata: 0, scale: 0.0001, offset: -0.1 }] }), href: host + "B04.tif" }, nir: asset("B08.tif", 10, W, { "raster:bands": [{ nodata: 0, scale: 0.0001, offset: -0.1 }] }), scl: asset("SCL.tif", 20, 20) } });
  const calls: string[] = [], ranges: string[] = [];
  const fetchFor = (it: object): typeof fetch => (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); calls.push(url);
    if (url.endsWith("/search")) return new Response(JSON.stringify({ features: [it] }), { status: 200 });
    if (url.includes("/items/")) return new Response(JSON.stringify(it), { status: 200 });
    const f = files[url.split("/").pop()!]; if (!f) return new Response("", { status: 404 });
    const m = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get("range") ?? "");
    const [a, b] = m ? [Number(m[1]), Math.min(Number(m[2]), f.length - 1)] : [0, f.length - 1];
    ranges.push(`${a}-${b}`);
    return new Response(f.slice(a, b + 1), { status: 206, headers: { "content-range": `bytes ${a}-${b}/${f.length}`, "content-length": String(b - a + 1) } });
  }) as typeof fetch;

  it("recherche : scènes, date, taux de nuages déclaré", async () => {
    const s = await searchScenes(14.79, -16.93, "2026-11-01", "2026-11-30", 20, fetchFor(item(true)));
    expect(s).toEqual([{ id: "S2A_TEST_L2A", datetime: "2026-11-19T11:47:32Z", cloud_cover: 1.2, platform: "sentinel-2a", tile: null, thumbnail: null }]);
  });
  it("NDVI : décalage déjà appliqué (Earth Search) → NDVI 0,5 ; pixels nuageux exclus ; mention Copernicus", async () => {
    const r = await ndviAt("S2A_TEST_L2A", 14.79, -16.93, 100, fetchFor(item(true)));
    expect(r.window).toEqual([10, 10, 30, 30]);
    expect(r.stats.median).toBeCloseTo(0.5, 6); expect(r.stats.excluded_clouds).toBe(0);
    expect(r.attribution).toBe("Contient des données Copernicus Sentinel modifiées (2026)");
    expect(Buffer.from(r.png_base64, "base64").subarray(1, 4).toString()).toBe("PNG");
    expect(ranges.length).toBeGreaterThan(0);   // lecture par requêtes HTTP Range
    const top = await ndviAt("S2A_TEST_L2A", 14.79, -16.93, 200, fetchFor(item(true)));
    expect(top.stats.excluded_clouds).toBe(2 * W);   // ligne SCL nuageuse = 2 lignes de 10 m
  });
  it("décalage non appliqué par le catalogue : réflectance = DN × 1e-4 − 0,1 → R = 0, PIR = 0,2 → NDVI = 1", async () => {
    const r = await ndviAt("S2A_TEST_L2A", 14.79, -16.93, 100, fetchFor(item(false)));
    expect(r.stats.median).toBeCloseTo(1, 6);
  });
  it("adresse d'image hors du registre autorisé refusée ; identifiant invalide refusé", async () => {
    await expect(ndviAt("S2A_TEST_L2A", 14.79, -16.93, 100, fetchFor(item(true, "https://exemple.org/")))).rejects.toThrow(/registre autorisé/);
    await expect(ndviAt("../x", 14.79, -16.93, 100, fetchFor(item(true)))).rejects.toThrow(/invalide/);
  });
});
