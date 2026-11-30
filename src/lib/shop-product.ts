/**
 * Fiche produit de la boutique (fonctions pures, testées) : validation, code-barres, prix effectif, variantes,
 * statuts, dimensions de redimensionnement des photos. Les prix et stocks sont DÉCLARÉS par le vendeur.
 */
import { z } from "zod";
import { MARKET_CATEGORIES, MARKET_CONDITIONS, MARKET_DELIVERY, isIntangible, type Category } from "./market";
import { SECTION_KEYS } from "./shop";

export const PRODUCT_STATUSES = ["draft", "published", "unavailable", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
/** Statut de l'annonce sous-jacente : seul un produit publié ou indisponible est visible ; jamais « vendu » à tort. */
export function listingStatusFor(s: ProductStatus): "draft" | "published" {
  return s === "published" || s === "unavailable" ? "published" : "draft";
}

/** Code-barres EAN-8, UPC-A (12), EAN-13, GTIN-14 : chiffre de contrôle GS1 vérifié. Autres codes (Code 128…) : texte libre accepté. */
export function gtinValid(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false;
  const d = code.split("").map(Number), check = d.pop()!;
  const sum = d.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}
export function barcodeIssue(code: string): string | null {
  if (/^\d+$/.test(code) && [8, 12, 13, 14].includes(code.length) && !gtinValid(code)) return "Chiffre de contrôle du code-barres incorrect (EAN/UPC)";
  if (!/^[\x20-\x7e]{1,48}$/.test(code)) return "Code-barres : caractères imprimables uniquement (48 au maximum)";
  return null;
}

export const variantInput = z.object({
  label: z.string().trim().min(1).max(80),
  sku: z.string().trim().max(64).nullable().default(null),
  price_xof: z.number().int().min(0).max(1_000_000_000_000).nullable().default(null),   // null = prix du produit
  quantity: z.number().int().min(0).max(1_000_000).nullable().default(null),             // null = stock non suivi
});
export type Variant = z.output<typeof variantInput>;

const spec = z.object({ name: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(200) });
const https = z.string().url().max(500).refine((s) => s.startsWith("https://"), "Lien https requis");

const base = {
  title: z.string().trim().min(3).max(140),
  short_description: z.string().trim().max(300).nullable().default(null),
  description: z.string().trim().max(10000).default(""),
  category: z.enum(MARKET_CATEGORIES),
  condition: z.enum(MARKET_CONDITIONS).default("new"),
  shop_section: z.enum(SECTION_KEYS),
  subcategory: z.string().trim().max(80).nullable().default(null),
  manufacturer: z.string().trim().max(80).nullable().default(null),
  brand: z.string().trim().max(80).nullable().default(null),
  reference: z.string().trim().max(80).nullable().default(null),
  sku: z.string().trim().max(64).nullable().default(null),
  barcode: z.string().trim().max(48).nullable().default(null),
  price_xof: z.number().int().min(0).max(1_000_000_000_000).nullable().default(null),
  promo_price_xof: z.number().int().min(0).max(1_000_000_000_000).nullable().default(null),
  quantity: z.number().int().min(0).max(1_000_000).nullable().default(null),
  location: z.string().trim().max(120).nullable().default(null),
  delivery: z.array(z.enum(MARKET_DELIVERY)).max(4).default([]),
  specs: z.array(spec).max(60).default([]),
  variants: z.array(variantInput).max(50).default([]),
  related: z.array(z.uuid()).max(12).default([]),
  accessories: z.array(z.uuid()).max(12).default([]),
  datasheet_url: https.nullable().default(null),
  component_id: z.uuid().nullable().default(null),
  shop_status: z.enum(PRODUCT_STATUSES).default("draft"),
};

type Draft = { category?: Category; condition?: string; price_xof?: number | null; promo_price_xof?: number | null; barcode?: string | null; variants?: Variant[]; status?: ProductStatus; shop_status?: ProductStatus; title?: string };
/** Règles de cohérence d'une fiche (création ou fiche fusionnée après modification). */
export function productIssues(p: Draft & { delivery?: string[] }): { path: string; message: string }[] {
  const out: { path: string; message: string }[] = [];
  if (p.promo_price_xof != null && (p.price_xof == null || p.promo_price_xof >= p.price_xof)) out.push({ path: "promo_price_xof", message: "Le prix promotionnel doit être inférieur au prix normal" });
  if (p.barcode) { const b = barcodeIssue(p.barcode); if (b) out.push({ path: "barcode", message: b }); }
  const labels = (p.variants ?? []).map((v) => v.label.toLowerCase());
  if (new Set(labels).size !== labels.length) out.push({ path: "variants", message: "Deux variantes portent le même libellé" });
  const skus = (p.variants ?? []).map((v) => v.sku).filter(Boolean);
  if (new Set(skus).size !== skus.length) out.push({ path: "variants", message: "Deux variantes portent la même référence SKU" });
  if (p.category && p.condition) {
    if (isIntangible(p.category) && p.condition !== "na") out.push({ path: "condition", message: "Sans objet pour une prestation immatérielle" });
    if (!isIntangible(p.category) && p.condition === "na") out.push({ path: "condition", message: "Indiquez l'état du matériel (neuf, occasion, reconditionné)" });
  }
  if (p.delivery && new Set(p.delivery).size !== p.delivery.length) out.push({ path: "delivery", message: "Mode de remise en double" });
  return out;
}

export const productInput = z.object(base).superRefine((v, ctx) => { for (const i of productIssues(v)) ctx.addIssue({ code: "custom", path: [i.path], message: i.message }); });
/** Modification partielle : seuls les champs envoyés changent (aucune valeur par défaut réappliquée). */
const unwrapDefault = (s: z.ZodType): z.ZodType => (s instanceof z.ZodDefault ? (s.unwrap() as z.ZodType) : s);
export const productPatch = z.object(Object.fromEntries(Object.entries(base).map(([k, s]) => [k, unwrapDefault(s as z.ZodType).optional()]))) as unknown as z.ZodType<Partial<z.output<z.ZodObject<typeof base>>>>;
export type ProductInput = z.output<typeof productInput>;

/** Prix appliqué au panier : prix de la variante, sinon promotion, sinon prix normal ; null = prix sur demande. */
export function effectivePrice(p: { price_xof: number | null; promo_price_xof: number | null; variants?: Variant[] }, variant = ""): number | null {
  const v = variant ? p.variants?.find((x) => x.label === variant) : undefined;
  if (v && v.price_xof != null) return v.price_xof;
  return p.promo_price_xof ?? p.price_xof;
}
/** Remise affichée (en %), arrondie à l'unité ; null sans promotion. */
export function discountPercent(price: number | null, promo: number | null): number | null {
  if (price == null || promo == null || price <= 0 || promo >= price) return null;
  return Math.round((1 - promo / price) * 100);
}

/** Dimensions d'une photo ramenée dans un carré de `max` pixels (proportions conservées, jamais agrandie). */
export function fitWithin(w: number, h: number, max: number): { w: number; h: number } {
  if (w <= max && h <= max) return { w, h };
  const k = max / Math.max(w, h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
/** Rectangle de recadrage normalisé (glissé dans n'importe quel sens), borné à l'image, minimum 8 px. */
export function normRect(x0: number, y0: number, x1: number, y1: number, W: number, H: number): { x: number; y: number; w: number; h: number } | null {
  const x = Math.max(0, Math.min(x0, x1)), y = Math.max(0, Math.min(y0, y1));
  const w = Math.min(W, Math.max(x0, x1)) - x, h = Math.min(H, Math.max(y0, y1)) - y;
  return w >= 8 && h >= 8 ? { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) } : null;
}
/** Nouvel ordre après déplacement d'un élément (glisser-déposer ou flèches). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list.slice();
  const out = list.slice(), [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

/** Type d'un fichier téléversé reconnu par sa signature (jamais par son nom ni le type déclaré). */
export function sniffMedia(b: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | "video/mp4" | "video/webm" | "application/pdf" | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return "video/mp4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  return null;
}
export const MEDIA_LIMITS = { images: 12, imageBytes: 1_200_000, videos: 1, videoBytes: 8_000_000, datasheets: 3, pdfBytes: 4_000_000 } as const;
