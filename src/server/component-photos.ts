/**
 * Photos de composants proposées par les membres : fichier ou prise de vue, origine déclarée (photo personnelle ou
 * licence libre avec source), file de modération ; seules les photos approuvées par un administrateur sont publiées,
 * avec auteur et licence. Aucune photo n'est rattachée automatiquement à une autre référence.
 */
import { sql, sqlOne } from "./db";
import { ApiFailure } from "./api";
import { audit } from "./audit";
import { notify } from "./settings";
import { sniffMedia, MEDIA_LIMITS } from "@/lib/shop-product";

type User = { id: string; is_admin?: boolean; display_name?: string | null };
export const PHOTO_LICENCES = ["CC-BY-4.0", "CC-BY-SA-4.0", "CC0-1.0", "domaine-public"] as const;
export const MAX_PENDING_PER_USER = 20;

export interface SubmissionInput { origin: "own_photo" | "free_licence"; licence: string; author: string; source_url: string | null; caption: string | null; exact: boolean; rights: boolean; w?: number; h?: number }

/** Règles d'origine : photo personnelle (licence choisie par l'auteur) ou licence libre avec source https obligatoire. */
export function checkSubmission(i: SubmissionInput): string | null {
  if (!i.exact) return "Confirmez que la photo montre exactement cette référence";
  if (!i.rights) return "Confirmez les droits sur la photo";
  if (!(PHOTO_LICENCES as readonly string[]).includes(i.licence)) return "Licence non acceptée";
  if (i.author.trim().length < 2) return "Auteur requis";
  if (i.origin === "free_licence") {
    if (!i.source_url || !/^https:\/\/[^\s]+$/.test(i.source_url)) return "Lien d'origine (https) requis pour une photo sous licence libre";
  }
  return null;
}

export async function submit(u: User, componentId: string, file: File, i: SubmissionInput) {
  if (!(await sqlOne("SELECT 1 FROM components WHERE id=$1", [componentId]))) throw new ApiFailure(404, "Composant introuvable", "err.notFound");
  const bad = checkSubmission(i); if (bad) throw new ApiFailure(400, bad, "cph.err.rules");
  const b = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMedia(b);
  if (!mime || !mime.startsWith("image/")) throw new ApiFailure(400, "Photo PNG, JPEG ou WebP attendue", "shop.err.image");
  if (b.length > MEDIA_LIMITS.imageBytes) throw new ApiFailure(413, "Photo trop lourde (1,2 Mo maximum après réduction)", "shop.err.image");
  const n = (await sqlOne<{ n: number }>("SELECT COUNT(*)::int n FROM component_photo_submissions WHERE user_id=$1 AND status='pending'", [u.id]))!.n;
  if (n >= MAX_PENDING_PER_USER) throw new ApiFailure(409, `${MAX_PENDING_PER_USER} photos en attente au maximum`, "cph.err.quota");
  const r = (await sqlOne<{ id: string }>(`INSERT INTO component_photo_submissions(component_id, user_id, mime, data, width, height, origin, licence, author, source_url, caption)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, [componentId, u.id, mime, b, i.w ?? null, i.h ?? null, i.origin, i.licence, i.author.trim().slice(0, 120), i.origin === "free_licence" ? i.source_url : null, i.caption?.trim().slice(0, 200) || null]))!;
  await audit(u.id, "human", "component.photo.submit", { kind: "component", id: componentId }, { submission: r.id, origin: i.origin, licence: i.licence });
  return r;
}

/** Photos publiées d'une référence + propositions de l'utilisateur (avec leur état). */
export async function listFor(u: User, componentId: string) {
  return sql(`SELECT id, origin, licence, author, source_url, caption, status, review_note, width, height, created_at, user_id=$2 AS mine
    FROM component_photo_submissions WHERE component_id=$1 AND (status='approved' OR user_id=$2 OR $3::boolean) ORDER BY status='approved' DESC, created_at`, [componentId, u.id, !!u.is_admin]);
}

/** Image : publiée, ou visible de son auteur et des administrateurs. */
export async function image(u: User, id: string) {
  const r = await sqlOne<{ mime: string; data: Uint8Array; status: string; user_id: string }>("SELECT mime, data, status, user_id FROM component_photo_submissions WHERE id=$1", [id]);
  if (!r || (r.status !== "approved" && r.user_id !== u.id && !u.is_admin)) throw new ApiFailure(404, "Photo introuvable", "err.notFound");
  return r;
}

export async function queue(status: "pending" | "approved" | "rejected") {
  return sql(`SELECT p.id, p.component_id, c.name AS component_name, c.manufacturer, c.mpn, p.origin, p.licence, p.author, p.source_url, p.caption, p.status, p.review_note, p.created_at, u.display_name AS submitter
    FROM component_photo_submissions p JOIN components c ON c.id=p.component_id JOIN users u ON u.id=p.user_id WHERE p.status=$1 ORDER BY p.created_at LIMIT 200`, [status]);
}

export async function review(admin: User, id: string, status: "approved" | "rejected", note: string | null) {
  const r = await sqlOne<{ user_id: string; component_id: string; name: string }>(`UPDATE component_photo_submissions p SET status=$2, review_note=$3, reviewed_by=$4, reviewed_at=now()
    FROM components c WHERE p.id=$1 AND c.id=p.component_id RETURNING p.user_id, p.component_id, c.name`, [id, status, note, admin.id]);
  if (!r) throw new ApiFailure(404, "Photo introuvable", "err.notFound");
  await audit(admin.id, "human", "component.photo.review", { kind: "component", id: r.component_id }, { submission: id, status, note });
  await notify(r.user_id, "component_photo", status === "approved" ? `Photo publiée : ${r.name}` : `Photo refusée : ${r.name}`, note, "/components");
  return { ok: true };
}

/** Retrait : l'auteur (tant que la photo n'est pas publiée) ou un administrateur. */
export async function remove(u: User, id: string) {
  const r = await sqlOne<{ user_id: string; status: string }>("SELECT user_id, status FROM component_photo_submissions WHERE id=$1", [id]);
  if (!r || (!u.is_admin && (r.user_id !== u.id || r.status === "approved"))) throw new ApiFailure(404, "Photo introuvable", "err.notFound");
  await sql("DELETE FROM component_photo_submissions WHERE id=$1", [id]);
  await audit(u.id, "human", "component.photo.delete", { kind: "component_photo", id }, {});
  return { ok: true };
}
