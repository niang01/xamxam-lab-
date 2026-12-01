import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, throttle } from "@/server/api";
import { pushUpdate, updatesAfter } from "@/server/collab";

/** Mises à jour Yjs d'un document partagé de projet postérieures à un identifiant (synchronisation). */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const sp = new URL(req.url).searchParams;
  return ok(await updatesAfter(u, sp.get("doc") ?? "", Math.max(0, Number(sp.get("apres") ?? 0) || 0)));
});
/** Envoi d'une mise à jour Yjs (base64, validée par le serveur). */
export const POST = endpoint(async (req) => {
  throttle(req, "collab", 600, 60_000);
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ doc: z.string().max(120), update: z.string().min(4).max(400_000) }));
  return ok(await pushUpdate(u, b.doc, b.update), 201);
});
