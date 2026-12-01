import { endpoint, mustBeSignedIn, ApiFailure } from "@/server/api";
import { getSession, ics } from "@/server/classes";

type Ctx = { params: Promise<{ sid: string }> };
/** Invitation de calendrier (.ics) de la séance. */
export const GET = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const { sid } = await ctx.params; if (!/^[0-9a-f-]{36}$/i.test(sid)) throw new ApiFailure(400, "Identifiant invalide", "err.validation");
  const { s } = await getSession(sid, u);
  const origin = process.env.XX_APP_URL || process.env.RENDER_EXTERNAL_URL || new URL(req.url).origin;
  return new Response(ics(s, new URL(origin).origin), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="classe-${sid.slice(0, 8)}.ics"` } });
});
