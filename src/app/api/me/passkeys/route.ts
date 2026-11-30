import { ok, endpoint, mustBeSignedIn } from "@/server/api";
import { listPasskeys } from "@/server/passkeys";
/** Mes clés d'accès. */
export const GET = endpoint(async (req) => ok({ items: await listPasskeys(await mustBeSignedIn(req)) }));
