/**
 * Photos proposées par les membres : origine et droits déclarés, référence exacte confirmée, publication seulement
 * après décision d'un administrateur ; photos d'annonces de la marketplace (galerie publique de l'annonce).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { call, register, type Session } from "./helpers";
import * as registerRoute from "@/app/api/auth/register/route";
import * as photos from "@/app/api/components/[id]/photos/route";
import * as photo from "@/app/api/component-photos/[id]/route";
import * as queue from "@/app/api/admin/component-photos/route";
import * as decide from "@/app/api/admin/component-photos/[id]/route";
import * as listings from "@/app/api/market/listings/route";
import * as listing from "@/app/api/market/listings/[id]/route";
import * as media from "@/app/api/shop/products/[id]/media/route";
import { sql, sqlOne } from "@/server/db";

let author: Session, other: Session, admin: Session, comp: string;
// Plus petit PNG valide (1 × 1 pixel).
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
type H = (r: Request, c: unknown) => Promise<Response>;
async function upload(h: unknown, s: Session, id: string, fields: Record<string, string>, bytes: Uint8Array = PNG) {
  const fd = new FormData(); fd.append("file", new File([bytes as BlobPart], "p.png", { type: "image/png" }));
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const r = await (h as H)(new Request("http://x", { method: "POST", body: fd, headers: { cookie: s.cookie } }), { params: Promise.resolve({ id }) });
  return { status: r.status, json: await r.json() as Record<string, unknown> };
}
const OWN = { origin: "own_photo", licence: "CC-BY-4.0", author: "Auteur Test", exact: "1", rights: "1" };

beforeAll(async () => {
  author = await register(registerRoute.POST as never, "photographe@test.local", "student");
  other = await register(registerRoute.POST as never, "autre-membre@test.local", "student");
  admin = await register(registerRoute.POST as never, "admin-photos@test.local", "engineer");
  await sql("UPDATE users SET is_admin=true WHERE email='admin-photos@test.local'");
  comp = (await sqlOne<{ id: string }>("SELECT id FROM components ORDER BY name LIMIT 1"))!.id;
});

describe("Photos de composants proposées", () => {
  it("règles : référence exacte, droits, licence admise, source https pour une licence libre, format image", async () => {
    expect((await upload(photos.POST, author, comp, { ...OWN, exact: "0" })).status).toBe(400);
    expect((await upload(photos.POST, author, comp, { ...OWN, rights: "0" })).status).toBe(400);
    expect((await upload(photos.POST, author, comp, { ...OWN, licence: "tous-droits-reserves" })).status).toBe(400);
    expect((await upload(photos.POST, author, comp, { ...OWN, origin: "free_licence", source_url: "http://exemple.org/x" })).status).toBe(400);
    expect((await upload(photos.POST, author, comp, OWN, new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 2, 3, 4, 5, 6]))).status).toBe(400);
  });

  it("proposition en attente : visible de l'auteur seulement, publiée après décision de l'administrateur", async () => {
    const r = await upload(photos.POST, author, comp, OWN);
    expect(r.status).toBe(201);
    const id = r.json.id as string;
    const seen = async (s: Session) => ((await call(photos.GET as never, "GET", "/x", { session: s, params: { id: comp } })).json.items as { id: string; status: string }[]).filter((x) => x.id === id);
    expect(await seen(author)).toMatchObject([{ status: "pending" }]);
    expect(await seen(other)).toEqual([]);
    expect((await call(photo.GET as never, "GET", "/x", { session: other, params: { id } })).status).toBe(404);
    expect((await call(queue.GET as never, "GET", "/x", { session: other })).status).toBe(403);
    expect(((await call(queue.GET as never, "GET", "/x", { session: admin })).json.items as { id: string }[]).map((x) => x.id)).toContain(id);
    // Refus sans motif impossible ; publication
    expect((await call(decide.PATCH as never, "PATCH", "/x", { session: admin, params: { id }, body: { status: "rejected", note: "" } })).status).toBe(400);
    expect((await call(decide.PATCH as never, "PATCH", "/x", { session: other, params: { id }, body: { status: "approved" } })).status).toBe(403);
    expect((await call(decide.PATCH as never, "PATCH", "/x", { session: admin, params: { id }, body: { status: "approved", note: null } })).status).toBe(200);
    expect(await seen(other)).toMatchObject([{ status: "approved" }]);
    const img = await (photo.GET as never as H)(new Request("http://x", { headers: { cookie: other.cookie } }), { params: Promise.resolve({ id }) });
    expect(img.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(PNG);
    // Une photo publiée ne peut plus être retirée par son auteur (seul un administrateur le peut)
    expect((await call(photo.DELETE as never, "DELETE", "/x", { session: author, params: { id } })).status).toBe(404);
    expect((await sql("SELECT 1 FROM notifications n JOIN users u ON u.id=n.user_id WHERE u.email='photographe@test.local' AND n.kind='component_photo'"))).toHaveLength(1);
  });

  it("licence libre : lien d'origine conservé ; refus motivé transmis à l'auteur", async () => {
    const r = await upload(photos.POST, author, comp, { ...OWN, origin: "free_licence", licence: "CC-BY-SA-4.0", author: "Auteur Wikimedia", source_url: "https://commons.wikimedia.org/wiki/File:Exemple.jpg" });
    expect(r.status).toBe(201);
    const id = r.json.id as string;
    expect((await call(decide.PATCH as never, "PATCH", "/x", { session: admin, params: { id }, body: { status: "rejected", note: "Modèle différent de la référence" } })).status).toBe(200);
    const mine = ((await call(photos.GET as never, "GET", "/x", { session: author, params: { id: comp } })).json.items as { id: string; status: string; review_note: string; source_url: string }[]).find((x) => x.id === id)!;
    expect(mine).toMatchObject({ status: "rejected", review_note: "Modèle différent de la référence", source_url: "https://commons.wikimedia.org/wiki/File:Exemple.jpg" });
    expect((await call(photo.DELETE as never, "DELETE", "/x", { session: author, params: { id } })).status).toBe(200);
  });
});

describe("Photos des annonces de la marketplace", () => {
  it("le vendeur ajoute une photo ; l'annonce l'expose (liste et détail) ; un autre membre ne peut pas en ajouter", async () => {
    const c = await call(listings.POST as never, "POST", "/x", { session: author, body: { title: "Multimètre d'occasion", description: "Fonctionne, cordons fournis.", category: "tool", condition: "used", price_xof: 15000, quantity: 1, delivery: ["pickup"], status: "published" } });
    expect(c.status).toBe(201);
    const id = (c.json.id ?? (c.json.listing as { id: string })?.id) as string;
    const fd = (b: Uint8Array) => { const f = new FormData(); f.append("file", new File([b as BlobPart], "p.png", { type: "image/png" })); return f; };
    const post = (s: Session) => (media.POST as never as H)(new Request("http://x", { method: "POST", body: fd(PNG), headers: { cookie: s.cookie } }), { params: Promise.resolve({ id }) });
    expect((await post(other)).status).toBe(404);
    expect((await post(author)).status).toBe(201);
    const d = await call(listing.GET as never, "GET", "/x", { session: other, params: { id } });
    expect((d.json.listing as { images: string[] }).images).toHaveLength(1);
    const l = ((await call(listings.GET as never, "GET", "/x?q=Multim", { session: other })).json.items as { id: string; images: string[] }[]).find((x) => x.id === id)!;
    expect(l.images).toHaveLength(1);
  });
});
