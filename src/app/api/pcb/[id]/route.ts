import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, uuidParam, ApiFailure, type User } from "@/server/api";
import { sql, sqlOne } from "@/server/db";
import { projectRole } from "@/server/access";
import { boardSchema } from "@/lib/pcb/schema";

type Ctx = { params: Promise<{ id: string }> };
const doc = boardSchema;
async function load(id: string, u: User, write: boolean) {
  const s = await sqlOne<{ id: string; owner_id: string; project_id: string | null; title: string; version: number; board: unknown }>("SELECT id, owner_id, project_id, title, version, graph AS board FROM schematics WHERE id=$1 AND lab='pcb'", [id]);
  if (!s) throw new ApiFailure(404, "Carte introuvable", "err.notFound");
  if (s.owner_id === u.id) return s;
  const role = s.project_id ? await projectRole(s.project_id, u) : null;
  if (!role || (write && !["owner", "editor"].includes(role))) throw new ApiFailure(404, "Carte introuvable", "err.notFound");
  return s;
}
export const GET = endpoint<Ctx>(async (req, ctx) => ok(await load(await uuidParam(ctx), await mustBeSignedIn(req), false)));
export const PUT = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const s = await load(await uuidParam(ctx), u, true);
  const b = await readInput(req, z.object({ title: z.string().trim().min(1).max(160), board: doc }));
  const v = s.version + 1;
  await sql("UPDATE schematics SET title=$2, graph=$3, version=$4, updated_at=now() WHERE id=$1", [s.id, b.title, JSON.stringify(b.board), v]);
  await sql("INSERT INTO schematic_versions(schematic_id, version, graph, message, created_by) VALUES ($1,$2,$3,NULL,$4)", [s.id, v, JSON.stringify(b.board), u.id]);
  return ok({ id: s.id, version: v });
});
export const DELETE = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const s = await load(await uuidParam(ctx), u, true);
  if (s.owner_id !== u.id) throw new ApiFailure(403, "Seul l'auteur peut supprimer cette carte", "err.forbidden");
  await sql("DELETE FROM schematics WHERE id=$1", [s.id]);
  return ok({ ok: true });
});
