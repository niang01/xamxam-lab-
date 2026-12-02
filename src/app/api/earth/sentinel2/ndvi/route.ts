import { z } from "zod";
import { ok, endpoint, mustBeSignedIn, readInput, throttle } from "@/server/api";
import { ndviAt } from "@/server/integrations/sentinel2";

/** NDVI calculé sur les réflectances de surface d'une scène (fenêtre carrée autour du point). */
export const POST = endpoint(async (req) => {
  await mustBeSignedIn(req);
  throttle(req, "s2-ndvi", 30, 10 * 60_000);
  const b = await readInput(req, z.object({ scene: z.string().min(5).max(80), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), half: z.number().min(50).max(2500).default(250) }));
  return ok(await ndviAt(b.scene, b.lat, b.lon, b.half));
});
