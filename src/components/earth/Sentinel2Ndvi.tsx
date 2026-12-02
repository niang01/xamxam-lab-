"use client";
/**
 * NDVI Sentinel-2 : scènes disponibles pour le point (taux de nuages déclaré par l'ESA), calcul sur une fenêtre autour du
 * point, carte colorée, statistiques (valeurs calculées sur des réflectances mesurées), pixels nuageux exclus, source.
 */
import { useState } from "react";
import { useT } from "../providers";
import { Btn, ErrorBox, Field, Input, Nature, Pill } from "../ui";
import { api, post } from "@/lib/client/api";

type Scene = { id: string; datetime: string; cloud_cover: number | null; platform: string | null };
type Stats = { mean: number | null; min: number | null; max: number | null; p10: number | null; median: number | null; p90: number | null; valid: number; total: number; excluded_clouds: number; area_m2: number };
type Out = { scene: Scene; half_m: number; stats: Stats; png_base64: string; attribution: string; source: string };
const f3 = (v: number | null) => (v == null ? "—" : v.toFixed(3));
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function Sentinel2Ndvi({ lat, lon }: { lat: string; lon: string }) {
  const t = useT();
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 60 * 86400000)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [cloud, setCloud] = useState("20"); const [half, setHalf] = useState("250");
  const [scenes, setScenes] = useState<Scene[] | null>(null); const [out, setOut] = useState<Out | null>(null);
  const [busy, setBusy] = useState(""); const [err, setErr] = useState<unknown>(null);
  const ok = lat !== "" && lon !== "" && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon));
  const search = async () => {
    setBusy("s"); setErr(null); setOut(null);
    try { setScenes((await api<{ items: Scene[] }>(`/api/earth/sentinel2?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&du=${from}&au=${to}&nuages=${encodeURIComponent(cloud)}`)).items); }
    catch (e) { setErr(e); } finally { setBusy(""); }
  };
  const run = async (id: string) => {
    setBusy(id); setErr(null);
    try { setOut(await post<Out>("/api/earth/sentinel2/ndvi", { scene: id, lat: Number(lat), lon: Number(lon), half: Number(half) })); }
    catch (e) { setErr(e); } finally { setBusy(""); }
  };
  const stats: (keyof Stats)[] = ["mean", "median", "p10", "p90", "min", "max"];
  return (
    <div className="space-y-3 text-sm" data-testid="s2-ndvi">
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t("earth.start")}><Input type="date" name="s2-from" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t("earth.end")}><Input type="date" name="s2-to" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label={t("s2.cloud")}><Input name="s2-cloud" inputMode="numeric" value={cloud} onChange={(e) => setCloud(e.target.value)} className="!w-20" /></Field>
        <Field label={t("s2.half")}><Input name="s2-half" inputMode="numeric" value={half} onChange={(e) => setHalf(e.target.value)} className="!w-24" /></Field>
        <Btn disabled={!ok || !!busy} onClick={search} data-testid="s2-search">{busy === "s" ? t("c.loading") : t("s2.search")}</Btn>
      </div>
      {!ok && <p className="text-xs text-[var(--fg-3)]">{t("s2.needPoint")}</p>}
      {scenes && !scenes.length && <p className="text-[var(--warn)]">{t("s2.none")}</p>}
      {scenes && scenes.length > 0 && (
        <ul className="max-h-48 space-y-1 overflow-auto" data-testid="s2-scenes">{scenes.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">{s.datetime.slice(0, 16).replace("T", " ")} UTC</span>
            <Pill tone={(s.cloud_cover ?? 100) < 10 ? "ok" : "warn"}>{t("s2.clouds", { n: s.cloud_cover == null ? "?" : s.cloud_cover.toFixed(1) })}</Pill>
            <span className="text-xs text-[var(--fg-3)]">{s.platform}</span>
            <Btn kind="ghost" disabled={!!busy} onClick={() => run(s.id)} data-s2-scene={s.id}>{busy === s.id ? t("c.loading") : t("s2.compute")}</Btn>
          </li>))}</ul>)}
      {out && (
        <div className="grid gap-3 md:grid-cols-[auto_1fr]" data-testid="s2-result">
          {/* eslint-disable-next-line @next/next/no-img-element -- image calculée par le serveur */}
          <img src={`data:image/png;base64,${out.png_base64}`} alt="NDVI" className="h-56 w-56 rounded border border-[var(--line)] bg-white [image-rendering:pixelated]" />
          <div className="space-y-1">
            <p className="flex flex-wrap items-center gap-2"><Nature kind="calculation" /><strong>{t("s2.ndviOf", { d: out.scene.datetime.slice(0, 10) })}</strong></p>
            <table className="text-xs"><tbody>
              {stats.map((k) => <tr key={k}><td className="pr-4 text-[var(--fg-3)]">{t(`s2.st.${k}` as "s2.st.mean")}</td><td className="font-mono" data-s2-stat={k}>{f3(out.stats[k])}</td></tr>)}
              <tr><td className="pr-4 text-[var(--fg-3)]">{t("s2.st.pixels")}</td><td className="font-mono">{out.stats.valid} / {out.stats.total} ({(out.stats.area_m2 / 10000).toFixed(2)} ha)</td></tr>
              <tr><td className="pr-4 text-[var(--fg-3)]">{t("s2.st.clouds")}</td><td className="font-mono">{out.stats.excluded_clouds}</td></tr>
            </tbody></table>
            <p className="text-[11px] text-[var(--fg-3)]">{t("s2.method")}</p>
            <p className="text-[11px]">{out.attribution} · <a className="underline" href={out.source} target="_blank" rel="noreferrer noopener">{t("s2.sourceLink")}</a></p>
          </div>
        </div>)}
      <ErrorBox error={err} />
    </div>
  );
}
