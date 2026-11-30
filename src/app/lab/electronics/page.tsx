"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/components/providers";
import { SchematicEditor } from "@/components/SchematicEditor";
import { ProjectPicker } from "@/components/ProjectPicker";
import { Btn, Card, ErrorBox, Field, Input, Nature, Page, Pill, Select } from "@/components/ui";
import { Instruments } from "@/components/electronics/Instruments";
import { toNetlist } from "@/lib/spice/netlist";
import { api, post, put, RequestError } from "@/lib/client/api";
import type { Analysis, Graph } from "@/lib/spice/netlist";

type SimResult = { ok: boolean; id?: string; issues: { level: string; message: string }[]; netlist?: string; engine?: string; errors?: string[]; traces?: { name: string; type: string; values: number[]; imag?: number[] }[]; points?: number; complex?: boolean; durationMs?: number; inputHash?: string };

/** Circuits d'exemple (pédagogiques, modifiables) — ce ne sont pas des données mesurées. */
const EXAMPLES: Record<string, Graph> = {
  divider: {
    parts: [{ id: "V1", type: "V", x: 160, y: 220, rot: 90, value: "DC 5" }, { id: "R1", type: "R", x: 300, y: 140, rot: 0, value: "1k" }, { id: "R2", type: "R", x: 400, y: 220, rot: 90, value: "2k" }, { id: "G1", type: "GND", x: 280, y: 360, rot: 0, value: "" }],
    wires: [{ a: { part: "V1", pin: 0 }, b: { part: "R1", pin: 0 } }, { a: { part: "R1", pin: 1 }, b: { part: "R2", pin: 0 } }, { a: { part: "R2", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "V1", pin: 1 }, b: { part: "G1", pin: 0 } }],
  },
  rc: {
    parts: [{ id: "V1", type: "V", x: 160, y: 220, rot: 90, value: "PULSE(0 5 0 1u 1u 5m 10m) AC 1" }, { id: "R1", type: "R", x: 300, y: 140, rot: 0, value: "1k" }, { id: "C1", type: "C", x: 400, y: 220, rot: 90, value: "1u" }, { id: "G1", type: "GND", x: 280, y: 360, rot: 0, value: "" }],
    wires: [{ a: { part: "V1", pin: 0 }, b: { part: "R1", pin: 0 } }, { a: { part: "R1", pin: 1 }, b: { part: "C1", pin: 0 } }, { a: { part: "C1", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "V1", pin: 1 }, b: { part: "G1", pin: 0 } }],
  },
  inverting: {
    parts: [{ id: "V1", type: "V", x: 120, y: 260, rot: 90, value: "SIN(0 0.5 1000)" }, { id: "R1", type: "R", x: 240, y: 180, rot: 0, value: "1k" }, { id: "R2", type: "R", x: 420, y: 100, rot: 0, value: "10k" },
      { id: "U1", type: "OA", x: 420, y: 200, rot: 0, value: "100k" }, { id: "G1", type: "GND", x: 300, y: 380, rot: 0, value: "" }, { id: "N1", type: "LBL", x: 560, y: 200, rot: 0, value: "out" }, { id: "N2", type: "LBL", x: 140, y: 140, rot: 0, value: "in" }],
    wires: [{ a: { part: "V1", pin: 0 }, b: { part: "R1", pin: 0 } }, { a: { part: "R1", pin: 1 }, b: { part: "U1", pin: 1 } }, { a: { part: "R2", pin: 0 }, b: { part: "U1", pin: 1 } }, { a: { part: "R2", pin: 1 }, b: { part: "U1", pin: 2 } },
      { a: { part: "U1", pin: 0 }, b: { part: "G1", pin: 0 } }, { a: { part: "V1", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "N1", pin: 0 }, b: { part: "U1", pin: 2 } }, { a: { part: "N2", pin: 0 }, b: { part: "V1", pin: 0 } }],
  },
  npn: {
    parts: [{ id: "V1", type: "V", x: 120, y: 260, rot: 90, value: "DC 5" }, { id: "RB", type: "R", x: 240, y: 260, rot: 0, value: "10k" }, { id: "RC", type: "R", x: 380, y: 120, rot: 90, value: "1k" },
      { id: "Q1", type: "Q", x: 340, y: 260, rot: 0, value: "", model: "BF=100" }, { id: "A1", type: "AM", x: 380, y: 40, rot: 90, value: "" }, { id: "G1", type: "GND", x: 360, y: 400, rot: 0, value: "" }, { id: "N1", type: "LBL", x: 460, y: 200, rot: 0, value: "col" }],
    wires: [{ a: { part: "V1", pin: 0 }, b: { part: "RB", pin: 0 } }, { a: { part: "RB", pin: 1 }, b: { part: "Q1", pin: 1 } }, { a: { part: "V1", pin: 0 }, b: { part: "A1", pin: 0 } }, { a: { part: "A1", pin: 1 }, b: { part: "RC", pin: 0 } },
      { a: { part: "RC", pin: 1 }, b: { part: "Q1", pin: 0 } }, { a: { part: "Q1", pin: 2 }, b: { part: "G1", pin: 0 } }, { a: { part: "V1", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "N1", pin: 0 }, b: { part: "Q1", pin: 0 } }],
  },
  zener: {
    parts: [{ id: "V1", type: "V", x: 120, y: 240, rot: 90, value: "DC 12" }, { id: "R1", type: "R", x: 260, y: 160, rot: 0, value: "470" }, { id: "Z1", type: "Z", x: 380, y: 240, rot: 270, value: "5.1" },
      { id: "RL", type: "R", x: 500, y: 240, rot: 90, value: "1k" }, { id: "G1", type: "GND", x: 320, y: 380, rot: 0, value: "" }, { id: "N1", type: "LBL", x: 460, y: 120, rot: 0, value: "vout" }],
    wires: [{ a: { part: "V1", pin: 0 }, b: { part: "R1", pin: 0 } }, { a: { part: "R1", pin: 1 }, b: { part: "Z1", pin: 1 } }, { a: { part: "Z1", pin: 0 }, b: { part: "G1", pin: 0 } }, { a: { part: "RL", pin: 0 }, b: { part: "Z1", pin: 1 } },
      { a: { part: "RL", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "V1", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "N1", pin: 0 }, b: { part: "Z1", pin: 1 } }],
  },
};

