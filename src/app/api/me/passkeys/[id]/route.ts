import { ok, endpoint, mustBeSignedIn, uuidParam } from "@/server/api";
import { deletePasskey } from "@/server/passkeys";
type Ctx = { params: Promise<{ id: string }> };
/** Suppression d'une de mes clés d'accès. */
export const DELETE = endpoint<Ctx>(async (req, ctx) => { await deletePasskey(await mustBeSignedIn(req), await uuidParam(ctx)); return ok({ ok: true }); });
