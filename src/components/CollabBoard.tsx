"use client";
/**
 * Tableau blanc et compte rendu partagés d'un projet, en édition simultanée (CRDT Yjs) : chaque modification est
 * envoyée au serveur et les modifications des autres membres sont reçues toutes les secondes ; les éditions
 * concurrentes convergent sans perte (propriété des CRDT). Lecture seule pour le rôle « lecteur ».
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import { useT } from "./providers";
import { Btn, Card, ErrorBox, Pill, Textarea } from "./ui";
import { ToolBtn } from "./editor/Menu";
import { api, post } from "@/lib/client/api";

type Shape = { type: "note" | "rect" | "line" | "pen"; x: number; y: number; w: number; h: number; color: string; text?: string; points?: [number, number][]; by?: string };
const COLORS = ["#fde68a", "#bbf7d0", "#bfdbfe", "#fecaca", "#e9d5ff", "#1f2937"];
const b64 = (u: Uint8Array) => { let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rid = () => Math.random().toString(36).slice(2, 10);
/** Yjs n'encode pas `undefined` : propriétés absentes retirées avant écriture. */
const clean = (o: Shape): Shape => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Shape;

/** Synchronisation d'un document Yjs avec /api/collab (envoi groupé, réception par interrogation). */
function useSharedDoc(docKey: string, canWrite: boolean) {
  const doc = useMemo(() => new Y.Doc(), [docKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [status, setStatus] = useState<"sync" | "ok" | "offline">("sync");
  const [err, setErr] = useState<unknown>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    let alive = true, last = 0, queue: Uint8Array[] = [], sending = false;
    const onUpdate = (u: Uint8Array, origin: unknown) => { if (origin !== "remote" && canWrite) queue.push(u); bump((x) => x + 1); };
    doc.on("update", onUpdate);
    const flush = async () => {
      if (sending || !queue.length) return;
      sending = true; const batch = queue; queue = [];
      try { await post("/api/collab", { doc: docKey, update: b64(Y.mergeUpdates(batch)) }); setStatus("ok"); }
      catch (e) { queue = [...batch, ...queue]; setStatus("offline"); setErr(e); } finally { sending = false; }
    };
    const pull = async () => {
      try {
        const r = await api<{ items: { id: number; data: string }[] }>(`/api/collab?doc=${encodeURIComponent(docKey)}&apres=${last}`);
        if (!alive) return;
        for (const it of r.items) { Y.applyUpdate(doc, unb64(it.data), "remote"); last = it.id; }
        setStatus("ok");
      } catch (e) { if (alive) { setStatus("offline"); setErr(e); } }
    };
    void pull();
    const a = setInterval(pull, 1000), b = setInterval(flush, 400);
    return () => { alive = false; clearInterval(a); clearInterval(b); void flush(); doc.off("update", onUpdate); };
  }, [doc, docKey, canWrite]);
  return { doc, status, err };
}

