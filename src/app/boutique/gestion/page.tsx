"use client";
/** Gestion de la boutique du vendeur : tableau de bord des ventes déclarées, codes promotionnels, collections, clients. */
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/providers";
import { Btn, Card, ErrorBox, Field, Input, Page, Pill, Select } from "@/components/ui";
import { useData } from "@/lib/client/hooks";
import { del, patch, post } from "@/lib/client/api";
import type { MsgKey } from "@/lib/i18n/messages";
import { StockPanel, SuppliersPanel, TeamPanel } from "@/components/shop/ShopTeam";

type Summary = { orders: number; inProgress: number; byStatus: Record<string, number>; unpriced: number; revenueDeclared: number; refunded: number; averageBasket: number | null; topProducts: { title: string; qty: number; amount: number }[]; perDay: { day: string; amount: number }[] };
type Dash = { summary: Summary; lowStock: { id: string; title: string; quantity: number }[]; customers: { id: string; display_name: string; orders: number; delivered_xof: number; last_order: string }[]; products: Record<string, number>; recent: { id: string; status: string; total_xof: number | null; discount_code: string | null; discount_xof: number; buyer_name: string; created_at: string }[] };
type Disc = { id: string; code: string; kind: "percent" | "amount"; value: number; min_total_xof: number; starts_at: string | null; ends_at: string | null; max_uses: number | null; uses: number; active: boolean };
type Coll = { id: string; title: string; description: string | null; items: string[]; published: boolean };
type Mine = { id: string; title: string; shop_status: string | null };
type Tab = "dashboard" | "discounts" | "collections" | "customers" | "team" | "suppliers" | "stock";
const fcfa = (n: number | null | undefined) => (n == null ? "—" : `${Number(n).toLocaleString("fr-FR")} FCFA`);

function Stat({ label, value, testId }: { label: string; value: string | number; testId?: string }) {
  return <div className="rounded-xl border border-[var(--line)] p-3" data-testid={testId}><p className="text-xs text-[var(--fg-3)]">{label}</p><p className="text-xl font-bold">{value}</p></div>;
}

