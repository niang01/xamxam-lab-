"use client";
/**
 * Planche de schéma développé (puissance et commande, conventions des cours d'électricité industrielle) :
 * affichage plein écran, impression (A3 paysage) et téléchargement SVG.
 */
import { useMemo, useState } from "react";
import { useT } from "./providers";
import { Btn } from "./ui";
import { sheetSvg, type Sheet } from "@/lib/schematics/developpe";

export function SheetButton({ sheet, name }: { sheet: Sheet; name: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const svg = useMemo(() => sheetSvg(sheet, { date: new Date().toISOString().slice(0, 10) }), [sheet]);
  const download = () => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const a = document.createElement("a"); a.href = url; a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60) || "schema"}.svg`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const print = () => {
    const w = window.open("", "_blank"); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${sheet.title.replace(/</g, "&lt;")}</title><style>@page{size:A3 landscape;margin:8mm}html,body{margin:0}svg{width:100%;height:auto}</style></head><body>${svg}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  };
  return (
    <>
      <Btn kind="ghost" onClick={() => setOpen(true)} data-testid="sheet-open">{t("sheet.open")}</Btn>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/60 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label={sheet.title} data-testid="sheet-dialog">
          <div className="flex flex-1 flex-col overflow-hidden rounded-xl bg-[var(--bg)]">
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] p-2 text-sm">
              <b className="mr-auto">{sheet.title}</b>
              <Btn kind="ghost" onClick={print}>{t("sheet.print")}</Btn>
              <Btn kind="ghost" onClick={download} data-testid="sheet-svg">{t("sheet.svg")}</Btn>
              <Btn onClick={() => setOpen(false)}>{t("c.close")}</Btn>
            </div>
            <div className="flex-1 overflow-auto bg-white p-2 [&>svg]:h-auto [&>svg]:min-w-[900px] [&>svg]:w-full" data-testid="sheet-svg-view" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="border-t border-[var(--line)] p-2 text-[11px] text-[var(--fg-3)]">{t("sheet.help")}</p>
          </div>
        </div>
      )}
    </>
  );
}
