/**
 * Édition simultanée : stockage des mises à jour Yjs (CRDT) par document de projet. Les clients envoient leurs
 * mises à jour et récupèrent celles des autres (après un identifiant) ; l'ordre d'application est indifférent
 * (propriété des CRDT) et une mise à jour reçue deux fois est sans effet. Accès : membres du projet (lecture),
 * propriétaire ou éditeur (écriture).
 */
import * as Y from "yjs";
import { ApiFailure, type User } from "./api";
import { sql } from "./db";
import { projectRole } from "./access";

export const DOC_RE = /^projet:([0-9a-f-]{36}):(tableau|notes)$/;
const MAX_UPDATE = 256 * 1024, COMPACT_AFTER = 200;

async function access(u: User, doc: string, write: boolean) {
  const m = DOC_RE.exec(doc); if (!m) throw new ApiFailure(400, "Document inconnu", "err.validation");
  const role = await projectRole(m[1], u);
  if (!role) throw new ApiFailure(404, "Projet introuvable", "err.notFound");
  if (write && !["owner", "editor"].includes(role)) throw new ApiFailure(403, "Lecture seule sur ce projet", "err.forbidden");
  return m[1];
}

export async function updatesAfter(u: User, doc: string, after: number) {
  await access(u, doc, false);
  const items = await sql<{ id: string; data: string }>("SELECT id, data FROM collab_updates WHERE doc=$1 AND id > $2 ORDER BY id LIMIT 500", [doc, after]);
  return { items: items.map((x) => ({ id: Number(x.id), data: x.data })) };
}

export async function pushUpdate(u: User, doc: string, b64: string) {
  const projectId = await access(u, doc, true);
  const bin = Buffer.from(b64, "base64");
  if (!bin.length || bin.length > MAX_UPDATE) throw new ApiFailure(413, "Mise à jour vide ou trop volumineuse", "err.validation");
  // Validation : la mise à jour doit être un message Yjs décodable et applicable.
  try { Y.decodeUpdate(new Uint8Array(bin)); Y.applyUpdate(new Y.Doc(), new Uint8Array(bin)); }
  catch { throw new ApiFailure(400, "Mise à jour Yjs invalide", "err.validation"); }
  const r = (await sql<{ id: string }>("INSERT INTO collab_updates(doc, project_id, data, user_id) VALUES ($1,$2,$3,$4) RETURNING id", [doc, projectId, bin.toString("base64"), u.id]))[0];
  await compact(doc);
  return { id: Number(r.id) };
}

/**
 * Compactage : au-delà de COMPACT_AFTER mises à jour, fusion (Y.mergeUpdates) insérée D'ABORD, puis suppression des
 * mises à jour fusionnées. Sans transaction : appliquer deux fois une mise à jour Yjs est sans effet, donc un état
 * intermédiaire (fusion + originaux) reste correct ; deux compactages simultanés aussi.
 */
export async function compact(doc: string) {
  const rows = await sql<{ id: string; data: string; project_id: string }>("SELECT id, data, project_id FROM collab_updates WHERE doc=$1 ORDER BY id", [doc]);
  if (rows.length <= COMPACT_AFTER) return false;
  const merged = Y.mergeUpdates(rows.map((r) => new Uint8Array(Buffer.from(r.data, "base64"))));
  await sql("INSERT INTO collab_updates(doc, project_id, data) VALUES ($1,$2,$3)", [doc, rows[0].project_id, Buffer.from(merged).toString("base64")]);
  await sql("DELETE FROM collab_updates WHERE doc=$1 AND id <= $2", [doc, rows[rows.length - 1].id]);
  return true;
}
