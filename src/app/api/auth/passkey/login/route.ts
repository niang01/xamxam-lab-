import { z } from "zod";
import { ok, readInput, endpoint, throttle, ApiFailure } from "@/server/api";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { openSession } from "@/server/auth";
import { authenticationOptions, verifyLogin } from "@/server/passkeys";

/** Options de connexion par clé d'accès (identifiants découvrables : aucune adresse à saisir). */
export const GET = endpoint(async (req) => { throttle(req, "passkey-login", 30, 5 * 60000); await getDb(); return ok(await authenticationOptions(req)); });
/** Vérification de l'assertion signée puis ouverture de la session (vérification de l'utilisateur exigée). */
export const POST = endpoint(async (req) => {
  throttle(req, "passkey-login", 30, 5 * 60000);
  if (!env.sessionSecret) throw new ApiFailure(503, "Clé de session indisponible sur le serveur : connexion impossible pour le moment", "err.serverConfig");
  const b = await readInput(req, z.object({ challenge_id: z.uuid(), response: z.looseObject({ id: z.string().max(1500), rawId: z.string().max(1500), type: z.literal("public-key"), response: z.looseObject({}) }) }));
  const u = await verifyLogin(req, b.challenge_id, b.response as never);
  const res = ok({ ok: true });
  await openSession(res, u.id, u.session_version, req);
  return res;
});
