import { ok, endpoint, mustBeSignedIn, throttle, ApiFailure } from "@/server/api";
import { searchScenes } from "@/server/integrations/sentinel2";

/** Scènes Sentinel-2 L2A couvrant un point (catalogue STAC public Earth Search). */
export const GET = endpoint(async (req) => {
  await mustBeSignedIn(req);
  throttle(req, "s2-search", 60, 10 * 60_000);
  const q = new URL(req.url).searchParams;
  const lat = Number(q.get("lat")), lon = Number(q.get("lon")), cloud = Number(q.get("nuages") ?? 30);
  const from = q.get("du") ?? "", to = q.get("au") ?? "";
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || !day.test(from) || !day.test(to) || from > to || !(cloud >= 0 && cloud <= 100))
    throw new ApiFailure(400, "Point, période ou taux de nuages invalide", "err.invalid");
  return ok({ items: await searchScenes(lat, lon, from, to, cloud), source: "Earth Search (Element 84) — Sentinel-2 L2A, Copernicus" });
});
