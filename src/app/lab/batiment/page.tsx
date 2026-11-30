"use client";
import { useT } from "@/components/providers";
import { Nature, Page } from "@/components/ui";
import { BuildingEditor } from "@/components/BuildingEditor";

export default function BatimentPage() {
  const t = useT();
  return (
    <Page title={t("nav.building")} subtitle={t("bim.desc")}>
      <div className="mb-2 flex items-center gap-2 text-xs"><Nature kind="calculation" /><span>{t("bim.note")}</span></div>
      <BuildingEditor />
    </Page>
  );
}
