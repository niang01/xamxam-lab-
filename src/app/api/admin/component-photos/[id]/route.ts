import { z } from "zod";
import { ok, endpoint, mustBeAdmin, readInput, uuidParam } from "@/server/api";
import { review } from "@/server/component-photos";

type Ctx = { params: Promise<{ id: string }> };

/** Décision : publiée (la photo montre bien la référence, licence et source vérifiées) ou refusée (motif obligatoire). */
export const PATCH = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeAdmin(req);
  const b = await readInput(req, z.discriminatedUnion("status", [
    z.object({ status: z.literal("approved"), note: z.string().max(300).nullable().default(null) }),
    z.object({ status: z.literal("rejected"), note: z.string().min(3).max(300) }),
  ]));
  return ok(await review(u, await uuidParam(ctx), b.status, b.note));
});
