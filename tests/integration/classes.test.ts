/** Classes virtuelles planifiées : planification, notification, fenêtre d'ouverture de la salle, accès, annulation, iCalendar. */
import { beforeAll, describe, expect, it } from "vitest";
import { call, register, type Session } from "./helpers";
import * as registerRoute from "@/app/api/auth/register/route";
import * as courses from "@/app/api/courses/route";
import * as enroll from "@/app/api/courses/[id]/enroll/route";
import * as sessions from "@/app/api/courses/[id]/sessions/route";
import * as classes from "@/app/api/classes/route";
import * as one from "@/app/api/classes/[sid]/route";
import * as join from "@/app/api/classes/[sid]/join/route";
import * as signal from "@/app/api/classes/[sid]/signal/route";
import * as icsRoute from "@/app/api/classes/[sid]/ics/route";
import { roomOpen } from "@/server/classes";
import { sql } from "@/server/db";

let teacher: Session, learner: Session, outsider: Session, courseId = "", sid = "";
beforeAll(async () => {
  teacher = await register(registerRoute.POST as never, "classe-formateur@test.local", "teacher");
  learner = await register(registerRoute.POST as never, "classe-apprenant@test.local", "student");
  outsider = await register(registerRoute.POST as never, "classe-externe@test.local", "student");
  courseId = (await call(courses.POST as never, "POST", "/x", { session: teacher, body: { title: "Électronique de puissance", domain: "Électronique", level: "student", lang: "fr", lessons: [{ title: "Hacheurs", body: "…", module: "Module 1" }], quiz: [], published: true } })).json.id as string;
  await call(enroll.POST as never, "POST", "/x", { session: learner, params: { id: courseId }, body: {} });
});

describe("Classes virtuelles", () => {
  it("fenêtre d'ouverture : 15 min avant le début jusqu'à 15 min après la fin", () => {
    const t0 = new Date("2026-12-02T10:00:00Z");
    expect(roomOpen(t0, 60, new Date("2026-12-02T09:44:00Z"))).toBe("before");
    expect(roomOpen(t0, 60, new Date("2026-12-02T09:45:00Z"))).toBe("open");
    expect(roomOpen(t0, 60, new Date("2026-12-02T11:15:00Z"))).toBe("open");
    expect(roomOpen(t0, 60, new Date("2026-12-02T11:15:01Z"))).toBe("ended");
  });
  it("planification par l'auteur seulement ; inscrits notifiés ; personne extérieure sans accès", async () => {
    const starts = new Date(Date.now() + 2 * 3600_000).toISOString();
    expect((await call(sessions.POST as never, "POST", "/x", { session: learner, params: { id: courseId }, body: { title: "TD hacheur série", starts_at: starts, duration_min: 60 } })).status).toBe(403);
    expect((await call(sessions.POST as never, "POST", "/x", { session: teacher, params: { id: courseId }, body: { title: "TD passé", starts_at: "2020-01-01T10:00:00Z", duration_min: 60 } })).status).toBe(400);
    const r = await call(sessions.POST as never, "POST", "/x", { session: teacher, params: { id: courseId }, body: { title: "TD hacheur série", starts_at: starts, duration_min: 60 } });
    expect(r.status).toBe(201); sid = r.json.id as string;
    expect(((await call(classes.GET as never, "GET", "/x", { session: learner })).json.items as { title: string }[]).map((x) => x.title)).toEqual(["TD hacheur série"]);
    expect((await call(classes.GET as never, "GET", "/x", { session: outsider })).json.items).toEqual([]);
    const n = await sql<{ title: string }>("SELECT n.title FROM notifications n JOIN users u ON u.id=n.user_id WHERE u.email='classe-apprenant@test.local'");
    expect(n.map((x) => x.title)).toContain("Classe virtuelle : TD hacheur série");
  });
  it("salle : fermée avant la fenêtre ; ouverte pendant (auteur et inscrit se voient) ; refusée à l'extérieur ; fermée après annulation", async () => {
    expect((await call(join.POST as never, "POST", "/x", { session: learner, params: { sid }, body: {} })).status).toBe(409);
    await sql("UPDATE course_sessions SET starts_at = now() + interval '5 minutes' WHERE id=$1", [sid]);   // la séance commence dans 5 min
    const a = await call(join.POST as never, "POST", "/x", { session: teacher, params: { sid }, body: {} });
    expect(a.status).toBe(200);
    const b = await call(join.POST as never, "POST", "/x", { session: learner, params: { sid }, body: {} });
    expect((b.json.peers as { id: string }[]).map((p) => p.id)).toEqual([a.json.peer_id]);
    expect((await call(signal.POST as never, "POST", "/x", { session: learner, params: { sid }, body: { from: b.json.peer_id, to: a.json.peer_id, kind: "offer", payload: { sdp: "v=0" } } })).status).toBe(200);
    const got = await call(signal.GET as never, "GET", `/x?peer=${a.json.peer_id}&after=0`, { session: teacher, params: { sid } });
    expect((got.json.signals as { kind: string }[])[0].kind).toBe("offer");
    expect((await call(join.POST as never, "POST", "/x", { session: outsider, params: { sid }, body: {} })).status).toBe(404);
    expect((await call(one.DELETE as never, "DELETE", "/x", { session: learner, params: { sid } })).status).toBe(403);
    expect((await call(one.DELETE as never, "DELETE", "/x", { session: teacher, params: { sid } })).status).toBe(200);
    expect((await call(join.POST as never, "POST", "/x", { session: learner, params: { sid }, body: {} })).status).toBe(409);
  });
  it("invitation iCalendar (RFC 5545)", async () => {
    const res = await icsRoute.GET(new Request("http://localhost/x", { headers: { cookie: learner.cookie } }) as never, { params: Promise.resolve({ sid }) } as never);
    expect(res.headers.get("content-type")).toMatch(/text\/calendar/);
    const txt = await res.text();
    expect(txt).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2.0\r\n/);
    expect(txt).toContain("SUMMARY:TD hacheur série"); expect(txt).toMatch(/DTSTART:\d{8}T\d{6}Z/); expect(txt).toContain(`UID:${sid}@xamxam-lab`);
  });
});
