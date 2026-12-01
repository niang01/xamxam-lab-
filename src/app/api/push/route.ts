import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn } from "@/server/api";
import { mySubscriptions, subscribe, unsubscribe, vapidKeys } from "@/server/push";

/** Clé publique VAPID et mes navigateurs abonnés. */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  return ok({ publicKey: (await vapidKeys()).publicKey, items: await mySubscriptions(u) });
});
const sub = z.object({ endpoint: z.url().max(1000), keys: z.object({ p256dh: z.string().min(40).max(200), auth: z.string().min(16).max(50) }) });
/** Abonnement de ce navigateur. */
export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  await subscribe(u, await readInput(req, sub), req.headers.get("user-agent"));
  return ok({ ok: true }, 201);
});
/** Désabonnement de ce navigateur. */
export const DELETE = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ endpoint: z.url().max(1000) }));
  await unsubscribe(u, b.endpoint);
  return ok({ ok: true });
});
