import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn } from "@/server/api";
import { addStaff, myShops, team } from "@/server/shop-team";
import { STAFF_ROLES } from "@/lib/shop-team";

/** Équipe de ma boutique et boutiques où je travaille. */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  return ok({ team: await team(u.id), shops: await myShops(u) });
});
/** Ajout (ou changement de rôle) d'un membre de l'équipe, par l'adresse de son compte : propriétaire seulement. */
export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ email: z.email().max(200), role: z.enum(STAFF_ROLES as [string, ...string[]]) }));
  return ok(await addStaff(u, b.email, b.role as (typeof STAFF_ROLES)[number]), 201);
});
