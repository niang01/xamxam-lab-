import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, ApiFailure } from "@/server/api";
import { requireOpenRoom } from "@/server/classes";
import { pollRoom, sendSignal } from "@/server/rtc";

type Ctx = { params: Promise<{ sid: string }> };
const sid = async (ctx: Ctx) => { const { sid } = await ctx.params; if (!/^[0-9a-f-]{36}$/i.test(sid)) throw new ApiFailure(400, "Identifiant invalide", "err.validation"); return sid; };
export const GET = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const sp = new URL(req.url).searchParams;
  const peer = z.string().uuid().parse(sp.get("peer"));
  const after = z.coerce.number().int().min(0).catch(0).parse(sp.get("after"));
  return ok(await pollRoom(await requireOpenRoom(u, await sid(ctx)), u, peer, after));
});
export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ from: z.string().uuid(), to: z.string().uuid(), kind: z.enum(["offer", "answer", "ice"]), payload: z.record(z.string(), z.unknown()) }));
  await sendSignal(await requireOpenRoom(u, await sid(ctx)), u, b);
  return ok({ ok: true });
});
