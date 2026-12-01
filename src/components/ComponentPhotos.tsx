"use client";
/**
 * Photos d'une référence de la bibliothèque proposées par les membres : fichier (téléphone, ordinateur) ou prise de vue
 * directe ; origine déclarée (photo personnelle, ou licence libre avec lien d'origine) ; publication après contrôle
 * d'un administrateur, avec auteur et licence affichés.
 */
import { useEffect, useState } from "react";
import { useApp } from "./providers";
import { Btn, ErrorBox, Field, Input, Pill, Select } from "./ui";
import { useData } from "@/lib/client/hooks";
import { del, RequestError } from "@/lib/client/api";
import { preparePhoto, type Prepared } from "@/lib/client/image";
import { CameraCapture } from "./shop/CameraCapture";

type Item = { id: string; origin: "own_photo" | "free_licence"; licence: string; author: string; source_url: string | null; caption: string | null; status: "pending" | "approved" | "rejected"; review_note: string | null; mine: boolean };
const LICENCES = ["CC-BY-4.0", "CC-BY-SA-4.0", "CC0-1.0", "domaine-public"];

export function ComponentPhotos({ id }: { id: string }) {
  const { t, me } = useApp();
  const { data, reload } = useData<{ items: Item[] }>(`/api/components/${id}/photos`);
  const [shot, setShot] = useState<Prepared | null>(null);
  const [cam, setCam] = useState(false);
  const [origin, setOrigin] = useState<"own_photo" | "free_licence">("own_photo");
  const [licence, setLicence] = useState("CC-BY-4.0");
  const [author, setAuthor] = useState(me?.display_name ?? "");
  const [src, setSrc] = useState(""); const [caption, setCaption] = useState("");
  const [exact, setExact] = useState(false); const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null); const [msg, setMsg] = useState("");
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  const take = async (b: Blob) => { setErr(null); try { setShot(await preparePhoto(b)); } catch (e) { setErr(e); } };
  const send = async () => {
    if (!shot) return;
    setBusy(true); setErr(null); setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", new File([shot.blob], "photo.webp", { type: shot.blob.type }));
      Object.entries({ origin, licence, author, source_url: origin === "free_licence" ? src : "", caption, exact: exact ? "1" : "0", rights: rights ? "1" : "0", w: String(shot.w), h: String(shot.h) }).forEach(([k, v]) => fd.append(k, v));
      const r = await fetch(`/api/components/${id}/photos`, { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new RequestError(r.status, j.error ?? `HTTP ${r.status}`, j.key);
      setShot(null); setExact(false); setRights(false); setCaption(""); setSrc(""); setMsg(t("cph.sent")); reload();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const items = data?.items ?? [];
  const approved = items.filter((x) => x.status === "approved"), mine = items.filter((x) => x.status !== "approved");
  return (
    <div className="space-y-2 rounded-lg border border-[var(--line)] p-3 text-sm" data-testid="component-photos">
      <h4 className="font-semibold">{t("cph.title")}</h4>
      {approved.length > 0 && <div className="flex flex-wrap gap-3">{approved.map((p) => (
        <figure key={p.id} className="w-40 text-[11px] text-[var(--fg-3)]" data-photo-status="approved">
          {/* eslint-disable-next-line @next/next/no-img-element -- photo servie par l'API */}
          <img src={`/api/component-photos/${p.id}`} alt={p.caption ?? ""} className="h-28 w-40 rounded border border-[var(--line)] bg-white object-contain" loading="lazy" />
          <figcaption>{p.caption ? `${p.caption} — ` : ""}{p.author} · {p.licence}{p.source_url && <> · <a className="underline" href={p.source_url} target="_blank" rel="noreferrer noopener">{t("cph.source")}</a></>}</figcaption>
        </figure>))}</div>}
      {mine.length > 0 && <ul className="space-y-1">{mine.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-2" data-photo-status={p.status}>
          {/* eslint-disable-next-line @next/next/no-img-element -- photo servie par l'API */}
          <img src={`/api/component-photos/${p.id}`} alt="" className="h-10 w-14 rounded border border-[var(--line)] bg-white object-contain" />
          <Pill tone={p.status === "pending" ? "warn" : "danger"}>{t(`cph.st.${p.status}` as "cph.st.pending")}</Pill>
          {p.review_note && <span className="text-xs text-[var(--fg-3)]">{p.review_note}</span>}
          {(p.mine || me?.is_admin) && <Btn kind="ghost" onClick={async () => { try { await del(`/api/component-photos/${p.id}`); reload(); } catch (e) { setErr(e); } }}>{t("c.delete")}</Btn>}
        </li>))}</ul>}
      {!approved.length && <p className="text-xs text-[var(--fg-3)]">{t("cph.none")}</p>}

      <div className="flex flex-wrap gap-2">
        <label className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs">🖼 {t("cph.file")}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/*" className="sr-only" name="cph-file" data-testid="cph-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void take(f); }} /></label>
        <Btn kind="ghost" onClick={() => setCam(true)} data-testid="cph-camera">📷 {t("cph.camera")}</Btn>
        <label className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs sm:hidden">{t("cph.phoneCamera")}
          <input type="file" accept="image/*" capture="environment" className="sr-only" name="cph-capture" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void take(f); }} /></label>
      </div>
      {cam && <CameraCapture onShot={(b) => { void take(b); setCam(false); }} onClose={() => setCam(false)} />}

      {shot && (
        <div className="space-y-2 rounded-lg bg-[var(--bg-2)] p-2" data-testid="cph-form">
          {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local */}
          <img src={shot.url} alt="" className="h-40 rounded bg-white object-contain" />
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label={t("cph.origin")}><Select name="cph-origin" value={origin} onChange={(e) => setOrigin(e.target.value as "own_photo")}>
              <option value="own_photo">{t("cph.origin.own")}</option><option value="free_licence">{t("cph.origin.free")}</option></Select></Field>
            <Field label={t("cph.licence")}><Select name="cph-licence" value={licence} onChange={(e) => setLicence(e.target.value)}>{LICENCES.map((l) => <option key={l} value={l}>{l}</option>)}</Select></Field>
            <Field label={t("cph.author")}><Input name="cph-author" value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
            {origin === "free_licence" && <Field label={t("cph.sourceUrl")}><Input name="cph-source" type="url" placeholder="https://" value={src} onChange={(e) => setSrc(e.target.value)} /></Field>}
            <Field label={t("cph.caption")}><Input name="cph-caption" value={caption} onChange={(e) => setCaption(e.target.value)} /></Field>
          </div>
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" name="cph-exact" checked={exact} onChange={(e) => setExact(e.target.checked)} />{t("cph.exact")}</label>
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" name="cph-rights" checked={rights} onChange={(e) => setRights(e.target.checked)} />{t(origin === "own_photo" ? "cph.rights.own" : "cph.rights.free")}</label>
          <div className="flex gap-2"><Btn disabled={busy || !exact || !rights} onClick={send} data-testid="cph-send">{t("cph.send")}</Btn><Btn kind="ghost" onClick={() => setShot(null)}>{t("c.cancel")}</Btn></div>
        </div>
      )}
      {msg && <p role="status" className="text-xs text-[var(--ok)]">{msg}</p>}
      <ErrorBox error={err} />
      <p className="text-[11px] text-[var(--fg-3)]">{t("cph.help")}</p>
    </div>
  );
}
