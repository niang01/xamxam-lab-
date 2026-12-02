"use client";
/**
 * Éditeur de circuit imprimé : carte issue d'un schéma électronique enregistré (netlist), placement des empreintes
 * (déplacement, rotation, aimantation au pas de 1,27 mm), routage manuel de pistes sur deux couches avec vias, chevelu
 * des connexions restantes, contrôle des règles de conception (DRC) en direct, exports de fabrication (Gerber,
 * perçage, KiCad, nomenclature), enregistrement versionné ; routage automatique (Lee/A*, deux faces, vias) et plans de
 * masse (zones isolées des autres équipotentielles, îlots supprimés).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "./providers";
import { Btn, Card, ErrorBox, Field, Input, Pill, Select } from "./ui";
import { ToolBtn } from "./editor/Menu";
import { useData } from "@/lib/client/hooks";
import { api, post, put } from "@/lib/client/api";
import { DEFAULT_RULES, FOOTPRINTS, boardFromSchematic, connectivity, drc, footprint, padPos, ratsnest, zoneFill, type Board, type Layer, type Placed } from "@/lib/pcb/board";
import { autoroute } from "@/lib/pcb/autoroute";
import { fabricationZip, kicadPcb } from "@/lib/pcb/fab";
import type { Graph } from "@/lib/spice/netlist";

const GRID = 1.27, FINE = 0.635;
const snap = (v: number, g: number) => Math.round(v / g) * g;
const EMPTY: Board = { width: 60, height: 40, components: [], nets: [], tracks: [], vias: [], rules: { ...DEFAULT_RULES } };
function dl(name: string, data: BlobPart, type: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_"); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

export function PcbEditor() {
  const t = useT();
  const [b, setB] = useState<Board>(EMPTY);
  const [tool, setTool] = useState<"select" | "route" | "via">("select");
  const [layer, setLayer] = useState<Layer>("F.Cu");
  const [width, setWidth] = useState("0.4");
  const [sel, setSel] = useState<{ kind: "comp"; ref: string } | { kind: "track"; i: number } | { kind: "via"; i: number } | null>(null);
  const [route, setRoute] = useState<{ net: string; points: [number, number][] } | null>(null);
  const [mouse, setMouse] = useState<[number, number] | null>(null);
  const [zoneNet, setZoneNet] = useState(""); const [zoneLayer, setZoneLayer] = useState<Layer>("B.Cu");
  const [title, setTitle] = useState(""); const [id, setId] = useState<string | null>(null); const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null);
  const { data: schematics } = useData<{ items: { id: string; title: string; lab: string; version: number }[] }>("/api/schematics");
  const { data: boards, reload } = useData<{ items: { id: string; title: string; version: number }[] }>("/api/pcb");
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ ref: string; dx: number; dy: number } | null>(null);
  const issues = useMemo(() => drc(b), [b]);
  const rats = useMemo(() => ratsnest(b), [b]);
  const conn = useMemo(() => connectivity(b), [b]);
  const netOf = useMemo(() => { const m = new Map<string, string>(); for (const n of b.nets) for (const p of n.pads) m.set(p, n.name); return m; }, [b.nets]);
  const M = 4, vb = `${-M} ${-M} ${b.width + 2 * M} ${b.height + 2 * M}`;
  const pt = (e: { clientX: number; clientY: number }) => { const m = svg.current!.getScreenCTM()!.inverse(); const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [q.x, q.y] as [number, number]; };
  const padAt = (x: number, y: number) => { for (const c of b.components) for (const p of footprint(c.footprint).pads) { const [px, py] = padPos(c, p); if (Math.hypot(px - x, py - y) <= Math.max(p.w, p.h) / 2) return { ref: `${c.ref}.${p.num}`, xy: [px, py] as [number, number] }; } return null; };

  async function fromSchematic(sid: string) {
    setErr(null);
    try { const s = await api<{ graph: Graph; title: string }>(`/api/schematics/${sid}`); setB(boardFromSchematic(s.graph)); setTitle(`Carte — ${s.title}`); setId(null); setSel(null); }
    catch (e) { setErr(e); }
  }
  async function open(bid: string) { try { const r = await api<{ id: string; title: string; board: Board }>(`/api/pcb/${bid}`); setB(r.board); setTitle(r.title); setId(r.id); } catch (e) { setErr(e); } }
  async function save() {
    setErr(null);
    try {
      if (id) { const r = await put<{ version: number }>(`/api/pcb/${id}`, { title: title || "Carte", board: b }); setMsg(t("dia.savedV", { v: r.version })); }
      else { const r = await post<{ id: string }>("/api/pcb", { title: title || "Carte", board: b }); setId(r.id); setMsg(t("dia.savedV", { v: 1 })); }
      reload();
    } catch (e) { setErr(e); }
  }
  const finishRoute = (r: { net: string; points: [number, number][] }) => { if (r.points.length >= 2) setB((x) => ({ ...x, tracks: [...x.tracks, { net: r.net, layer, width: Number(width) || 0.4, points: r.points }] })); setRoute(null); };
  const onDown = (e: React.PointerEvent) => {
    const [x, y] = pt(e);
    if (tool === "route") {
      const pad = padAt(x, y);
      if (!route) { if (pad && netOf.get(pad.ref)) setRoute({ net: netOf.get(pad.ref)!, points: [pad.xy] }); return; }
      if (pad && netOf.get(pad.ref) === route.net) { finishRoute({ ...route, points: [...route.points, pad.xy] }); return; }
      setRoute({ ...route, points: [...route.points, [snap(x, FINE), snap(y, FINE)]] }); return;
    }
    if (tool === "via") { const net = route?.net ?? (sel?.kind === "track" ? b.tracks[sel.i].net : null); if (net) setB((v) => ({ ...v, vias: [...v.vias, { net, x: snap(x, FINE), y: snap(y, FINE), diameter: 0.8, drill: 0.4 }] })); return; }
    setSel(null);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "Escape") { if (route) finishRoute(route); setTool("select"); }
      if (e.key.toLowerCase() === "r" && sel?.kind === "comp") setB((x) => ({ ...x, components: x.components.map((c) => (c.ref === sel.ref ? { ...c, rot: (((c.rot + 90) % 360) as Placed["rot"]) } : c)) }));
      if (e.key.toLowerCase() === "v" && route) { const last = route.points[route.points.length - 1]; setB((x) => ({ ...x, vias: [...x.vias, { net: route.net, x: last[0], y: last[1], diameter: 0.8, drill: 0.4 }] })); finishRoute(route); setRoute({ net: route.net, points: [last] }); setLayer((l) => (l === "F.Cu" ? "B.Cu" : "F.Cu")); }
      if ((e.key === "Delete" || e.key === "Backspace") && sel) { setB((x) => sel.kind === "track" ? { ...x, tracks: x.tracks.filter((_, i) => i !== sel.i) } : sel.kind === "via" ? { ...x, vias: x.vias.filter((_, i) => i !== sel.i) } : x); setSel(null); }
    };
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  });
  const selComp = sel?.kind === "comp" ? b.components.find((c) => c.ref === sel.ref) : null;
  const errors = issues.filter((i) => i.level === "error");
  return (
    <div className="space-y-3" data-testid="pcb-editor">
      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("pcb.fromSchematic")}><Select name="pcb-schematic" value="" onChange={(e) => e.target.value && fromSchematic(e.target.value)} className="!w-auto"><option value="">…</option>{schematics?.items.filter((s) => s.lab === "electronics").map((s) => <option key={s.id} value={s.id}>{s.title} (v{s.version})</option>)}</Select></Field>
          <Field label={t("c.title")}><Input name="pcb-title" value={title} onChange={(e) => setTitle(e.target.value)} className="!w-56" /></Field>
          <Btn onClick={save} data-testid="pcb-save">{t("c.save")}</Btn>
          <Select aria-label={t("dia.open")} value="" onChange={(e) => e.target.value && open(e.target.value)} className="!w-auto"><option value="">{t("dia.open")}…</option>{boards?.items.map((x) => <option key={x.id} value={x.id}>{x.title} (v{x.version})</option>)}</Select>
          <Field label={t("pcb.size")}><div className="flex gap-1"><Input name="pcb-w" inputMode="decimal" value={String(b.width)} onChange={(e) => setB({ ...b, width: Number(e.target.value) || b.width })} className="!w-16" /><Input name="pcb-h" inputMode="decimal" value={String(b.height)} onChange={(e) => setB({ ...b, height: Number(e.target.value) || b.height })} className="!w-16" /></div></Field>
          {msg && <Pill tone="ok">{msg}</Pill>}
        </div>
        <ErrorBox error={err} />
      </Card>
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <ToolBtn on={tool === "select"} onClick={() => setTool("select")} data-testid="pcb-tool-select">⬚ {t("ed.tool.select")}</ToolBtn>
        <ToolBtn on={tool === "route"} onClick={() => setTool("route")} data-testid="pcb-tool-route">╱ {t("pcb.route")}</ToolBtn>
        <ToolBtn on={tool === "via"} onClick={() => setTool("via")}>◎ Via</ToolBtn>
        <ToolBtn on={layer === "F.Cu"} onClick={() => setLayer("F.Cu")} data-testid="pcb-layer-f">F.Cu</ToolBtn><ToolBtn on={layer === "B.Cu"} onClick={() => setLayer("B.Cu")} data-testid="pcb-layer-b">B.Cu</ToolBtn>
        <label className="flex items-center gap-1">{t("pcb.width")}<Input name="pcb-track-w" value={width} onChange={(e) => setWidth(e.target.value)} className="!w-16" /></label>
        <Btn kind="ghost" disabled={!route} onClick={() => route && finishRoute(route)}>{t("pcb.endRoute")}</Btn>
        <Btn kind="ghost" data-testid="pcb-autoroute" disabled={!b.components.length || conn.complete} onClick={() => {
          setErr(null);
          try { const r = autoroute(b, { grid: 0.127, width: Number(width) || b.rules.trackMin }); setB(r.board); setMsg(t("pcb.autoDone", { n: r.routed.length, v: r.routed.reduce((s2, x) => s2 + x.vias, 0), f: r.failed.length }) + (r.failed.length ? ` — ${r.failed.map((x) => `${x.net} (${x.from} → ${x.to})`).join(", ")}` : "")); }
          catch (e) { setErr(e); }
        }}>⚡ {t("pcb.autoroute")}</Btn>
        <span className="ml-2" data-testid="pcb-status">{conn.complete ? <Pill tone="ok">{t("pcb.routed")}</Pill> : <Pill tone="warn">{t("pcb.unrouted", { n: conn.unrouted.length })}</Pill>} {errors.length ? <Pill tone="danger">DRC : {errors.length}</Pill> : <Pill tone="ok">DRC ✓</Pill>}</span>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
        <svg ref={svg} viewBox={vb} className="h-[60vh] w-full touch-none select-none rounded-lg border border-[var(--line)] bg-[#0b1d16]" data-testid="pcb-canvas"
          onPointerDown={onDown}
          onPointerMove={(e) => { const p = pt(e); setMouse(p); const d = drag.current; if (d) setB((x) => ({ ...x, components: x.components.map((c) => (c.ref === d.ref ? { ...c, x: snap(p[0] - d.dx, GRID), y: snap(p[1] - d.dy, GRID) } : c)) })); }}
          onPointerUp={() => { drag.current = null; }}>
          <rect x={0} y={0} width={b.width} height={b.height} fill="#14532d" stroke="#facc15" strokeWidth={0.15} />
          {(b.zones ?? []).map((z, zi) => <g key={`z${zi}`} data-zone={`${z.net}-${z.layer}`} pointerEvents="none" fill={z.layer === "F.Cu" ? "#ef4444" : "#3b82f6"} fillOpacity={0.28}>{zoneFill(b, z).rects.map((r, k) => <rect key={k} x={r[0]} y={r[1]} width={r[2] - r[0]} height={r[3] - r[1]} />)}</g>)}
          {b.tracks.map((tr, i) => <polyline key={`t${i}`} data-track={i} points={tr.points.map((p) => p.join(",")).join(" ")} fill="none" stroke={tr.layer === "F.Cu" ? "#ef4444" : "#3b82f6"} strokeOpacity={0.85} strokeWidth={tr.width} strokeLinecap="round" strokeLinejoin="round"
            onPointerDown={(e) => { if (tool !== "select") return; e.stopPropagation(); setSel({ kind: "track", i }); }} className={sel?.kind === "track" && sel.i === i ? "outline" : ""} />)}
          {b.components.map((c) => { const fp = footprint(c.footprint), r = c.rot, [x0, y0, x1, y1] = fp.body; return (
            <g key={c.ref} data-pcb-comp={c.ref}>
              <g transform={`translate(${c.x} ${c.y}) rotate(${r})`} onPointerDown={(e) => { if (tool !== "select") return; e.stopPropagation(); const p = pt(e); drag.current = { ref: c.ref, dx: p[0] - c.x, dy: p[1] - c.y }; setSel({ kind: "comp", ref: c.ref }); }} style={{ cursor: tool === "select" ? "move" : "crosshair" }}>
                <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="none" stroke={sel?.kind === "comp" && sel.ref === c.ref ? "#22d3ee" : "#f8fafc"} strokeWidth={0.15} />
                {fp.pads.map((p) => p.shape === "circle" ? <circle key={p.num} data-pad={`${c.ref}.${p.num}`} cx={p.x} cy={p.y} r={p.w / 2} fill="#d4a017" /> : <rect key={p.num} data-pad={`${c.ref}.${p.num}`} x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} rx={p.shape === "oval" ? Math.min(p.w, p.h) / 2 : 0} fill="#d4a017" />)}
                {fp.pads.filter((p) => p.drill).map((p) => <circle key={`h${p.num}`} cx={p.x} cy={p.y} r={p.drill! / 2} fill="#0b1d16" pointerEvents="none" />)}
              </g>
              <text x={c.x} y={c.y - 2} fontSize={1.4} fill="#f8fafc" pointerEvents="none">{c.ref}</text>
            </g>); })}
          {b.vias.map((v, i) => <g key={`v${i}`} data-via={i} onPointerDown={(e) => { if (tool !== "select") return; e.stopPropagation(); setSel({ kind: "via", i }); }}><circle cx={v.x} cy={v.y} r={v.diameter / 2} fill="#a3a3a3" /><circle cx={v.x} cy={v.y} r={v.drill / 2} fill="#0b1d16" /></g>)}
          {rats.map((r, i) => <line key={`r${i}`} data-rat={i} x1={r.a[0]} y1={r.a[1]} x2={r.c[0]} y2={r.c[1]} stroke="#e2e8f0" strokeWidth={0.08} strokeDasharray="0.4 0.3" pointerEvents="none" />)}
          {route && mouse && <polyline points={[...route.points, [snap(mouse[0], FINE), snap(mouse[1], FINE)]].map((p) => p.join(",")).join(" ")} fill="none" stroke={layer === "F.Cu" ? "#fca5a5" : "#93c5fd"} strokeWidth={Number(width) || 0.4} strokeOpacity={0.6} pointerEvents="none" />}
          {issues.filter((i) => i.level === "error" && i.at).map((i, k) => <circle key={`d${k}`} cx={i.at![0]} cy={i.at![1]} r={0.9} fill="none" stroke="#f97316" strokeWidth={0.2} pointerEvents="none" />)}
        </svg>
        <div className="space-y-2 text-sm">
          {selComp && (
            <div className="rounded-lg border border-[var(--line)] p-2" data-testid="pcb-props">
              <p className="font-semibold">{selComp.ref} {selComp.value ? `— ${selComp.value}` : ""}</p>
              <Field label={t("pcb.footprint")}><Select name="pcb-fp" value={selComp.footprint} onChange={(e) => setB({ ...b, components: b.components.map((c) => (c.ref === selComp.ref ? { ...c, footprint: e.target.value } : c)) })}>{FOOTPRINTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
              <p className="text-xs text-[var(--fg-3)]">{footprint(selComp.footprint).description}</p>
              <div className="mt-1 flex gap-1 text-xs">{([0, 90, 180, 270] as const).map((r) => <ToolBtn key={r} on={selComp.rot === r} onClick={() => setB({ ...b, components: b.components.map((c) => (c.ref === selComp.ref ? { ...c, rot: r } : c)) })}>{r}°</ToolBtn>)}</div>
            </div>)}
          <div className="rounded-lg border border-[var(--line)] p-2 text-xs" data-testid="pcb-zones">
            <strong>{t("pcb.zones")}</strong>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <Select name="pcb-zone-net" value={zoneNet} onChange={(e) => setZoneNet(e.target.value)} className="!w-28"><option value="">—</option>{b.nets.map((n) => <option key={n.name} value={n.name}>{n.name}</option>)}</Select>
              <Select name="pcb-zone-layer" value={zoneLayer} onChange={(e) => setZoneLayer(e.target.value as Layer)} className="!w-20"><option value="B.Cu">B.Cu</option><option value="F.Cu">F.Cu</option></Select>
              <Btn kind="ghost" disabled={!zoneNet || (b.zones ?? []).some((z) => z.layer === zoneLayer)} onClick={() => setB({ ...b, zones: [...(b.zones ?? []), { net: zoneNet, layer: zoneLayer }] })} data-testid="pcb-zone-add">{t("pcb.zoneAdd")}</Btn>
            </div>
            <ul className="mt-1 space-y-0.5">{(b.zones ?? []).map((z, zi) => { const f = zoneFill(b, z); return (
              <li key={zi} className="flex items-center justify-between gap-1" data-zone-item={z.net}><span>{z.net} · {z.layer} · {(f.area / 100).toFixed(1)} cm²{f.removedIslands ? ` · ${t("pcb.islands", { n: f.removedIslands })}` : ""}</span>
                <button type="button" className="text-[var(--danger)]" aria-label={t("c.delete")} onClick={() => setB({ ...b, zones: (b.zones ?? []).filter((_, k) => k !== zi) })}>✕</button></li>); })}</ul>
            <p className="mt-1 text-[11px] text-[var(--fg-3)]">{t("pcb.zoneHelp")}</p>
          </div>
          <div className="rounded-lg border border-[var(--line)] p-2" data-testid="pcb-rules">
            <p className="text-xs font-semibold">{t("pcb.rules")}</p>
            {(["clearance", "trackMin", "drillMin", "edgeClearance"] as const).map((k) => <label key={k} className="mt-1 flex items-center justify-between gap-1 text-xs">{t(`pcb.r.${k}`)}<Input name={`rule-${k}`} inputMode="decimal" value={String(b.rules[k])} onChange={(e) => setB({ ...b, rules: { ...b.rules, [k]: Number(e.target.value) || b.rules[k] } })} className="!w-16" /></label>)}
          </div>
          <div className="rounded-lg border border-[var(--line)] p-2" data-testid="pcb-drc">
            <p className="text-xs font-semibold">DRC ({issues.length})</p>
            <ul className="max-h-48 list-disc overflow-y-auto pl-4 text-xs">{issues.map((i, k) => <li key={k} className={i.level === "error" ? "text-[var(--danger)]" : "text-[var(--warn)]"}>{i.text}</li>)}</ul>
          </div>
          <div className="flex flex-wrap gap-1">
            <Btn kind="ghost" data-testid="pcb-gerber" disabled={!b.components.length} onClick={() => dl(`${title || "carte"}-fabrication.zip`, fabricationZip(b, "carte") as BlobPart, "application/zip")}>{t("pcb.gerber")}</Btn>
            <Btn kind="ghost" data-testid="pcb-kicad" disabled={!b.components.length} onClick={() => dl(`${title || "carte"}.kicad_pcb`, kicadPcb(b), "text/plain")}>KiCad (.kicad_pcb)</Btn>
          </div>
          <p className="text-[11px] text-[var(--fg-3)]">{t("pcb.help")}</p>
        </div>
      </div>
    </div>
  );
}
