import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, uuidParam } from "@/server/api";
import { requireProject } from "@/server/access";
import { pollRoom, sendSignal } from "@/server/rtc";

type Ctx = { params: Promise<{ id: string }> };

/** Relevé : présence (battement), participants, messages adressés à ce pair après `after`. */
export const GET = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const id = await uuidParam(ctx);
  const sp = new URL(req.url).searchParams;
  const peer = z.string().uuid().parse(sp.get("peer"));
  const after = z.coerce.number().int().min(0).catch(0).parse(sp.get("after"));
  await requireProject(id, u, "viewer");
  return ok(await pollRoom({ col: "project_id", id }, u, peer, after));
});

/** Envoi d'une offre, d'une réponse ou d'un candidat ICE à un autre participant de la même salle. */
export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const id = await uuidParam(ctx);
  const b = await readInput(req, z.object({ from: z.string().uuid(), to: z.string().uuid(), kind: z.enum(["offer", "answer", "ice"]), payload: z.record(z.string(), z.unknown()) }));
  await requireProject(id, u, "viewer");
  await sendSignal({ col: "project_id", id }, u, b);
  return ok({ ok: true });
});
