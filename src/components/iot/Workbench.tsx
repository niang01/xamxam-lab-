"use client";
/**
 * Atelier de câblage : carte réelle (brochage du catalogue), composants à broches identifiées, fils broche à broche,
 * contrôles du montage, état des composants pendant la simulation (LED, relais, buzzer) et commande des entrées
 * (potentiomètre, capteur LM35, bouton-poussoir). Seule l'Arduino UNO est simulée (avr8js) ; les autres cartes sont
 * câblées et vérifiées, sans simulation.
 */
import { useMemo, useRef, useState } from "react";
import { useT } from "@/components/providers";
import { Btn, Field, Input, Pill, Select } from "@/components/ui";
import { BOARDS } from "@/lib/catalogue/boards";
import { BOARD_ID, PART_DEFS, SIMULATED_BOARDS, benchInputs, benchOutputs, boardOf, boardPins, ledCurrent, resolveBench, type Bench, type BenchPart, type PartKind } from "@/lib/iot/workbench";
import type { Sketch } from "@/lib/iot/sketches";

const ROW = 22, BX = 40, BW = 250, TOP = 70, PW = 96, PH = 54;
const WIRE_COLORS = ["#ef4444", "#111827", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#f97316", "#e5e7eb"];
const LED_COLORS: Record<string, string> = { rouge: "#ef4444", vert: "#22c55e", jaune: "#facc15", bleu: "#3b82f6", blanc: "#f8fafc" };
type End = { part: string; pin: string };
let n = 0; const uid = () => `p${Date.now().toString(36)}${++n}`;

export const EMPTY_BENCH: Bench = { board: "arduino-uno-r3", parts: [], wires: [] };

/** Montage d'exemple pour un programme (entrées et sorties déclarées du croquis). */
export function benchForSketch(s: Sketch): Bench {
  const b = boardOf("arduino-uno-r3")!, P = (label: string) => boardPins(b).find((p) => p.label === label)!.id;
  const label = (pin: number) => (pin >= 14 ? `A${pin - 14}` : `D${pin}`);
  const parts: BenchPart[] = [], wires: Bench["wires"] = [];
  const W = (a: End, c: End, color = "#3b82f6") => wires.push({ a, b: c, color });
  const G = { part: BOARD_ID, pin: P("GND") }, V = { part: BOARD_ID, pin: P("5V") };
  let y = 40;
  s.inputs.forEach((i, k) => {
    const id = `IN${k + 1}`, pin = { part: BOARD_ID, pin: P(label(i.pin)) };
    if (i.kind === "analog") { parts.push({ id, kind: "pot", label: `RV${k + 1}`, x: 420, y, params: {} }); W({ part: id, pin: "VCC" }, V, "#ef4444"); W({ part: id, pin: "GND" }, G, "#111827"); W({ part: id, pin: "OUT" }, pin, "#f59e0b"); }
    else if (i.idle === false) {
      parts.push({ id, kind: "button", label: `S${k + 1}`, x: 420, y, params: {} }, { id: `${id}R`, kind: "resistor", label: `R${k + 11}`, x: 560, y, params: { ohms: 10000 } });
      W({ part: id, pin: "1" }, pin, "#f59e0b"); W({ part: id, pin: "2" }, V, "#ef4444"); W({ part: `${id}R`, pin: "1" }, pin, "#f59e0b"); W({ part: `${id}R`, pin: "2" }, G, "#111827");
    } else { parts.push({ id, kind: "button", label: `S${k + 1}`, x: 420, y, params: {} }); W({ part: id, pin: "1" }, pin, "#f59e0b"); W({ part: id, pin: "2" }, G, "#111827"); }
    y += 100;
  });
  s.outputs.forEach((o, k) => {
    const id = `OUT${k + 1}`, pin = { part: BOARD_ID, pin: P(label(o.pin)) };
    if (/relais/i.test(o.label)) { parts.push({ id, kind: "relay", label: `K${k + 1}`, x: 700, y: 40 + k * 100, params: { active: "high" } }); W({ part: id, pin: "VCC" }, V, "#ef4444"); W({ part: id, pin: "GND" }, G, "#111827"); W({ part: id, pin: "IN" }, pin, "#22c55e"); }
    else if (/sir[eè]ne|buzzer|alarme/i.test(o.label)) { parts.push({ id, kind: "buzzer", label: `BZ${k + 1}`, x: 700, y: 40 + k * 100, params: {} }); W({ part: id, pin: "+" }, pin, "#22c55e"); W({ part: id, pin: "-" }, G, "#111827"); }
    else {
      parts.push({ id: `${id}R`, kind: "resistor", label: `R${k + 1}`, x: 560, y: 400 + k * 90, params: { ohms: 220 } }, { id, kind: "led", label: `D${k + 1}`, x: 700, y: 400 + k * 90, params: { color: "rouge" } });
      W(pin, { part: `${id}R`, pin: "1" }, "#22c55e"); W({ part: `${id}R`, pin: "2" }, { part: id, pin: "A" }, "#22c55e"); W({ part: id, pin: "K" }, G, "#111827");
    }
  });
  return { board: "arduino-uno-r3", parts, wires };
}

export type PartState = Record<string, number | boolean>;
export function Workbench({ bench, setBench, running, pinLevel, state, setState }: {
  bench: Bench; setBench: (b: Bench) => void; running: boolean; pinLevel: (pin: number) => boolean;
  state: PartState; setState: (u: (x: PartState) => PartState) => void;
}) {
  const t = useT();
  const board = boardOf(bench.board) ?? BOARDS[0];
  const pins = useMemo(() => boardPins(board), [board]);
  const [sel, setSel] = useState<{ kind: "part"; id: string } | { kind: "wire"; i: number } | null>(null);
  const [pending, setPending] = useState<End | null>(null);
  const [color, setColor] = useState(WIRE_COLORS[4]);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const resolved = useMemo(() => resolveBench(bench), [bench]);
  const inputs = useMemo(() => benchInputs(bench, resolved, state), [bench, resolved, state]);
  const outputs = benchOutputs(resolved, pinLevel);
  const simulated = SIMULATED_BOARDS.includes(board.key);

  const nRows = Math.max(board.left.length, board.right.length);
  const H = Math.max(560, TOP + nRows * ROW + 40);
  const boardPinXY = (id: string): [number, number] => { const left = id.startsWith("L"), i = Number(id.slice(1)); return [left ? BX + 14 : BX + BW - 14, TOP + i * ROW]; };
  const partPinXY = (p: BenchPart, pin: string): [number, number] => { const i = PART_DEFS[p.kind].pins.indexOf(pin), np = PART_DEFS[p.kind].pins.length; return [p.x + (PW / (np + 1)) * (i + 1), p.y + PH + 8]; };
  const endXY = (e: End): [number, number] | null => { if (e.part === BOARD_ID) return boardPinXY(e.pin); const p = bench.parts.find((x) => x.id === e.part); return p ? partPinXY(p, e.pin) : null; };
  const pt = (e: React.PointerEvent) => { const m = svg.current!.getScreenCTM()!.inverse(); const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [q.x, q.y] as const; };
  const clickPin = (e: End) => {
    if (!pending) { setPending(e); return; }
    if (pending.part !== e.part || pending.pin !== e.pin) setBench({ ...bench, wires: [...bench.wires, { a: pending, b: e, color }] });
    setPending(null);
  };
  const addPart = (kind: PartKind) => {
    const count = bench.parts.filter((p) => p.kind === kind).length + 1;
    const prefix = { led: "D", resistor: "R", button: "S", pot: "RV", lm35: "U", relay: "K", buzzer: "BZ" }[kind];
    const id = uid();
    setBench({ ...bench, parts: [...bench.parts, { id, kind, label: `${prefix}${count}`, x: 380 + (bench.parts.length % 4) * 140, y: 30 + Math.floor(bench.parts.length / 4) * 110 % 440, params: kind === "resistor" ? { ohms: 220 } : kind === "led" ? { color: "rouge" } : kind === "relay" ? { active: "high" } : {} }] });
    setSel({ kind: "part", id });
  };
  const selPart = sel?.kind === "part" ? bench.parts.find((p) => p.id === sel.id) ?? null : null;
  const setParam = (k: string, v: string | number) => selPart && setBench({ ...bench, parts: bench.parts.map((p) => (p.id === selPart.id ? { ...p, params: { ...p.params, [k]: v } } : p)) });
  const removeSel = () => {
    if (sel?.kind === "wire") setBench({ ...bench, wires: bench.wires.filter((_, i) => i !== sel.i) });
    if (sel?.kind === "part") setBench({ ...bench, parts: bench.parts.filter((p) => p.id !== sel.id), wires: bench.wires.filter((w) => w.a.part !== sel.id && w.b.part !== sel.id) });
    setSel(null);
  };
  const ledI = (p: BenchPart) => {
    const r = bench.wires.flatMap((w) => [[w.a, w.b], [w.b, w.a]]).find(([a, b]) => a.part === p.id && a.pin === "A" && bench.parts.find((x) => x.id === b.part)?.kind === "resistor");
    const res = r && bench.parts.find((x) => x.id === r[1].part);
    return ledCurrent(board.logic.startsWith("3") ? 3.3 : 5, p.params.vf != null && p.params.vf !== "" ? Number(p.params.vf) : null, res ? Number(res.params.ohms) : null);
  };

  return (
    <div className="space-y-2" data-testid="workbench">
      <div className="flex flex-wrap items-end gap-2 text-xs">
        <div className="w-full min-w-0 sm:w-auto sm:max-w-md"><Field label={t("wb.board")}><Select name="wb-board" value={board.key} onChange={(e) => setBench({ board: e.target.value, parts: bench.parts, wires: bench.wires.filter((w) => w.a.part !== BOARD_ID && w.b.part !== BOARD_ID) })} className="min-w-0 truncate">{BOARDS.map((b) => <option key={b.key} value={b.key}>{b.name.startsWith(b.manufacturer) ? b.name : `${b.manufacturer} ${b.name}`}</option>)}</Select></Field></div>
        {simulated ? <Pill tone="ok">{t("wb.simulated")}</Pill> : <Pill tone="warn">{t("wb.notSimulated")}</Pill>}
        <span className="mx-1 h-5 border-l border-[var(--line)]" />
        {(Object.keys(PART_DEFS) as PartKind[]).map((k) => <Btn key={k} kind="ghost" data-wb-add={k} onClick={() => addPart(k)} title={PART_DEFS[k].description}>＋ {PART_DEFS[k].name}</Btn>)}
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <span>{t("wb.wireColor")}</span>{WIRE_COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setColor(c)} className={`h-5 w-5 rounded-full border-2 ${color === c ? "border-[var(--cyan)]" : "border-[var(--line)]"}`} style={{ background: c }} />)}
        {sel && <Btn kind="danger" data-testid="wb-delete" onClick={removeSel}>{sel.kind === "wire" ? t("dia.deleteWire") : t("c.delete")}</Btn>}
        {pending && <Pill tone="info">{t("dia.pickSecond")}</Pill>}
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        <svg ref={svg} viewBox={`0 0 1000 ${H}`} className="w-full touch-none select-none rounded-lg border border-[var(--line)] bg-[#0b3d2e]" data-testid="wb-canvas"
          onPointerMove={(e) => { const g = drag.current; if (!g) return; const [x, y] = pt(e); setBench({ ...bench, parts: bench.parts.map((p) => (p.id === g.id ? { ...p, x: Math.round(Math.max(320, Math.min(1000 - PW, x - g.dx)) / 5) * 5, y: Math.round(Math.max(5, Math.min(H - PH - 20, y - g.dy)) / 5) * 5 } : p)) }); }}
          onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
          onPointerDown={(e) => { if (e.target === svg.current) { setSel(null); setPending(null); } }}>
          {/* Carte (brochage réel, dessin XAM-XAM LAB) */}
          <rect x={BX} y={20} width={BW} height={TOP + nRows * ROW} rx={12} fill={board.key.includes("arduino") ? "#0e7490" : "#111827"} stroke="#94a3b8" />
          <text x={BX + BW / 2} y={42} textAnchor="middle" fontSize={13} fontWeight="bold" fill="#f8fafc">{board.name}</text>
          <text x={BX + BW / 2} y={58} textAnchor="middle" fontSize={10} fill="#cbd5e1">{board.mcu.split(" (")[0]} · {board.logic}</text>
          {pins.map((p) => { const [x, y] = boardPinXY(p.id), left = p.id.startsWith("L"), on = pending?.part === BOARD_ID && pending.pin === p.id; const lvl = simulated && running && p.gpio != null && p.gpio < 20 ? pinLevel(p.gpio) : null; return (
            <g key={p.id} data-board-pin={p.label} data-level={lvl == null ? undefined : lvl ? "1" : "0"} onPointerDown={(e) => { e.stopPropagation(); if (p.kind !== "nc") clickPin({ part: BOARD_ID, pin: p.id }); }} style={{ cursor: p.kind === "nc" ? "not-allowed" : "crosshair" }}>
              <rect x={x - 7} y={y - 7} width={14} height={14} rx={2} fill={on ? "#f59e0b" : p.kind === "gnd" ? "#111827" : p.kind === "power" ? "#dc2626" : p.kind === "nc" ? "#475569" : "#e2e8f0"} stroke="#0f172a" />
              {lvl && <circle cx={x} cy={y} r={3} fill="#22c55e" />}
              <text x={left ? x + 12 : x - 12} y={y + 4} fontSize={10} textAnchor={left ? "start" : "end"} fill="#f8fafc" fontFamily="monospace">{p.label}{p.pwm ? "~" : ""}</text>
            </g>); })}
          {/* Fils */}
          {bench.wires.map((w, i) => { const a = endXY(w.a), b = endXY(w.b); if (!a || !b) return null; const mx = (a[0] + b[0]) / 2; const on = sel?.kind === "wire" && sel.i === i;
            return <polyline key={i} data-wb-wire={i} points={`${a[0]},${a[1]} ${mx},${a[1]} ${mx},${b[1]} ${b[0]},${b[1]}`} fill="none" stroke={w.color ?? "#3b82f6"} strokeWidth={on ? 6 : 3.5} strokeLinejoin="round" opacity={0.95}
              onPointerDown={(e) => { e.stopPropagation(); setSel({ kind: "wire", i }); }} />; })}
          {/* Composants */}
          {bench.parts.map((p) => { const def = PART_DEFS[p.kind], on = !!outputs[p.id], s = sel?.kind === "part" && sel.id === p.id; return (
            <g key={p.id} data-wb-part={p.label} data-kind={p.kind} data-on={on ? "1" : "0"}>
              <rect x={p.x} y={p.y} width={PW} height={PH} rx={8} fill="#f8fafc" stroke={s ? "#22d3ee" : "#475569"} strokeWidth={s ? 3 : 1.5} style={{ cursor: "move" }}
                onPointerDown={(e) => { e.stopPropagation(); const [x, y] = pt(e); drag.current = { id: p.id, dx: x - p.x, dy: y - p.y }; setSel({ kind: "part", id: p.id }); }} />
              <text x={p.x + PW / 2} y={p.y + PH - 6} textAnchor="middle" fontSize={10} fontWeight="bold" fill="#0f172a" pointerEvents="none">{p.label}</text>
              {p.kind === "led" && <circle cx={p.x + PW / 2} cy={p.y + 20} r={12} fill={on ? LED_COLORS[String(p.params.color)] ?? "#ef4444" : "#cbd5e1"} stroke="#334155" style={on ? { filter: `drop-shadow(0 0 8px ${LED_COLORS[String(p.params.color)] ?? "#ef4444"})` } : undefined} pointerEvents="none" />}
              {p.kind === "resistor" && <><path d={`M${p.x + 14} ${p.y + 20} h10 l4 -7 l6 14 l6 -14 l6 14 l6 -14 l6 14 l6 -14 l4 7 h${PW - 82}`} fill="none" stroke="#92400e" strokeWidth={2} pointerEvents="none" /><text x={p.x + PW / 2} y={p.y + 38} textAnchor="middle" fontSize={9} fill="#334155" pointerEvents="none">{Number(p.params.ohms ?? 0) >= 1000 ? `${Number(p.params.ohms) / 1000} kΩ` : `${p.params.ohms ?? "?"} Ω`}</text></>}
              {p.kind === "button" && <rect data-wb-press={p.label} x={p.x + PW / 2 - 14} y={p.y + 6} width={28} height={24} rx={6} fill={state[p.id] === true ? "#16a34a" : "#1f2937"} stroke="#0f172a" style={{ cursor: "pointer" }}
                onPointerDown={(e) => { e.stopPropagation(); setState((x) => ({ ...x, [p.id]: true })); }} onPointerUp={() => setState((x) => ({ ...x, [p.id]: false }))} onPointerLeave={() => setState((x) => (x[p.id] === true && !x[`${p.id}:hold`] ? { ...x, [p.id]: false } : x))} />}
              {p.kind === "pot" && <><circle cx={p.x + PW / 2} cy={p.y + 20} r={13} fill="#1e3a8a" pointerEvents="none" /><line x1={p.x + PW / 2} y1={p.y + 20} x2={p.x + PW / 2 + 12 * Math.cos(Math.PI * (0.75 + 1.5 * Number(state[p.id] ?? 0.5)))} y2={p.y + 20 + 12 * Math.sin(Math.PI * (0.75 + 1.5 * Number(state[p.id] ?? 0.5)))} stroke="#fff" strokeWidth={3} pointerEvents="none" /></>}
              {p.kind === "lm35" && <><rect x={p.x + PW / 2 - 12} y={p.y + 6} width={24} height={26} rx={10} fill="#111827" pointerEvents="none" /><text x={p.x + PW / 2} y={p.y + 23} textAnchor="middle" fontSize={9} fill="#fff" pointerEvents="none">{Number(state[p.id] ?? 25)}°</text></>}
              {p.kind === "relay" && <><rect x={p.x + 14} y={p.y + 8} width={PW - 28} height={22} rx={3} fill="#2563eb" pointerEvents="none" /><circle cx={p.x + PW - 22} cy={p.y + 19} r={5} fill={on ? "#ef4444" : "#1e293b"} pointerEvents="none" /><text x={p.x + 30} y={p.y + 23} fontSize={9} fill="#fff" pointerEvents="none">{on ? "ON" : "OFF"}</text></>}
              {p.kind === "buzzer" && <><circle cx={p.x + PW / 2} cy={p.y + 20} r={13} fill="#111827" pointerEvents="none" />{on && <text x={p.x + PW / 2} y={p.y + 25} textAnchor="middle" fontSize={14} fill="#facc15" pointerEvents="none">♪</text>}</>}
              {def.pins.map((pin) => { const [x, y] = partPinXY(p, pin), pon = pending?.part === p.id && pending.pin === pin; return (
                <g key={pin} data-wb-pin={`${p.label}.${pin}`} onPointerDown={(e) => { e.stopPropagation(); clickPin({ part: p.id, pin }); }} style={{ cursor: "crosshair" }}>
                  <line x1={x} y1={p.y + PH} x2={x} y2={y} stroke="#94a3b8" strokeWidth={2} /><circle cx={x} cy={y} r={pon ? 7 : 5} fill={pon ? "#f59e0b" : "#cbd5e1"} stroke="#0f172a" />
                  <text x={x} y={y + 15} textAnchor="middle" fontSize={9} fill="#e2e8f0" pointerEvents="none">{pin}</text>
                </g>); })}
            </g>); })}
          {pending && (() => { const xy = endXY(pending); return xy && <circle cx={xy[0]} cy={xy[1]} r={10} fill="none" stroke="#f59e0b" strokeWidth={2} />; })()}
        </svg>
        <div className="space-y-2 text-sm">
          {bench.parts.length > 0 && <Select aria-label={t("wb.selectPart")} name="wb-select-part" value={selPart?.id ?? ""} onChange={(e) => setSel(e.target.value ? { kind: "part", id: e.target.value } : null)}>
            <option value="">{t("wb.selectPart")}…</option>{bench.parts.map((p) => <option key={p.id} value={p.id}>{p.label} — {PART_DEFS[p.kind].name}</option>)}</Select>}
          {selPart ? (
            <div className="rounded-lg border border-[var(--line)] p-2" data-testid="wb-props">
              <p className="font-semibold">{selPart.label} — {PART_DEFS[selPart.kind].name}</p>
              <p className="text-xs text-[var(--fg-3)]">{PART_DEFS[selPart.kind].description}</p>
              <ul className="mt-1 text-xs">{PART_DEFS[selPart.kind].pins.map((pin, i) => <li key={pin}><span className="font-mono">{pin}</span> — {PART_DEFS[selPart.kind].pinNames[i]}</li>)}</ul>
              {PART_DEFS[selPart.kind].source && <p className="mt-1 text-[11px] text-[var(--fg-3)]">{t("ref.source")} {PART_DEFS[selPart.kind].source}</p>}
              <div className="mt-2 space-y-2">
                <Field label={t("dia.label")}><Input value={selPart.label} onChange={(e) => setBench({ ...bench, parts: bench.parts.map((p) => (p.id === selPart.id ? { ...p, label: e.target.value.slice(0, 20) } : p)) })} /></Field>
                {selPart.kind === "resistor" && <Field label={t("wb.ohms")}><Input name="wb-ohms" inputMode="numeric" value={String(selPart.params.ohms ?? "")} onChange={(e) => setParam("ohms", Number(e.target.value) || 0)} /></Field>}
                {selPart.kind === "led" && <><Field label={t("wb.color")}><Select value={String(selPart.params.color ?? "rouge")} onChange={(e) => setParam("color", e.target.value)}>{Object.keys(LED_COLORS).map((c) => <option key={c}>{c}</option>)}</Select></Field>
                  <Field label={t("wb.vf")} hint={t("wb.vfHint")}><Input name="wb-vf" inputMode="decimal" value={String(selPart.params.vf ?? "")} onChange={(e) => setParam("vf", e.target.value.replace(",", "."))} /></Field>
                  <p className="text-xs" data-testid="wb-current">{ledI(selPart) != null ? t("wb.current", { i: ledI(selPart)! }) : t("wb.currentNa")}</p></>}
                {selPart.kind === "relay" && <Field label={t("wb.active")}><Select value={String(selPart.params.active ?? "high")} onChange={(e) => setParam("active", e.target.value)}><option value="high">{t("wb.activeHigh")}</option><option value="low">{t("wb.activeLow")}</option></Select></Field>}
                {selPart.kind === "pot" && <label className="block text-xs">{t("wb.position")} : {Math.round(Number(state[selPart.id] ?? 0.5) * 100)} %<input type="range" min={0} max={1} step={0.01} name="wb-pot" value={Number(state[selPart.id] ?? 0.5)} onChange={(e) => setState((x) => ({ ...x, [selPart.id]: Number(e.target.value) }))} className="w-full" /></label>}
                {selPart.kind === "lm35" && <Field label={t("wb.temp")}><Input name="wb-temp" inputMode="decimal" value={String(state[selPart.id] ?? 25)} onChange={(e) => setState((x) => ({ ...x, [selPart.id]: Number(e.target.value.replace(",", ".")) || 0 }))} /></Field>}
                {selPart.kind === "button" && <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="wb-hold" checked={state[selPart.id] === true} onChange={(e) => setState((x) => ({ ...x, [selPart.id]: e.target.checked, [`${selPart.id}:hold`]: e.target.checked }))} />{t("wb.hold")}</label>}
              </div>
            </div>
          ) : <p className="text-xs text-[var(--fg-3)]">{t("wb.help")}</p>}
          <div className="rounded-lg border border-[var(--line)] p-2" data-testid="wb-check">
            <p className="text-xs font-semibold">{t("wb.check")} {resolved.issues.some((i) => i.level === "error") ? <Pill tone="danger">{t("dia.errors", { n: resolved.issues.filter((i) => i.level === "error").length })}</Pill> : <Pill tone="ok">{t("dia.noError")}</Pill>}</p>
            <ul className="mt-1 max-h-48 list-disc overflow-y-auto pl-4 text-xs">{resolved.issues.map((i, k) => <li key={k} className={i.level === "error" ? "text-[var(--danger)]" : "text-[var(--warn)]"}>{i.text}</li>)}</ul>
            <ul className="mt-1 text-[11px] text-[var(--fg-3)]" data-testid="wb-links">
              {resolved.outputs.map((o) => <li key={`o${o.part}${o.pin}`}>{bench.parts.find((p) => p.id === o.part)?.label} ← {o.pin >= 14 ? `A${o.pin - 14}` : `D${o.pin}`}{o.active === "low" ? ` (${t("wb.activeLow")})` : ""}</li>)}
              {resolved.analog.map((a) => <li key={`a${a.ch}`}>A{a.ch} ← {bench.parts.find((p) => p.id === a.part)?.label} ({(inputs.analog[a.ch] ?? 0).toFixed(2)} V)</li>)}
              {resolved.digital.map((d) => <li key={`d${d.pin}`}>D{d.pin} ← {bench.parts.find((p) => p.id === d.part)?.label}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
