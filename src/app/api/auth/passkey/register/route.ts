import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, throttle } from "@/server/api";
import { registerPasskey, registrationOptions } from "@/server/passkeys";

/** Options d'enregistrement d'une clé d'accès (utilisateur connecté). */
export const GET = endpoint(async (req) => { const u = await mustBeSignedIn(req); return ok(await registrationOptions(u, req)); });
/** Vérification de l'attestation et enregistrement. */
export const POST = endpoint(async (req) => {
  throttle(req, "passkey-register", 20, 10 * 60000);
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ challenge_id: z.uuid(), name: z.string().trim().min(1).max(80), response: z.looseObject({ id: z.string().max(1500), rawId: z.string().max(1500), type: z.literal("public-key"), response: z.looseObject({}) }) }));
  return ok(await registerPasskey(u, req, b.challenge_id, b.response as never, b.name), 201);
});
