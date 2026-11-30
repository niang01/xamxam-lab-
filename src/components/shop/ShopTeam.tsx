"use client";
/**
 * Équipe, fournisseurs, stock et préparation des commandes d'une boutique. `shop` = identifiant du vendeur
 * (null : sa propre boutique). Chaque panneau n'est proposé que si le rôle le permet ; le serveur revérifie tout.
 */
import { useState } from "react";
import { useApp } from "@/components/providers";
import { Btn, Card, ErrorBox, Field, Input, Pill, Select } from "@/components/ui";
import { useData } from "@/lib/client/hooks";
import { del, post } from "@/lib/client/api";
import { TRANSITIONS, type OrderStatus } from "@/lib/shop";
import { canOrder, margin, STAFF_ROLES, type Actor } from "@/lib/shop-team";
import type { MsgKey } from "@/lib/i18n/messages";

const fcfa = (n: number | null | undefined) => (n == null ? "—" : `${Number(n).toLocaleString("fr-FR")} FCFA`);
const qs = (shop: string | null) => (shop ? `?boutique=${shop}` : "");
const NEEDS_NOTE: OrderStatus[] = ["refused", "return_refused", "refunded"];

export function TeamPanel() {
  const { t } = useApp();
  const { data, reload } = useData<{ team: { user_id: string; role: string; display_name: string; email: string }[] }>("/api/shop/team");
  const [f, setF] = useState({ email: "", role: "preparer" }); const [err, setErr] = useState<unknown>(null);
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); reload(); } catch (e) { setErr(e); } };
  return (
    <Card title={t("team.title")} testId="shop-team">
      <p className="text-xs text-[var(--fg-3)]">{t("team.help")}</p>
      <ul className="mt-2 divide-y divide-[var(--line)] text-sm">{data?.team.map((m) => (
        <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-1" data-member={m.email}><span>{m.display_name} · {m.email}</span>
          <span className="flex items-center gap-2"><Pill tone="info">{t(`team.role.${m.role}` as MsgKey)}</Pill><Btn kind="danger" onClick={() => run(() => del(`/api/shop/team/${m.user_id}`))}>{t("c.delete")}</Btn></span></li>))}
        {!data?.team.length && <li className="py-1 text-[var(--fg-3)]">{t("c.none")}</li>}</ul>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label={t("team.email")}><Input name="team-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={t("team.roleLabel")}><Select name="team-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{STAFF_ROLES.map((r) => <option key={r} value={r}>{t(`team.role.${r}` as MsgKey)}</option>)}</Select></Field>
        <Btn data-testid="team-add" onClick={() => run(async () => { await post("/api/shop/team", f); setF({ ...f, email: "" }); })}>{t("team.add")}</Btn>
      </div>
      <ul className="mt-3 list-disc pl-4 text-xs text-[var(--fg-3)]">{STAFF_ROLES.map((r) => <li key={r}><strong>{t(`team.role.${r}` as MsgKey)}</strong> : {t(`team.can.${r}` as MsgKey)}</li>)}</ul>
      <ErrorBox error={err} />
    </Card>
  );
}

