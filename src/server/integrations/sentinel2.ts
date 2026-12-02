/**
 * Sentinel-2 niveau 2A (Copernicus, données ouvertes) via le catalogue STAC public Earth Search (Element 84) et les
 * images COG du registre AWS Open Data (sentinel-cogs) : recherche de scènes, puis lecture par fenêtre (requêtes
 * HTTP Range) des bandes B04, B08 et du masque SCL autour d'un point, calcul du NDVI (src/lib/earth/ndvi.ts).
 * Aucun compte ni clé. Les adresses des images sont relues dans le catalogue (jamais fournies par le client) et
 * limitées aux hôtes autorisés. Mention obligatoire : « Contient des données Copernicus Sentinel modifiées ».
 */
import { fromCustomClient } from "geotiff";
import { encodePngRgba } from "../png";
import { outboundFetch } from "../outbound";
import { ApiFailure } from "../api";
import { parseUtmEpsg, toUtm } from "@/lib/earth/utm";
import { affine, computeNdvi, ndviColor, upsampleNearest, windowAround } from "@/lib/earth/ndvi";

export const STAC = "https://earth-search.aws.element84.com/v1";
const COLLECTION = "sentinel-2-l2a";
const ASSET_HOSTS = new Set(["sentinel-cogs.s3.us-west-2.amazonaws.com"]);

export interface Scene { id: string; datetime: string; cloud_cover: number | null; platform: string | null; tile: string | null; thumbnail: string | null }
type Asset = { href: string; "raster:bands"?: { nodata?: number; scale?: number; offset?: number }[]; "proj:transform"?: number[]; "proj:shape"?: [number, number] };
type Item = { id: string; properties: Record<string, unknown>; assets: Record<string, Asset> };

async function json(fetchImpl: typeof fetch, url: string, init?: RequestInit) {
  const r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(30000), headers: { Accept: "application/geo+json, application/json", ...(init?.headers ?? {}) } });
  if (!r.ok) throw new ApiFailure(502, `Catalogue Sentinel-2 : HTTP ${r.status}`, "earth.s2.unavailable");
  return r.json();
}

const sceneOf = (f: Item): Scene => ({
  id: f.id, datetime: String(f.properties.datetime ?? ""), cloud_cover: typeof f.properties["eo:cloud_cover"] === "number" ? (f.properties["eo:cloud_cover"] as number) : null,
  platform: (f.properties.platform as string) ?? null, tile: (f.properties["grid:code"] as string) ?? null, thumbnail: null,
});

/** Scènes couvrant le point, de la plus récente à la plus ancienne, sous un taux de nuages maximal (déclaré par l'ESA). */
export async function searchScenes(lat: number, lon: number, from: string, to: string, maxCloud: number, fetchImpl: typeof fetch = outboundFetch): Promise<Scene[]> {
  const body = { collections: [COLLECTION], intersects: { type: "Point", coordinates: [lon, lat] }, datetime: `${from}T00:00:00Z/${to}T23:59:59Z`,
    query: { "eo:cloud_cover": { lt: maxCloud } }, sortby: [{ field: "properties.datetime", direction: "desc" }], limit: 20 };
  const d = await json(fetchImpl, `${STAC}/search`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }) as { features?: Item[] };
  return (d.features ?? []).map(sceneOf);
}

/** Lecture HTTP Range par le fetch injecté (proxy en production, fetchImpl explicite dans les tests). */
function rangeClient(url: string, f: typeof fetch) {
  return {
    url,
    async request({ headers, signal }: { headers?: HeadersInit; signal?: AbortSignal } = {}) {
      const r = await f(url, { headers, signal: signal ?? AbortSignal.timeout(60000) });
      return { ok: r.ok, status: r.status, getHeader: (name: string) => r.headers.get(name) ?? undefined, getData: () => r.arrayBuffer() };
    },
  };
}

function assetOf(item: Item, key: string): Asset {
  const a = item.assets[key];
  if (!a?.href) throw new ApiFailure(502, `Bande ${key} absente de la scène`, "earth.s2.unavailable");
  const u = new URL(a.href);
  if (u.protocol !== "https:" || !ASSET_HOSTS.has(u.host)) throw new ApiFailure(502, "Adresse d'image hors du registre autorisé", "earth.s2.unavailable");
  return a;
}
async function readWindow(a: Asset, win: [number, number, number, number], fetchImpl: typeof fetch) {
  const tiff = await fromCustomClient(rangeClient(a.href, fetchImpl) as unknown as Parameters<typeof fromCustomClient>[0], { blockSize: 65536 });
  const img = await tiff.getImage();
  const r = await img.readRasters({ window: win, samples: [0], interleave: true });
  return r as unknown as ArrayLike<number>;
}

