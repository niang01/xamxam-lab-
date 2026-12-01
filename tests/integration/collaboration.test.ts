/** Édition simultanée (CRDT Yjs) : convergence de modifications concurrentes via l'API, droits, validation, compactage. */
import { beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { call, register, type Session } from "./helpers";
import * as registerRoute from "@/app/api/auth/register/route";
import * as projects from "@/app/api/projects/route";
import * as members from "@/app/api/projects/[id]/members/route";
import * as collab from "@/app/api/collab/route";
import { sql } from "@/server/db";

let owner: Session, editor: Session, viewer: Session, outsider: Session, doc = "";
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");
async function pull(s: Session, d: Y.Doc, after = 0) {
  const r = (await call(collab.GET as never, "GET", `/x?doc=${encodeURIComponent(doc)}&apres=${after}`, { session: s })).json as { items: { id: number; data: string }[] };
  for (const it of r.items) Y.applyUpdate(d, new Uint8Array(Buffer.from(it.data, "base64")), "remote");
  return r.items.at(-1)?.id ?? after;
}
const push = (s: Session, u: Uint8Array) => call(collab.POST as never, "POST", "/x", { session: s, body: { doc, update: b64(u) } });

beforeAll(async () => {
  owner = await register(registerRoute.POST as never, "collab-proprio@test.local", "engineer");
  editor = await register(registerRoute.POST as never, "collab-editeur@test.local", "engineer");
  viewer = await register(registerRoute.POST as never, "collab-lecteur@test.local", "student");
  outsider = await register(registerRoute.POST as never, "collab-exterieur@test.local", "student");
  const id = (await call(projects.POST as never, "POST", "/api/projects", { session: owner, body: { title: "Projet collaboratif", discipline: "electrique" } })).json.id as string;
  for (const [email, role] of [["collab-editeur@test.local", "editor"], ["collab-lecteur@test.local", "viewer"]])
    expect((await call(members.POST as never, "POST", `/api/projects/${id}/members`, { session: owner, params: { id }, body: { email, role } })).status).toBeLessThan(300);
  doc = `projet:${id}:tableau`;
});

describe("Édition simultanée (Yjs)", () => {
  it("modifications concurrentes hors ligne de deux personnes : états identiques après synchronisation", async () => {
    const a = new Y.Doc(), b = new Y.Doc();
    // Chacun travaille sans connaître l'autre
    a.getMap("shapes").set("n1", { type: "note", x: 10, y: 10, text: "Idée A" });
    a.getText("notes").insert(0, "Compte rendu : ");
    b.getMap("shapes").set("n2", { type: "note", x: 50, y: 50, text: "Idée B" });
    b.getText("notes").insert(0, "Ordre du jour. ");
    expect((await push(owner, Y.encodeStateAsUpdate(a))).status).toBe(201);
    expect((await push(editor, Y.encodeStateAsUpdate(b))).status).toBe(201);
    await pull(owner, a); await pull(editor, b);
    expect(a.getMap("shapes").toJSON()).toEqual(b.getMap("shapes").toJSON());
    expect(Object.keys(a.getMap("shapes").toJSON()).sort()).toEqual(["n1", "n2"]);
    expect(a.getText("notes").toString()).toBe(b.getText("notes").toString());
    expect(a.getText("notes").toString()).toMatch(/Compte rendu : /); expect(a.getText("notes").toString()).toMatch(/Ordre du jour\. /);
    // Le lecteur voit le même état mais ne peut pas écrire ; une personne extérieure n'y accède pas
    const v = new Y.Doc(); await pull(viewer, v);
    expect(v.getMap("shapes").toJSON()).toEqual(a.getMap("shapes").toJSON());
    expect((await push(viewer, Y.encodeStateAsUpdate(v))).status).toBe(403);
    expect((await call(collab.GET as never, "GET", `/x?doc=${encodeURIComponent(doc)}`, { session: outsider })).status).toBe(404);
  });
  it("mise à jour invalide refusée ; document inconnu refusé", async () => {
    expect((await call(collab.POST as never, "POST", "/x", { session: owner, body: { doc, update: Buffer.from("pas du Yjs").toString("base64") } })).status).toBe(400);
    expect((await call(collab.GET as never, "GET", "/x?doc=autre:chose", { session: owner })).status).toBe(400);
  });
  it("compactage au-delà de 200 mises à jour : un nouveau client obtient exactement le même état", async () => {
    const a = new Y.Doc(); await pull(owner, a);
    for (let i = 0; i < 210; i++) {
      const before = Y.encodeStateVector(a);
      a.getMap("shapes").set(`k${i}`, { type: "rect", x: i, y: i });
      expect((await push(owner, Y.encodeStateAsUpdate(a, before))).status).toBe(201);
    }
    const n = (await sql<{ n: number }>("SELECT COUNT(*)::int AS n FROM collab_updates WHERE doc=$1", [doc]))[0].n;
    expect(n).toBeLessThan(50);
    const fresh = new Y.Doc(); await pull(editor, fresh);
    expect(fresh.getMap("shapes").toJSON()).toEqual(a.getMap("shapes").toJSON());
    expect(fresh.getMap("shapes").size).toBe(212);
  });
});
