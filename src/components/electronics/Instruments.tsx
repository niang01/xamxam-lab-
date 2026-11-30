"use client";
/**
 * Instruments virtuels sur les résultats RÉELS de ngspice : multimètre (point de fonctionnement), oscilloscope
 * (analyse transitoire : voies, mesures automatiques, deux curseurs), analyseur de réseau (Bode : gain en dB et phase),
 * traceur de caractéristique (balayage DC). Export CSV des traces calculées.
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/providers";
import { Btn, LineChart, Select } from "@/components/ui";
import { si, signalStats, valueAt } from "@/lib/spice/instruments";

type Trace = { name: string; type: string; values: number[]; imag?: number[] };
const unitOf = (tr: Trace) => (tr.type === "current" || /^i\(/i.test(tr.name) ? "A" : "V");

function csv(traces: Trace[], complex: boolean) {
  const cols = traces.flatMap((t) => (complex && t.imag ? [`${t.name} (re)`, `${t.name} (im)`] : [t.name]));
  const n = Math.max(...traces.map((t) => t.values.length));
  const rows = Array.from({ length: n }, (_, i) => traces.flatMap((t) => (complex && t.imag ? [t.values[i], t.imag[i]] : [t.values[i]])).join(";"));
  return [cols.join(";"), ...rows].join("\n");
}

export function Instruments({ kind, traces, complex }: { kind: "op" | "tran" | "dc" | "ac"; traces: Trace[]; complex: boolean }) {
  const t = useT();
  const x = traces[0];
  const ys = kind === "op" ? traces : traces.slice(1);
  // Voies affichées d'abord : nœuds nommés par une étiquette (in, out…), puis nœuds automatiques.
  const [chans, setChans] = useState<string[]>(() => ys.filter((tr) => unitOf(tr) === "V").sort((a, b) => Number(/^v\(n\d+\)$/i.test(a.name)) - Number(/^v\(n\d+\)$/i.test(b.name))).slice(0, 2).map((tr) => tr.name));
  const [c1, setC1] = useState(0.25), [c2, setC2] = useState(0.75);
  const [bode, setBode] = useState<"db" | "phase">("db");
  const shown = ys.filter((tr) => chans.includes(tr.name));
  const x0 = x?.values[0] ?? 0, x1 = x?.values[x.values.length - 1] ?? 1;
  const tc1 = x0 + c1 * (x1 - x0), tc2 = x0 + c2 * (x1 - x0);
  const stats = useMemo(() => (kind === "tran" && x ? shown.map((tr) => ({ tr, s: signalStats(x.values, tr.values) })) : []), [kind, x, shown]);
  const dl = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv(traces, complex)], { type: "text/csv" })); a.download = `resultats-${kind}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

  if (kind === "op") return (
    <div data-testid="multimeter" className="space-y-2">
      <h4 className="text-sm font-semibold">{t("el.dmm")}</h4>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{traces.map((tr) => (
        <div key={tr.name} className="rounded-lg border border-[var(--line)] bg-[#0b1d16] p-2 font-mono" data-dmm={tr.name}>
          <p className="text-[11px] text-[#8bd3a8]">{unitOf(tr) === "A" ? t("el.dmm.current") : t("el.dmm.voltage")} · {tr.name}</p>
          <p className="text-xl text-[#b6ffcf]">{si(tr.values[0], unitOf(tr))}</p>
        </div>))}</div>
      <table className="text-sm" data-testid="op-table"><tbody>{traces.map((tr) => <tr key={tr.name} className="border-b border-[var(--line)]"><td className="pr-6 font-mono">{tr.name}</td><td className="font-mono">{tr.values[0].toPrecision(6)} {unitOf(tr)}</td></tr>)}</tbody></table>
      <Btn kind="ghost" onClick={dl}>{t("el.csv")}</Btn>
    </div>);
  if (!x) return null;
  const mag = (tr: Trace) => tr.values.map((re, i) => Math.hypot(re, tr.imag?.[i] ?? 0));
  const db = (tr: Trace) => mag(tr).map((m) => 20 * Math.log10(Math.max(m, 1e-30)));
  const phase = (tr: Trace) => tr.values.map((re, i) => (Math.atan2(tr.imag?.[i] ?? 0, re) * 180) / Math.PI);
  return (
    <div className="space-y-2" data-testid={kind === "tran" ? "oscilloscope" : kind === "ac" ? "bode" : "dc-sweep"}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <strong className="text-sm">{kind === "tran" ? t("el.scope") : kind === "ac" ? t("el.bode") : t("el.sweep")}</strong>
        {ys.map((tr) => <label key={tr.name} className="inline-flex items-center gap-1"><input type="checkbox" data-channel={tr.name} checked={chans.includes(tr.name)} onChange={(e) => setChans(e.target.checked ? [...chans, tr.name] : chans.filter((c) => c !== tr.name))} />{tr.name}</label>)}
        {kind === "ac" && <Select aria-label={t("el.bode")} value={bode} onChange={(e) => setBode(e.target.value as "db" | "phase")} className="!w-auto"><option value="db">{t("el.bode.db")}</option><option value="phase">{t("el.bode.phase")}</option></Select>}
        <Btn kind="ghost" onClick={dl}>{t("el.csv")}</Btn>
      </div>
      {kind === "tran"
        ? <div className="rounded-lg bg-[#06110c] p-1"><LineChart xLabel="t (s)" yLabel="V, A" series={shown.map((tr) => ({ name: tr.name, x: x.values, y: tr.values }))} /></div>
        : <LineChart logX={kind === "ac"} xLabel={kind === "ac" ? "f (Hz)" : x.name} yLabel={kind === "ac" ? (bode === "db" ? t("el.bode.db") : t("el.bode.phase")) : "V, A"}
            series={shown.map((tr) => ({ name: tr.name, x: x.values, y: kind === "ac" ? (complex ? (bode === "db" ? db(tr) : phase(tr)) : tr.values) : tr.values }))} />}
      {kind === "tran" && (<>
        <div className="grid gap-2 sm:grid-cols-2 text-xs">
          <label>{t("el.cursor")} 1 : {si(tc1, "s")}<input type="range" min={0} max={1} step={0.001} value={c1} onChange={(e) => setC1(Number(e.target.value))} className="w-full" name="cursor1" /></label>
          <label>{t("el.cursor")} 2 : {si(tc2, "s")}<input type="range" min={0} max={1} step={0.001} value={c2} onChange={(e) => setC2(Number(e.target.value))} className="w-full" name="cursor2" /></label>
        </div>
        <p className="text-xs" data-testid="cursor-delta">Δt = {si(Math.abs(tc2 - tc1), "s")} · 1/Δt = {si(tc2 !== tc1 ? 1 / Math.abs(tc2 - tc1) : null, "Hz")}</p>
        <table className="w-full text-xs" data-testid="scope-measures"><thead><tr className="text-left text-[var(--fg-3)]"><th>{t("el.channel")}</th><th>min</th><th>max</th><th>{t("el.pp")}</th><th>{t("el.mean")}</th><th>{t("el.rms")}</th><th>{t("el.freq")}</th><th>C1</th><th>C2</th></tr></thead>
          <tbody>{stats.map(({ tr, s }) => <tr key={tr.name} className="border-t border-[var(--line)] font-mono" data-measure={tr.name}><td>{tr.name}</td><td>{si(s?.min ?? null, unitOf(tr))}</td><td>{si(s?.max ?? null, unitOf(tr))}</td><td>{si(s?.pp ?? null, unitOf(tr))}</td><td>{si(s?.mean ?? null, unitOf(tr))}</td><td>{si(s?.rms ?? null, unitOf(tr))}</td><td>{si(s?.frequency ?? null, "Hz")}</td>
            <td>{si(valueAt(x.values, tr.values, tc1), unitOf(tr))}</td><td>{si(valueAt(x.values, tr.values, tc2), unitOf(tr))}</td></tr>)}</tbody></table>
        <p className="text-[11px] text-[var(--fg-3)]">{t("el.scopeNote")}</p>
      </>)}
    </div>
  );
}