export interface NdviOutput {
  scene: Scene; lat: number; lon: number; half_m: number; epsg: number; window: [number, number, number, number];
  stats: { mean: number | null; min: number | null; max: number | null; p10: number | null; median: number | null; p90: number | null; valid: number; total: number; excluded_clouds: number; area_m2: number };
  png_base64: string; attribution: string; source: string;
}

/** NDVI d'un carré de côté 2·half (m, 50 à 2 500) autour d'un point, sur une scène identifiée par son identifiant STAC. */
export async function ndviAt(sceneId: string, lat: number, lon: number, half: number, fetchImpl: typeof fetch = outboundFetch): Promise<NdviOutput> {
  if (!/^[A-Za-z0-9_]+$/.test(sceneId)) throw new ApiFailure(400, "Identifiant de scène invalide", "err.invalid");
  const item = await json(fetchImpl, `${STAC}/collections/${COLLECTION}/items/${sceneId}`) as Item;
  const epsg = Number(item.properties["proj:epsg"] ?? String(item.properties["proj:code"] ?? "").replace("EPSG:", ""));
  const z = parseUtmEpsg(epsg);
  if (!z) throw new ApiFailure(502, `Projection de la scène non prise en charge (EPSG ${epsg})`, "earth.s2.unavailable");
  const { e, n } = toUtm(lat, lon, z.zone, z.south);
  const red = assetOf(item, "red"), nir = assetOf(item, "nir"), scl = item.assets.scl ? assetOf(item, "scl") : null;
  if (!red["proj:transform"] || !red["proj:shape"]) throw new ApiFailure(502, "Géoréférencement de la bande absent", "earth.s2.unavailable");
  const t10 = affine(red["proj:transform"]);
  const win = windowAround(t10, red["proj:shape"], e, n, half);
  if (!win) throw new ApiFailure(422, "Le point est hors de l'emprise de cette scène", "earth.s2.outside");
  const w = win[2] - win[0], h = win[3] - win[1];
  const [dr, dn] = await Promise.all([readWindow(red, win, fetchImpl), readWindow(nir, win, fetchImpl)]);
  let mask: Uint8Array | null = null;
  if (scl?.["proj:transform"]) {
    const t20 = affine(scl["proj:transform"]), k = Math.round(t20.a / t10.a);
    // fenêtre SCL alignée sur la fenêtre 10 m (même origine de tuile)
    const c0 = Math.floor(win[0] / k), r0 = Math.floor(win[1] / k), c1 = Math.ceil(win[2] / k), r1 = Math.ceil(win[3] / k);
    const ds = await readWindow(scl, [c0, r0, c1, r1], fetchImpl);
    mask = upsampleNearest(ds, c1 - c0, k, win[0] - c0 * k, win[1] - r0 * k, w, h);
  }
  // Earth Search : « earthsearch:boa_offset_applied » = true → le décalage BOA (−1000) est déjà retiré des valeurs
  // des images (harmonisées) ; le décalage indiqué dans raster:bands ne doit pas être appliqué une seconde fois.
  const offsetApplied = item.properties["earthsearch:boa_offset_applied"] === true;
  const band = (a: Asset, d: ArrayLike<number>) => { const rb = a["raster:bands"]?.[0] ?? {}; return { data: d, scale: rb.scale ?? 1, offset: offsetApplied ? 0 : (rb.offset ?? 0), nodata: rb.nodata ?? null }; };
  const r = computeNdvi(w, h, band(red, dr), band(nir, dn), mask);
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba.set(ndviColor(r.values[i]), i * 4);
  const year = String(item.properties.datetime ?? "").slice(0, 4);
  return {
    scene: sceneOf(item), lat, lon, half_m: half, epsg, window: win,
    stats: { mean: r.mean, min: r.min, max: r.max, p10: r.p10, median: r.median, p90: r.p90, valid: r.valid, total: r.total, excluded_clouds: r.excludedScl, area_m2: r.valid * Math.abs(t10.a * t10.e) },
    png_base64: encodePngRgba(w, h, rgba).toString("base64"),
    attribution: `Contient des données Copernicus Sentinel modifiées (${year})`,
    source: `${STAC}/collections/${COLLECTION}/items/${item.id}`,
  };
}
