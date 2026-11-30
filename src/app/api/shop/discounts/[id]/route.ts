import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, uuidParam, ApiFailure } from "@/server/api";
import { sql } from "@/server/db";

type Ctx = { params: Promise<{ id: string }> };
/** Activer / désactiver un code (les codes déjà utilisés restent liés à leurs commandes). */
export const PATCH = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ active: z.boolean() }));
  const r = await sql("UPDATE shop_discounts SET active=$3 WHERE id=$1 AND seller_id=$2 RETURNING id", [await uuidParam(ctx), u.id, b.active]);
  if (!r.length) throw new ApiFailure(404, "Code introuvable", "err.notFound");
  return ok({ ok: true });
});

export const DELETE = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const r = await sql("DELETE FROM shop_discounts WHERE id=$1 AND seller_id=$2 RETURNING id", [await uuidParam(ctx), u.id]);
  if (!r.length) throw new ApiFailure(404, "Code introuvable", "err.notFound");
  return ok({ ok: true });
});