export default function ShopAdmin() {
  const { t } = useApp();
  const [tab, setTab] = useState<Tab>("dashboard");
  const { data: d, error, reload } = useData<Dash>("/api/shop/dashboard");
  const { data: disc, reload: reloadDisc } = useData<{ items: Disc[] }>(tab === "discounts" ? "/api/shop/discounts" : null);
  const { data: coll, reload: reloadColl } = useData<{ items: Coll[] }>(tab === "collections" ? "/api/shop/collections?mine=1" : null);
  const { data: mine } = useData<{ items: Mine[] }>(tab === "collections" ? "/api/shop/products" : null);
  const [df, setDf] = useState({ code: "", kind: "percent", value: "", min: "", ends: "", max: "" });
  const [cf, setCf] = useState<{ id: string | null; title: string; description: string; items: string[]; published: boolean }>({ id: null, title: "", description: "", items: [], published: true });
  const [err, setErr] = useState<unknown>(null); const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<unknown>, ok = "") => { setErr(null); setMsg(""); try { await fn(); if (ok) setMsg(ok); reload(); reloadDisc(); reloadColl(); } catch (e) { setErr(e); } };
  const s = d?.summary;
  const max = Math.max(1, ...(s?.perDay.map((p) => p.amount) ?? [1]));
  const tabs: [Tab, MsgKey][] = [["dashboard", "sadm.dashboard"], ["discounts", "sadm.discounts"], ["collections", "sadm.collections"], ["customers", "sadm.customers"], ["stock", "stock.title"], ["suppliers", "sup.title"], ["team", "team.title"]];
  return (
    <Page title={t("sadm.title")} subtitle={t("sadm.subtitle")} back="/boutique?onglet=vendeur"
      actions={<div className="flex flex-wrap gap-2"><Link href="/boutique/produits" className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm">{t("prod.title")}</Link><Link href="/boutique/equipe" className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm" data-testid="to-team-shops">{t("team.myShops")}</Link></div>}>
      <div className="flex flex-wrap gap-1" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" data-tab={k} aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm ${tab === k ? "bg-[var(--tech)] text-white" : "border border-[var(--line)]"}`}>{t(l)}</button>)}</div>
      {msg && <Pill tone="ok">{msg}</Pill>}<ErrorBox error={err ?? error} />
      <p className="text-xs text-[var(--warn)]">{t("sadm.declared")}</p>
      {tab === "dashboard" && s && (<>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="sales-stats">
          <Stat label={t("sadm.orders")} value={s.orders} testId="stat-orders" /><Stat label={t("sadm.inProgress")} value={s.inProgress} />
          <Stat label={t("sadm.revenue")} value={fcfa(s.revenueDeclared)} testId="stat-revenue" /><Stat label={t("sadm.basket")} value={fcfa(s.averageBasket)} />
          <Stat label={t("sadm.refunded")} value={fcfa(s.refunded)} /><Stat label={t("sadm.published")} value={d.products.published ?? 0} />
          <Stat label={t("sadm.drafts")} value={(d.products.draft ?? 0) + (d.products.unavailable ?? 0)} /><Stat label={t("sadm.unpriced")} value={s.unpriced} />
        </div>
        <Card title={t("sadm.perDay")}>{!s.perDay.length ? <p className="text-sm text-[var(--fg-3)]">{t("c.none")}</p> : (
          <svg viewBox={`0 0 ${Math.max(300, s.perDay.length * 28)} 140`} className="w-full" role="img" aria-label={t("sadm.perDay")} data-testid="sales-chart">
            {s.perDay.map((p, i) => { const h = (p.amount / max) * 100; return <g key={p.day}><rect x={i * 28 + 4} y={110 - h} width={20} height={h} fill="var(--tech)" rx={3}><title>{`${p.day} : ${fcfa(p.amount)}`}</title></rect><text x={i * 28 + 14} y={128} fontSize={8} textAnchor="middle" fill="currentColor">{p.day.slice(5)}</text></g>; })}
          </svg>)}</Card>
        <div className="grid gap-4 md:grid-cols-2">
          <Card title={t("sadm.top")}><ol className="text-sm">{s.topProducts.map((p) => <li key={p.title}>{p.qty} × {p.title} — {fcfa(p.amount)}</li>)}{!s.topProducts.length && <li className="text-[var(--fg-3)]">{t("c.none")}</li>}</ol></Card>
          <Card title={t("sadm.lowStock")}><ul className="text-sm" data-testid="low-stock">{d.lowStock.map((l) => <li key={l.id}><Link className="underline" href={`/boutique/produits/${l.id}`}>{l.title}</Link> — <Pill tone={l.quantity === 0 ? "danger" : "warn"}>{l.quantity}</Pill></li>)}{!d.lowStock.length && <li className="text-[var(--fg-3)]">{t("c.none")}</li>}</ul></Card>
        </div>
        <Card title={t("sadm.recent")}><ul className="divide-y divide-[var(--line)] text-sm">{d.recent.map((o) => <li key={o.id} className="flex flex-wrap justify-between gap-2 py-1"><span>{new Date(o.created_at).toLocaleString()} · {o.buyer_name}{o.discount_code ? ` · ${o.discount_code} (−${fcfa(o.discount_xof)})` : ""}</span><span>{fcfa(o.total_xof)} <Pill>{t(`shop.st.${o.status}` as MsgKey)}</Pill></span></li>)}</ul>
          <Link className="mt-2 inline-block text-sm underline" href="/boutique?onglet=ventes">{t("shop.sales")}</Link></Card>
      </>)}
      {tab === "discounts" && (
        <Card title={t("sadm.discounts")} testId="discounts">
          <div className="grid gap-2 md:grid-cols-3">
            <Field label={t("sadm.code")}><Input name="code" value={df.code} onChange={(e) => setDf({ ...df, code: e.target.value.toUpperCase() })} placeholder="RENTREE10" /></Field>
            <Field label={t("sadm.kind")}><Select name="kind" value={df.kind} onChange={(e) => setDf({ ...df, kind: e.target.value })}><option value="percent">{t("sadm.percent")}</option><option value="amount">{t("sadm.amount")}</option></Select></Field>
            <Field label={df.kind === "percent" ? t("sadm.valuePct") : t("sadm.valueXof")}><Input name="value" inputMode="numeric" value={df.value} onChange={(e) => setDf({ ...df, value: e.target.value })} /></Field>
            <Field label={t("sadm.min")}><Input name="min" inputMode="numeric" value={df.min} onChange={(e) => setDf({ ...df, min: e.target.value })} /></Field>
            <Field label={t("sadm.ends")}><Input name="ends" type="date" value={df.ends} onChange={(e) => setDf({ ...df, ends: e.target.value })} /></Field>
            <Field label={t("sadm.maxUses")}><Input name="max" inputMode="numeric" value={df.max} onChange={(e) => setDf({ ...df, max: e.target.value })} /></Field>
          </div>
          <Btn className="mt-2" data-testid="discount-create" onClick={() => run(async () => { await post("/api/shop/discounts", { code: df.code, kind: df.kind, value: Number(df.value), min_total_xof: Number(df.min || 0), ends_at: df.ends ? new Date(`${df.ends}T23:59:59`).toISOString() : null, max_uses: df.max ? Number(df.max) : null }); setDf({ code: "", kind: "percent", value: "", min: "", ends: "", max: "" }); }, t("c.saved"))}>{t("sadm.createCode")}</Btn>
          <ul className="mt-3 divide-y divide-[var(--line)] text-sm">{disc?.items.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-discount={x.code}>
              <span><strong className="font-mono">{x.code}</strong> — {x.kind === "percent" ? `−${x.value} %` : `−${fcfa(x.value)}`}{Number(x.min_total_xof) ? ` · ${t("sadm.min")} ${fcfa(x.min_total_xof)}` : ""}{x.ends_at ? ` · ${t("sadm.until")} ${new Date(x.ends_at).toLocaleDateString()}` : ""} · {t("sadm.uses", { n: x.uses, max: x.max_uses ?? "∞" })}</span>
              <span className="flex gap-2"><Btn kind="ghost" onClick={() => run(() => patch(`/api/shop/discounts/${x.id}`, { active: !x.active }))}>{x.active ? t("sadm.disable") : t("sadm.enable")}</Btn><Btn kind="danger" onClick={() => run(() => del(`/api/shop/discounts/${x.id}`))}>{t("c.delete")}</Btn></span>
            </li>))}</ul>
        </Card>
      )}
      {tab === "collections" && (
        <Card title={t("sadm.collections")} testId="collections">
          <div className="grid gap-2 md:grid-cols-2">
            <Field label={t("sadm.collTitle")}><Input name="coll-title" value={cf.title} onChange={(e) => setCf({ ...cf, title: e.target.value })} /></Field>
            <Field label={t("c.description")}><Input name="coll-desc" value={cf.description} onChange={(e) => setCf({ ...cf, description: e.target.value })} /></Field>
          </div>
          <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-[var(--line)] p-2 text-sm">{mine?.items.filter((p) => p.shop_status !== "archived").map((p) => (
            <label key={p.id} className="flex items-center gap-2"><input type="checkbox" checked={cf.items.includes(p.id)} onChange={(e) => setCf({ ...cf, items: e.target.checked ? [...cf.items, p.id] : cf.items.filter((x) => x !== p.id) })} />{p.title}</label>))}</div>
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={cf.published} onChange={(e) => setCf({ ...cf, published: e.target.checked })} />{t("sadm.collPublished")}</label>
          <div className="mt-2 flex gap-2"><Btn data-testid="collection-save" onClick={() => run(async () => { const b = { title: cf.title, description: cf.description || null, items: cf.items, published: cf.published }; if (cf.id) await patch(`/api/shop/collections/${cf.id}`, b); else await post("/api/shop/collections", b); setCf({ id: null, title: "", description: "", items: [], published: true }); }, t("c.saved"))}>{cf.id ? t("c.save") : t("sadm.createColl")}</Btn>
            {cf.id && <Btn kind="ghost" onClick={() => setCf({ id: null, title: "", description: "", items: [], published: true })}>{t("c.cancel")}</Btn>}</div>
          <ul className="mt-3 divide-y divide-[var(--line)] text-sm">{coll?.items.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-collection={c.title}>
              <span><strong>{c.title}</strong> · {t("sadm.nProducts", { n: c.items.length })}{!c.published ? ` · ${t("prod.status.draft")}` : ""}</span>
              <span className="flex gap-2"><Link className="text-sm underline" href={`/boutique?collection=${c.id}`}>{t("prod.viewPage")}</Link><Btn kind="ghost" onClick={() => setCf({ id: c.id, title: c.title, description: c.description ?? "", items: c.items, published: c.published })}>{t("c.edit")}</Btn><Btn kind="danger" onClick={() => run(() => del(`/api/shop/collections/${c.id}`))}>{t("c.delete")}</Btn></span>
            </li>))}</ul>
        </Card>
      )}
      {tab === "customers" && d && (
        <Card title={t("sadm.customers")} testId="customers">
          {!d.customers.length ? <p className="text-sm">{t("c.none")}</p> : <table className="w-full text-sm"><thead><tr className="text-left text-xs text-[var(--fg-3)]"><th>{t("sadm.customer")}</th><th>{t("sadm.orders")}</th><th>{t("sadm.delivered")}</th><th>{t("sadm.last")}</th></tr></thead>
            <tbody>{d.customers.map((c) => <tr key={c.id} className="border-t border-[var(--line)]"><td>{c.display_name}</td><td>{c.orders}</td><td>{fcfa(c.delivered_xof)}</td><td>{new Date(c.last_order).toLocaleDateString()}</td></tr>)}</tbody></table>}
          <p className="mt-2 text-xs text-[var(--fg-3)]">{t("sadm.privacy")}</p>
        </Card>
      )}
      {tab === "team" && <TeamPanel />}
      {tab === "suppliers" && <SuppliersPanel shop={null} />}
      {tab === "stock" && <StockPanel shop={null} />}
    </Page>
  );
}
