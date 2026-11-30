"use client";
/**
 * Programmation et simulation Arduino Uno dans le navigateur : éditeur de code (CodeMirror), compilation RÉELLE sur le
 * serveur (avr-gcc + cœur Arduino), puis exécution du binaire obtenu par l'émulateur libre avr8js (ATmega328P à 16 MHz).
 * Les capteurs sont représentés par des tensions (A0–A5) et des niveaux logiques ; c'est la simulation du
 * microcontrôleur et de son programme, pas celle des capteurs ni de la puissance commandée.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { EditorView, basicSetup } from "codemirror";
import { cpp } from "@codemirror/lang-cpp";
import { useT } from "@/components/providers";
import { Btn, Card, ErrorBox, Field, Input, Pill, Select } from "@/components/ui";
import { useData } from "@/lib/client/hooks";
import { api, post, put } from "@/lib/client/api";
import { Workbench, benchForSketch, type PartState } from "@/components/iot/Workbench";
import { SIMULATED_BOARDS, benchInputs, benchSchema, resolveBench, type Bench } from "@/lib/iot/workbench";
import { SKETCHES, type Sketch } from "@/lib/iot/sketches";
import { AvrSim, type Device, type DeviceState } from "@/lib/iot/avr-sim";
import { simBoard } from "@/lib/iot/sim-boards";
import { lineIndex, sregFlags } from "@/lib/iot/debug";
import { flash, webSerialTransport } from "@/lib/iot/stk500";

type Compiled = { ok: boolean; hex: string | null; flashBytes: number | null; log: string; board?: string; lines?: [number, number][] };
const PIN_NAME = (p: number) => (p >= 14 ? `A${p - 14}` : `D${p}`);
const OUT_PINS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

export function ArduinoSim() {
  const t = useT();
  const { data: status } = useData<{ board: string; available: boolean; reason: string | null }>("/api/iot/compile");
  const [sketch, setSketch] = useState<Sketch>(SKETCHES[0]);
  const [compiled, setCompiled] = useState<Compiled | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [running, setRunning] = useState(false);
  const [pins, setPins] = useState<Record<number, boolean>>({});
  const [serial, setSerial] = useState("");
  const [simMs, setSimMs] = useState(0);
  const [analog, setAnalog] = useState<number[]>([2.5, 2.5, 2.5, 2.5, 2.5, 2.5]);
  const [digital, setDigital] = useState<Record<number, boolean>>({});
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const sim = useRef<AvrSim | null>(null);
  const devices = useRef<Device[]>([]);
  const [devStates, setDevStates] = useState<Record<string, DeviceState>>({});
  const [serialIn, setSerialIn] = useState("");
  // Débogueur : pause, ligne suivante, points d'arrêt, registres.
  const [paused, setPaused] = useState(false);
  const [bpText, setBpText] = useState("");
  const [dbg, setDbg] = useState<{ line: number | null; regs: ReturnType<AvrSim["registers"]> } | null>(null);
  const pausedRef = useRef(false);
  const [upBaud, setUpBaud] = useState("115200");
  const [upMsg, setUpMsg] = useState<{ tone: "ok" | "warn" | "danger" | "info"; text: string } | null>(null);
  const inputs = useRef({ analog, digital });
  // Atelier de câblage : montage, entrées imposées par les composants, enregistrement.
  const [bench, setBench] = useState<Bench>(() => benchForSketch(SKETCHES[0]));
  const [partState, setPartState] = useState<PartState>({});
  const resolved = useMemo(() => resolveBench(bench), [bench]);
  // Entrées imposées par les composants du montage (carte simulée seulement) ; les curseurs A0–A5 et cases D2–D5 les commandent aussi.
  const benchVals = useMemo(() => (SIMULATED_BOARDS.includes(bench.board) ? benchInputs(bench, resolved, partState) : { analog: {}, digital: {} }), [bench, resolved, partState]);
  const benchIn = useRef(benchVals);
  useEffect(() => { benchIn.current = benchVals; }, [benchVals]);
  const partRef = useRef(partState);
  useEffect(() => { partRef.current = partState; }, [partState]);
  const simKey = SIMULATED_BOARDS.includes(bench.board) ? bench.board : null;
  const dbgIdx = useMemo(() => (compiled?.lines?.length ? lineIndex(compiled.lines) : null), [compiled]);
  const bpLines = useMemo(() => bpText.split(/[\s,;]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0), [bpText]);
  const bpRef = useRef<Set<number>>(new Set());
  useEffect(() => { bpRef.current = dbgIdx ? dbgIdx.addrsOf(bpLines) : new Set(); }, [dbgIdx, bpLines]);
  const setAnalogCh = (ch: number, v: number) => {
    const a = SIMULATED_BOARDS.includes(bench.board) ? resolved.analog.find((x) => x.ch === ch) : undefined;
    const part = a && bench.parts.find((p) => p.id === a.part);
    if (part) setPartState((x) => ({ ...x, [part.id]: part.kind === "pot" ? v / 5 : Math.round(v * 1000) / 10 }));
    else setAnalog((x) => x.map((w, i) => (i === ch ? v : w)));
  };
  const setDigitalPin = (pin: number, high: boolean) => {
    const d = SIMULATED_BOARDS.includes(bench.board) ? resolved.digital.find((x) => x.pin === pin) : undefined;
    if (d) { const pressed = d.pressed === high; setPartState((x) => ({ ...x, [d.part]: pressed, [`${d.part}:hold`]: pressed })); }
    else setDigital((x) => ({ ...x, [pin]: high }));
  };
  const [benchId, setBenchId] = useState<string | null>(null); const [benchTitle, setBenchTitle] = useState(""); const [benchMsg, setBenchMsg] = useState("");
  const { data: benches, reload: reloadBenches } = useData<{ items: { id: string; title: string; version: number }[] }>("/api/iot/benches");
  useEffect(() => { inputs.current = { analog, digital }; }, [analog, digital]);

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({ doc: SKETCHES[0].source, extensions: [basicSetup, cpp(), EditorView.lineWrapping], parent: host.current });
    view.current = v;
    // Ouverture depuis un TP : /lab/iot?croquis=seuil
    const k = new URLSearchParams(window.location.search).get("croquis");
    if (k && SKETCHES.some((s) => s.key === k)) choose(k);
    return () => v.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lecture unique de l'adresse au montage
  }, []);

  function choose(key: string) {
    const s = SKETCHES.find((x) => x.key === key)!;
    stop(); setSketch(s); setCompiled(null); setSerial(""); setPins({}); setBench(benchForSketch(s)); setBenchId(null); setPartState({});
    setDigital(Object.fromEntries(s.inputs.filter((i) => i.kind === "digital").map((i) => [i.pin, i.idle ?? true])));
    view.current?.dispatch({ changes: { from: 0, to: view.current.state.doc.length, insert: s.source } });
  }

  async function compile() {
    setBusy(true); setErr(null); stop();
    try { setCompiled(await post<Compiled>("/api/iot/compile", { source: view.current?.state.doc.toString() ?? "", board: simKey ?? "arduino-uno-r3" })); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  }

  function start() {
    if (!compiled?.hex) return;
    setSerial(""); setSimMs(0); setDbg(null);
    const s = new AvrSim(compiled.hex, (c) => setSerial((x) => (x + c).slice(-8000)), compiled.board ?? "arduino-uno-r3");
    devices.current = resolved.devices; s.attach(resolved.devices);
    sim.current = s; pausedRef.current = false; setPaused(false); setRunning(true);
  }
  function stop() { sim.current = null; setRunning(false); setPaused(false); pausedRef.current = false; }
  const showDbg = () => { const s = sim.current; if (s) setDbg({ line: dbgIdx?.lineAt(s.pcByte) ?? null, regs: s.registers() }); };
  const pause = () => { pausedRef.current = true; setPaused(true); showDbg(); };
  const resume = () => { pausedRef.current = false; setPaused(false); };
  const stepLine = () => { const s = sim.current; if (!s || !dbgIdx) return; s.stepLine(dbgIdx.lineAt, dbgIdx.starts); showDbg(); setPins(Object.fromEntries(Object.keys(s.board.pinMap).map((p) => [Number(p), s.pin(Number(p))]))); };

  useEffect(() => {
    if (!running) return;
    let raf = 0, ms = 0;
    const frame = () => {
      const s = sim.current; if (!s) return;
      if (pausedRef.current) { raf = requestAnimationFrame(frame); return; }
      const { analog: a, digital: d } = inputs.current;
      const bi = benchIn.current, ps = partRef.current;
      a.forEach((v, i) => s.setAnalog(i, bi.analog[i] ?? v));
      for (const [p, v] of Object.entries({ ...d, ...bi.digital })) s.setInput(Number(p), v);
      for (const dv of devices.current) {
        if (dv.kind === "hcsr04" && ps[`${dv.id}:distance`] != null) s.setDeviceInput(dv.id, "distanceCm", Number(ps[`${dv.id}:distance`]));
        if (dv.kind === "dht22") { if (ps[`${dv.id}:temp`] != null) s.setDeviceInput(dv.id, "temperature", Number(ps[`${dv.id}:temp`])); if (ps[`${dv.id}:hum`] != null) s.setDeviceInput(dv.id, "humidity", Number(ps[`${dv.id}:hum`])); }
      }
      const hit = bpRef.current.size ? s.runCyclesUntil(0.016 * 16e6, bpRef.current) : (s.runMs(16), false);
      ms += 16;
      setPins(Object.fromEntries(Object.keys(s.board.pinMap).map((p) => [Number(p), s.pin(Number(p))])));
      setDevStates(Object.fromEntries(devices.current.map((dv) => [dv.id, s.deviceState(dv)])));
      setSimMs(ms);
      if (hit) { pausedRef.current = true; setPaused(true); setDbg({ line: dbgIdx?.lineAt(s.pcByte) ?? null, regs: s.registers() }); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [running, dbgIdx]);

  /** Téléversement sur une vraie carte UNO / Nano par Web Serial (protocole STK500v1 du chargeur d'amorçage). */
  async function upload() {
    if (!compiled?.hex) return;
    const nav = navigator as unknown as { serial?: { requestPort(): Promise<Parameters<typeof webSerialTransport>[0]> } };
    if (!nav.serial) { setUpMsg({ tone: "warn", text: t("up.unsupported") }); return; }
    if (compiled.board === "arduino-mega-2560") { setUpMsg({ tone: "warn", text: t("up.mega") }); return; }
    let tr: Awaited<ReturnType<typeof webSerialTransport>> | null = null;
    try {
      const port = await nav.serial.requestPort();
      tr = await webSerialTransport(port, Number(upBaud));
      const r = await flash(tr, compiled.hex, (step, done, total) => setUpMsg({ tone: "info", text: `${t(`up.${step}` as "up.write")} ${done}/${total}` }));
      setUpMsg({ tone: "ok", text: t("up.done", { b: r.bytes, p: r.pages }) });
    } catch (e) { setUpMsg({ tone: "danger", text: e instanceof Error ? e.message : String(e) }); }
    finally { await tr?.close().catch(() => undefined); }
  }

  const download = () => {
    if (!compiled?.hex) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([compiled.hex], { type: "text/plain" })); a.download = `${sketch.key}.hex`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  async function saveBench() {
    setErr(null); setBenchMsg("");
    const doc = { bench, source: view.current?.state.doc.toString() ?? "" }, title = benchTitle || sketch.title;
    try {
      if (benchId) { const r = await put<{ version: number }>(`/api/iot/benches/${benchId}`, { title, doc }); setBenchMsg(t("dia.savedV", { v: r.version })); }
      else { const r = await post<{ id: string }>("/api/iot/benches", { title, doc }); setBenchId(r.id); setBenchMsg(t("dia.savedV", { v: 1 })); }
      reloadBenches();
    } catch (e) { setErr(e); }
  }
  async function openBench(id: string) {
    try {
      const r = await api<{ id: string; title: string; doc: { bench: unknown; source: string } }>(`/api/iot/benches/${id}`);
      const b = benchSchema.parse(r.doc.bench);
      stop(); setBench(b); setBenchId(r.id); setBenchTitle(r.title); setCompiled(null); setSerial("");
      view.current?.dispatch({ changes: { from: 0, to: view.current.state.doc.length, insert: r.doc.source } });
    } catch (e) { setErr(e); }
  }

  return (
    <Card title={t("avr.title")} testId="arduino-sim">
      <p className="text-sm text-[var(--fg-2)]">{t("avr.intro")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <Pill tone="info" >{simKey ? simBoard(simKey)!.name : t("wb.notSimulated")}</Pill>
        {status && (status.available ? <span data-testid="toolchain-ok"><Pill tone="ok">{t("avr.toolchainOk")}</Pill></span> : <span data-testid="toolchain-ko"><Pill tone="warn">{t("avr.toolchainKo")} {status.reason}</Pill></span>)}
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="w-full min-w-0 sm:w-auto sm:max-w-md"><Field label={t("avr.example")}><Select data-testid="sim-sketch" value={sketch.key} onChange={(e) => choose(e.target.value)} className="min-w-0 truncate">{SKETCHES.map((s) => <option key={s.key} value={s.key}>{s.title}</option>)}</Select></Field></div>
        <Btn data-testid="sim-compile" onClick={compile} disabled={busy || status?.available === false}>{busy ? t("avr.compiling") : t("avr.compile")}</Btn>
        {compiled?.ok && (!running ? <Btn kind="ok" data-testid="sim-run" onClick={start}>{t("avr.run")}</Btn> : <Btn kind="danger" data-testid="sim-stop" onClick={stop}>{t("avr.stop")}</Btn>)}
        {compiled?.ok && <Btn kind="ghost" data-testid="sim-hex" onClick={download}>{t("avr.hex")}</Btn>}
        {compiled?.ok && <><Select aria-label={t("up.baud")} name="up-baud" value={upBaud} onChange={(e) => setUpBaud(e.target.value)} className="!w-auto"><option value="115200">115 200 (UNO, Nano récent)</option><option value="57600">57 600 (ancien Nano)</option></Select>
          <Btn kind="ghost" data-testid="sim-upload" onClick={upload}>⇪ {t("up.button")}</Btn></>}
        {running && (!paused ? <Btn kind="ghost" data-testid="dbg-pause" onClick={pause}>⏸ {t("dbg.pause")}</Btn> : <><Btn kind="ghost" data-testid="dbg-step" onClick={stepLine} disabled={!dbgIdx}>⤼ {t("dbg.step")}</Btn><Btn kind="ghost" data-testid="dbg-continue" onClick={resume}>▶ {t("dbg.continue")}</Btn></>)}
        <Field label={t("dbg.breakpoints")}><Input name="dbg-bp" value={bpText} placeholder="12, 18" onChange={(e) => setBpText(e.target.value)} className="!w-28" /></Field>
      </div>
      {!simKey && <p className="mt-1 text-xs text-[var(--warn)]" data-testid="sim-board-note">{t("dbg.boardNote")}</p>}
      {upMsg && <p className="mt-1 text-xs" data-testid="upload-status"><Pill tone={upMsg.tone}>{upMsg.text}</Pill></p>}
      <p className="mt-2 text-xs text-[var(--fg-3)]">{sketch.description}</p>
      <div ref={host} data-testid="sim-editor" className="mt-2 max-h-[420px] overflow-auto rounded border border-[var(--line)] bg-[var(--bg-2)] text-sm" />
      <ErrorBox error={err} />
      {dbg && (
        <div className="mt-2 rounded border border-[var(--line)] p-2 text-xs" data-testid="debugger">
          <p><strong>{t("dbg.line")}</strong> <span data-testid="dbg-line">{dbg.line ?? "—"}</span>{dbg.line != null && <span className="ml-2 font-mono text-[var(--fg-3)]">{(view.current?.state.doc.toString().split("\n")[dbg.line - 1] ?? "").trim().slice(0, 80)}</span>}
            <span className="ml-3 font-mono">PC 0x{dbg.regs.pc.toString(16)} · SP 0x{dbg.regs.sp.toString(16)} · SREG {sregFlags(dbg.regs.sreg)} · {dbg.regs.cycles.toLocaleString("fr-FR")} cycles</span></p>
          <div className="mt-1 grid grid-cols-8 gap-1 font-mono">{dbg.regs.r.map((v, i) => <span key={i}>r{i}={v.toString(16).padStart(2, "0")}</span>)}</div>
          <p className="mt-1 text-[11px] text-[var(--fg-3)]">{t("dbg.lines", { n: dbgIdx?.lines.length ?? 0 })}</p>
        </div>)}
      {compiled && <pre data-testid="sim-log" className={`mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded p-2 font-mono text-xs ${compiled.ok ? "bg-[var(--bg-2)]" : "bg-[var(--bg-2)] text-[var(--danger)]"}`}>{compiled.log}</pre>}

      <section className="mt-4 rounded-xl border border-[var(--line)] p-2" data-testid="wb-section">
        <div className="mb-2 flex flex-wrap items-end gap-2">
          <h3 className="mr-auto text-sm font-semibold">{t("wb.title")}</h3>
          <Field label={t("c.title")}><Input name="wb-title" value={benchTitle} placeholder={sketch.title} onChange={(e) => setBenchTitle(e.target.value)} className="!w-56" /></Field>
          <Btn data-testid="wb-save" onClick={saveBench}>{t("wb.save")}</Btn>
          <Select aria-label={t("dia.open")} value="" onChange={(e) => e.target.value && openBench(e.target.value)} className="!w-auto" data-testid="wb-open"><option value="">{t("dia.open")}…</option>{benches?.items.map((b) => <option key={b.id} value={b.id}>{b.title} (v{b.version})</option>)}</Select>
          <Btn kind="ghost" onClick={() => { setBench(benchForSketch(sketch)); setBenchId(null); }}>{t("wb.example")}</Btn>
          <Btn kind="ghost" onClick={() => setBench({ ...bench, parts: [], wires: [] })}>{t("wb.clear")}</Btn>
          {benchMsg && <Pill tone="ok">{benchMsg}</Pill>}
        </div>
        <Workbench bench={bench} setBench={setBench} running={running} pinLevel={(p) => !!pins[p]} state={partState} setState={setPartState} deviceState={(id) => devStates[id] ?? null} />
        <p className="mt-1 text-xs text-[var(--fg-3)]">{t("wb.info")}</p>
      </section>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">{t("avr.wiring")}</h3>
          <table className="mt-1 w-full text-xs" data-testid="sim-wiring"><tbody>
            {sketch.inputs.map((i) => <tr key={`i${i.pin}`}><td className="pr-2 font-mono">{PIN_NAME(i.pin)}</td><td>{t("avr.input")} — {i.label}</td></tr>)}
            {sketch.outputs.map((o) => <tr key={`o${o.pin}`}><td className="pr-2 font-mono">{PIN_NAME(o.pin)}</td><td>{t("avr.output")} — {o.label}</td></tr>)}
          </tbody></table>
          <h3 className="mt-3 text-sm font-semibold">{t("avr.inputs")}</h3>
          {[0, 1, 2, 3, 4, 5].map((ch) => (
            <label key={ch} className="mt-1 flex items-center gap-2 text-xs">
              <span className="w-8 font-mono">A{ch}</span>
              <input type="range" min={0} max={5} step={0.05} value={benchVals.analog[ch] ?? analog[ch]} data-testid={`sim-a${ch}`} className="min-w-0 flex-1"
                onChange={(e) => setAnalogCh(ch, Number(e.target.value))} />
              <span className="w-24 text-right font-mono">{(benchVals.analog[ch] ?? analog[ch]).toFixed(2)} V ({Math.round(((benchVals.analog[ch] ?? analog[ch]) / 5) * 1023)})</span>
            </label>
          ))}
          <div className="mt-2 flex flex-wrap gap-2">
            {[2, 3, 4, 5].map((p) => (
              <label key={p} className="inline-flex items-center gap-1 text-xs"><input type="checkbox" data-testid={`sim-d${p}`} checked={benchVals.digital[p] ?? digital[p] ?? false} onChange={(e) => setDigitalPin(p, e.target.checked)} />D{p} {t("avr.high")}</label>
            ))}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-semibold">{t("avr.outputs")} <span className="font-normal text-[var(--fg-3)]">· {t("avr.time")} {(simMs / 1000).toFixed(1)} s</span></h3>
          <div className="mt-1 grid grid-cols-6 gap-1" data-testid="sim-pins">
            {OUT_PINS.map((p) => (
              <div key={p} data-pin={p} data-state={pins[p] ? "1" : "0"} className="flex flex-col items-center rounded border border-[var(--line)] p-1 text-[10px]">
                <span className={`h-3 w-3 rounded-full ${pins[p] ? "bg-[var(--ok)] shadow-[0_0_6px_var(--ok)]" : "bg-[var(--bg-2)]"}`} />D{p}
              </div>
            ))}
          </div>
          <h3 className="mt-3 text-sm font-semibold">{t("avr.serial")}</h3>
          <pre data-testid="sim-serial" className="mt-1 h-40 overflow-auto rounded bg-[var(--bg-2)] p-2 font-mono text-xs" aria-live="polite">{serial || t("iotlab.empty")}</pre>
          <form className="mt-1 flex gap-1" onSubmit={(e) => { e.preventDefault(); if (sim.current && serialIn) { sim.current.sendSerial(`${serialIn}\n`); setSerialIn(""); } }}>
            <Input name="serial-in" aria-label={t("dbg.serialIn")} placeholder={t("dbg.serialIn")} value={serialIn} onChange={(e) => setSerialIn(e.target.value)} disabled={!running} />
            <Btn type="submit" kind="ghost" disabled={!running} data-testid="serial-send">{t("dbg.send")}</Btn>
          </form>
        </div>
      </div>
      <p className="mt-2 text-xs text-[var(--fg-3)]">{t("avr.limits")}</p>
    </Card>
  );
}