type Sup = { id: string; name: string; contact: string | null; phone: string | null; email: string | null; address: string | null };
export function SuppliersPanel({ shop }: { shop: string | null }) {
  const { t } = useApp();
  const { data, reload } = useData<{ items: Sup[] }>(`/api/shop/suppliers${qs(shop)}`);
  const [f, setF] = useState({ name: "", contact: "", phone: "", email: "", address: "" }); const [err, setErr] = useState<unknown>(null);
  const nn = (v: string) => (v.trim() ? v.trim() : null);
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); reload(); } catch (e) { setErr(e); } };
  return (
    <Card title={t("sup.title")} testId="shop-suppliers">
      <ul className="divide-y divide-[var(--line)] text-sm">{data?.items.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-1" data-supplier={s.name}><span><strong>{s.name}</strong>{[s.contact, s.phone, s.email, s.address].filter(Boolean).map((x) => ` · ${x}`)}</span>
          <Btn kind="danger" onClick={() => run(() => del(`/api/shop/suppliers/${s.id}${qs(shop)}`))}>{t("c.delete")}</Btn></li>))}
        {!data?.items.length && <li className="py-1 text-[var(--fg-3)]">{t("c.none")}</li>}</ul>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {(["name", "contact", "phone", "email", "address"] as const).map((k) => <Field key={k} label={t(`sup.${k}` as MsgKey)}><Input name={`sup-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}
      </div>
      <Btn className="mt-2" data-testid="sup-add" onClick={() => run(async () => { await post(`/api/shop/suppliers${qs(shop)}`, { name: f.name, contact: nn(f.contact), phone: nn(f.phone), email: nn(f.email), address: nn(f.address), note: null }); setF({ name: "", contact: "", phone: "", email: "", address: "" }); })}>{t("sup.add")}</Btn>
      <ErrorBox error={err} />
    </Card>
  );
}

type StockV = { items: { id: string; title: string; price_xof: number | null; quantity: number | null; status: string }[]; prices: { listing_id: string; supplier: string; unit_cost_xof: number; source: string; noted_at: string; lead_days: number | null }[]; moves: { id: number; listing_id: string; delta: number; kind: string; reason: string; quantity_after: number | null; created_at: string; supplier: string | null; by_name: string | null }[] };
export function StockPanel({ shop }: { shop: string | null }) {
  const { t } = useApp();
  const { data, reload } = useData<StockV>(`/api/shop/stock${qs(shop)}`);
  const { data: sups } = useData<{ items: Sup[] }>(`/api/shop/suppliers${qs(shop)}`);
  const [m, setM] = useState({ listing_id: "", kind: "receipt", qty: "", reason: "", supplier_id: "", cost: "" }); const [err, setErr] = useState<unknown>(null);
  const [pf, setPf] = useState({ listing_id: "", supplier_id: "", cost: "", source: "", lead: "" });
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); reload(); } catch (e) { setErr(e); } };
  const titleOf = (id: string) => data?.items.find((i) => i.id === id)?.title ?? id;
  const sign = m.kind === "loss" ? -1 : 1;
  return (
    <div className="space-y-3" data-testid="shop-stock">
      <Card title={t("stock.title")}>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-[var(--fg-3)]"><th>{t("stock.product")}</th><th className="text-right">{t("stock.qty")}</th><th className="text-right">{t("stock.price")}</th><th>{t("stock.cost")}</th><th className="text-right">{t("stock.margin")}</th></tr></thead>
          <tbody>{data?.items.map((i) => { const ps = data.prices.filter((p) => p.listing_id === i.id), best = ps.length ? Math.min(...ps.map((p) => Number(p.unit_cost_xof))) : null, mg = margin(i.price_xof == null ? null : Number(i.price_xof), best); return (
            <tr key={i.id} className="border-t border-[var(--line)]" data-stock={i.title}><td>{i.title}</td><td className="text-right" data-qty>{i.quantity ?? "—"}</td><td className="text-right">{fcfa(i.price_xof)}</td>
              <td className="text-xs">{ps.map((p) => <div key={p.supplier}>{p.supplier} : {fcfa(p.unit_cost_xof)} <span className="text-[var(--fg-3)]">({p.source}, {new Date(p.noted_at).toLocaleDateString()})</span></div>)}{!ps.length && "—"}</td>
              <td className="text-right" data-margin>{mg ? `${fcfa(mg.amount)}${mg.rate != null ? ` (${Math.round(mg.rate * 100)} %)` : ""}` : "—"}</td></tr>); })}</tbody></table></div>
        <p className="mt-1 text-[11px] text-[var(--fg-3)]">{t("stock.marginNote")}</p>
      </Card>
      <Card title={t("stock.move")}>
        <div className="grid gap-2 sm:grid-cols-3">
          <Field label={t("stock.product")}><Select name="mv-listing" value={m.listing_id} onChange={(e) => setM({ ...m, listing_id: e.target.value })}><option value="">…</option>{data?.items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</Select></Field>
          <Field label={t("stock.kind")}><Select name="mv-kind" value={m.kind} onChange={(e) => setM({ ...m, kind: e.target.value })}>{["receipt", "inventory", "loss", "correction"].map((k) => <option key={k} value={k}>{t(`stock.k.${k}` as MsgKey)}</option>)}</Select></Field>
          <Field label={m.kind === "inventory" || m.kind === "correction" ? t("stock.deltaSigned") : t("stock.qtyMoved")}><Input name="mv-qty" inputMode="numeric" value={m.qty} onChange={(e) => setM({ ...m, qty: e.target.value })} /></Field>
          <Field label={t("stock.reason")}><Input name="mv-reason" value={m.reason} onChange={(e) => setM({ ...m, reason: e.target.value })} /></Field>
          {m.kind === "receipt" && <><Field label={t("sup.title")}><Select name="mv-supplier" value={m.supplier_id} onChange={(e) => setM({ ...m, supplier_id: e.target.value })}><option value="">—</option>{sups?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <Field label={t("stock.unitCost")}><Input name="mv-cost" inputMode="numeric" value={m.cost} onChange={(e) => setM({ ...m, cost: e.target.value })} /></Field></>}
        </div>
        <Btn className="mt-2" data-testid="mv-save" onClick={() => run(async () => {
          const q = Math.trunc(Number(m.qty)), delta = m.kind === "inventory" || m.kind === "correction" ? q : sign * Math.abs(q);
          await post(`/api/shop/stock${qs(shop)}`, { listing_id: m.listing_id, delta, kind: m.kind, reason: m.reason, supplier_id: m.supplier_id || null, unit_cost_xof: m.kind === "receipt" && m.cost.trim() ? Math.trunc(Number(m.cost)) : null });
          setM({ ...m, qty: "", reason: "", cost: "" });
        })}>{t("c.save")}</Btn>
      </Card>
      <Card title={t("stock.notePrice")}>
        <div className="grid gap-2 sm:grid-cols-3">
          <Field label={t("stock.product")}><Select name="pr-listing" value={pf.listing_id} onChange={(e) => setPf({ ...pf, listing_id: e.target.value })}><option value="">…</option>{data?.items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</Select></Field>
          <Field label={t("sup.title")}><Select name="pr-supplier" value={pf.supplier_id} onChange={(e) => setPf({ ...pf, supplier_id: e.target.value })}><option value="">…</option>{sups?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label={t("stock.unitCost")}><Input name="pr-cost" inputMode="numeric" value={pf.cost} onChange={(e) => setPf({ ...pf, cost: e.target.value })} /></Field>
          <Field label={t("stock.source")}><Input name="pr-source" value={pf.source} onChange={(e) => setPf({ ...pf, source: e.target.value })} /></Field>
          <Field label={t("stock.lead")}><Input name="pr-lead" inputMode="numeric" value={pf.lead} onChange={(e) => setPf({ ...pf, lead: e.target.value })} /></Field>
        </div>
        <Btn className="mt-2" data-testid="pr-save" onClick={() => run(() => post(`/api/shop/supplier-prices${qs(shop)}`, { listing_id: pf.listing_id, supplier_id: pf.supplier_id, unit_cost_xof: Math.trunc(Number(pf.cost)), source: pf.source, lead_days: pf.lead.trim() ? Math.trunc(Number(pf.lead)) : null, min_qty: null }))}>{t("c.save")}</Btn>
      </Card>
      <Card title={t("stock.history")}><ul className="divide-y divide-[var(--line)] text-xs" data-testid="stock-moves">{data?.moves.map((x) => <li key={x.id} className="py-1">{new Date(x.created_at).toLocaleString()} · {titleOf(x.listing_id)} · <strong>{x.delta > 0 ? `+${x.delta}` : x.delta}</strong> ({t(`stock.k.${x.kind}` as MsgKey)}) → {x.quantity_after ?? "—"} · {x.reason}{x.supplier ? ` · ${x.supplier}` : ""}{x.by_name ? ` · ${x.by_name}` : ""}</li>)}{!data?.moves.length && <li className="text-[var(--fg-3)]">{t("c.none")}</li>}</ul></Card>
      <ErrorBox error={err} />
    </div>
  );
}

type Ord = { id: string; status: OrderStatus; buyer_name: string; created_at: string; total_xof: number | null; delivery_method: string; delivery_address: string | null; phone: string | null; items: { qty: number; title: string; variant: string }[] };
/** Commandes d'une boutique pour un membre de l'équipe : actions limitées au rôle. */
export function OrdersPanel({ shop, actor }: { shop: string; actor: Actor }) {
  const { t } = useApp();
  const { data, reload } = useData<{ items: Ord[] }>(`/api/shop/orders?role=seller&boutique=${shop}`);
  const [err, setErr] = useState<unknown>(null);
  const act = async (o: Ord, to: OrderStatus) => {
    setErr(null);
    const note = NEEDS_NOTE.includes(to) ? prompt(t("shop.reason")) : null;
    if (NEEDS_NOTE.includes(to) && !note) return;
    try { await post(`/api/shop/orders/${o.id}`, { status: to, note }); reload(); } catch (e) { setErr(e); }
  };
  return (
    <Card title={t("shop.sales")} testId="team-orders">
      <ul className="space-y-2">{data?.items.map((o) => (
        <li key={o.id} className="rounded-lg border border-[var(--line)] p-2 text-sm" data-order={o.status}>
          <div className="flex flex-wrap justify-between gap-2"><span><strong>{o.buyer_name}</strong> · {new Date(o.created_at).toLocaleString()}</span><Pill>{t(`shop.st.${o.status}` as MsgKey)}</Pill></div>
          <ul className="text-xs">{o.items.map((i, k) => <li key={k}>{i.qty} × {i.title}{i.variant ? ` (${i.variant})` : ""}</li>)}</ul>
          <p className="text-xs">{t(`shop.dm.${o.delivery_method}` as MsgKey)}{o.delivery_address ? ` · ${o.delivery_address}` : ""}{o.phone ? ` · ${o.phone}` : ""}</p>
          <div className="mt-1 flex flex-wrap gap-1">{TRANSITIONS[o.status].filter((x) => x.by === "seller" && canOrder(actor, x.to)).map((x) => <Btn key={x.to} kind="ghost" data-action={x.to} onClick={() => act(o, x.to)}>{t(`shop.st.${x.to}` as MsgKey)}</Btn>)}</div>
        </li>))}
        {!data?.items.length && <li className="text-[var(--fg-3)]">{t("c.none")}</li>}</ul>
      <ErrorBox error={err} />
    </Card>
  );
}
