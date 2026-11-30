"use client";
/** Boutique XAM-XAM LAB : catalogue par rayon, panier, commandes, ventes, profil vendeur ; offres pour un projet. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/providers";
import { Btn, Card, ErrorBox, Field, Input, Page, Pill, Select, Textarea } from "@/components/ui";
import { Mareme } from "@/components/Mareme";
import { SymbolIcon } from "@/components/SymbolIcon";
import { ComponentSheet, PhotoCredit, type Photo } from "@/components/ComponentSheet";

type RealRef = { id: string; name: string; mpn: string | null; manufacturer: string | null; category: string; subcategory: string | null; symbol2d: string | null; datasheet_url: string | null; photos: Photo[] };
import { glyphFor } from "@/lib/symbols";
import { LIBRARY, DISCIPLINE_LABEL, type Discipline } from "@/lib/library";
import { useData } from "@/lib/client/hooks";
import { api, del, patch, post, put, RequestError } from "@/lib/client/api";
import type { MsgKey } from "@/lib/i18n/messages";

type Item = { id: string; component_name?: string | null; symbol2d?: string | null; title: string; description: string; price_xof: number | null; promo_price_xof: number | null; unavailable: boolean; variant_count: number; short_description: string | null; quantity: number | null; location: string | null; delivery: string[]; shop_section: string; datasheet_url: string | null; seller: string; seller_verified: boolean; image_id: string | null };
type Cat = { sections: { key: string; label: string }[]; payment: { online: boolean; message: string }; items: Item[] };
type CartT = { items: { listing_id: string; variant: string; list_price_xof: number | null; qty: number; title: string; price_xof: number | null; seller: string; available: boolean }[]; total_xof: number; has_unpriced: boolean };
type Order = { id: string; status: string; total_xof: number | null; discount_code?: string | null; discount_xof?: number; has_unpriced: boolean; delivery_method: string; delivery_address: string | null; phone: string | null; created_at: string; buyer_name: string; seller_name: string; items: { title: string; qty: number; unit_price_xof: number | null }[]; events: { status: string; note: string | null; created_at: string }[] };
type Offer = { lines: { name: string; qty: number; offers: { id: string; title: string; price_xof: number | null; quantity: number | null; seller: string; seller_verified: boolean }[] }[] };
type Tab = "catalogue" | "references" | "panier" | "commandes" | "ventes" | "vendeur";
const fcfa = (n: number | null) => (n == null ? null : `${Number(n).toLocaleString("fr-FR")} FCFA`);

export default function Shop() {
  const { t } = useApp();
  const [tab, setTab] = useState<Tab>("catalogue");
  const [sort, setSort] = useState("");
  const [imp, setImp] = useState<{ csv: string; result: { created: number; dry_run: boolean; lines: { line: number; ok: boolean; errors: string[] }[] } | null }>({ csv: "", result: null });
  const [studyCtx, setStudyCtx] = useState<string | null>(null); const [projectCtx, setProjectCtx] = useState<string | null>(null);
  const [q, setQ] = useState(""); const [section, setSection] = useState(""); const [collection, setCollection] = useState("");
  const { data: cat, reload: reloadCat } = useData<Cat>(`/api/shop/catalog?q=${encodeURIComponent(q)}${section ? `&section=${section}` : ""}${sort ? `&tri=${sort}` : ""}${collection ? `&collection=${collection}` : ""}`);
  const { data: cart, reload: reloadCart } = useData<CartT>("/api/shop/cart");
  const { data: mine, reload: reloadMine } = useData<{ items: Order[] }>(tab === "commandes" ? "/api/shop/orders" : null);
  const { data: sales, reload: reloadSales } = useData<{ items: Order[] }>(tab === "ventes" ? "/api/shop/orders?role=seller" : null);
  const { data: vend, reload: reloadVend } = useData<{ vendor: { business_name: string; phone: string | null; address: string | null; description: string | null; verified: boolean } | null; listings: { id: string; title: string; price_xof: number | null; quantity: number | null; status: string; shop_section: string | null }[] }>(tab === "vendeur" ? "/api/shop/vendor" : null);
  const [offers, setOffers] = useState<Offer | null>(null);
  const [co, setCo] = useState({ delivery_method: "pickup", delivery_address: "", phone: "", note: "" });
  const [promo, setPromo] = useState(""); const [codes, setCodes] = useState<{ code: string; seller: string; discount_xof: number }[]>([]);
  const { data: colls } = useData<{ items: { id: string; title: string; seller: string }[] }>("/api/shop/collections");
  const [vf, setVf] = useState({ business_name: "", phone: "", address: "", description: "" });
  const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null);
  const run = async (fn: () => Promise<unknown>, ok = "") => { setErr(null); setMsg(""); try { await fn(); if (ok) setMsg(ok); reloadCart(); reloadCat(); reloadMine(); reloadSales(); reloadVend(); } catch (e) { setErr(e); } };
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const b = sp.get("projet_banque"), p = sp.get("projet"), st = sp.get("etude"), o = sp.get("onglet");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- contexte (étude, projet) et onglet lus dans l'URL après le montage
    setStudyCtx(st); setProjectCtx(p);
    if (o && ["catalogue", "references", "panier", "commandes", "ventes", "vendeur"].includes(o)) setTab(o as Tab);
    const q0 = sp.get("q"); if (q0) setQ(q0.slice(0, 120));
    const c0 = sp.get("collection"); if (c0 && /^[0-9a-f-]{36}$/i.test(c0)) setCollection(c0);   // depuis la fiche d'une référence de la bibliothèque
    if (b || p || st) api<Offer>(`/api/shop/offers?${b ? `bank=${encodeURIComponent(b)}` : p ? `project=${p}` : `study=${st}`}`).then(setOffers).catch(setErr);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- préremplissage du formulaire avec le profil chargé
  useEffect(() => { if (vend?.vendor) setVf({ business_name: vend.vendor.business_name, phone: vend.vendor.phone ?? "", address: vend.vendor.address ?? "", description: vend.vendor.description ?? "" }); }, [vend]);
  const label = (k: string) => cat?.sections.find((s) => s.key === k)?.label ?? k;
  const tabs: [Tab, MsgKey][] = [["catalogue", "shop.catalogue"], ["references", "shop.references"], ["panier", "shop.cart"], ["commandes", "shop.myOrders"], ["ventes", "shop.sales"], ["vendeur", "shop.vendor"]];
  const OrderCard = ({ o, seller }: { o: Order; seller: boolean }) => (
    <li className="rounded-lg border border-[var(--line)] p-3 text-sm" data-order={o.status}>
      <div className="flex flex-wrap items-center justify-between gap-2"><span><strong>{seller ? o.buyer_name : o.seller_name}</strong> · {new Date(o.created_at).toLocaleString()}</span><Pill tone={o.status === "delivered" ? "ok" : ["cancelled", "refused"].includes(o.status) ? "danger" : "info"}>{t(`shop.st.${o.status}` as MsgKey)}</Pill></div>
      <ul className="mt-1 text-xs">{o.items.map((i, k) => <li key={k}>{i.qty} × {i.title} — {fcfa(i.unit_price_xof) ?? t("shop.onRequest")}</li>)}</ul>
      <p className="mt-1 text-xs">{t("shop.total")} : {o.total_xof != null ? fcfa(o.total_xof) : "—"}{o.has_unpriced ? ` (${t("shop.incomplete")})` : ""}{o.discount_code ? ` · ${o.discount_code} −${fcfa(Number(o.discount_xof))}` : ""} · {t(`shop.dm.${o.delivery_method}` as MsgKey)}{o.delivery_address ? ` · ${o.delivery_address}` : ""}{seller && o.phone ? ` · ${o.phone}` : ""}</p>
      <p className="text-xs text-[var(--warn)]">{t("shop.payOffline")}</p>
      <details className="mt-1 text-xs"><summary className="cursor-pointer">{t("shop.tracking")}</summary><ol className="pl-4">{o.events.map((e, k) => <li key={k}>{new Date(e.created_at).toLocaleString()} — {t(`shop.st.${e.status}` as MsgKey)}{e.note ? ` (${e.note})` : ""}</li>)}</ol></details>
      <div className="mt-2 flex flex-wrap gap-2">
        {seller && o.status === "placed" && <><Btn kind="ok" data-testid="order-confirm" onClick={() => run(() => post(`/api/shop/orders/${o.id}`, { status: "confirmed" }))}>{t("shop.confirm")}</Btn><Btn kind="danger" onClick={() => run(() => post(`/api/shop/orders/${o.id}`, { status: "refused", note: prompt(t("shop.reason")) }))}>{t("shop.refuse")}</Btn></>}
        {seller && o.status === "confirmed" && <><Btn onClick={() => run(() => post(`/api/shop/orders/${o.id}`, { status: "shipped" }))}>{t("shop.ship")}</Btn><Btn onClick={() => run(() => post(`/api/shop/orders/${o.id}`, { status: "delivered" }))}>{t("shop.delivered")}</Btn></>}
        {!seller && o.status === "placed" && <Btn kind="danger" onClick={() => run(() => post(`/api/shop/orders/${o.id}`, { status: "cancelled" }))}>{t("shop.cancel")}</Btn>}
        {!seller && o.status === "shipped" && <Btn kind="ok" onClick={() => run(() => post(`/api/shop/orders/${o.id}`, { status: "delivered" }))}>{t("shop.received")}</Btn>}
        {!seller && o.status === "delivered" && <Btn kind="ghost" data-testid="order-return" onClick={() => { const r = prompt(t("shop.returnReason")); if (r) void run(() => post(`/api/shop/orders/${o.id}`, { status: "return_requested", note: r })); }}>{t("shop.returnAsk")}</Btn>}
        {seller && o.status === "returned" && <Btn kind="ghost" data-testid="order-refund" onClick={() => { const r = prompt(t("sadm.refundHow")); if (r) void run(() => post(`/api/shop/orders/${o.id}`, { status: "refunded", note: r })); }}>{t("sadm.refund")}</Btn>}
        {seller && o.status === "return_requested" && <><Btn kind="ok" data-testid="return-accept" onClick={() => run(() => post(`/api/shop/orders/${o.id}`, { status: "returned", note: null }))}>{t("shop.returnAccept")}</Btn><Btn kind="danger" onClick={() => { const r = prompt(t("shop.reason")); if (r) void run(() => post(`/api/shop/orders/${o.id}`, { status: "return_refused", note: r })); }}>{t("shop.returnRefuse")}</Btn></>}
      </div>
    </li>);
  return (
    <Page onBack={tab !== "catalogue" ? () => setTab("catalogue") : undefined} title={t("nav.shop")} subtitle={t("shop.subtitle")}>
      {cat && <p className="rounded-lg border border-[var(--warn)] px-3 py-2 text-xs" data-testid="payment-status">{cat.payment.message}</p>}
      <Mareme study={studyCtx} project={projectCtx} onCart={reloadCart} />
      <div className="flex flex-wrap gap-1" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" data-tab={k} aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm ${tab === k ? "bg-[var(--tech)] text-white" : "border border-[var(--line)]"}`}>{t(l)}{k === "panier" && cart?.items.length ? ` (${cart.items.length})` : ""}</button>)}</div>
      {msg && <Pill tone="ok">{msg}</Pill>}<ErrorBox error={err} />
      {offers && (
        <Card title={t("shop.projectOffers")} testId="project-offers">
          <ul className="space-y-2 text-sm">{offers.lines.map((l) => (
            <li key={l.name}><strong>{l.qty} × {l.name}</strong>{!l.offers.length ? <span className="ml-2 text-xs text-[var(--fg-3)]">{t("shop.noOffer")}</span> :
              <ul className="ml-3 text-xs">{l.offers.map((o) => <li key={o.id} className="flex flex-wrap items-center gap-2">{o.title} — {fcfa(o.price_xof) ?? t("shop.onRequest")} · {o.seller}{o.seller_verified ? " ✓" : ""}<button className="underline" onClick={() => run(() => post("/api/shop/cart", { items: [{ listing_id: o.id, qty: Math.max(1, Math.round(l.qty)) }] }), t("shop.added"))}>{t("shop.addToCart")}</button></li>)}</ul>}</li>))}</ul>
        </Card>
      )}
      {tab === "catalogue" && (
        <Card testId="shop-catalog">
          <div className="mb-3 grid gap-2 sm:grid-cols-2"><Input aria-label={t("c.search")} placeholder={t("c.search")} name="shop-q" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select aria-label={t("shop.section")} name="shop-section" value={section} onChange={(e) => setSection(e.target.value)}><option value="">{t("shop.allSections")}</option>{cat?.sections.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select>
            <Select aria-label={t("shop.sort")} name="shop-sort" value={sort} onChange={(e) => setSort(e.target.value)}><option value="">{t("shop.sortRecent")}</option><option value="prix">{t("shop.sortPriceAsc")}</option><option value="prix_desc">{t("shop.sortPriceDesc")}</option></Select></div>
          {!!colls?.items.length && <div className="mb-3 flex flex-wrap gap-1" data-testid="shop-collections"><span className="text-xs text-[var(--fg-3)]">{t("sadm.collections")} :</span>
            {colls.items.map((c) => <button key={c.id} type="button" data-collection-chip={c.title} onClick={() => setCollection(collection === c.id ? "" : c.id)} className={`rounded-full px-3 py-0.5 text-xs ${collection === c.id ? "bg-[var(--tech)] text-white" : "border border-[var(--line)]"}`}>{c.title} · {c.seller}</button>)}</div>}
          {!cat?.items.length ? <p className="text-sm text-[var(--fg-3)]" data-testid="shop-empty">{t("shop.empty")}</p> :
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cat.items.map((i) => (
              <li key={i.id} className="flex flex-col rounded-xl border border-[var(--line)] p-3 text-sm" data-product={i.title}>
                {/* eslint-disable-next-line @next/next/no-img-element -- image servie par la plateforme */}
                {i.image_id ? <Link href={`/boutique/produit/${i.id}`}><img src={`/api/shop/images/${i.image_id}`} alt={i.title} className="mb-2 h-32 w-full rounded-lg bg-white object-contain" /></Link>
                  : glyphFor(i.component_name ?? i.title, i.symbol2d ?? "") ? <div className="mb-2 flex h-32 flex-col items-center justify-center gap-1 rounded-lg bg-[var(--bg-2)]" data-illustration><SymbolIcon name={i.component_name ?? i.title} code={i.symbol2d ?? null} size={96} /><span className="text-[10px] text-[var(--fg-3)]">{t("shop.symbolNotPhoto")}</span></div>
                  : <div className="mb-2 flex h-32 items-center justify-center rounded-lg bg-[var(--bg-2)] text-xs text-[var(--fg-3)]">{t("shop.noImage")}</div>}
                <Link href={`/boutique/produit/${i.id}`} className="font-semibold underline" data-product-link={i.title}>{i.title}</Link><span className="text-xs text-[var(--fg-3)]">{label(i.shop_section)} · {i.seller}{i.seller_verified ? ` · ✓ ${t("shop.verified")}` : ""}</span>
                <span className="mt-1">{i.promo_price_xof != null ? <><strong>{fcfa(i.promo_price_xof)}</strong> <s className="text-xs text-[var(--fg-3)]">{fcfa(i.price_xof)}</s></> : fcfa(i.price_xof) ?? t("shop.onRequest")}</span>
                {i.unavailable && <Pill tone="danger">{t("prod.status.unavailable")}</Pill>}
                <span className="text-xs">{i.quantity == null ? t("shop.stockNa") : t("shop.stock", { n: i.quantity })}</span>
                {i.datasheet_url && <a href={i.datasheet_url} target="_blank" rel="noreferrer noopener" className="text-xs underline">{t("comp.datasheet")}</a>}
                <p className="mt-1 line-clamp-3 text-xs text-[var(--fg-2)]">{i.description}</p>
                {i.unavailable ? null : Number(i.variant_count) > 0 ? <Link className="mt-auto rounded-lg bg-[var(--tech)] px-3 py-1.5 text-center text-sm text-white" href={`/boutique/produit/${i.id}`}>{t("prod.chooseVariant")}</Link>
                  : <Btn className="mt-auto" data-testid="add-to-cart" onClick={() => run(() => post("/api/shop/cart", { items: [{ listing_id: i.id, qty: 1 }] }), t("shop.added"))}>{t("shop.addToCart")}</Btn>}
              </li>))}</ul>}
          <p className="mt-3 text-xs text-[var(--fg-3)]">{t("shop.declared")}</p>
        </Card>
      )}
      {tab === "references" && <References onSearch={(name) => { setQ(name); setTab("catalogue"); }} />}
      {tab === "panier" && (
        <Card title={t("shop.cart")} testId="shop-cart">
          {!cart?.items.length ? <p className="text-sm">{t("shop.cartEmpty")}</p> : (<>
            <ul className="divide-y divide-[var(--line)] text-sm">{cart.items.map((i) => (
              <li key={`${i.listing_id}|${i.variant}`} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{i.title}{i.variant ? ` — ${i.variant}` : ""} <span className="text-xs text-[var(--fg-3)]">· {i.seller}</span>{!i.available && <Pill tone="danger">{t("shop.unavailable")}</Pill>}</span>
                <span className="flex items-center gap-2"><Input aria-label={t("proj.qty")} type="number" min={1} defaultValue={i.qty} className="!w-20" onBlur={(e) => { const n = Number(e.target.value); if (n >= 1 && n !== i.qty) void run(() => post("/api/shop/cart", { items: [{ listing_id: i.listing_id, qty: n, variant: i.variant }] })); }} />
                  <span className="text-xs">{fcfa(i.price_xof) ?? t("shop.onRequest")}{i.list_price_xof != null && i.price_xof != null && i.price_xof < i.list_price_xof ? <> <s className="text-[var(--fg-3)]">{fcfa(i.list_price_xof)}</s></> : null}</span><button aria-label={t("c.delete")} onClick={() => run(() => del(`/api/shop/cart?listing=${i.listing_id}&variant=${encodeURIComponent(i.variant)}`))}>✕</button></span></li>))}</ul>
            <p className="mt-2 text-sm"><strong>{t("shop.total")} :</strong> {fcfa(cart.total_xof)}{cart.has_unpriced ? ` — ${t("shop.incomplete")}` : ""}</p>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              <Field label={t("shop.deliveryMethod")}><Select name="delivery_method" value={co.delivery_method} onChange={(e) => setCo({ ...co, delivery_method: e.target.value })}>{["pickup", "shipping", "digital", "onsite"].map((m) => <option key={m} value={m}>{t(`shop.dm.${m}` as MsgKey)}</option>)}</Select></Field>
              <Field label={t("shop.phone")}><Input name="phone" value={co.phone} onChange={(e) => setCo({ ...co, phone: e.target.value })} /></Field>
              {co.delivery_method === "shipping" && <Field label={t("shop.address")}><Input name="delivery_address" value={co.delivery_address} onChange={(e) => setCo({ ...co, delivery_address: e.target.value })} /></Field>}
              <Field label={t("shop.note")}><Input value={co.note} onChange={(e) => setCo({ ...co, note: e.target.value })} /></Field>
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2" data-testid="promo">
              <Field label={t("sadm.promoCode")}><Input name="promo" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} className="!w-40" /></Field>
              <Btn kind="ghost" data-testid="promo-apply" disabled={!promo.trim()} onClick={() => run(async () => { const r = await post<{ code: string; seller: string; discount_xof: number }>("/api/shop/discounts/check", { code: promo }); setCodes((l) => [...l.filter((x) => x.seller !== r.seller), r]); setPromo(""); })}>{t("sadm.applyCode")}</Btn>
              {codes.map((c) => <Pill key={c.code} tone="ok">{c.code} · {c.seller} : −{fcfa(c.discount_xof)} <button aria-label={t("c.delete")} onClick={() => setCodes(codes.filter((x) => x.code !== c.code))}>✕</button></Pill>)}
            </div>
            {codes.length > 0 && <p className="mt-1 text-sm" data-testid="total-after-discount"><strong>{t("sadm.totalAfter")} :</strong> {fcfa(cart.total_xof - codes.reduce((a, c) => a + c.discount_xof, 0))}</p>}
            <p className="mt-2 text-xs text-[var(--warn)]">{t("shop.payOffline")}</p>
            <Btn className="mt-2" data-testid="checkout" onClick={() => run(async () => { await post("/api/shop/checkout", { delivery_method: co.delivery_method, delivery_address: co.delivery_address || null, phone: co.phone || null, note: co.note || null, codes: codes.map((c) => c.code) }); setCodes([]); setTab("commandes"); }, t("shop.ordered"))}>{t("shop.order")}</Btn>
          </>)}
        </Card>
      )}
      {tab === "commandes" && <Card title={t("shop.myOrders")} testId="shop-orders">{!mine?.items.length ? <p className="text-sm">{t("c.none")}</p> : <ul className="space-y-2">{mine.items.map((o) => <OrderCard key={o.id} o={o} seller={false} />)}</ul>}</Card>}
      {tab === "ventes" && <Card title={t("shop.sales")} testId="shop-sales">{!sales?.items.length ? <p className="text-sm">{t("c.none")}</p> : <ul className="space-y-2">{sales.items.map((o) => <OrderCard key={o.id} o={o} seller />)}</ul>}</Card>}
      {tab === "vendeur" && (
        <div className="space-y-4">
          <Card title={t("shop.vendorProfile")} testId="vendor-profile">
            {vend?.vendor && <p className="mb-2"><Pill tone={vend.vendor.verified ? "ok" : "warn"}>{vend.vendor.verified ? t("shop.verified") : t("shop.notVerified")}</Pill></p>}
            <div className="grid gap-2 md:grid-cols-2">
              <Field label={t("shop.business")}><Input name="business_name" value={vf.business_name} onChange={(e) => setVf({ ...vf, business_name: e.target.value })} /></Field>
              <Field label={t("shop.phone")}><Input name="vendor-phone" value={vf.phone} onChange={(e) => setVf({ ...vf, phone: e.target.value })} /></Field>
              <Field label={t("shop.address")}><Input value={vf.address} onChange={(e) => setVf({ ...vf, address: e.target.value })} /></Field>
              <Field label={t("c.description")}><Textarea rows={2} value={vf.description} onChange={(e) => setVf({ ...vf, description: e.target.value })} /></Field>
            </div>
            <Btn className="mt-2" data-testid="vendor-save" onClick={() => run(() => put("/api/shop/vendor", { business_name: vf.business_name, phone: vf.phone || null, address: vf.address || null, description: vf.description || null }), t("c.saved"))}>{t("c.save")}</Btn>
          </Card>
          <Card title={t("shop.myProducts")}>
            <div className="mb-3 flex flex-wrap gap-2">
              <Link href="/boutique/produits/nouveau" className="rounded-lg bg-[var(--tech)] px-4 py-2 text-sm font-semibold text-white" data-testid="vendor-add-product">+ {t("prod.add")}</Link>
              <Link href="/boutique/produits" className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm" data-testid="vendor-manage-products">{t("prod.title")}</Link>
              <Link href="/boutique/gestion" className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm" data-testid="vendor-dashboard">{t("sadm.title")}</Link>
            </div>
            <p className="mb-2 text-xs text-[var(--fg-3)]">{t("shop.howToSell")} <Link className="underline" href="/marketplace">{t("nav.market")}</Link></p>
            <details className="mb-3 rounded-lg border border-[var(--line)] p-2 text-sm" data-testid="shop-import">
              <summary className="cursor-pointer">{t("shop.import")}</summary>
              <p className="mt-1 text-xs text-[var(--fg-3)]">{t("shop.importInfo")} <a className="underline" href="/api/shop/import">{t("shop.importTemplate")}</a></p>
              <input type="file" accept=".csv,text/csv" name="import-file" className="mt-1 text-xs" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImp({ csv: await f.text(), result: null }); }} />
              <div className="mt-1 flex gap-2"><Btn kind="ghost" disabled={!imp.csv} data-testid="import-check" onClick={() => run(async () => setImp({ ...imp, result: await post("/api/shop/import", { csv: imp.csv, dry_run: true }) }))}>{t("shop.importCheck")}</Btn>
                <Btn disabled={!imp.csv || !imp.result || imp.result.lines.every((l) => !l.ok)} data-testid="import-run" onClick={() => run(async () => setImp({ csv: "", result: await post("/api/shop/import", { csv: imp.csv, dry_run: false }) }), t("shop.imported"))}>{t("shop.importRun")}</Btn></div>
              {imp.result && <ul className="mt-1 max-h-40 overflow-y-auto text-xs" data-testid="import-result">{!imp.result.dry_run && <li>{t("shop.importCreated", { n: imp.result.created })}</li>}{imp.result.lines.map((l) => <li key={l.line} className={l.ok ? "" : "text-[var(--danger)]"}>{t("shop.importLine", { n: l.line })} : {l.ok ? "✓" : l.errors.join(" ; ")}</li>)}</ul>}
            </details>
            <ul className="divide-y divide-[var(--line)] text-sm">{vend?.listings.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-mine={l.title}><span><Link className="underline" href={`/boutique/produits/${l.id}`}>{l.title}</Link> · {fcfa(l.price_xof) ?? t("shop.onRequest")} · {l.quantity ?? "—"}</span>
                <span className="flex flex-wrap items-center gap-2"><Select aria-label={t("shop.section")} name="listing-section" value={l.shop_section ?? ""} onChange={(e) => run(() => patch(`/api/shop/listings/${l.id}`, { shop_section: e.target.value || null }), t("c.saved"))} className="!w-auto"><option value="">{t("shop.notInShop")}</option>{cat?.sections.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select>
                  <label className="cursor-pointer text-xs underline">{t("shop.addImage")}<input type="file" accept="image/png,image/jpeg,image/webp" capture="environment" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const fd = new FormData(); fd.append("image", f); const r = await fetch(`/api/shop/listings/${l.id}/image`, { method: "POST", body: fd }); const j = await r.json(); if (!r.ok) setErr(new RequestError(r.status, j.error, j.key)); else { setMsg(t("c.saved")); reloadCat(); } }} /></label></span></li>))}</ul>
          </Card>
        </div>
      )}
    </Page>
  );
}

