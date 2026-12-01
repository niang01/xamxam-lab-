import { ok, endpoint, mustBeSignedIn, ApiFailure } from "@/server/api";
import { cancel } from "@/server/classes";

type Ctx = { params: Promise<{ sid: string }> };
const sid = async (ctx: Ctx) => { const { sid } = await ctx.params; if (!/^[0-9a-f-]{36}$/i.test(sid)) throw new ApiFailure(400, "Identifiant invalide", "err.validation"); return sid; };
/** Annuler une séance (auteur du cours) ; les inscrits sont notifiés. */
export const DELETE = endpoint<Ctx>(async (req, ctx) => { await cancel(await mustBeSignedIn(req), await sid(ctx)); return ok({ ok: true }); });