export function CollabBoard({ projectId, canWrite, me }: { projectId: string; canWrite: boolean; me: string }) {
  const t = useT();
  const { doc, status, err } = useSharedDoc(`projet:${projectId}:tableau`, canWrite);
  const store = doc.getMap<Shape>("shapes"), notes = doc.getText("notes");
  const shapes = { get: (k: string) => store.get(k), set: (k: string, v: Shape) => store.set(k, clean(v)), delete: (k: string) => store.delete(k), entries: () => store.entries() };
  const [tool, setTool] = useState<"select" | Shape["type"]>("select");
  const [color, setColor] = useState(COLORS[0]);
  const [sel, setSel] = useState<string | null>(null);
  const draft = useRef<{ id: string; x0: number; y0: number } | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const pt = (e: { clientX: number; clientY: number }): [number, number] => { const m = svg.current!.getScreenCTM()!.inverse(); const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [Math.round(p.x), Math.round(p.y)]; };
  const all = [...shapes.entries()];
  const down = (e: React.PointerEvent) => {
    if (!canWrite) return;
    const [x, y] = pt(e);
    if (tool === "select") { setSel(null); return; }
    const id = rid();
    if (tool === "note") { shapes.set(id, { type: "note", x, y, w: 160, h: 110, color, text: t("cb.newNote"), by: me }); setSel(id); setTool("select"); return; }
    shapes.set(id, { type: tool, x, y, w: 0, h: 0, color: tool === "rect" ? color : "#1f2937", points: tool === "pen" ? [[x, y]] : undefined, by: me });
    draft.current = { id, x0: x, y0: y };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const [x, y] = pt(e);
    const d = draft.current;
    if (d) {
      const s = shapes.get(d.id); if (!s) return;
      if (s.type === "pen") shapes.set(d.id, { ...s, points: [...(s.points ?? []), [x, y]] });
      else shapes.set(d.id, { ...s, x: s.type === "line" ? d.x0 : Math.min(d.x0, x), y: s.type === "line" ? d.y0 : Math.min(d.y0, y), w: s.type === "line" ? x - d.x0 : Math.abs(x - d.x0), h: s.type === "line" ? y - d.y0 : Math.abs(y - d.y0) });
    }
    const g = drag.current;
    if (g) { const s = shapes.get(g.id); if (s) { const nx = x - g.dx, ny = y - g.dy, ddx = nx - s.x, ddy = ny - s.y; shapes.set(g.id, { ...s, x: nx, y: ny, points: s.points?.map(([px, py]) => [px + ddx, py + ddy]) }); } }
  };
  const up = () => { draft.current = null; drag.current = null; };
  const selShape = sel ? shapes.get(sel) : undefined;
  // Compte rendu partagé : différence minimale (préfixe et suffixe communs) appliquée au texte Yjs.
  const onNotes = (v: string) => {
    const old = notes.toString(); let a = 0; while (a < old.length && a < v.length && old[a] === v[a]) a++;
    let b = 0; while (b < old.length - a && b < v.length - a && old[old.length - 1 - b] === v[v.length - 1 - b]) b++;
    doc.transact(() => { if (old.length - a - b > 0) notes.delete(a, old.length - a - b); if (v.length - a - b > 0) notes.insert(a, v.slice(a, v.length - b)); });
  };
  return (
    <Card title={t("cb.title")} testId="collab-board">
      <div className="mb-2 flex flex-wrap items-center gap-1 text-xs">
        <Pill tone={status === "ok" ? "ok" : status === "offline" ? "danger" : "info"}>{t(`cb.st.${status}`)}</Pill>
        {!canWrite && <Pill tone="warn">{t("cb.readOnly")}</Pill>}
        {canWrite && <>
          {(["select", "note", "rect", "line", "pen"] as const).map((k) => <ToolBtn key={k} on={tool === k} onClick={() => setTool(k)} data-testid={`cb-tool-${k}`}>{t(`cb.tool.${k}`)}</ToolBtn>)}
          {COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setColor(c)} className={`h-5 w-5 rounded-full border ${color === c ? "ring-2 ring-[var(--cyan)]" : ""}`} style={{ background: c }} />)}
        </>}
        <span className="ml-auto text-[var(--fg-3)]" data-testid="cb-count">{t("cb.count", { n: all.length })}</span>
      </div>
      <svg ref={svg} viewBox="0 0 1200 700" className="h-[55vh] w-full touch-none select-none rounded-lg border border-[var(--line)] bg-white" data-testid="cb-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
        {all.map(([id, s]) => {
          const on = sel === id, grab = (e: React.PointerEvent) => { if (!canWrite || tool !== "select") return; e.stopPropagation(); const [x, y] = pt(e); drag.current = { id, dx: x - s.x, dy: y - s.y }; setSel(id); };
          if (s.type === "note") return (
            <g key={id} data-shape={id} data-text={s.text} onPointerDown={grab} style={{ cursor: canWrite ? "move" : "default" }}>
              <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={6} fill={s.color} stroke={on ? "#0891b2" : "#00000022"} strokeWidth={on ? 3 : 1} />
              <foreignObject x={s.x + 6} y={s.y + 6} width={s.w - 12} height={s.h - 12} pointerEvents="none"><div style={{ fontSize: 14, color: "#111827", overflowWrap: "anywhere" }}>{s.text}</div></foreignObject>
            </g>);
          if (s.type === "rect") return <rect key={id} data-shape={id} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.color} fillOpacity={0.35} stroke={on ? "#0891b2" : s.color} strokeWidth={3} onPointerDown={grab} />;
          if (s.type === "line") return <line key={id} data-shape={id} x1={s.x} y1={s.y} x2={s.x + s.w} y2={s.y + s.h} stroke={on ? "#0891b2" : s.color} strokeWidth={4} markerEnd="url(#cb-arrow)" onPointerDown={grab} />;
          return <polyline key={id} data-shape={id} points={(s.points ?? []).map((p) => p.join(",")).join(" ")} fill="none" stroke={on ? "#0891b2" : s.color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" onPointerDown={grab} />;
        })}
        <defs><marker id="cb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#1f2937" /></marker></defs>
      </svg>
      {selShape && canWrite && (
        <div className="mt-2 flex flex-wrap items-end gap-2" data-testid="cb-props">
          {selShape.type === "note" && <Textarea name="cb-text" rows={2} value={selShape.text ?? ""} onChange={(e) => shapes.set(sel!, { ...selShape, text: e.target.value.slice(0, 500) })} className="!w-72" />}
          <Btn kind="danger" onClick={() => { shapes.delete(sel!); setSel(null); }} data-testid="cb-delete">{t("c.delete")}</Btn>
        </div>)}
      <label className="mt-3 block text-sm font-semibold">{t("cb.notes")}</label>
      <Textarea name="cb-notes" rows={5} readOnly={!canWrite} value={notes.toString()} onChange={(e) => onNotes(e.target.value)} placeholder={t("cb.notesPh")} />
      <p className="mt-1 text-[11px] text-[var(--fg-3)]">{t("cb.help")}</p>
      <ErrorBox error={status === "offline" ? err : null} />
    </Card>
  );
}
