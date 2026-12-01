import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, ApiFailure } from "@/server/api";
import { leaveRoom } from "@/server/rtc";

type Ctx = { params: Promise<{ sid: string }> };
export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const { sid } = await ctx.params; if (!/^[0-9a-f-]{36}$/i.test(sid)) throw new ApiFailure(400, "Identifiant invalide", "err.validation");
  const b = await readInput(req, z.object({ peer: z.string().uuid() }));
  await leaveRoom({ col: "session_id", id: sid }, u, b.peer);
  return ok({ ok: true });
});
