import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, uuidParam } from "@/server/api";
import { leaveRoom } from "@/server/rtc";

type Ctx = { params: Promise<{ id: string }> };

export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const id = await uuidParam(ctx);
  const b = await readInput(req, z.object({ peer: z.string().uuid() }));
  await leaveRoom({ col: "project_id", id }, u, b.peer);
  return ok({ ok: true });
});
