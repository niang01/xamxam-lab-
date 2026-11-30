"use client";
import Link from "next/link";
import { useT } from "@/components/providers";
import { Nature, Page } from "@/components/ui";
import { PcbEditor } from "@/components/PcbEditor";

export default function PcbPage() {
  const t = useT();
  return (
    <Page title={t("pcb.title")} subtitle={t("pcb.desc")} actions={<Link href="/lab/electronics" className="text-sm underline">{t("nav.electronics")}</Link>}>
      <div className="mb-2 flex items-center gap-2 text-xs"><Nature kind="calculation" /><span>{t("pcb.note")}</span></div>
      <PcbEditor />
    </Page>
  );
}
