/**
 * Classes virtuelles planifiées (FAD) : séances d'un cours, salle de visioconférence ouverte de 15 minutes avant le
 * début à 15 minutes après la fin, pour l'auteur du cours et les inscrits ; notification des inscrits ; export iCalendar.
 */
import { ApiFailure, type User } from "./api";
import { sql, sqlOne } from "./db";
import { notify } from "./settings";
import { audit } from "./audit";

export const MARGIN_MIN = 15;
type Session = { id: string; course_id: string; title: string; starts_at: string; duration_min: number; cancelled_at: string | null; course_title: string; author_id: string };

/** Fenêtre d'ouverture de la salle (fonction pure, testée). */
export function roomOpen(startsAt: Date, durationMin: number, now: Date, margin = MARGIN_MIN): "before" | "open" | "ended" {
  const t0 = startsAt.getTime() - margin * 60_000, t1 = startsAt.getTime() + (durationMin + margin) * 60_000;
  return now.getTime() < t0 ? "before" : now.getTime() > t1 ? "ended" : "open";
}

async function courseRole(courseId: string, u: User): Promise<"author" | "learner" | null> {
  const c = await sqlOne<{ author_id: string; enrolled: boolean }>("SELECT author_id, EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id=c.id AND e.user_id=$2) AS enrolled FROM courses c WHERE c.id=$1", [courseId, u.id]);
  if (!c) return null;
  return c.author_id === u.id ? "author" : c.enrolled ? "learner" : null;
}
export async function getSession(id: string, u: User) {
  const s = await sqlOne<Session>("SELECT s.*, c.title AS course_title, c.author_id FROM course_sessions s JOIN courses c ON c.id=s.course_id WHERE s.id=$1", [id]);
  if (!s) throw new ApiFailure(404, "Séance introuvable", "err.notFound");
  const role = await courseRole(s.course_id, u);
  if (!role) throw new ApiFailure(404, "Séance introuvable", "err.notFound");
  return { s, role };
}

export async function schedule(u: User, courseId: string, b: { title: string; starts_at: string; duration_min: number }) {
  if ((await courseRole(courseId, u)) !== "author") throw new ApiFailure(403, "Seul l'auteur du cours planifie les séances", "err.forbidden");
  if (new Date(b.starts_at).getTime() < Date.now() - 5 * 60_000) throw new ApiFailure(400, "La séance doit commencer dans le futur", "err.validation");
  const r = (await sql<{ id: string }>("INSERT INTO course_sessions(course_id, title, starts_at, duration_min, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id", [courseId, b.title, b.starts_at, b.duration_min, u.id]))[0];
  const course = await sqlOne<{ title: string }>("SELECT title FROM courses WHERE id=$1", [courseId]);
  for (const e of await sql<{ user_id: string }>("SELECT user_id FROM enrollments WHERE course_id=$1", [courseId]))
    await notify(e.user_id, "course", `Classe virtuelle : ${b.title}`, `${course?.title ?? ""} — ${new Date(b.starts_at).toLocaleString("fr-FR", { timeZone: "UTC" })} UTC (${b.duration_min} min)`, "/fad?onglet=classes");
  await audit(u.id, "human", "class.schedule", { kind: "course_session", id: r.id });
  return r;
}

export async function cancel(u: User, id: string) {
  const { s, role } = await getSession(id, u);
  if (role !== "author") throw new ApiFailure(403, "Seul l'auteur du cours annule une séance", "err.forbidden");
  await sql("UPDATE course_sessions SET cancelled_at=now() WHERE id=$1 AND cancelled_at IS NULL", [id]);
  for (const e of await sql<{ user_id: string }>("SELECT user_id FROM enrollments WHERE course_id=$1", [s.course_id]))
    await notify(e.user_id, "course", `Classe virtuelle annulée : ${s.title}`, null, "/fad?onglet=classes");
}

/** Séances des cours que je suis ou que j'anime (à venir et récentes). */
export async function mySessions(u: User) {
  return sql(`SELECT s.id, s.title, s.starts_at, s.duration_min, s.cancelled_at, c.id AS course_id, c.title AS course_title, (c.author_id=$1) AS is_author
    FROM course_sessions s JOIN courses c ON c.id=s.course_id
    WHERE (c.author_id=$1 OR EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id=c.id AND e.user_id=$1))
      AND s.starts_at + (s.duration_min + 60) * interval '1 minute' > now() ORDER BY s.starts_at LIMIT 100`, [u.id]);
}

/** Salle de la séance : accès réservé et fenêtre d'ouverture contrôlée. */
export async function requireOpenRoom(u: User, id: string) {
  const { s } = await getSession(id, u);
  if (s.cancelled_at) throw new ApiFailure(409, "Séance annulée", "class.cancelled");
  const st = roomOpen(new Date(s.starts_at), s.duration_min, new Date());
  if (st !== "open") throw new ApiFailure(409, st === "before" ? `La salle ouvre ${MARGIN_MIN} minutes avant le début` : "Séance terminée", "class.closed");
  return { col: "session_id" as const, id };
}

/** Invitation iCalendar (RFC 5545) d'une séance. */
export function ics(s: { id: string; title: string; starts_at: string; duration_min: number; course_title: string }, origin: string): string {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const start = new Date(s.starts_at), end = new Date(start.getTime() + s.duration_min * 60_000);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//XAM-XAM LAB//Classes virtuelles//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${s.id}@xamxam-lab`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(start)}`, `DTEND:${f(end)}`, `SUMMARY:${esc(s.title)}`,
    `DESCRIPTION:${esc(`${s.course_title} — classe virtuelle XAM-XAM LAB`)}`, `URL:${origin}/fad?onglet=classes`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}
