import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn } from "@/server/api";
import { sql } from "@/server/db";
import { requireProject } from "@/server/access";
import { buildingSchema } from "@/lib/bim/schema";

/** Maquettes de bâtiment (BIM) : table schematics, lab = 'building', versions conservées. */
export const GET = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  return ok({ items: await sql(`SELECT s.id, s.title, s.version, s.updated_at FROM schematics s WHERE s.lab='building'
    AND (s.owner_id=$1 OR s.project_id IN (SELECT project_id FROM project_members WHERE user_id=$1)) ORDER BY s.updated_at DESC LIMIT 200`, [u.id]) });
});
export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ title: z.string().trim().min(1).max(160), project_id: z.uuid().nullable().default(null), building: buildingSchema }));
  if (b.project_id) await requireProject(b.project_id, u, "editor");
  const s = (await sql<{ id: string }>("INSERT INTO schematics(project_id, owner_id, lab, title, graph) VALUES ($1,$2,'building',$3,$4) RETURNING id", [b.project_id, u.id, b.title, JSON.stringify(b.building)]))[0];
  await sql("INSERT INTO schematic_versions(schematic_id, version, graph, message, created_by) VALUES ($1,1,$2,'Création',$3)", [s.id, JSON.stringify(b.building), u.id]);
  return ok({ id: s.id, version: 1 }, 201);
});
