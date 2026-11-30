import { beforeAll, describe, expect, it } from "vitest";
import { call, register, type Session } from "./helpers";
import * as registerRoute from "@/app/api/auth/register/route";
import * as vendor from "@/app/api/shop/vendor/route";
import * as products from "@/app/api/shop/products/route";
import * as product from "@/app/api/shop/products/[id]/route";
import * as media from "@/app/api/shop/products/[id]/media/route";
import * as image from "@/app/api/shop/images/[id]/route";
import * as file from "@/app/api/shop/files/[id]/route";
import * as catalog from "@/app/api/shop/catalog/route";
import * as cart from "@/app/api/shop/cart/route";
import * as checkout from "@/app/api/shop/checkout/route";
import * as order from "@/app/api/shop/orders/[id]/route";
import { sql } from "@/server/db";

// Vrais fichiers minimaux : PNG 1×1, JPEG (en-tête SOI/APP0), PDF, MP4 (boîte ftyp).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.alloc(64)]);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]), Buffer.alloc(64)]);

type H = (r: Request, c: unknown) => Promise<Response>;
async function upload(h: unknown, s: Session, id: string, bytes: Buffer, name: string, method = "POST") {
  const fd = new FormData(); fd.append("file", new File([new Uint8Array(bytes)], name)); fd.append("w", "800"); fd.append("h", "600");
  const r = await (h as H)(new Request("http://x", { method, body: fd, headers: { cookie: s.cookie } }), { params: Promise.resolve({ id }) });
  return { status: r.status, json: await r.json() as Record<string, unknown> };
}

let seller: Session, buyer: Session, pid = "", acc = "";
const base = { title: "Onduleur hybride 3 kW", short_description: "Onduleur MPPT pour site isolé", description: "Fiche complète déclarée par le vendeur.", category: "equipment", condition: "new",
  shop_section: "onduleurs", subcategory: "Hybride", manufacturer: "Fabricant déclaré", brand: "Marque déclarée", reference: "HYB-3K", sku: "OND-3K", barcode: "4006381333931",
  price_xof: 450000, promo_price_xof: 420000, quantity: 5, delivery: ["pickup"], specs: [{ name: "Puissance", value: "3 kW" }],
  variants: [{ label: "24 V", sku: "OND-3K-24", price_xof: null, quantity: 2 }, { label: "48 V", sku: "OND-3K-48", price_xof: 470000, quantity: 1 }], shop_status: "draft" };

beforeAll(async () => {
  seller = await register(registerRoute.POST as never, "vendeur-produits@test.local", "company");
  buyer = await register(registerRoute.POST as never, "client-produits@test.local", "student");
});

