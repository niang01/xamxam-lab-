import { ok, endpoint, mustBeSignedIn, uuidParam, throttle } from "@/server/api";
import { requireProject } from "@/server/access";
import { joinRoom } from "@/server/rtc";
import { audit } from "@/server/audit";

type Ctx = { params: Promise<{ id: string }> };

/** Rejoindre la salle du projet (membres uniquement) : renvoie l'identifiant de pair et les participants présents. */
export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const id = await uuidParam(ctx);
  throttle(req, "rtc-join", 20);
  await requireProject(id, u, "viewer");
  const r = await joinRoom({ col: "project_id", id }, u);
  await audit(u.id, "human", "meeting.join", { kind: "project", id });
  return ok(r);
});
