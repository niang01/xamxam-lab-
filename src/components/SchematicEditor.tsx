"use client";
/**
 * Éditeur électronique professionnel (Electronics Lab) : barre de menus et d'outils, bibliothèque de composants par
 * familles (repliable, glisser-déposer), grande feuille plein écran avec zoom molette, outil main et grille,
 * sélection multiple (Maj+clic, rectangle), annuler / rétablir, copier / coller / dupliquer, rotation, câblage broche
 * à broche avec nœuds électriques calculés en direct, étiquettes de nœud, inspecteur (valeur, paramètres de modèle,
 * générateur de fonctions), vérification électrique (ERC), exports SVG et PNG, impression, raccourcis clavier.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "./providers";
import { Btn, Field, Input, Select } from "./ui";
import { Menu, ToolBtn, type MenuItem } from "./editor/Menu";
import { PART_GROUPS, PART_INFO, PIN_OFFSETS, erc, nets, type Graph, type Part, type PartType, type WireEnd } from "@/lib/spice/netlist";
import { waveToSource, type Wave } from "@/lib/spice/instruments";
import { historyInit, historyPush, historyRedo, historyUndo, normRect, zoomAt, type History, type View } from "@/lib/editor-ops";

const GRID = 20;
const snap = (v: number) => Math.round(v / GRID) * GRID;

export function pinPos(p: Part, pin: number): [number, number] {
  const [dx, dy] = PIN_OFFSETS[p.type]?.[pin] ?? [0, 0];
  if (p.type === "GND") return [p.x + dx, p.y + dy];
  const r = (((p.rot % 360) + 360) % 360) * Math.PI / 180;
  return [Math.round(p.x + dx * Math.cos(r) - dy * Math.sin(r)), Math.round(p.y + dx * Math.sin(r) + dy * Math.cos(r))];
}

function Symbol({ p, selected }: { p: Part; selected: boolean }) {
  const c = selected ? "var(--cyan)" : "var(--fg)";
  const s = { stroke: c, strokeWidth: 2, fill: "none" } as const;
  if (p.type === "GND") return <g {...s}><line x1={0} y1={-20} x2={0} y2={0} /><line x1={-14} y1={0} x2={14} y2={0} /><line x1={-9} y1={5} x2={9} y2={5} /><line x1={-4} y1={10} x2={4} y2={10} /></g>;
  if (p.type === "LBL") return <g {...s}><line x1={-20} y1={0} x2={-8} y2={0} /><polygon points="-8,-8 30,-8 38,0 30,8 -8,8" fill="var(--panel)" /><text x={11} y={4} fontSize={10} textAnchor="middle" fill={c} stroke="none">{p.value}</text></g>;
  if (p.type === "Q" || p.type === "QP") {
    const pnp = p.type === "QP";
    return <g {...s}><circle cx={8} cy={0} r={22} /><line x1={-40} y1={0} x2={-4} y2={0} /><line x1={-4} y1={-14} x2={-4} y2={14} /><line x1={-4} y1={-6} x2={20} y2={-22} /><line x1={20} y1={-22} x2={20} y2={-40} />
      <line x1={-4} y1={6} x2={20} y2={22} /><line x1={20} y1={22} x2={20} y2={40} />{pnp ? <polyline points="2,2 -4,6 4,10" /> : <polyline points="12,12 20,22 9,20" />}</g>;
  }
  if (p.type === "M" || p.type === "MP") return <g {...s}><line x1={-40} y1={0} x2={-10} y2={0} /><line x1={-10} y1={-14} x2={-10} y2={14} /><line x1={-4} y1={-16} x2={-4} y2={16} />
    <line x1={-4} y1={-10} x2={20} y2={-10} /><line x1={20} y1={-10} x2={20} y2={-40} /><line x1={-4} y1={10} x2={20} y2={10} /><line x1={20} y1={10} x2={20} y2={40} />
    {p.type === "M" ? <polyline points="6,6 -2,10 6,14" /> : <polyline points="10,6 18,10 10,14" />}</g>;
  if (p.type === "OA") return <g {...s}><polygon points="-24,-32 -24,32 30,0" fill="var(--panel)" /><line x1={-40} y1={-20} x2={-24} y2={-20} /><line x1={-40} y1={20} x2={-24} y2={20} /><line x1={30} y1={0} x2={40} y2={0} />
    <text x={-20} y={-16} fontSize={12} fill={c} stroke="none">+</text><text x={-20} y={24} fontSize={12} fill={c} stroke="none">−</text></g>;
  const body = (() => {
    switch (p.type) {
      case "R": return <polyline points="-20,0 -16,-7 -10,7 -4,-7 2,7 8,-7 14,7 20,0" />;
      case "C": return <><line x1={-4} y1={-12} x2={-4} y2={12} /><line x1={4} y1={-12} x2={4} y2={12} /></>;
      case "L": return <path d="M-20 0 a5 5 0 0 1 10 0 a5 5 0 0 1 10 0 a5 5 0 0 1 10 0 a5 5 0 0 1 10 0" />;
      case "D": return <><polygon points="-8,-9 -8,9 8,0" /><line x1={8} y1={-9} x2={8} y2={9} /></>;
      case "Z": return <><polygon points="-8,-9 -8,9 8,0" /><polyline points="4,-12 8,-9 8,9 12,12" /></>;
      case "V": return <><circle r={14} /><text x={-10} y={4} fontSize={11} fill={c} stroke="none">+</text><text x={5} y={4} fontSize={11} fill={c} stroke="none">−</text></>;
      case "I": return <><circle r={14} /><line x1={-8} y1={0} x2={8} y2={0} /><polyline points="3,-4 8,0 3,4" /></>;
      case "AM": return <><circle r={14} /><text x={0} y={5} fontSize={13} textAnchor="middle" fill={c} stroke="none">A</text></>;
    }
  })();
  const lead = p.type === "V" || p.type === "I" || p.type === "AM" ? 14 : p.type === "C" ? 4 : p.type === "D" || p.type === "Z" ? 8 : 20;
  return <g {...s}><line x1={-40} y1={0} x2={-lead} y2={0} /><line x1={lead} y1={0} x2={40} y2={0} />{body}</g>;
}

const prefixOf = (t: PartType) => ({ GND: "G", LBL: "N", AM: "A", OA: "U", QP: "Q", MP: "M", Z: "Z" } as Partial<Record<PartType, string>>)[t] ?? t;
function nextId(g: Graph, type: PartType, taken = new Set<string>()) {
  const used = new Set([...g.parts.map((p) => p.id), ...taken]);
  let n = 1; while (used.has(`${prefixOf(type)}${n}`)) n++;
  return `${prefixOf(type)}${n}`;
}
/** Forme d'onde décrite par une valeur de source, si elle provient du générateur (SIN / PULSE / DC). */
function parseWave(v: string): Wave | null {
  const sin = /^SIN\(([-\d.e+]+) ([-\d.e+]+) ([-\d.e+]+)\)/i.exec(v.trim()); if (sin) return { kind: "sine", offset: +sin[1], amplitude: +sin[2], frequency: +sin[3] };
  const dc = /^DC ([-\d.e+]+)$/i.exec(v.trim()); if (dc) return { kind: "dc", offset: +dc[1], amplitude: 0, frequency: 1000 };
  return null;
}