describe("Boutique : gestion des produits", () => {
  it("création : profil vendeur obligatoire ; promotion, code-barres et variantes contrôlés", async () => {
    expect((await call(products.POST as never, "POST", "/x", { session: seller, body: base })).json.key).toBe("shop.err.vendor");
    await call(vendor.PUT as never, "PUT", "/x", { session: seller, body: { business_name: "Solaire Thiès" } });
    expect((await call(products.POST as never, "POST", "/x", { session: seller, body: { ...base, promo_price_xof: 500000 } })).status).toBe(400);
    expect((await call(products.POST as never, "POST", "/x", { session: seller, body: { ...base, barcode: "4006381333932" } })).status).toBe(400);
    expect((await call(products.POST as never, "POST", "/x", { session: seller, body: { ...base, variants: [base.variants[0], base.variants[0]] } })).status).toBe(400);
    const r = await call(products.POST as never, "POST", "/x", { session: seller, body: base });
    expect(r.status).toBe(201); pid = r.json.id as string;
    expect((await call(products.POST as never, "POST", "/x", { session: seller, body: { ...base, title: "Doublon" } })).json.key).toBe("shop.err.sku");
    acc = (await call(products.POST as never, "POST", "/x", { session: seller, body: { ...base, title: "Câble solaire 6 mm²", sku: "CAB-6", barcode: null, promo_price_xof: null, price_xof: 900, variants: [], shop_section: "consommables", shop_status: "published" } })).json.id as string;
  });

  it("brouillon invisible des clients, visible du vendeur", async () => {
    expect((await call(product.GET as never, "GET", "/x", { session: buyer, params: { id: pid } })).status).toBe(404);
    expect((await call(product.GET as never, "GET", "/x", { session: seller, params: { id: pid } })).json.mine).toBe(true);
  });

  it("médias : plusieurs photos, image principale, ordre, remplacement, suppression ; vidéo et PDF ; formats contrôlés", async () => {
    const a = await upload(media.POST, seller, pid, PNG, "face.png");
    const b = await upload(media.POST, seller, pid, JPG, "dos.jpg");
    const c = await upload(media.POST, seller, pid, PNG, "plaque.png");
    expect([a.status, b.status, c.status]).toEqual([201, 201, 201]);
    expect((await upload(media.POST, buyer, pid, PNG, "x.png")).status).toBe(404);
    expect((await upload(media.POST, seller, pid, Buffer.from("GIF89a-----------"), "x.gif")).status).toBe(400);
    let m = (await call(media.GET as never, "GET", "/x", { session: seller, params: { id: pid } })).json as { images: { id: string; is_main: boolean }[] };
    expect(m.images.map((i) => i.id)).toEqual([a.json.id, b.json.id, c.json.id]);
    expect(m.images[0].is_main).toBe(true);
    // Nouvel ordre : la photo « plaque » devient principale
    expect((await call(media.PUT as never, "PUT", "/x", { session: seller, params: { id: pid }, body: { order: [b.json.id, c.json.id], main: c.json.id } })).status).toBe(400);
    expect((await call(media.PUT as never, "PUT", "/x", { session: seller, params: { id: pid }, body: { order: [b.json.id, c.json.id, a.json.id], main: c.json.id } })).status).toBe(200);
    m = (await call(media.GET as never, "GET", "/x", { session: seller, params: { id: pid } })).json as typeof m;
    expect(m.images.map((i) => i.id)).toEqual([c.json.id, b.json.id, a.json.id]);
    // Remplacement (photo recadrée) puis suppression de l'image principale : la suivante prend le relais
    expect((await upload(image.PUT, seller, c.json.id as string, JPG, "recadree.jpg", "PUT")).status).toBe(200);
    expect((await sql<{ mime: string }>("SELECT mime FROM listing_images WHERE id=$1", [c.json.id]))[0].mime).toBe("image/jpeg");
    expect((await call(image.DELETE as never, "DELETE", "/x", { session: buyer, params: { id: c.json.id as string } })).status).toBe(404);
    expect((await call(image.DELETE as never, "DELETE", "/x", { session: seller, params: { id: c.json.id as string } })).status).toBe(200);
    m = (await call(media.GET as never, "GET", "/x", { session: seller, params: { id: pid } })).json as typeof m;
    expect(m.images[0]).toMatchObject({ id: b.json.id, is_main: true });
    const v = await upload(media.POST, seller, pid, MP4, "demo.mp4"), d = await upload(media.POST, seller, pid, PDF, "fiche.pdf");
    expect([v.json.kind, d.json.kind]).toEqual(["video", "datasheet"]);
    expect((await upload(media.POST, seller, pid, MP4, "demo2.mp4")).status).toBe(409);
    const part = await (file.GET as never as H)(new Request("http://x", { headers: { cookie: buyer.cookie, range: "bytes=0-7" } }), { params: Promise.resolve({ id: v.json.id }) });
    expect(part.status).toBe(206); expect((await part.arrayBuffer()).byteLength).toBe(8);
    const pdf = await (file.GET as never as H)(new Request("http://x", { headers: { cookie: buyer.cookie } }), { params: Promise.resolve({ id: d.json.id }) });
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
  });

  it("publication, fiche publique, produits liés, panier avec variante et prix effectif", async () => {
    expect((await call(product.PATCH as never, "PATCH", "/x", { session: seller, params: { id: pid }, body: { shop_status: "published", accessories: [acc], related: ["00000000-0000-4000-8000-000000000000"] } })).status).toBe(400);
    expect((await call(product.PATCH as never, "PATCH", "/x", { session: seller, params: { id: pid }, body: { shop_status: "published", accessories: [acc] } })).status).toBe(200);
    const p = (await call(product.GET as never, "GET", "/x", { session: buyer, params: { id: pid } })).json as { images: unknown[]; videos: unknown[]; datasheets: unknown[]; accessory_items: { title: string }[]; mine: boolean };
    expect(p.mine).toBe(false); expect(p.images).toHaveLength(2); expect(p.videos).toHaveLength(1); expect(p.datasheets).toHaveLength(1);
    expect(p.accessory_items[0].title).toBe("Câble solaire 6 mm²");
    const cat = (await call(catalog.GET as never, "GET", "/api/shop/catalog?q=HYB-3K", { session: buyer })).json.items as { id: string; promo_price_xof: number }[];
    expect(Number(cat.find((x) => x.id === pid)?.promo_price_xof)).toBe(420000);
    expect((await call(cart.POST as never, "POST", "/x", { session: buyer, body: { items: [{ listing_id: pid, qty: 1 }] } })).json.key).toBe("shop.err.variant");
    expect((await call(cart.POST as never, "POST", "/x", { session: buyer, body: { items: [{ listing_id: pid, qty: 2, variant: "48 V" }] } })).json.key).toBe("shop.err.stock");
    const c = await call(cart.POST as never, "POST", "/x", { session: buyer, body: { items: [{ listing_id: pid, qty: 1, variant: "48 V" }, { listing_id: pid, qty: 2, variant: "24 V" }] } });
    expect(c.json.total_xof).toBe(470000 + 2 * 420000);
    const id = ((await call(checkout.POST as never, "POST", "/x", { session: buyer, body: { delivery_method: "pickup" } })).json.orders as string[])[0];
    expect((await call(order.POST as never, "POST", "/x", { session: seller, params: { id }, body: { status: "confirmed" } })).status).toBe(200);
    const after = (await sql<{ variants: { label: string; quantity: number }[]; quantity: number }>("SELECT variants, quantity FROM market_listings WHERE id=$1", [pid]))[0];
    expect(after.variants.map((v) => v.quantity)).toEqual([0, 0]); expect(after.quantity).toBe(2);
  });

  it("indisponible : visible mais non commandable ; archivé : retiré", async () => {
    await call(product.PATCH as never, "PATCH", "/x", { session: seller, params: { id: acc }, body: { shop_status: "unavailable" } });
    const cat = (await call(catalog.GET as never, "GET", "/api/shop/catalog?q=Câble", { session: buyer })).json.items as { unavailable: boolean }[];
    expect(cat[0].unavailable).toBe(true);
    expect((await call(cart.POST as never, "POST", "/x", { session: buyer, body: { items: [{ listing_id: acc, qty: 1 }] } })).json.key).toBe("shop.err.unavailable");
    await call(product.DELETE as never, "DELETE", "/x", { session: seller, params: { id: acc } });
    expect((await call(product.GET as never, "GET", "/x", { session: buyer, params: { id: acc } })).status).toBe(404);
    expect(((await call(products.GET as never, "GET", "/x", { session: seller })).json.items as { id: string; shop_status: string }[]).find((x) => x.id === acc)?.shop_status).toBe("archived");
  });
});
