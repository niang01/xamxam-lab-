"use client";
/** Administration du catalogue du vendeur : liste des produits (tous statuts) et bouton « Ajouter un produit ». */
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/providers";
import { Card, Input, Page, Pill, Select } from "@/components/ui";
import { useData } from "@/lib/client/hooks";
import { PRODUCT_STATUSES } from "@/lib/shop-product";
import type { MsgKey } from "@/lib/i18n/messages";

type P = { id: string; title: string; price_xof: number | null; promo_price_xof: number | null; quantity: number | null; shop_status: string | null; status: string; sku: string | null; image_id: string | null; images: number };
const fcfa = (n: number | null) => (n == null ? null : `${Number(n).toLocaleString("fr-FR")} FCFA`);

export default function MyProducts() {
  const { t } = useApp();
  const { data, error } = useData<{ items: P[] }>("/api/shop/products");
  const [q, setQ] = useState(""); const [st, setSt] = useState("");
  const items = (data?.items ?? []).filter((p) => (!q || `${p.title} ${p.sku ?? ""}`.toLowerCase().includes(q.toLowerCase())) && (!st || (p.shop_status ?? "published") === st));
  return (
    <Page title={t("prod.title")} subtitle={t("prod.subtitle")} back="/boutique?onglet=vendeur"
      actions={<Link href="/boutique/produits/nouveau" className="rounded-lg bg-[var(--tech)] px-4 py-2 text-sm font-semibold text-white" data-testid="add-product">+ {t("prod.add")}</Link>}>
      {error && <p className="text-sm text-[var(--danger)]">{error.message}</p>}
      <Card testId="product-list">
        <div className="mb-3 grid gap-2 sm:grid-cols-2">
          <Input aria-label={t("c.search")} placeholder={t("c.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          <Select aria-label={t("prod.sec.status")} value={st} onChange={(e) => setSt(e.target.value)}><option value="">{t("prod.allStatuses")}</option>{PRODUCT_STATUSES.map((s) => <option key={s} value={s}>{t(`prod.status.${s}` as MsgKey)}</option>)}</Select>
        </div>
        {!items.length ? <p className="text-sm text-[var(--fg-3)]">{t("prod.none")}</p> : (
          <ul className="divide-y divide-[var(--line)]">{items.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2 text-sm" data-my-product={p.title}>
              {/* eslint-disable-next-line @next/next/no-img-element -- photo du vendeur */}
              {p.image_id ? <img src={`/api/shop/images/${p.image_id}`} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain" /> : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-2)] text-[10px] text-[var(--fg-3)]">{t("shop.noImage")}</div>}
              <div className="min-w-0 flex-1">
                <Link className="font-semibold underline" href={`/boutique/produits/${p.id}`}>{p.title}</Link>
                <p className="text-xs text-[var(--fg-3)]">{p.sku ? `SKU ${p.sku} · ` : ""}{p.promo_price_xof != null ? <><s>{fcfa(p.price_xof)}</s> {fcfa(p.promo_price_xof)}</> : fcfa(p.price_xof) ?? t("shop.onRequest")} · {p.quantity == null ? t("shop.stockNa") : t("shop.stock", { n: p.quantity })} · {t("prod.nPhotos", { n: p.images })}</p>
              </div>
              <Pill tone={p.shop_status === "published" || (!p.shop_status && p.status === "published") ? "ok" : p.shop_status === "archived" ? "danger" : "warn"}>{p.shop_status ? t(`prod.status.${p.shop_status}` as MsgKey) : t("prod.marketOnly")}</Pill>
            </li>))}</ul>)}
      </Card>
    </Page>
  );
}
