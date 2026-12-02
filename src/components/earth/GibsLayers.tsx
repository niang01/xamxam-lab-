"use client";
/** Imagerie NASA GIBS autour du point : couche, date, emprise ; image vide signalée (aucune donnée), source et crédit. */
import { useEffect, useState } from "react";
import { useT } from "../providers";
import { Btn, ErrorBox, Field, Input, Nature, Select } from "../ui";
import { GIBS_CREDIT, GIBS_LAYERS } from "@/lib/earth/gibs";
import { RequestError } from "@/lib/client/api";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function GibsLayers({ lat, lon }: { lat: string; lon: string }) {
  const t = useT();
  const [layer, setLayer] = useState(GIBS_LAYERS[0].id);
  const [date, setDate] = useState(() => iso(new Date(Date.now() - 2 * 86400000)));
  const [km, setKm] = useState("200");
  const [img, setImg] = useState<{ url: string; empty: string; source: string } | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url); }, [img]);
  const ok = lat !== "" && lon !== "" && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon));
  const L = GIBS_LAYERS.find((x) => x.id === layer)!;
  const load = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/earth/gibs?couche=${encodeURIComponent(layer)}&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&km=${encodeURIComponent(km)}&date=${date}`);
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new RequestError(r.status, j.error ?? `HTTP ${r.status}`, j.key); }
      setImg({ url: URL.createObjectURL(await r.blob()), empty: r.headers.get("x-gibs-empty") ?? "inconnu", source: r.headers.get("x-gibs-source") ?? "" });
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3 text-sm" data-testid="gibs">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full min-w-0 sm:w-auto sm:max-w-md"><Field label={t("gibs.layer")}><Select name="gibs-layer" value={layer} onChange={(e) => setLayer(e.target.value)} className="!w-full">{GIBS_LAYERS.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</Select></Field></div>
        <Field label={t("gibs.date")}><Input type="date" name="gibs-date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={t("gibs.km")}><Input name="gibs-km" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} className="!w-24" /></Field>
        <Btn disabled={!ok || busy} onClick={load} data-testid="gibs-load">{busy ? t("c.loading") : t("gibs.show")}</Btn>
      </div>
      {!ok && <p className="text-xs text-[var(--fg-3)]">{t("s2.needPoint")}</p>}
      {img && (
        <figure className="space-y-1" data-testid="gibs-result" data-empty={img.empty}>
          {/* eslint-disable-next-line @next/next/no-img-element -- image relayée par le serveur */}
          <img src={img.url} alt={L.title} className="w-full max-w-3xl rounded border border-[var(--line)] bg-[repeating-conic-gradient(#e5e7eb_0_25%,#fff_0_50%)] [background-size:16px_16px]" />
          <figcaption className="flex flex-wrap items-center gap-2 text-xs"><Nature kind={L.nature} /><span>{L.title} · {date} · {t("gibs.cadence", { c: L.cadence })}</span>
            {img.empty === "1" && <span className="text-[var(--warn)]" data-testid="gibs-empty">{t("gibs.empty")}</span>}</figcaption>
          <p className="text-[11px] text-[var(--fg-3)]">{GIBS_CREDIT} <a className="underline" href={img.source} target="_blank" rel="noreferrer noopener">{t("gibs.request")}</a></p>
        </figure>)}
      <ErrorBox error={err} />
    </div>
  );
}
