"use client";
/** Fiche produit publique : galerie (photo principale, vignettes, vidéo), prix et promotion, variantes, stock déclaré,
 *  caractéristiques, fiches techniques PDF, produits liés et accessoires compatibles, ajout au panier. */
import Link from "next/link";
import { use, useState } from "react";
import { useApp } from "@/components/providers";
import { Btn, Card, ErrorBox, Input, Page, Pill, Select } from "@/components/ui";
import { useData } from "@/lib/client/hooks";
import { post } from "@/lib/client/api";
import { discountPercent, effectivePrice, type Variant } from "@/lib/shop-product";
import type { MsgKey } from "@/lib/i18n/messages";

type Linked = { id: string; title: string; price_xof: number | null; promo_price_xof: number | null; image_id: string | null };
type P = {
  id: string; title: string; short_description: string | null; description: string; category: string; condition: string; shop_section: string; subcategory: string | null; manufacturer: string | null; brand: string | null;
  reference: string | null; sku: string | null; barcode: string | null; price_xof: number | null; promo_price_xof: number | null; quantity: number | null; location: string | null; delivery: string[];
  specs: { name: string; value: string }[]; variants: Variant[]; datasheet_url: string | null; shop_status: string | null; seller: string; seller_verified: boolean; mine: boolean;
  images: { id: string }[]; videos: { id: string; name: string; mime: string }[]; datasheets: { id: string; name: string; size: number }[]; related_items: Linked[]; accessory_items: Linked[];
};
const fcfa = (n: number | null) => (n == null ? null : `${Number(n).toLocaleString("fr-FR")} FCFA`);
const n = (x: unknown) => (x == null ? null : Number(x));

function Mini({ l }: { l: Linked }) {
  const { t } = useApp();
  return <li><Link href={`/boutique/produit/${l.id}`} className="flex items-center gap-2 rounded-lg border border-[var(--line)] p-2 text-sm">
    {/* eslint-disable-next-line @next/next/no-img-element -- photo du vendeur */}
    {l.image_id ? <img src={`/api/shop/images/${l.image_id}`} alt="" className="h-12 w-12 rounded bg-white object-contain" /> : <span className="h-12 w-12 rounded bg-[var(--bg-2)]" />}
    <span><strong>{l.title}</strong><br /><span className="text-xs">{fcfa(n(l.promo_price_xof) ?? n(l.price_xof)) ?? t("shop.onRequest")}</span></span></Link></li>;
}

