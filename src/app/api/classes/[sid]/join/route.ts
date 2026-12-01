import { ok, endpoint, mustBeSignedIn, throttle, ApiFailure } from "@/server/api";
import { requireOpenRoom } from "@/server/classes";
import { joinRoom } from "@/server/rtc";
import { audit } from "@/server/audit";

type Ctx = { params: Promise<{ sid: string }> };
/** Rejoindre la salle de la séance (auteur et inscrits, pendant la fenêtre d'ouverture). */
export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  throttle(req, "rtc-join", 20);
  const { sid } = await ctx.params; if (!/^[0-9a-f-]{36}$/i.test(sid)) throw new ApiFailure(400, "Identifiant invalide", "err.validation");
  const r = await joinRoom(await requireOpenRoom(u, sid), u);
  await audit(u.id, "human", "class.join", { kind: "course_session", id: sid });
  return ok(r);
});