/** Fiches de référence des équipements (bibliothèque) : illustration normalisée et caractéristiques à vérifier.
 *  Aucun prix ni stock : seuls les vendeurs les déclarent sur leurs annonces. */
/** Catalogue multidisciplinaire : références réelles (photo libre, fabricant, modèle, documentation) puis types génériques. */
function References({ onSearch }: { onSearch: (name: string) => void }) {
  const { t } = useApp();
  const [rq, setRq] = useState(""); const [disc, setDisc] = useState(""); const [maker, setMaker] = useState(""); const [photo, setPhoto] = useState(false); const [open, setOpen] = useState<string | null>(null);
  const { data: real } = useData<{ items: RealRef[]; manufacturers: { manufacturer: string; n: number }[]; totals: { catalogue: number; photos: number } }>(
    `/api/components?kind=catalogue&q=${encodeURIComponent(rq)}${disc ? `&discipline=${disc}` : ""}${maker ? `&manufacturer=${encodeURIComponent(maker)}` : ""}${photo ? "&photo=1" : ""}`);
  const items = LIBRARY.filter((c) => (!disc || c.discipline === disc) && (!rq || `${c.name} ${c.description}`.toLowerCase().includes(rq.toLowerCase())));
  return (
    <Card testId="shop-references">
      <p className="text-sm text-[var(--fg-2)]">{t("shop.referencesInfo", { n: LIBRARY.length })}</p>
      <div className="my-3 grid gap-2 sm:grid-cols-2">
        <Input aria-label={t("c.search")} placeholder={t("c.search")} name="ref-q" value={rq} onChange={(e) => setRq(e.target.value)} />
        <Select aria-label={t("comp.discipline")} name="ref-discipline" value={disc} onChange={(e) => setDisc(e.target.value)}><option value="">{t("comp.allDisciplines")}</option>{Object.entries(DISCIPLINE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select aria-label={t("comp.f.manufacturer")} name="ref-maker" value={maker} onChange={(e) => setMaker(e.target.value)} className="!w-auto max-w-full"><option value="">{t("ref.allMakers")}</option>{real?.manufacturers.map((m) => <option key={m.manufacturer} value={m.manufacturer}>{m.manufacturer} ({m.n})</option>)}</Select>
        <label className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name="ref-photo" checked={photo} onChange={(e) => setPhoto(e.target.checked)} />{t("ref.withPhoto")}</label>
      </div>
      <h3 className="text-sm font-semibold">{t("shop.realRefs", { n: real?.totals.catalogue ?? 0, ph: real?.totals.photos ?? 0 })}</h3>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="shop-real-refs">{(real?.items ?? []).slice(0, 48).map((c) => (
        <li key={c.id} className="flex flex-col rounded-xl border border-[var(--line)] p-3 text-sm" data-real-ref={c.name}>
          {c.photos.length ? /* eslint-disable-next-line @next/next/no-img-element -- photo servie par la plateforme */ <img src={`/catalogue/photos/${c.photos[0].file}`} alt={c.name} className="mb-2 h-32 w-full rounded-lg bg-white object-contain" loading="lazy" />
            : <div className="mb-2 flex h-32 items-center justify-center rounded-lg bg-[var(--bg-2)]"><SymbolIcon name={c.name} code={c.symbol2d} size={80} /></div>}
          {c.photos[0] && <PhotoCredit p={c.photos[0]} />}
          <strong>{c.name}</strong><span className="text-xs text-[var(--fg-3)]">{c.manufacturer ?? "—"} · {c.subcategory ?? c.category}</span>
          <span className="mt-1 text-xs text-[var(--warn)]">{t("shop.notForSale")}</span>
          <div className="mt-auto flex flex-wrap gap-2 pt-2 text-xs">
            <button type="button" className="rounded-lg border border-[var(--cyan)] px-2 py-1 text-[var(--cyan)]" data-real-open={c.name} onClick={() => setOpen(open === c.id ? null : c.id)}>{t("shop.sheet")}</button>
            <button type="button" className="rounded-lg border border-[var(--line)] px-2 py-1" onClick={() => onSearch(c.mpn ?? c.name)}>{t("shop.findOffers")}</button>
            {c.datasheet_url && <a className="rounded-lg border border-[var(--line)] px-2 py-1" href={c.datasheet_url} target="_blank" rel="noreferrer noopener">{t("comp.datasheet")}</a>}
          </div>
          {open === c.id && <div className="mt-2"><ComponentSheet id={c.id} /></div>}
        </li>))}</ul>
      <h3 className="mt-4 text-sm font-semibold">{t("shop.genericTypes", { n: LIBRARY.length })}</h3>
      <p className="text-xs text-[var(--fg-3)]">{items.length} / {LIBRARY.length}</p>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.slice(0, 60).map((c) => (
        <li key={c.name} className="flex flex-col rounded-xl border border-[var(--line)] p-3 text-sm" data-reference={c.name}>
          <div className="flex items-start gap-2"><SymbolIcon name={c.name} code={c.symbol} size={56} /><div className="min-w-0"><strong>{c.name}</strong><p className="text-xs text-[var(--fg-3)]">{DISCIPLINE_LABEL[c.discipline as Discipline]}</p></div></div>
          <p className="mt-1 text-xs text-[var(--fg-2)]">{c.description}</p>
          {c.params.length > 0 && <p className="mt-1 text-xs"><span className="text-[var(--fg-3)]">{t("shop.checkSpecs")}</span> {c.params.map((p) => `${p.label}${p.unit ? ` (${p.unit})` : ""}`).join(" · ")}</p>}
          <div className="mt-auto flex flex-wrap gap-2 pt-2 text-xs">
            <button type="button" className="rounded-lg border border-[var(--cyan)] px-2 py-1 text-[var(--cyan)]" data-ref-search={c.name} onClick={() => onSearch(c.name)}>{t("shop.findOffers")}</button>
            <Link className="rounded-lg border border-[var(--line)] px-2 py-1" href="/marketplace?onglet=new">{t("shop.sellThis")}</Link>
          </div>
        </li>))}</ul>
      {items.length > 60 && <p className="mt-2 text-xs text-[var(--fg-3)]">{t("shop.refineSearch")}</p>}
    </Card>
  );
}