export default function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useApp();
  const { data: p, error } = useData<P>(`/api/shop/products/${id}`);
  const [view, setView] = useState(0); const [variant, setVariant] = useState(""); const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null);
  if (error) return <Page title={t("nav.shop")} back="/boutique"><ErrorBox error={error} /></Page>;
  if (!p) return <Page title={t("nav.shop")} back="/boutique"><p className="text-sm">{t("c.loading")}</p></Page>;
  const price = n(p.price_xof), promo = n(p.promo_price_xof);
  const v = p.variants.find((x) => x.label === variant);
  const eff = effectivePrice({ price_xof: price, promo_price_xof: promo, variants: p.variants }, variant);
  const stock = v && v.quantity != null ? v.quantity : p.quantity;
  const pct = !v || v.price_xof == null ? discountPercent(price, promo) : null;
  const slides = [...p.images.map((i) => ({ kind: "img" as const, id: i.id })), ...p.videos.map((x) => ({ kind: "video" as const, id: x.id, mime: x.mime }))];
  const cur = slides[Math.min(view, slides.length - 1)];
  const add = async () => { setErr(null); setMsg(""); try { await post("/api/shop/cart", { items: [{ listing_id: p.id, qty, variant }] }); setMsg(t("shop.added")); } catch (e) { setErr(e); } };
  return (
    <Page title={p.title} subtitle={p.short_description ?? undefined} back="/boutique">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card testId="product-gallery">
          {cur ? (
            <div className="relative flex items-center justify-center rounded-xl bg-white" style={{ minHeight: 260 }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- photo du vendeur */}
              {cur.kind === "img" ? <img src={`/api/shop/images/${cur.id}`} alt={`${p.title} — photo ${view + 1}`} className="max-h-[420px] w-full object-contain" data-testid="gallery-main" />
                : <video controls playsInline className="max-h-[420px] w-full" data-testid="gallery-video"><source src={`/api/shop/files/${cur.id}`} type={cur.mime} /></video>}
              {slides.length > 1 && <>
                <button type="button" aria-label={t("prod.prev")} className="absolute left-1 rounded-full bg-black/50 px-3 py-2 text-white" onClick={() => setView((view - 1 + slides.length) % slides.length)}>‹</button>
                <button type="button" aria-label={t("prod.next")} className="absolute right-1 rounded-full bg-black/50 px-3 py-2 text-white" onClick={() => setView((view + 1) % slides.length)}>›</button></>}
            </div>
          ) : <p className="rounded-xl bg-[var(--bg-2)] p-10 text-center text-sm text-[var(--fg-3)]">{t("shop.noImage")}</p>}
          {slides.length > 1 && <ul className="mt-2 flex gap-2 overflow-x-auto" data-testid="gallery-thumbs">{slides.map((s, i) => (
            <li key={s.id}><button type="button" onClick={() => setView(i)} aria-label={t("prod.media.show", { n: i + 1 })} className={`h-16 w-16 rounded-lg border-2 bg-white ${i === view ? "border-[var(--cyan)]" : "border-[var(--line)]"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- vignette */}
              {s.kind === "img" ? <img src={`/api/shop/images/${s.id}`} alt="" className="h-full w-full object-contain" /> : <span className="text-2xl">▶</span>}</button></li>))}</ul>}
        </Card>
        <Card>
          <div className="space-y-2 text-sm">
            <p className="text-xs text-[var(--fg-3)]">{[p.brand, p.manufacturer, p.reference && `${t("prod.f.reference")} ${p.reference}`].filter(Boolean).join(" · ")}</p>
            <p className="text-2xl font-bold" data-testid="product-price">{fcfa(eff) ?? t("shop.onRequest")} {pct != null && <><s className="text-base font-normal text-[var(--fg-3)]">{fcfa(price)}</s> <Pill tone="danger">−{pct} %</Pill></>}</p>
            {p.shop_status === "unavailable" ? <Pill tone="danger">{t("prod.status.unavailable")}</Pill> : <p className="text-xs">{stock == null ? t("shop.stockNa") : t("shop.stock", { n: stock })}</p>}
            {p.variants.length > 0 && <Select aria-label={t("prod.chooseVariant")} name="variant" value={variant} onChange={(e) => setVariant(e.target.value)} data-testid="variant-select">
              <option value="">{t("prod.chooseVariant")}</option>{p.variants.map((x) => <option key={x.label} value={x.label} disabled={x.quantity === 0}>{x.label}{x.price_xof != null ? ` — ${fcfa(x.price_xof)}` : ""}{x.quantity === 0 ? ` (${t("prod.soldOut")})` : ""}</option>)}</Select>}
            {!p.mine && p.shop_status !== "unavailable" && <div className="flex items-center gap-2">
              <Input aria-label={t("proj.qty")} type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} className="!w-20" />
              <Btn data-testid="product-add-cart" disabled={p.variants.length > 0 && !variant} onClick={add}>{t("shop.addToCart")}</Btn></div>}
            {p.mine && <Link className="underline" href={`/boutique/produits/${p.id}`}>{t("prod.edit")}</Link>}
            {msg && <Pill tone="ok">{msg}</Pill>}<ErrorBox error={err} />
            <p className="text-xs">{t("prod.soldBy")} <strong>{p.seller}</strong>{p.seller_verified ? ` ✓ ${t("shop.verified")}` : ""}{p.location ? ` · ${p.location}` : ""}</p>
            <p className="text-xs">{p.delivery.map((d) => t(`market.delivery.${d}` as MsgKey)).join(" · ")}</p>
            <p className="text-xs text-[var(--warn)]">{t("shop.payOffline")}</p>
            <p className="text-[11px] text-[var(--fg-3)]">{t("prod.declared")}</p>
          </div>
        </Card>
      </div>
      <Card title={t("c.description")}><p className="whitespace-pre-wrap text-sm">{p.description || "—"}</p></Card>
      {(p.specs.length > 0 || p.sku || p.barcode) && <Card title={t("prod.sec.specs")}><table className="text-sm" data-testid="product-specs"><tbody>
        {p.specs.map((s) => <tr key={s.name}><td className="pr-4 text-[var(--fg-3)]">{s.name}</td><td>{s.value}</td></tr>)}
        {p.sku && <tr><td className="pr-4 text-[var(--fg-3)]">SKU</td><td className="font-mono">{p.sku}</td></tr>}
        {p.barcode && <tr><td className="pr-4 text-[var(--fg-3)]">{t("prod.f.barcode")}</td><td className="font-mono">{p.barcode}</td></tr>}
      </tbody></table></Card>}
      {(p.datasheets.length > 0 || p.datasheet_url) && <Card title={t("prod.datasheets")}><ul className="text-sm" data-testid="product-datasheets">
        {p.datasheets.map((d) => <li key={d.id}>📄 <a className="underline" href={`/api/shop/files/${d.id}`} target="_blank" rel="noreferrer">{d.name}</a> <span className="text-xs text-[var(--fg-3)]">({(d.size / 1_000_000).toFixed(2)} Mo)</span></li>)}
        {p.datasheet_url && <li>🔗 <a className="underline" href={p.datasheet_url} target="_blank" rel="noreferrer noopener">{t("comp.datasheet")}</a></li>}</ul></Card>}
      {p.accessory_items.length > 0 && <Card title={t("prod.accessories")}><ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="product-accessories">{p.accessory_items.map((l) => <Mini key={l.id} l={l} />)}</ul></Card>}
      {p.related_items.length > 0 && <Card title={t("prod.related")}><ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{p.related_items.map((l) => <Mini key={l.id} l={l} />)}</ul></Card>}
    </Page>
  );
}