export function SchematicEditor({ graph, onChange }: { graph: Graph; onChange: (g: Graph) => void }) {
  const t = useT();
  const svg = useRef<SVGSVGElement>(null), root = useRef<HTMLDivElement>(null);
  const [hist, setHist] = useState<History<Graph>>(() => historyInit(graph));
  const [selIds, setSelIds] = useState<string[]>([]);
  const sel = selIds.length === 1 ? selIds[0] : null;
  const [selWire, setSelWire] = useState<number | null>(null);
  const [pending, setPending] = useState<WireEnd | null>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, w: 900, h: 520 });
  const [full, setFull] = useState(false), [libOpen, setLibOpen] = useState(true), [hand, setHand] = useState(false), [grid, setGrid] = useState(true);
  const [band, setBand] = useState<{ x0: number; y0: number; x1: number; y1: number; add: boolean } | null>(null);
  const [wave, setWave] = useState<Wave>({ kind: "sine", amplitude: 1, offset: 0, frequency: 1000, duty: 0.5 });
  const clip = useRef<Part[] | null>(null);
  const drag = useRef<{ kind: "parts"; ids: string[]; sx: number; sy: number; base: Graph } | { kind: "pan"; cx: number; cy: number; v: View } | null>(null);
  const nodeMap = useMemo(() => nets(graph), [graph]);
  const issues = useMemo(() => erc(graph), [graph]);
  const selected = graph.parts.find((p) => p.id === sel) ?? null;
  // Document remplacé de l'extérieur (exemple, ouverture d'un schéma) : l'historique repart de ce document.
  const emitted = useRef<Graph>(graph);
  const emit = (g: Graph) => { emitted.current = g; onChange(g); };
  useEffect(() => {
    if (graph !== emitted.current) { emitted.current = graph; setHist(historyInit(graph)); setSelIds([]); }
  }, [graph]);

  const commit = (g: Graph) => { setHist((h) => historyPush({ ...h, present: graph }, g)); emit(g); };
  const undo = () => { const h = historyUndo({ ...hist, present: graph }); setHist(h); emit(h.present); setSelIds([]); };
  const redo = () => { const h = historyRedo({ ...hist, present: graph }); setHist(h); emit(h.present); setSelIds([]); };
  const toSvg = (e: { clientX: number; clientY: number }) => { const m = svg.current!.getScreenCTM()!.inverse(); const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [q.x, q.y] as const; };

  function add(type: PartType, at?: readonly [number, number]) {
    const id = nextId(graph, type);
    const p: Part = { id, type, x: snap(at ? at[0] : view.x + 120 + (graph.parts.length % 6) * 100), y: snap(at ? at[1] : view.y + 100 + Math.floor(graph.parts.length / 6) * 100 % 400), rot: 0, value: PART_INFO[type].defaultValue };
    commit({ ...graph, parts: [...graph.parts, p] });
    setSelIds([id]); setSelWire(null);
  }
  function update(id: string, patch: Partial<Part>) { commit({ ...graph, parts: graph.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)) }); }
  function rename(oldId: string, id: string) {
    if (!id || graph.parts.some((p) => p.id === id)) return;
    commit({ parts: graph.parts.map((p) => (p.id === oldId ? { ...p, id } : p)), wires: graph.wires.map((w) => ({ a: w.a.part === oldId ? { ...w.a, part: id } : w.a, b: w.b.part === oldId ? { ...w.b, part: id } : w.b })) });
    setSelIds([id]);
  }
  function removeSel() {
    if (selWire != null) { commit({ ...graph, wires: graph.wires.filter((_, i) => i !== selWire) }); setSelWire(null); return; }
    if (!selIds.length) return;
    const s = new Set(selIds);
    commit({ parts: graph.parts.filter((p) => !s.has(p.id)), wires: graph.wires.filter((w) => !s.has(w.a.part) && !s.has(w.b.part)) });
    setSelIds([]);
  }
  const copy = () => { if (selIds.length) clip.current = graph.parts.filter((p) => selIds.includes(p.id)); };
  function paste() {
    const src = clip.current; if (!src?.length) return;
    const map = new Map<string, string>(), taken = new Set<string>(), parts: Part[] = [];
    for (const p of src) { const id = nextId(graph, p.type, taken); taken.add(id); map.set(p.id, id); parts.push({ ...p, id, x: p.x + 40, y: p.y + 40 }); }
    const wires = graph.wires.filter((w) => map.has(w.a.part) && map.has(w.b.part)).map((w) => ({ a: { ...w.a, part: map.get(w.a.part)! }, b: { ...w.b, part: map.get(w.b.part)! } }));
    commit({ parts: [...graph.parts, ...parts], wires: [...graph.wires, ...wires] });
    setSelIds(parts.map((p) => p.id)); clip.current = parts;
  }
  const rotate = () => selIds.length && commit({ ...graph, parts: graph.parts.map((p) => (selIds.includes(p.id) ? { ...p, rot: (p.rot + 90) % 360 } : p)) });
  function clickPin(part: string, pin: number) {
    if (!pending) { setPending({ part, pin }); return; }
    if (pending.part === part && pending.pin === pin) { setPending(null); return; }
    const exists = graph.wires.some((w) => (w.a.part === pending.part && w.a.pin === pending.pin && w.b.part === part && w.b.pin === pin) || (w.b.part === pending.part && w.b.pin === pending.pin && w.a.part === part && w.a.pin === pin));
    if (!exists) commit({ ...graph, wires: [...graph.wires, { a: pending, b: { part, pin } }] });
    setPending(null);
  }
  const fit = () => {
    if (!graph.parts.length) return setView({ x: 0, y: 0, w: 900, h: 520 });
    const xs = graph.parts.map((p) => p.x), ys = graph.parts.map((p) => p.y);
    const x0 = Math.min(...xs) - 80, x1 = Math.max(...xs) + 80, y0 = Math.min(...ys) - 80, y1 = Math.max(...ys) + 80;
    let w = x1 - x0, h = y1 - y0; if (w / h > 900 / 520) h = w * 520 / 900; else w = h * 900 / 520;
    setView({ x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h });
  };
  const svgText = () => {
    const el = svg.current!.cloneNode(true) as SVGSVGElement;
    const cs = getComputedStyle(document.documentElement);
    let txt = new XMLSerializer().serializeToString(el).replace(/var\((--[\w-]+)\)/g, (_, v) => cs.getPropertyValue(v).trim() || "#000");
    if (!txt.includes("xmlns=")) txt = txt.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    return txt;
  };
  const download = (name: string, blob: Blob) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const exportPng = () => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = 1800; c.height = 1040; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => b && download("circuit.png", b)); }; img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText())}`; };
  const printNow = () => { const w = window.open("", "_blank"); if (!w) return; w.document.write(`<!doctype html><title>Circuit</title><style>@page{size:landscape;margin:10mm}body{margin:0}svg{width:100%;height:auto}</style>${svgText()}<script>onload=()=>print()</script>`); w.document.close(); };
  const toggleFull = async () => { const n = !full; setFull(n); try { if (n && root.current?.requestFullscreen && !document.fullscreenElement) await root.current.requestFullscreen(); else if (!n && document.fullscreenElement) await document.exitFullscreen(); } catch { /* plein écran du navigateur refusé : la fenêtre entière est utilisée */ } };
  useEffect(() => { const f = () => { if (!document.fullscreenElement) setFull(false); }; document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); }, []);
  useEffect(() => {
    const el = svg.current; if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const [x, y] = toSvg(e); setView((v) => zoomAt(v, e.deltaY > 0 ? 1.12 : 1 / 1.12, x, y)); };
    el.addEventListener("wheel", onWheel, { passive: false }); return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (e) => {
      const el = e.target as HTMLElement | null;
      if (el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable)) return;
      if (!root.current?.contains(document.activeElement) && document.activeElement !== document.body) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), act = (f: () => void) => { e.preventDefault(); f(); };
      if (mod && k === "z" && !e.shiftKey) return act(undo);
      if (mod && (k === "y" || (k === "z" && e.shiftKey))) return act(redo);
      if (mod && k === "c") return act(copy);
      if (mod && k === "v") return act(paste);
      if (mod && k === "d") return act(() => { copy(); paste(); });
      if (mod && k === "a") return act(() => setSelIds(graph.parts.map((p) => p.id)));
      if (mod) return;
      if (k === "delete" || k === "backspace") return act(removeSel);
      if (k === "r") return act(rotate);
      if (k === "escape") { setPending(null); setSelIds([]); setSelWire(null); if (full) void toggleFull(); }
    };
  });
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);

  const menus: { label: string; id: string; items: MenuItem[] }[] = [
    { label: t("ed.m.file"), id: "file", items: [{ label: t("ed.exportSvg"), run: () => download("circuit.svg", new Blob([svgText()], { type: "image/svg+xml" })) }, { label: t("ed.exportPng"), run: exportPng }, { label: t("ed.print"), run: printNow }] },
    { label: t("ed.m.edit"), id: "edit", items: [{ label: t("ed.undo"), key: "Ctrl+Z", disabled: !hist.past.length, run: undo }, { label: t("ed.redo"), key: "Ctrl+Y", disabled: !hist.future.length, run: redo }, "-",
      { label: t("ed.copy"), key: "Ctrl+C", disabled: !selIds.length, run: copy }, { label: t("ed.paste"), key: "Ctrl+V", run: paste }, { label: t("ed.duplicate"), key: "Ctrl+D", disabled: !selIds.length, run: () => { copy(); paste(); } },
      { label: t("c.delete"), key: "Suppr", run: removeSel }, { label: t("ed.selectAll"), key: "Ctrl+A", run: () => setSelIds(graph.parts.map((p) => p.id)) }] },
    { label: t("ed.m.view"), id: "view", items: [{ label: t("ed.zoomIn"), run: () => setView((v) => zoomAt(v, 0.8, v.x + v.w / 2, v.y + v.h / 2)) }, { label: t("ed.zoomOut"), run: () => setView((v) => zoomAt(v, 1.25, v.x + v.w / 2, v.y + v.h / 2)) }, { label: t("ed.fit"), run: fit },
      { label: `${grid ? "✓ " : ""}${t("ed.grid")}`, run: () => setGrid(!grid) }, { label: `${libOpen ? "✓ " : ""}${t("ed.library")}`, run: () => setLibOpen(!libOpen) }, { label: t(full ? "ed.exitFull" : "ed.full"), run: () => void toggleFull() }] },
  ];
  const byId = new Map(graph.parts.map((p) => [p.id, p]));
  const canvasH = full ? "calc(100vh - 150px)" : "60vh";
  const wv = selected?.type === "V" ? parseWave(selected.value) : null;
  return (
    <div ref={root} tabIndex={-1} data-testid="electronics-workspace" data-full={full || undefined} className={full ? "fixed inset-0 z-50 flex flex-col gap-2 overflow-auto bg-[var(--bg)] p-2 outline-none" : "space-y-2 outline-none"}>
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-1" role="menubar">
        {/* eslint-disable-next-line react-hooks/refs -- les actions des menus ne s'exécutent qu'au clic */}
        {menus.map((m) => <Menu key={m.id} label={m.label} items={m.items} testId={`el-${m.id}`} />)}
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs" role="toolbar" aria-label={t("sch.palette")}>
        <ToolBtn on={!hand} onClick={() => setHand(false)}>⬚ {t("ed.tool.select")}</ToolBtn><ToolBtn on={hand} onClick={() => setHand(true)} data-testid="el-hand">✋ {t("ed.tool.hand")}</ToolBtn>
        <ToolBtn onClick={undo} disabled={!hist.past.length} data-testid="el-undo" aria-label={t("ed.undo")}>↶</ToolBtn><ToolBtn onClick={redo} disabled={!hist.future.length} data-testid="el-redo" aria-label={t("ed.redo")}>↷</ToolBtn>
        <ToolBtn onClick={copy} disabled={!selIds.length} data-testid="el-copy">{t("ed.copy")}</ToolBtn><ToolBtn onClick={paste} data-testid="el-paste">{t("ed.paste")}</ToolBtn>
        <ToolBtn disabled={!selIds.length} onClick={rotate} data-testid="el-rotate">⟳ {t("sch.rotate")}</ToolBtn>
        <ToolBtn disabled={!selIds.length && selWire == null} onClick={removeSel} className="text-[var(--danger)]" data-testid="el-delete">{t("c.delete")}</ToolBtn>
        <ToolBtn onClick={() => setView((v) => zoomAt(v, 0.8, v.x + v.w / 2, v.y + v.h / 2))} aria-label="zoom +">＋</ToolBtn><ToolBtn onClick={() => setView((v) => zoomAt(v, 1.25, v.x + v.w / 2, v.y + v.h / 2))} aria-label="zoom −">−</ToolBtn><ToolBtn onClick={fit}>{t("ed.fit")}</ToolBtn>
        <ToolBtn on={full} onClick={() => void toggleFull()} data-testid="el-fullscreen">⛶ {t(full ? "ed.exitFull" : "ed.full")}</ToolBtn>
        {!libOpen && <ToolBtn onClick={() => setLibOpen(true)}>☰ {t("ed.library")}</ToolBtn>}
      </div>
      <p className="text-xs text-[var(--fg-3)]">{pending ? t("sch.wiring", { pin: `${pending.part}.${pending.pin + 1}` }) : t("sch.help")}</p>
      <div className={`grid gap-3 ${libOpen ? "lg:grid-cols-[220px_minmax(0,1fr)_260px]" : "lg:grid-cols-[minmax(0,1fr)_260px]"}`}>
        {libOpen && (
          <div className="order-2 space-y-2 rounded-lg border border-[var(--line)] p-2 text-sm lg:order-none" data-testid="el-library">
            <div className="flex justify-between"><strong>{t("ed.library")}</strong><button type="button" className="text-xs underline" onClick={() => setLibOpen(false)}>{t("ed.collapse")}</button></div>
            {PART_GROUPS.map((g) => (
              <div key={g.label}><p className="mt-1 text-xs font-semibold text-[var(--fg-3)]">{g.label}</p>
                <div className="flex flex-wrap gap-1">{g.types.map((k) => <button key={k} type="button" draggable data-add={k} title={PART_INFO[k].unitHint || PART_INFO[k].label} onClick={() => add(k)}
                  onDragStart={(e) => { e.dataTransfer.setData("application/x-xx-part", k); }} className="rounded border border-[var(--line)] px-2 py-1 text-left text-xs hover:bg-[var(--panel-2)]">+ {PART_INFO[k].label}</button>)}</div></div>))}
            <p className="text-[10px] text-[var(--fg-3)]">{t("ed.dragHint")}</p>
          </div>)}
        <svg ref={svg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} data-testid="schematic-canvas" className={`order-1 w-full touch-none select-none rounded-lg border border-[var(--line)] bg-[var(--bg-2)] lg:order-none ${grid ? "grid-bg" : ""}`} style={{ height: canvasH, cursor: hand ? "grab" : "default" }}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const k = e.dataTransfer.getData("application/x-xx-part") as PartType; if (PART_INFO[k]) add(k, toSvg(e)); }}
          onPointerMove={(e) => {
            const g = drag.current, [x, y] = toSvg(e);
            if (!g) { if (band) setBand({ ...band, x1: x, y1: y }); return; }
            if (g.kind === "pan") { const k = g.v.w / (svg.current?.getBoundingClientRect().width || 1); setView({ ...g.v, x: g.v.x - (e.clientX - g.cx) * k, y: g.v.y - (e.clientY - g.cy) * k }); return; }
            const dx = snap(x - g.sx), dy = snap(y - g.sy);
            emit({ ...g.base, parts: g.base.parts.map((p) => (g.ids.includes(p.id) ? { ...p, x: p.x + dx, y: p.y + dy } : p)) });
          }}
          onPointerUp={() => {
            const g = drag.current; drag.current = null;
            if (g && g.kind === "parts" && graph !== g.base) setHist((h) => ({ past: [...h.past, g.base].slice(-200), present: graph, future: [] }));
            if (band) { const r = normRect(band.x0, band.y0, band.x1, band.y1); if (r.w > 4 || r.h > 4) { const ids = graph.parts.filter((p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h).map((p) => p.id); setSelIds((s) => (band.add ? [...new Set([...s, ...ids])] : ids)); } setBand(null); }
          }}
          onPointerDown={(e) => {
            if (e.target !== svg.current) return;
            root.current?.focus();
            try { svg.current?.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique */ }
            if (hand || e.button === 1) { drag.current = { kind: "pan", cx: e.clientX, cy: e.clientY, v: view }; return; }
            setSelWire(null); setPending(null); if (!e.shiftKey) setSelIds([]);
            const [x, y] = toSvg(e); setBand({ x0: x, y0: y, x1: x, y1: y, add: e.shiftKey });
          }}>
          {graph.wires.map((w, i) => {
            const a = byId.get(w.a.part), b = byId.get(w.b.part);
            if (!a || !b) return null;
            const [x1, y1] = pinPos(a, w.a.pin), [x2, y2] = pinPos(b, w.b.pin);
            return <path key={i} data-wire={i} d={`M${x1} ${y1} L${x2} ${y1} L${x2} ${y2}`} fill="none" stroke={selWire === i ? "var(--cyan)" : "var(--ok)"} strokeWidth={selWire === i ? 3 : 2}
              onPointerDown={(e) => { e.stopPropagation(); setSelWire(i); setSelIds([]); }} className="cursor-pointer" />;
          })}
          {graph.parts.map((p) => { const on = selIds.includes(p.id); return (
            <g key={p.id} data-part={p.id} data-selected={on || undefined}>
              <g transform={`translate(${p.x} ${p.y}) rotate(${p.type === "GND" ? 0 : p.rot})`} className={hand ? "" : "cursor-move"}
                onPointerDown={(e) => {
                  e.stopPropagation(); root.current?.focus();
                  if (hand) { drag.current = { kind: "pan", cx: e.clientX, cy: e.clientY, v: view }; return; }
                  let ids = selIds;
                  if (e.shiftKey) { ids = on ? selIds.filter((x) => x !== p.id) : [...selIds, p.id]; setSelIds(ids); } else if (!on) { ids = [p.id]; setSelIds(ids); }
                  setSelWire(null);
                  const [x, y] = toSvg(e); if (ids.includes(p.id)) { drag.current = { kind: "parts", ids, sx: x, sy: y, base: graph }; try { svg.current?.setPointerCapture(e.pointerId); } catch { /* */ } }
                }}>
                <rect x={-42} y={-42} width={84} height={84} fill="transparent" />
                <Symbol p={p} selected={on} />
              </g>
              {p.type !== "LBL" && <text x={p.x} y={p.y - (PART_INFO[p.type].pins === 3 ? 46 : 22)} fontSize={11} textAnchor="middle" fill="var(--fg-2)" pointerEvents="none">{p.type === "GND" ? "0" : `${p.id}${p.value && p.type !== "AM" ? ` ${p.value.length > 26 ? `${p.value.slice(0, 24)}…` : p.value}` : ""}`}</text>}
              {Array.from({ length: PART_INFO[p.type].pins }, (_, pin) => {
                const [x, y] = pinPos(p, pin), active = pending?.part === p.id && pending.pin === pin;
                return (
                  <g key={pin}>
                    <circle data-pin={`${p.id}:${pin}`} cx={x} cy={y} r={6} fill={active ? "var(--cyan)" : "var(--panel-2)"} stroke="var(--cyan)" strokeWidth={1.5} className="cursor-crosshair"
                      onPointerDown={(e) => { e.stopPropagation(); clickPin(p.id, pin); }}><title>{PART_INFO[p.type].pinNames?.[pin] ?? `${pin + 1}`}</title></circle>
                    {p.type !== "GND" && p.type !== "LBL" && <text x={x + 7} y={y + 14} fontSize={9} fill="var(--violet)" pointerEvents="none">{nodeMap.get(`${p.id}:${pin}`)}</text>}
                  </g>
                );
              })}
            </g>); })}
          {band && (() => { const r = normRect(band.x0, band.y0, band.x1, band.y1); return <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="var(--cyan)" fillOpacity={0.08} stroke="var(--cyan)" strokeDasharray="5 3" pointerEvents="none" />; })()}
        </svg>
        <div className="order-3 space-y-3 lg:order-none">
          {selected ? (
            <div className="space-y-2 rounded-lg border border-[var(--line)] p-3 text-sm" data-testid="inspector">
              <div className="font-semibold">{selected.id} — {PART_INFO[selected.type].label}</div>
              {selected.type !== "GND" && <Field label={t("el.ref")}><Input name="part-id" defaultValue={selected.id} key={selected.id} onBlur={(e) => rename(selected.id, e.target.value.trim())} /></Field>}
              {PART_INFO[selected.type].pinNames && <ul className="text-xs text-[var(--fg-3)]">{PART_INFO[selected.type].pinNames!.map((n, i) => <li key={n}>{i + 1}. {n} → <span className="font-mono">{nodeMap.get(`${selected.id}:${i}`)}</span></li>)}</ul>}
              {!["GND", "D", "Q", "QP", "M", "MP", "AM"].includes(selected.type) && <Field label={selected.type === "LBL" ? t("el.netName") : t("c.value")} hint={PART_INFO[selected.type].unitHint}><Input name="part-value" value={selected.value} onChange={(e) => update(selected.id, { value: e.target.value })} /></Field>}
              {selected.type === "AM" && <p className="text-xs text-[var(--fg-3)]">{PART_INFO.AM.unitHint}</p>}
              {selected.type === "D" && <p className="text-xs text-[var(--fg-3)]">{PART_INFO.D.unitHint}. {t("sch.diodeModel")}</p>}
              {PART_INFO[selected.type].modelKind || selected.type === "D" ? <Field label={t("el.model")} hint={PART_INFO[selected.type].modelHint ?? t("el.modelHint")}><Input name="part-model" value={selected.model ?? ""} placeholder="BF=200 IS=1e-14" onChange={(e) => update(selected.id, { model: e.target.value || undefined })} /></Field> : null}
              {selected.type === "V" && (
                <div className="rounded border border-[var(--line)] p-2" data-testid="function-generator">
                  <p className="text-xs font-semibold">{t("el.gen")}</p>
                  <div className="grid grid-cols-2 gap-1">
                    <Select aria-label={t("el.gen.kind")} name="gen-kind" value={wave.kind} onChange={(e) => setWave({ ...wave, kind: e.target.value as Wave["kind"] })}>{(["dc", "sine", "square", "triangle", "pulse"] as const).map((k) => <option key={k} value={k}>{t(`el.wave.${k}`)}</option>)}</Select>
                    <Input aria-label={t("el.gen.amp")} name="gen-amp" placeholder={t("el.gen.amp")} inputMode="decimal" value={String(wave.amplitude)} onChange={(e) => setWave({ ...wave, amplitude: Number(e.target.value.replace(",", ".")) || 0 })} />
                    <Input aria-label={t("el.gen.offset")} name="gen-offset" placeholder={t("el.gen.offset")} inputMode="decimal" value={String(wave.offset)} onChange={(e) => setWave({ ...wave, offset: Number(e.target.value.replace(",", ".")) || 0 })} />
                    <Input aria-label={t("el.gen.freq")} name="gen-freq" placeholder={t("el.gen.freq")} inputMode="decimal" value={String(wave.frequency)} onChange={(e) => setWave({ ...wave, frequency: Number(e.target.value.replace(",", ".")) || 0 })} />
                    {wave.kind === "pulse" && <Input aria-label={t("el.gen.duty")} placeholder={t("el.gen.duty")} inputMode="decimal" value={String(wave.duty ?? 0.5)} onChange={(e) => setWave({ ...wave, duty: Number(e.target.value.replace(",", ".")) || 0.5 })} />}
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!wave.ac} onChange={(e) => setWave({ ...wave, ac: e.target.checked })} />AC 1 (Bode)</label>
                  </div>
                  <Btn kind="ghost" className="mt-1" data-testid="gen-apply" onClick={() => { try { update(selected.id, { value: waveToSource(wave) }); } catch { /* fréquence nulle refusée */ } }}>{t("el.gen.apply")}</Btn>
                  {wv && <p className="mt-1 text-[11px] text-[var(--fg-3)]">{t("el.gen.current")} {wv.kind === "dc" ? `DC ${wv.offset} V` : `${wv.amplitude} V, ${wv.frequency} Hz`}</p>}
                </div>)}
              {selected.type !== "GND" && <div className="flex gap-1 text-xs">{[0, 90, 180, 270].map((r) => <ToolBtn key={r} on={selected.rot === r} onClick={() => update(selected.id, { rot: r })}>{r}°</ToolBtn>)}</div>}
            </div>
          ) : selIds.length > 1 ? <p className="text-sm" data-testid="el-multi">{t("ed.nSelected", { n: selIds.length })}</p> : <p className="text-xs text-[var(--fg-3)]">{t("sch.selectHint")}</p>}
          <div className="rounded-lg border border-[var(--line)] p-3 text-sm" data-testid="erc">
            <div className="mb-1 font-semibold">{t("sch.erc")}</div>
            {!issues.length ? <p className="text-[var(--ok)]">✓ {t("sch.ercOk")}</p> : (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-xs">{issues.map((i, k) => <li key={k} className={i.level === "error" ? "text-[var(--danger)]" : "text-[var(--warn)]"}>{i.level === "error" ? "✕" : "!"} {i.message}</li>)}</ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