export default function Electronics() {
  const t = useT();
  const [pid, setPid] = useState("");
  const [graph, setGraph] = useState<Graph>({ parts: [], wires: [] });
  const [schema, setSchema] = useState<{ id: string; version: number; title: string } | null>(null);
  const [title, setTitle] = useState("");
  const [an, setAn] = useState<Analysis>({ kind: "op" });
  const [res, setRes] = useState<SimResult | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async (id: string) => {
    const s = await api<{ id: string; version: number; title: string; graph: Graph; project_id: string | null }>(`/api/schematics/${id}`);
    setSchema({ id: s.id, version: s.version, title: s.title }); setTitle(s.title); setGraph(s.graph); if (s.project_id) setPid(s.project_id);
  }, []);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search), id = sp.get("schema"), ex = sp.get("exemple");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronisation avec l'adresse (schéma enregistré ou exemple ouvert depuis un TP)
    if (id) void load(id).catch(setErr); else if (ex && EXAMPLES[ex]) setGraph(structuredClone(EXAMPLES[ex]));
  }, [load]);

  async function save() {
    setErr(null); setMsg("");
    try {
      if (schema) { const r = await put<{ version: number }>(`/api/schematics/${schema.id}`, { graph, base_version: schema.version, title: title || schema.title }); setSchema({ ...schema, version: r.version }); }
      else { const r = await post<{ id: string; version: number }>("/api/schematics", { graph, title: title || t("sch.untitled"), project_id: pid || null, lab: "electronics" }); setSchema({ id: r.id, version: r.version, title }); window.history.replaceState(null, "", `?schema=${r.id}`); }
      setMsg(t("c.saved"));
    } catch (e) { setErr(e); }
  }
  async function simulate() {
    setBusy(true); setErr(null); setRes(null);
    try { setRes(await post<SimResult>("/api/simulate", { graph, analysis: an, project_id: pid || null, schematic_id: schema?.id ?? null, title: title || undefined })); }
    catch (e) { if (e instanceof RequestError && e.status === 422 && e.details === undefined) setErr(e); else setErr(e); try { const d = (e as RequestError); if (d.status === 422) setRes(null); } catch { /* ignore */ } }
    finally { setBusy(false); }
  }
  // La route renvoie 422 avec le détail ERC : on le récupère pour l'afficher.
  async function simulateRaw() {
    setBusy(true); setErr(null); setRes(null);
    const r = await fetch("/api/simulate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ graph, analysis: an, project_id: pid || null, schematic_id: schema?.id ?? null, title: title || undefined }) });
    const d = await r.json();
    if (r.status === 200 || r.status === 422) setRes(d as SimResult); else setErr(new RequestError(r.status, d.error, d.key, d.details));
    setBusy(false);
  }
  void simulate;

  return (
    <Page title={t("nav.electronics")} subtitle={t("lab.electronics.desc")} actions={<div className="flex flex-wrap items-center gap-2"><Link href="/lab/electronics/pcb" className="text-sm underline" data-testid="to-pcb">{t("nav.pcb")} →</Link><ProjectPicker value={pid} onChange={setPid} /></div>}>
      <Card title={t("sch.schematic")} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label={t("sch.examples")} defaultValue="" onChange={(e) => { const g = EXAMPLES[e.target.value]; if (g) { setGraph(structuredClone(g)); setRes(null); } e.target.value = ""; }} className="!w-auto">
            <option value="">{t("sch.examples")}…</option><option value="divider">{t("sch.ex.divider")}</option><option value="rc">{t("sch.ex.rc")}</option>
            <option value="inverting">{t("el.ex.inverting")}</option><option value="npn">{t("el.ex.npn")}</option><option value="zener">{t("el.ex.zener")}</option>
          </Select>
          <Link href="/studio" className="text-xs text-[var(--cyan)] underline">{t("nav.studio")}</Link>
        </div>}>
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <Field label={t("c.title")}><Input name="schema-title" value={title} onChange={(e) => setTitle(e.target.value)} className="!w-64" /></Field>
          <Btn onClick={save} data-testid="save-schematic">{t("c.save")}{schema ? ` (v${schema.version} → v${schema.version + 1})` : ""}</Btn>
          <Btn kind="ghost" data-testid="export-netlist" onClick={() => { const n = toNetlist(graph, an, title || "XAM-XAM LAB"); if (!n.netlist) { setErr(new Error(t("el.netlistErc"))); return; } const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([n.netlist], { type: "text/plain" })); a.download = `${title || "circuit"}.cir`; a.click(); }}>{t("el.exportNetlist")}</Btn>
          {msg && <Pill tone="ok">{msg}</Pill>}
        </div>
        <SchematicEditor graph={graph} onChange={(g) => { setGraph(g); }} />
      </Card>
      <Card title={t("sch.simulation")}>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("studio.analysis")}>
            <Select name="analysis" value={an.kind} onChange={(e) => {
              const k = e.target.value;
              setAn(k === "op" ? { kind: "op" } : k === "tran" ? { kind: "tran", step: "10u", stop: "5m" } : k === "dc" ? { kind: "dc", source: graph.parts.find((p) => p.type === "V")?.id ?? "V1", start: "0", stop: "5", step: "0.1" } : { kind: "ac", points: 20, fstart: "10", fstop: "100k" });
            }}>
              <option value="op">{t("sim.op")}</option><option value="tran">{t("sim.tran")}</option><option value="dc">{t("sim.dc")}</option><option value="ac">{t("sim.ac")}</option>
            </Select>
          </Field>
          {an.kind === "tran" && <><Field label={t("sim.step")}><Input value={an.step} onChange={(e) => setAn({ ...an, step: e.target.value })} className="!w-24" /></Field><Field label={t("sim.stop")}><Input value={an.stop} onChange={(e) => setAn({ ...an, stop: e.target.value })} className="!w-24" /></Field></>}
          {an.kind === "dc" && <><Field label={t("sim.source")}><Select value={an.source} onChange={(e) => setAn({ ...an, source: e.target.value })}>{graph.parts.filter((p) => p.type === "V").map((p) => <option key={p.id}>{p.id}</option>)}</Select></Field>{(["start", "stop", "step"] as const).map((k) => <Field key={k} label={t(`sim.${k}`)}><Input value={an[k]} onChange={(e) => setAn({ ...an, [k]: e.target.value })} className="!w-20" /></Field>)}</>}
          {an.kind === "ac" && <><Field label={t("sim.points")}><Input value={String(an.points)} onChange={(e) => setAn({ ...an, points: Number(e.target.value) || 1 })} className="!w-20" /></Field><Field label={t("sim.fstart")}><Input value={an.fstart} onChange={(e) => setAn({ ...an, fstart: e.target.value })} className="!w-24" /></Field><Field label={t("sim.fstop")}><Input value={an.fstop} onChange={(e) => setAn({ ...an, fstop: e.target.value })} className="!w-24" /></Field></>}
          <Btn onClick={simulateRaw} disabled={busy || !graph.parts.length} data-testid="simulate">{busy ? t("c.loading") : t("sim.run")}</Btn>
        </div>
        {an.kind === "ac" && <p className="mt-2 text-xs text-[var(--fg-3)]">{t("sim.acHint")}</p>}
        <div className="mt-3"><ErrorBox error={err} /></div>
        {res && (
          <div className="mt-3 space-y-3" data-testid="sim-result">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Nature kind="simulation" />{res.engine && <span className="text-[var(--fg-2)]">{res.engine}</span>}
              {res.ok ? <Pill tone="ok">{t("sim.done")}</Pill> : <Pill tone="danger">{t("sim.failed")}</Pill>}
              {res.durationMs != null && <span className="text-[var(--fg-3)]">{res.durationMs} ms · {res.points} pts · SHA-256 {res.inputHash?.slice(0, 10)}…</span>}
              {res.id && <Link className="text-[var(--cyan)] underline" href={`/studio?sim=${res.id}`}>{t("sim.openStudio")}</Link>}
            </div>
            {res.issues.length > 0 && <ul className="text-xs">{res.issues.map((i, k) => <li key={k} className={i.level === "error" ? "text-[var(--danger)]" : "text-[var(--warn)]"}>{i.message}</li>)}</ul>}
            {!!res.errors?.length && <pre className="max-h-40 overflow-auto rounded bg-[var(--bg-2)] p-2 text-xs text-[var(--danger)]">{res.errors.join("\n")}</pre>}
            {res.ok && res.traces && <Instruments key={`${an.kind}-${res.inputHash}`} kind={an.kind} traces={res.traces} complex={!!res.complex} />}
            {res.netlist && <details className="text-xs"><summary className="cursor-pointer text-[var(--fg-2)]">{t("sim.netlist")}</summary><pre className="mt-1 overflow-auto rounded bg-[var(--bg-2)] p-2">{res.netlist}</pre></details>}
          </div>
        )}
      </Card>
    </Page>
  );
}
