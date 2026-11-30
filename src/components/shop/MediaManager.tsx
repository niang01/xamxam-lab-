"use client";
/**
 * Médias d'un produit : photos (téléphone, ordinateur, caméra), galerie avec aperçu, image principale, ordre par
 * glisser-déposer ou flèches, recadrage, remplacement, suppression ; vidéo et fiches techniques PDF.
 * Avant le premier enregistrement du produit, les médias sont gardés dans le navigateur puis envoyés à la création.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/components/providers";
import { Btn, Pill } from "@/components/ui";
import { api, del, put, RequestError } from "@/lib/client/api";
import { preparePhoto, type Prepared } from "@/lib/client/image";
import { moveItem, MEDIA_LIMITS } from "@/lib/shop-product";
import { CameraCapture } from "./CameraCapture";
import { ImageCropper } from "./ImageCropper";

export type Photo = { key: string; id?: string; url: string; blob?: Blob; w?: number; h?: number };
export type DocFile = { key: string; id?: string; kind: "video" | "datasheet"; name: string; size: number; file?: File; mime: string };
type Remote = { images: { id: string; is_main: boolean; width: number | null; height: number | null }[]; videos: { id: string; name: string; size: number; mime: string }[]; datasheets: { id: string; name: string; size: number; mime: string }[] };

let seq = 0;
const key = () => `m${++seq}`;

async function send(url: string, method: "POST" | "PUT", blob: Blob, name: string, dims?: { w?: number; h?: number }) {
  const fd = new FormData(); fd.append("file", new File([blob], name, { type: blob.type })); if (dims?.w) fd.append("w", String(dims.w)); if (dims?.h) fd.append("h", String(dims.h));
  const r = await fetch(url, { method, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new RequestError(r.status, j.error ?? `HTTP ${r.status}`, j.key);
  return j as { id: string; kind: string };
}

/** État et opérations des médias ; `main` = première photo de la liste. */
export function useMedia(productId: string | null) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [docs, setDocs] = useState<DocFile[]>([]);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(async (id: string) => {
    const m = await api<Remote>(`/api/shop/products/${id}/media`);
    setPhotos(m.images.map((i) => ({ key: i.id, id: i.id, url: `/api/shop/images/${i.id}?v=${Date.now()}`, w: i.width ?? undefined, h: i.height ?? undefined })));
    setDocs([...m.videos.map((v) => ({ ...v, key: v.id, kind: "video" as const })), ...m.datasheets.map((d) => ({ ...d, key: d.id, kind: "datasheet" as const }))]);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des médias du produit ouvert
  useEffect(() => { if (productId) load(productId).catch(setError); }, [productId, load]);
  const task = async (fn: () => Promise<unknown>) => { setBusy((n) => n + 1); setError(null); try { await fn(); } catch (e) { setError(e); } finally { setBusy((n) => n - 1); } };
  const saveOrder = async (list: Photo[]) => { if (productId && list.every((p) => p.id)) await put(`/api/shop/products/${productId}/media`, { order: list.map((p) => p.id), main: list[0]?.id ?? null }); };

  const addPhotos = (blobs: Blob[]) => task(async () => {
    const room = MEDIA_LIMITS.images - photos.length;
    if (blobs.length > room) throw new RequestError(409, `${MEDIA_LIMITS.images} photos au maximum`, "shop.err.image");
    for (const b of blobs) {
      const p = await preparePhoto(b);
      if (productId) { const r = await send(`/api/shop/products/${productId}/media`, "POST", p.blob, "photo.webp", p); setPhotos((l) => [...l, { key: r.id, id: r.id, url: p.url, w: p.w, h: p.h }]); }
      else setPhotos((l) => [...l, { key: key(), url: p.url, blob: p.blob, w: p.w, h: p.h }]);
    }
  });
  const addDocs = (files: File[]) => task(async () => {
    for (const f of files) {
      const kind = f.type === "application/pdf" || /\.pdf$/i.test(f.name) ? "datasheet" : "video";
      const [max, bytes] = kind === "video" ? [MEDIA_LIMITS.videos, MEDIA_LIMITS.videoBytes] : [MEDIA_LIMITS.datasheets, MEDIA_LIMITS.pdfBytes];
      if (docs.filter((d) => d.kind === kind).length >= max) throw new RequestError(409, kind === "video" ? "1 vidéo au maximum" : "3 fiches PDF au maximum", "shop.err.image");
      if (f.size > bytes) throw new RequestError(413, kind === "video" ? "Vidéo trop lourde (8 Mo maximum)" : "Fiche PDF trop lourde (4 Mo maximum)", "shop.err.image");
      if (productId) { const r = await send(`/api/shop/products/${productId}/media`, "POST", f, f.name); setDocs((l) => [...l, { key: r.id, id: r.id, kind, name: f.name, size: f.size, mime: f.type }]); }
      else setDocs((l) => [...l, { key: key(), kind, name: f.name, size: f.size, file: f, mime: f.type }]);
    }
  });
  const move = (from: number, to: number) => task(async () => { const l = moveItem(photos, from, to); setPhotos(l); await saveOrder(l); });
  const makeMain = (i: number) => move(i, 0);
  const remove = (i: number) => task(async () => { const p = photos[i]; if (p.id) await del(`/api/shop/images/${p.id}`); setPhotos((l) => l.filter((_, k) => k !== i)); });
  const replace = (i: number, prepared: Prepared) => task(async () => {
    const p = photos[i];
    if (p.id) await send(`/api/shop/images/${p.id}`, "PUT", prepared.blob, "photo.webp", prepared);
    setPhotos((l) => l.map((x, k) => (k === i ? { ...x, url: prepared.url, blob: p.id ? undefined : prepared.blob, w: prepared.w, h: prepared.h } : x)));
  });
  const removeDoc = (k: string) => task(async () => { const d = docs.find((x) => x.key === k); if (d?.id) await del(`/api/shop/files/${d.id}`); setDocs((l) => l.filter((x) => x.key !== k)); });
  /** Envoi des médias gardés localement, une fois le produit créé (ordre et image principale conservés). */
  const flush = async (id: string) => {
    const ids: string[] = [];
    for (const p of photos) ids.push(p.id ?? (await send(`/api/shop/products/${id}/media`, "POST", p.blob!, "photo.webp", p)).id);
    for (const d of docs) if (!d.id && d.file) await send(`/api/shop/products/${id}/media`, "POST", d.file, d.name);
    if (ids.length) await put(`/api/shop/products/${id}/media`, { order: ids, main: ids[0] });
  };
  return { photos, docs, busy: busy > 0, error, addPhotos, addDocs, move, makeMain, remove, replace, removeDoc, flush, reload: () => productId && load(productId) };
}

export function MediaManager({ m }: { m: ReturnType<typeof useMedia> }) {
  const t = useT();
  const [camera, setCamera] = useState(false);
  const [crop, setCrop] = useState<{ i: number; blob: Blob } | null>(null);
  const [view, setView] = useState(0);
  const dragFrom = useRef<number | null>(null);
  const replaceInput = useRef<HTMLInputElement>(null), replaceAt = useRef(0);
  const current = m.photos[Math.min(view, m.photos.length - 1)];
  const startCrop = async (i: number) => { const p = m.photos[i]; const blob = p.blob ?? (await (await fetch(p.url)).blob()); setCrop({ i, blob }); };
  return (
    <div className="space-y-3" data-testid="media-manager">
      <div className="flex flex-wrap gap-2">
        <label className="cursor-pointer rounded-lg bg-[var(--tech)] px-3 py-2 text-sm text-white" data-testid="add-photos">
          🖼 {t("prod.media.add")}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/*" multiple className="sr-only" name="product-photos" data-testid="photo-input"
            onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void m.addPhotos(f); }} />
        </label>
        <Btn kind="ghost" data-testid="open-camera" onClick={() => setCamera(true)}>📷 {t("prod.media.camera")}</Btn>
        <label className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-2 text-sm" title={t("prod.media.phoneCameraHint")}>
          📱 {t("prod.media.phoneCamera")}
          <input type="file" accept="image/*" capture="environment" className="sr-only" name="product-capture" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void m.addPhotos(f); }} />
        </label>
        <label className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-2 text-sm" data-testid="add-docs">
          🎬📄 {t("prod.media.docs")}
          <input type="file" accept="video/mp4,video/webm,application/pdf" multiple className="sr-only" name="product-docs" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void m.addDocs(f); }} />
        </label>
        {m.busy && <Pill tone="info">{t("prod.media.sending")}</Pill>}
      </div>
      <p className="text-xs text-[var(--fg-3)]">{t("prod.media.rules", { n: MEDIA_LIMITS.images })}</p>
      {m.error != null && <p className="text-sm text-[var(--danger)]" role="status" data-testid="media-error">{m.error instanceof Error ? m.error.message : String(m.error)}</p>}
      {current ? (
        <div className="grid gap-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <figure className="relative rounded-xl border border-[var(--line)] bg-white p-2" data-testid="media-preview">
            {/* eslint-disable-next-line @next/next/no-img-element -- photo du vendeur */}
            <img src={current.url} alt={t("prod.media.preview")} className="mx-auto max-h-80 w-full object-contain" />
            {m.photos.indexOf(current) === 0 && <span className="absolute left-3 top-3"><Pill tone="ok">★ {t("prod.media.main")}</Pill></span>}
            {current.w && <figcaption className="text-center text-[10px] text-[var(--fg-3)]">{current.w} × {current.h} px</figcaption>}
          </figure>
          <ol className="grid grid-cols-3 gap-2 self-start" data-testid="media-thumbs">
            {m.photos.map((p, i) => (
              <li key={p.key} draggable data-photo-index={i} data-main={i === 0 || undefined}
                onDragStart={() => { dragFrom.current = i; }} onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (dragFrom.current != null) void m.move(dragFrom.current, i); dragFrom.current = null; }}
                className={`relative rounded-lg border-2 bg-white p-1 ${i === 0 ? "border-[var(--ok)]" : view === i ? "border-[var(--cyan)]" : "border-[var(--line)]"}`}>
                <button type="button" className="block w-full" onClick={() => setView(i)} aria-label={t("prod.media.show", { n: i + 1 })}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- vignette */}
                  <img src={p.url} alt="" className="h-16 w-full object-contain" />
                </button>
                <div className="mt-1 flex flex-wrap justify-center gap-0.5 text-xs">
                  <button type="button" aria-label={t("prod.media.left")} disabled={i === 0} onClick={() => m.move(i, i - 1)} className="px-1 disabled:opacity-30">◀</button>
                  <button type="button" aria-label={t("prod.media.right")} disabled={i === m.photos.length - 1} onClick={() => m.move(i, i + 1)} className="px-1 disabled:opacity-30">▶</button>
                  {i > 0 && <button type="button" title={t("prod.media.setMain")} aria-label={t("prod.media.setMain")} data-testid="set-main" onClick={() => { void m.makeMain(i); setView(0); }} className="px-1">★</button>}
                  <button type="button" title={t("prod.media.crop")} aria-label={t("prod.media.crop")} data-testid="crop" onClick={() => void startCrop(i)} className="px-1">✂</button>
                  <button type="button" title={t("prod.media.replace")} aria-label={t("prod.media.replace")} onClick={() => { replaceAt.current = i; replaceInput.current?.click(); }} className="px-1">⇄</button>
                  <button type="button" title={t("c.delete")} aria-label={t("prod.media.delete", { n: i + 1 })} data-testid="delete-photo" onClick={() => { void m.remove(i); setView(0); }} className="px-1 text-[var(--danger)]">✕</button>
                </div>
              </li>))}
          </ol>
        </div>
      ) : <p className="rounded-lg border border-dashed border-[var(--line)] p-4 text-center text-sm text-[var(--fg-3)]" data-testid="media-empty">{t("prod.media.empty")}</p>}
      <input ref={replaceInput} type="file" accept="image/*" className="sr-only" aria-hidden tabIndex={-1}
        onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void m.replace(replaceAt.current, await preparePhoto(f)); }} />
      {m.docs.length > 0 && (
        <ul className="space-y-1 text-sm" data-testid="media-docs">{m.docs.map((d) => (
          <li key={d.key} className="flex flex-wrap items-center gap-2" data-doc={d.kind}>
            <span>{d.kind === "video" ? "🎬" : "📄"}</span>
            {d.id ? <a className="underline" href={`/api/shop/files/${d.id}`} target="_blank" rel="noreferrer">{d.name}</a> : <span>{d.name}</span>}
            <span className="text-xs text-[var(--fg-3)]">{(d.size / 1_000_000).toFixed(2)} Mo{!d.id ? ` · ${t("prod.media.pending")}` : ""}</span>
            <button type="button" className="text-xs text-[var(--danger)]" onClick={() => m.removeDoc(d.key)}>{t("c.delete")}</button>
          </li>))}</ul>
      )}
      {camera && <CameraCapture onShot={(b) => void m.addPhotos([b])} onClose={() => setCamera(false)} />}
      {crop && <ImageCropper src={crop.blob} onClose={() => setCrop(null)} onDone={(p) => { void m.replace(crop.i, p); setCrop(null); }} />}
    </div>
  );
}
