"use client";
/** Recadrage et rotation d'une photo (glisser pour tracer la zone conservée ; souris, doigt ou stylet). */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/providers";
import { Btn } from "@/components/ui";
import { normRect } from "@/lib/shop-product";
import { preparePhoto, type Prepared } from "@/lib/client/image";

type Rot = 0 | 90 | 180 | 270;
export function ImageCropper({ src, onDone, onClose }: { src: Blob; onDone: (p: Prepared) => void; onClose: () => void }) {
  const t = useT();
  const [rot, setRot] = useState<Rot>(0);
  const [preview, setPreview] = useState<{ url: string; w: number; h: number } | null>(null);
  const [sel, setSel] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null), drag = useRef(false), close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    let url = "";
    // Aperçu tourné (réduit à 1200 px) : le recadrage est exprimé en fraction de cet aperçu.
    preparePhoto(src, { rotate: rot, max: 1200, maxBytes: 4_000_000 }).then((p) => { url = p.url; setPreview({ url: p.url, w: p.w, h: p.h }); setSel(null); }).catch(() => close.current());
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [src, rot]);
  const pos = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const apply = async () => {
    setBusy(true);
    try {
      // Taille réelle de l'image tournée pour convertir la sélection en pixels.
      const full = await preparePhoto(src, { rotate: rot, max: 100000, maxBytes: 1e9 }); URL.revokeObjectURL(full.url);
      const r = sel ? normRect(sel.x0 * full.w, sel.y0 * full.h, sel.x1 * full.w, sel.y1 * full.h, full.w, full.h) : null;
      onDone(await preparePhoto(src, { rotate: rot, crop: r }));
    } finally { setBusy(false); }
  };
  const rect = sel && { left: `${Math.min(sel.x0, sel.x1) * 100}%`, top: `${Math.min(sel.y0, sel.y1) * 100}%`, width: `${Math.abs(sel.x1 - sel.x0) * 100}%`, height: `${Math.abs(sel.y1 - sel.y0) * 100}%` };
  return (
    <div role="dialog" aria-modal="true" aria-label={t("prod.crop.title")} className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3" data-testid="crop-dialog">
      <div className="flex items-center justify-between text-white"><strong>{t("prod.crop.title")}</strong><button className="px-3 py-1 text-lg" aria-label={t("c.close")} onClick={onClose}>✕</button></div>
      <p className="text-xs text-white/80">{t("prod.crop.help")}</p>
      <div className="my-2 flex min-h-0 flex-1 items-center justify-center">
        {preview && (
          <div ref={box} className="relative max-h-full touch-none select-none" style={{ aspectRatio: `${preview.w} / ${preview.h}`, height: "min(100%, 70vh)", maxWidth: "100%" }} data-testid="crop-area"
            onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = true; const p = pos(e); setSel({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); }}
            onPointerMove={(e) => { if (drag.current) { const p = pos(e); setSel((s) => s && { ...s, x1: p.x, y1: p.y }); } }}
            onPointerUp={() => { drag.current = false; }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local */}
            <img src={preview.url} alt="" className="h-full w-full object-contain" draggable={false} />
            {rect && <div className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,.55)]" style={rect} data-testid="crop-rect" />}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Btn kind="ghost" className="!text-white" data-testid="crop-rotate" onClick={() => setRot(((rot + 90) % 360) as Rot)}>⟳ {t("prod.crop.rotate")}</Btn>
        <Btn kind="ghost" className="!text-white" onClick={() => setSel(null)}>{t("prod.crop.reset")}</Btn>
        <Btn data-testid="crop-apply" disabled={busy || !preview} onClick={apply}>{t("prod.crop.apply")}</Btn>
      </div>
    </div>
  );
}
