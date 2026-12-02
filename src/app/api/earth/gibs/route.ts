import { endpoint, mustBeSignedIn, throttle, ApiFailure } from "@/server/api";
import { gibsImage } from "@/server/integrations/gibs";
import { GIBS_CREDIT } from "@/lib/earth/gibs";

/** Image d'une couche GIBS : en-têtes X-Gibs-Empty (aucune donnée), X-Gibs-Source (requête WMS), crédit NASA. */
export const GET = endpoint(async (req) => {
  await mustBeSignedIn(req);
  throttle(req, "gibs", 120, 10 * 60_000);
  const q = new URL(req.url).searchParams;
  const lat = Number(q.get("lat")), lon = Number(q.get("lon")), km = Number(q.get("km") ?? 100), date = q.get("date") ?? "";
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || !(km >= 5 && km <= 2000) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiFailure(400, "Point, emprise ou date invalide", "err.invalid");
  const r = await gibsImage(q.get("couche") ?? "", lat, lon, km, date);
  return new Response(r.bytes as BodyInit, { headers: { "Content-Type": r.type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff",
    "X-Gibs-Empty": r.empty == null ? "inconnu" : r.empty ? "1" : "0", "X-Gibs-Source": r.source, "X-Gibs-Credit": encodeURIComponent(GIBS_CREDIT) } });
});
