"use client";
/**
 * Éditeur de produit (administration du catalogue) : identité, description, classement, prix et promotion, stock,
 * SKU et code-barres, variantes, caractéristiques, fiches techniques, produits liés et accessoires, statut, médias.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/providers";
import { Btn, Card, ErrorBox, Field, Input, Pill, Select, Textarea } from "@/components/ui";
import { api, patch, post } from "@/lib/client/api";
import { MARKET_CATEGORIES, MARKET_CONDITIONS, MARKET_DELIVERY, isIntangible, type Category } from "@/lib/market";
import { SHOP_SECTIONS } from "@/lib/shop";
import { barcodeIssue, discountPercent, PRODUCT_STATUSES, type ProductStatus } from "@/lib/shop-product";
import type { MsgKey } from "@/lib/i18n/messages";
import { MediaManager, useMedia } from "./MediaManager";

type V = { label: string; sku: string; price: string; qty: string };
type S = { name: string; value: string };
type Form = {
  title: string; short_description: string; description: string; category: Category; condition: string; shop_section: string; subcategory: string;
  manufacturer: string; brand: string; reference: string; sku: string; barcode: string; price: string; promo: string; quantity: string; location: string;
  delivery: string[]; specs: S[]; variants: V[]; related: string[]; accessories: string[]; datasheet_url: string; shop_status: ProductStatus;
};
const EMPTY: Form = { title: "", short_description: "", description: "", category: "component", condition: "new", shop_section: "electronique", subcategory: "", manufacturer: "", brand: "", reference: "", sku: "", barcode: "",
  price: "", promo: "", quantity: "", location: "", delivery: ["pickup"], specs: [], variants: [], related: [], accessories: [], datasheet_url: "", shop_status: "draft" };
type Mine = { id: string; title: string; shop_status: string | null };
const num = (s: string) => (s.trim() === "" ? null : Math.round(Number(s.replace(/\s/g, "").replace(",", "."))));
const txt = (s: string) => (s.trim() === "" ? null : s.trim());

export function ProductEditor({ id }: { id: string | null }) {
  const { t } = useApp();
  const router = useRouter();
  const [f, setF] = useState<Form>(EMPTY);
  const [loaded, setLoaded] = useState(!id);
  const [err, setErr] = useState<unknown>(null);
  const [saved, setSaved] = useState("");
  const [mine, setMine] = useState<Mine[]>([]);
  const media = useMedia(id);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => {
    api<{ items: Mine[] }>("/api/shop/products").then((r) => setMine(r.items.filter((x) => x.id !== id && x.shop_status !== "archived"))).catch(() => undefined);
    if (!id) return;
    api<Record<string, unknown>>(`/api/shop/products/${id}`).then((p) => {
      const s = (k: string) => (p[k] == null ? "" : String(p[k]));
      setF({ title: s("title"), short_description: s("short_description"), description: s("description"), category: p.category as Category, condition: s("condition"), shop_section: s("shop_section") || "electronique",
        subcategory: s("subcategory"), manufacturer: s("manufacturer"), brand: s("brand"), reference: s("reference"), sku: s("sku"), barcode: s("barcode"), price: s("price_xof"), promo: s("promo_price_xof"),
        quantity: s("quantity"), location: s("location"), delivery: (p.delivery as string[]) ?? [], specs: (p.specs as S[]) ?? [],
        variants: ((p.variants as { label: string; sku: string | null; price_xof: number | null; quantity: number | null }[]) ?? []).map((v) => ({ label: v.label, sku: v.sku ?? "", price: v.price_xof == null ? "" : String(v.price_xof), qty: v.quantity == null ? "" : String(v.quantity) })),
        related: (p.related as string[]) ?? [], accessories: (p.accessories as string[]) ?? [], datasheet_url: s("datasheet_url"), shop_status: (p.shop_status as ProductStatus) ?? "published" });
      setLoaded(true);
    }).catch(setErr);
  }, [id]);
  const body = () => ({
    title: f.title, short_description: txt(f.short_description), description: f.description, category: f.category, condition: isIntangible(f.category) ? "na" : f.condition === "na" ? "new" : f.condition,
    shop_section: f.shop_section, subcategory: txt(f.subcategory), manufacturer: txt(f.manufacturer), brand: txt(f.brand), reference: txt(f.reference), sku: txt(f.sku), barcode: txt(f.barcode),
    price_xof: num(f.price), promo_price_xof: num(f.promo), quantity: isIntangible(f.category) ? null : num(f.quantity), location: txt(f.location), delivery: f.delivery,
    specs: f.specs.filter((s) => s.name.trim() && s.value.trim()), variants: f.variants.filter((v) => v.label.trim()).map((v) => ({ label: v.label.trim(), sku: txt(v.sku), price_xof: num(v.price), quantity: num(v.qty) })),
    related: f.related, accessories: f.accessories, datasheet_url: txt(f.datasheet_url), shop_status: f.shop_status,
  });
  const save = async (status?: ProductStatus) => {
    setErr(null); setSaved("");
    const b = { ...body(), ...(status ? { shop_status: status } : {}) };
    try {
      if (id) { await patch(`/api/shop/products/${id}`, b); if (status) set("shop_status", status); setSaved(t("c.saved")); }
      else {
        const r = await post<{ id: string }>("/api/shop/products", b);
        await media.flush(r.id);
        router.replace(`/boutique/produits/${r.id}?cree=1`);
      }
    } catch (e) { setErr(e); }
  };
  const bc = f.barcode.trim() ? barcodeIssue(f.barcode.trim()) : null;
  const pct = discountPercent(num(f.price), num(f.promo));
  const linkPicker = (k: "related" | "accessories") => (
    <div className="max-h-40 overflow-y-auto rounded-lg border border-[var(--line)] p-2 text-sm" data-testid={`pick-${k}`}>
      {!mine.length ? <p className="text-xs text-[var(--fg-3)]">{t("prod.noOtherProducts")}</p> : mine.map((p) => (
        <label key={p.id} className="flex items-center gap-2"><input type="checkbox" checked={f[k].includes(p.id)} onChange={(e) => set(k, e.target.checked ? [...f[k], p.id] : f[k].filter((x) => x !== p.id))} />{p.title}</label>))}
    </div>);
  if (!loaded) return <><ErrorBox error={err} /><p className="text-sm">{t("c.loading")}</p></>;
  return (
    <div className="space-y-4" data-testid="product-editor">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2">
        <Pill tone={f.shop_status === "published" ? "ok" : f.shop_status === "archived" ? "danger" : "warn"}>{t(`prod.status.${f.shop_status}` as MsgKey)}</Pill>
        <Btn data-testid="product-save" disabled={media.busy} onClick={() => save()}>{id ? t("c.save") : t("prod.create")}</Btn>
        {f.shop_status !== "published" && <Btn kind="ok" data-testid="product-publish" disabled={media.busy} onClick={() => save("published")}>{t("prod.publish")}</Btn>}
        {id && f.shop_status === "published" && <Link className="text-sm underline" href={`/boutique/produit/${id}`} data-testid="product-view">{t("prod.viewPage")}</Link>}
        {saved && <Pill tone="ok">{saved}</Pill>}
      </div>
      <ErrorBox error={err} />
      <Card title={t("prod.sec.media")}><MediaManager m={media} /></Card>
      <Card title={t("prod.sec.identity")}>
        <div className="grid gap-2 md:grid-cols-2">
          <Field label={t("prod.f.title")}><Input name="title" value={f.title} onChange={(e) => set("title", e.target.value)} required maxLength={140} /></Field>
          <Field label={t("prod.f.short")}><Input name="short_description" value={f.short_description} onChange={(e) => set("short_description", e.target.value)} maxLength={300} /></Field>
          <div className="md:col-span-2"><Field label={t("prod.f.long")}><Textarea name="description" rows={6} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field></div>
          <Field label={t("prod.f.manufacturer")}><Input name="manufacturer" value={f.manufacturer} onChange={(e) => set("manufacturer", e.target.value)} /></Field>
          <Field label={t("prod.f.brand")}><Input name="brand" value={f.brand} onChange={(e) => set("brand", e.target.value)} /></Field>
          <Field label={t("prod.f.reference")}><Input name="reference" value={f.reference} onChange={(e) => set("reference", e.target.value)} /></Field>
        </div>
      </Card>
      <Card title={t("prod.sec.classification")}>
        <div className="grid gap-2 md:grid-cols-2">
          <Field label={t("prod.f.section")}><Select name="shop_section" value={f.shop_section} onChange={(e) => set("shop_section", e.target.value)}>{SHOP_SECTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label={t("prod.f.subcategory")}><Input name="subcategory" value={f.subcategory} onChange={(e) => set("subcategory", e.target.value)} /></Field>
          <Field label={t("prod.f.type")}><Select name="category" value={f.category} onChange={(e) => set("category", e.target.value as Category)}>{MARKET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`market.cat.${c}` as MsgKey)}</option>)}</Select></Field>
          {!isIntangible(f.category) && <Field label={t("prod.f.condition")}><Select name="condition" value={f.condition} onChange={(e) => set("condition", e.target.value)}>{MARKET_CONDITIONS.filter((c) => c !== "na").map((c) => <option key={c} value={c}>{t(`market.cond.${c}` as MsgKey)}</option>)}</Select></Field>}
        </div>
      </Card>
      <Card title={t("prod.sec.price")}>
        <div className="grid gap-2 md:grid-cols-3">
          <Field label={t("prod.f.price")} hint={t("prod.f.priceHint")}><Input name="price" inputMode="numeric" value={f.price} onChange={(e) => set("price", e.target.value)} /></Field>
          <Field label={t("prod.f.promo")} hint={pct != null ? t("prod.f.discount", { n: pct }) : undefined}><Input name="promo_price" inputMode="numeric" value={f.promo} onChange={(e) => set("promo", e.target.value)} /></Field>
          {!isIntangible(f.category) && <Field label={t("prod.f.stock")} hint={t("prod.f.stockHint")}><Input name="quantity" inputMode="numeric" value={f.quantity} onChange={(e) => set("quantity", e.target.value)} /></Field>}
          <Field label={t("prod.f.sku")}><Input name="sku" value={f.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
          <Field label={t("prod.f.barcode")} hint={bc ?? t("prod.f.barcodeHint")}><Input name="barcode" value={f.barcode} onChange={(e) => set("barcode", e.target.value)} aria-invalid={!!bc} /></Field>
          <Field label={t("prod.f.location")}><Input name="location" value={f.location} onChange={(e) => set("location", e.target.value)} /></Field>
        </div>
        <fieldset className="mt-2 flex flex-wrap gap-3 text-sm"><legend className="text-xs text-[var(--fg-3)]">{t("prod.f.delivery")}</legend>
          {MARKET_DELIVERY.map((d) => <label key={d} className="flex items-center gap-1"><input type="checkbox" checked={f.delivery.includes(d)} onChange={(e) => set("delivery", e.target.checked ? [...f.delivery, d] : f.delivery.filter((x) => x !== d))} />{t(`market.delivery.${d}` as MsgKey)}</label>)}</fieldset>
        <p className="mt-2 text-xs text-[var(--warn)]">{t("prod.declared")}</p>
      </Card>
      <Card title={t("prod.sec.variants")} testId="product-variants">
        <p className="mb-2 text-xs text-[var(--fg-3)]">{t("prod.variantsHelp")}</p>
        {f.variants.map((v, i) => (
          <div key={i} className="mb-2 grid grid-cols-2 gap-2 md:grid-cols-[2fr_1fr_1fr_1fr_auto]" data-variant={i}>
            <Input aria-label={t("prod.v.label")} placeholder={t("prod.v.label")} value={v.label} onChange={(e) => set("variants", f.variants.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
            <Input aria-label="SKU" placeholder="SKU" value={v.sku} onChange={(e) => set("variants", f.variants.map((x, k) => (k === i ? { ...x, sku: e.target.value } : x)))} />
            <Input aria-label={t("prod.v.price")} placeholder={t("prod.v.price")} inputMode="numeric" value={v.price} onChange={(e) => set("variants", f.variants.map((x, k) => (k === i ? { ...x, price: e.target.value } : x)))} />
            <Input aria-label={t("prod.v.stock")} placeholder={t("prod.v.stock")} inputMode="numeric" value={v.qty} onChange={(e) => set("variants", f.variants.map((x, k) => (k === i ? { ...x, qty: e.target.value } : x)))} />
            <Btn kind="ghost" aria-label={t("c.delete")} onClick={() => set("variants", f.variants.filter((_, k) => k !== i))}>✕</Btn>
          </div>))}
        <Btn kind="ghost" data-testid="add-variant" onClick={() => set("variants", [...f.variants, { label: "", sku: "", price: "", qty: "" }])}>+ {t("prod.addVariant")}</Btn>
      </Card>
      <Card title={t("prod.sec.specs")}>
        {f.specs.map((s, i) => (
          <div key={i} className="mb-2 grid grid-cols-[1fr_1fr_auto] gap-2">
            <Input aria-label={t("prod.s.name")} placeholder={t("prod.s.name")} value={s.name} onChange={(e) => set("specs", f.specs.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
            <Input aria-label={t("prod.s.value")} placeholder={t("prod.s.value")} value={s.value} onChange={(e) => set("specs", f.specs.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))} />
            <Btn kind="ghost" aria-label={t("c.delete")} onClick={() => set("specs", f.specs.filter((_, k) => k !== i))}>✕</Btn>
          </div>))}
        <Btn kind="ghost" onClick={() => set("specs", [...f.specs, { name: "", value: "" }])}>+ {t("prod.addSpec")}</Btn>
        <div className="mt-3"><Field label={t("prod.f.datasheetUrl")} hint={t("prod.f.datasheetHint")}><Input name="datasheet_url" value={f.datasheet_url} onChange={(e) => set("datasheet_url", e.target.value)} placeholder="https://" /></Field></div>
      </Card>
      <Card title={t("prod.sec.links")}>
        <div className="grid gap-3 md:grid-cols-2">
          <div><p className="mb-1 text-sm font-semibold">{t("prod.related")}</p>{linkPicker("related")}</div>
          <div><p className="mb-1 text-sm font-semibold">{t("prod.accessories")}</p>{linkPicker("accessories")}</div>
        </div>
      </Card>
      <Card title={t("prod.sec.status")}>
        <div className="flex flex-wrap gap-3 text-sm" role="radiogroup">{PRODUCT_STATUSES.map((s) => (
          <label key={s} className="flex items-center gap-1"><input type="radio" name="shop_status" checked={f.shop_status === s} onChange={() => set("shop_status", s)} />{t(`prod.status.${s}` as MsgKey)}</label>))}</div>
        <p className="mt-1 text-xs text-[var(--fg-3)]">{t("prod.statusHelp")}</p>
      </Card>
    </div>
  );
}
