"use client";
/** Boutiques où je travaille (équipe) : commandes à préparer, stock et fournisseurs selon mon rôle. */
import { useState } from "react";
import { useApp } from "@/components/providers";
import { Card, Field, Page, Pill, Select } from "@/components/ui";
import { useData } from "@/lib/client/hooks";
import { can, type StaffRole } from "@/lib/shop-team";
import { OrdersPanel, StockPanel, SuppliersPanel } from "@/components/shop/ShopTeam";
import type { MsgKey } from "@/lib/i18n/messages";

export default function TeamShops() {
  const { t } = useApp();
  const { data } = useData<{ shops: { seller_id: string; role: StaffRole; shop_name: string }[] }>("/api/shop/team");
  const [sel, setSel] = useState("");
  const shop = data?.shops.find((s) => s.seller_id === sel) ?? data?.shops[0];
  return (
    <Page title={t("team.myShops")} subtitle={t("team.myShopsDesc")} back="/boutique">
      {!data?.shops.length ? <Card><p className="text-sm" data-testid="no-team">{t("team.none")}</p></Card> : (<>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("team.shop")}><Select name="team-shop" value={shop?.seller_id ?? ""} onChange={(e) => setSel(e.target.value)}>{data.shops.map((s) => <option key={s.seller_id} value={s.seller_id}>{s.shop_name}</option>)}</Select></Field>
          {shop && <Pill tone="info">{t(`team.role.${shop.role}` as MsgKey)}</Pill>}
        </div>
        {shop && can(shop.role, "orders.view") && <OrdersPanel key={`o${shop.seller_id}`} shop={shop.seller_id} actor={shop.role} />}
        {shop && can(shop.role, "stock") && <StockPanel key={`s${shop.seller_id}`} shop={shop.seller_id} />}
        {shop && can(shop.role, "suppliers") && <SuppliersPanel key={`f${shop.seller_id}`} shop={shop.seller_id} />}
      </>)}
    </Page>
  );
}
