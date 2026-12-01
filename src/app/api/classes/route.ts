import { ok, endpoint, mustBeSignedIn } from "@/server/api";
import { mySessions } from "@/server/classes";
/** Mes classes virtuelles (cours suivis ou animés), à venir et en cours. */
export const GET = endpoint(async (req) => ok({ items: await mySessions(await mustBeSignedIn(req)), now: new Date().toISOString() }));
