/** Image NASA GIBS (WMS) d'une couche autour d'un point, à une date ; une image sans aucun pixel renseigné est signalée. */
import { outboundFetch } from "../outbound";
import { ApiFailure } from "../api";
import { GIBS_LAYERS, gibsUrl } from "@/lib/earth/gibs";

export async function gibsImage(layerId: string, lat: number, lon: number, km: number, date: string, fetchImpl: typeof fetch = outboundFetch) {
  const layer = GIBS_LAYERS.find((l) => l.id === layerId);
  if (!layer) throw new ApiFailure(400, "Couche inconnue", "err.invalid");
  const url = gibsUrl(layer, lat, lon, km, date);
  // Une réponse qui n'est pas une image (exception WMS, page intermédiaire) est retentée une fois, puis signalée telle quelle.
  let r: Response | null = null, type = "", detail = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    r = await fetchImpl(url, { signal: AbortSignal.timeout(45000), headers: { Accept: layer.format } });
    type = r.headers.get("content-type") ?? "";
    if (r.ok && type.startsWith("image/")) break;
    const body = await r.text().catch(() => "");
    detail = (/<ServiceException[^>]*>([\s\S]*?)<\/ServiceException>/.exec(body)?.[1] ?? body).replace(/\s+/g, " ").trim().slice(0, 200);
  }
  if (!r || !r.ok || !type.startsWith("image/")) throw new ApiFailure(502, `GIBS : réponse inattendue (HTTP ${r?.status ?? "?"}, ${type || "type inconnu"}) ${detail}`.trim(), "earth.gibs.unavailable");
  const bytes = new Uint8Array(await r.arrayBuffer());
  let empty: boolean | null = null;
  try {
    const sharp = (await import(/* turbopackIgnore: true */ "sharp")).default;
    const { channels } = await sharp(bytes).stats();
    // image entièrement noire (JPEG) ou entièrement transparente (PNG) : aucune donnée pour cette date et cette emprise
    empty = layer.format === "image/png" ? (channels[3]?.max ?? 255) === 0 : channels.slice(0, 3).every((c) => c.max <= 2);
  } catch { empty = null; }   // analyse impossible : non signalé plutôt que supposé
  return { bytes, type, empty, layer, source: url };
}
