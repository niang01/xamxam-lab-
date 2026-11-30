"use client";
import Link from "next/link";
import { useT } from "@/components/providers";
import { Card, Page, Pill } from "@/components/ui";
import { workspaces } from "@/lib/workspaces";

/** Espaces de travail par filière : éditeurs, laboratoires, logiciels de dimensionnement et bibliothèque existants. */
export default function Espaces() {
  const t = useT();
  return (
    <Page title={t("ws.title")} subtitle={t("ws.desc")}>
      <div className="grid gap-4 md:grid-cols-2" data-testid="workspaces">
        {workspaces().map((w) => (
          <Card key={w.key} title={w.label} testId={`ws-${w.key}`}>
            <ul className="space-y-1 text-sm">
              {w.tools.map((x) => (
                <li key={x.href} className="flex items-center gap-2">
                  <Pill tone={x.kind === "sizing" ? "info" : x.kind === "library" ? "neutral" : "ok"}>{t(`ws.kind.${x.kind}`)}</Pill>
                  <Link className="underline" href={x.href}>{x.label ? t(x.label) : x.title}</Link>
                </li>
              ))}
            </ul>
            {w.missing && <p className="mt-2 text-xs" data-testid="ws-missing"><Pill tone="warn">{t("c.unavailable")}</Pill> {w.missing}</p>}
          </Card>
        ))}
      </div>
    </Page>
  );
}
