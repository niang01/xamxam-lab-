"use client";
/** Ajout (« nouveau ») ou modification d'un produit de la boutique. */
import { use, useEffect, useState } from "react";
import { useApp } from "@/components/providers";
import { Page, Pill } from "@/components/ui";
import { ProductEditor } from "@/components/shop/ProductEditor";

export default function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useApp();
  const [created, setCreated] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- message de confirmation lu dans l'URL après la création
  useEffect(() => { setCreated(new URLSearchParams(window.location.search).has("cree")); }, []);
  const isNew = id === "nouveau";
  return (
    <Page title={isNew ? t("prod.add") : t("prod.edit")} back="/boutique/produits">
      {created && <Pill tone="ok">{t("prod.created")}</Pill>}
      <ProductEditor id={isNew ? null : id} />
    </Page>
  );
}
