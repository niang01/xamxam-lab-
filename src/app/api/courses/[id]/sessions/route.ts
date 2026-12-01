import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, uuidParam } from "@/server/api";
import { schedule } from "@/server/classes";

type Ctx = { params: Promise<{ id: string }> };
/** Planifier une classe virtuelle (auteur du cours) ; les inscrits sont notifiés. */
export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ title: z.string().trim().min(3).max(160), starts_at: z.iso.datetime({ offset: true }), duration_min: z.number().int().min(15).max(300) }));
  return ok(await schedule(u, await uuidParam(ctx), b), 201);
});
