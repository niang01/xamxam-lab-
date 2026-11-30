"use client";
/**
 * Éditeur de schémas 2D multidisciplines — espace de travail professionnel : barre de menus, barre d'outils,
 * bibliothèque repliable, grande zone de dessin (plein écran), panneau de propriétés, zone de vérification.
 * Annuler / rétablir, sélection multiple (clic + Maj, rectangle), copier / coller / dupliquer, alignement et
 * répartition, rotation 90/180/270, fils broche à broche avec angles éditables, textes, cotes, calques, outil main,
 * molette et pincement, règles, grille et aimantation, raccourcis clavier, brouillon automatique local, enregistrement
 * versionné (et automatique sur option), import / exports SVG, PNG, JSON, PDF, DXF, impression, nomenclature.
 * Ce n'est pas un simulateur : la simulation électronique se fait dans l'Electronics Lab (ngspice).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useApp } from "./providers";
import { Btn, Card, ErrorBox, Field, Input, Pill, Select } from "./ui";
import { ProjectPicker } from "./ProjectPicker";
import { useData } from "@/lib/client/hooks";
import { api, post, put } from "@/lib/client/api";
import { SymbolIcon } from "./SymbolIcon";
import { BLOCK_W, blockGlyph, blockHeight, bomOf, checkDiagram, diagramSchema, diagramSvg, nextLabel, pinPoint, wirePoints, type Block, type Diagram, dimText, layerOf, layersOf } from "@/lib/diagram";
import { addWaypoint, align, blocksInRect, copySelection, deleteBlocks, fitView, historyInit, historyPush, historyRedo, historyUndo, moveBlocks, moveWaypoint, normRect, paste, removeWaypoint, rotateBlocks, rulerTicks, snap, zoomAt, type Align, type Clip, type History, type View } from "@/lib/editor-ops";
import { DISCIPLINE_LABEL, type Discipline } from "@/lib/library";
import type { MsgKey } from "@/lib/i18n/messages";

type Comp = { id: string; name: string; symbol2d: string | null; pins: string[]; params: { key: string; label: string; unit: string }[]; discipline: string | null; category: string };
type Tool = "select" | "hand" | "dim" | "text";
const EMPTY: Diagram = { discipline: "general", blocks: [], wires: [], notes: [] };
const DRAFT_KEY = "xx.diagram.draft";
const uid = () => Math.random().toString(36).slice(2, 10);

function download(name: string, blob: Blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
const isTyping = (e: KeyboardEvent) => { const el = e.target as HTMLElement | null; return !!el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable); };

type MenuItem = { label: string; key?: string; run: () => void; disabled?: boolean; testId?: string } | "-";
function Menu({ label, items, testId }: { label: string; items: MenuItem[]; testId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button type="button" className={`rounded px-2 py-1 text-sm ${open ? "bg-[var(--panel-2)]" : "hover:bg-[var(--panel-2)]"}`} aria-haspopup="menu" aria-expanded={open} data-menu={testId} onClick={() => setOpen((o) => !o)}>{label}</button>
      {open && (
        <ul role="menu" className="absolute left-0 top-full z-30 min-w-56 rounded-lg border border-[var(--line)] bg-[var(--panel)] py-1 shadow-xl">
          {items.map((it, i) => it === "-" ? <li key={i} role="separator" className="my-1 border-t border-[var(--line)]" /> : (
            <li key={i}><button type="button" role="menuitem" disabled={it.disabled} data-testid={it.testId} className="flex w-full justify-between gap-6 px-3 py-1.5 text-left text-sm hover:bg-[var(--panel-2)] disabled:opacity-40" onClick={() => { setOpen(false); it.run(); }}>
              <span>{it.label}</span>{it.key && <kbd className="text-xs text-[var(--fg-3)]">{it.key}</kbd>}</button></li>))}
        </ul>)}
    </div>);
}
function ToolBtn({ on, children, ...p }: { on?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`rounded-md border px-2 py-1 text-xs ${on ? "border-[var(--cyan)] bg-[var(--cyan)]/15 text-[var(--cyan)]" : "border-[var(--line)] hover:bg-[var(--panel-2)]"} disabled:opacity-40 ${p.className ?? ""}`}>{children}</button>;
}

export function DiagramEditor() {
  const { t } = useApp();
  // ── Document et historique ────────────────────────────────────────────────────────────────────────────
  const [hist, setHist] = useState<History<Diagram>>(() => historyInit(EMPTY));
  const d = hist.present;
  const setD = useCallback((u: Diagram | ((x: Diagram) => Diagram)) => setHist((h) => historyPush(h, typeof u === "function" ? u(h.present) : u)), []);
  const setLive = useCallback((u: (x: Diagram) => Diagram) => setHist((h) => ({ ...h, present: u(h.present) })), []);
  const reset = useCallback((x: Diagram) => setHist(historyInit(x)), []);
  const [dirty, setDirty] = useState(false);
  const [title, setTitle] = useState("");
  const [id, setId] = useState<string | null>(null);
  const [pr, setPr] = useState({ size: "A3", orientation: "landscape", margin: "10", project: "", number: "", designer: "" });
  const [pid, setPid] = useState("");
  // ── Bibliothèque ───────────────────────────────────────────────────────────────────────────────────────
  const [disc, setDisc] = useState("");
  const [q, setQ] = useState("");
  const { data: lib } = useData<{ items: Comp[] }>(`/api/components?q=${encodeURIComponent(q)}${disc ? `&discipline=${disc}` : ""}`);
  const { data: saved, reload: reloadSaved } = useData<{ items: { id: string; title: string; version: number; project_title: string | null }[] }>("/api/diagrams");
  // ── Sélection, outils, affichage ──────────────────────────────────────────────────────────────────────
  const [selIds, setSelIds] = useState<string[]>([]);
  const sel = selIds.length === 1 ? selIds[0] : null;
  const [selWire, setSelWire] = useState<number | null>(null);
  const [selNote, setSelNote] = useState<number | null>(null);
  const [pending, setPending] = useState<{ block: string; pin: number } | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const dimMode = tool === "dim";
  const [dimStart, setDimStart] = useState<[number, number] | null>(null);
  const [view, setView] = useState<View>({ x: -400, y: -300, w: 800, h: 600 });
  const [full, setFull] = useState(false);
  const [libOpen, setLibOpen] = useState(true); const [propsOpen, setPropsOpen] = useState(true);
  const [grid, setGrid] = useState(true); const [snapOn, setSnapOn] = useState(true); const [rulers, setRulers] = useState(true);
  const [mouse, setMouse] = useState<[number, number] | null>(null);
  const [band, setBand] = useState<{ x0: number; y0: number; x1: number; y1: number; add: boolean } | null>(null);
  const [draft, setDraft] = useState<{ title: string; graph: Diagram; at: string } | null>(null);
  const [autoServer, setAutoServer] = useState(false);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null);
  const svg = useRef<SVGSVGElement>(null), root = useRef<HTMLDivElement>(null), importInput = useRef<HTMLInputElement>(null);
  const clip = useRef<Clip | null>(null);
  const drag = useRef<{ kind: "blocks"; ids: string[]; sx: number; sy: number; base: Diagram } | { kind: "note"; i: number; dx: number; dy: number; base: Diagram } | { kind: "via"; w: number; k: number; base: Diagram } | { kind: "pan"; cx: number; cy: number; v: View } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; v: View } | null>(null);
  const step = snapOn ? 10 : 1;
  const check = useMemo(() => checkDiagram(d), [d]);
  const selected = d.blocks.find((b) => b.id === sel) ?? null;

  // ── Générateur de schémas (existant) ──────────────────────────────────────────────────────────────────
  type Gen = { kind: string; title: string; discipline: string; params: { key: string; label: string; unit: string; type: string; default: number | string }[] };
  const [showGen, setShowGen] = useState(false);
  const { data: gens } = useData<{ items: Gen[] }>(showGen ? "/api/schematic-generators" : null);
  const [gk, setGk] = useState(""); const [gp, setGp] = useState<Record<string, string>>({});
  const [gres, setGres] = useState<{ checks: { ok: boolean; text: string }[]; description: string[]; warnings: string[] } | null>(null);
  async function generate(kind: string, params: Record<string, string | number>) {
    setErr(null);
    try {
      const r = await post<{ diagram: Diagram; title: string; checks: { ok: boolean; text: string }[]; description: string[]; warnings: string[] }>("/api/schematic-generators", { kind, params });
      reset(r.diagram); setTitle(r.title); setId(null); setSelIds([]); setGres(r); setView({ x: -500, y: -320, w: 1600, h: 1100 }); setMsg("");
    } catch (e) { setErr(e); }
  }

  const addComponent = useCallback((c: Comp, at?: [number, number]) => {
    const nid = uid();
    setD((x) => {
      const symbol = c.symbol2d ?? "X";
      const cx = at ? at[0] : view.x + view.w / 2, cy = at ? at[1] : view.y + view.h / 2 + (x.blocks.length * 20) % 200;
      const b: Block = { id: nid, component_id: c.id, name: c.name, symbol, label: nextLabel(x, symbol), pins: c.pins.length ? c.pins.slice(0, 60) : ["1", "2"], x: Math.round(cx / 20) * 20, y: Math.round(cy / 20) * 20, rot: 0, params: Object.fromEntries(c.params.map((p) => [p.key, ""])), meta: c.params };
      return { ...x, discipline: x.blocks.length ? x.discipline : (c.discipline ?? "general"), blocks: [...x.blocks, b] };
    });
    setSelIds([nid]); setSelWire(null); setSelNote(null);
  }, [view, setD]);

  // ── Géométrie écran ↔ plan ────────────────────────────────────────────────────────────────────────────
  const toSvgPoint = (e: { clientX: number; clientY: number }) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, p.y] as const;
  };
  const aspect = () => { const r = svg.current?.getBoundingClientRect(); return r && r.height ? r.width / r.height : 4 / 3; };
  const fitTo = (g: Diagram) => setTimeout(() => setView(fitView(g, aspect())), 0);
  const zoom = (f: number) => setView((v) => zoomAt(v, f, v.x + v.w / 2, v.y + v.h / 2));
  const pan = (dx: number, dy: number) => setView((v) => ({ ...v, x: v.x + dx * v.w, y: v.y + dy * v.h }));
  async function openDiagram(sid: string) {
    try { const r = await api<{ id: string; title: string; graph: Diagram; project_id: string | null }>(`/api/diagrams/${sid}`); reset(r.graph); setTitle(r.title); setId(r.id); setPid(r.project_id ?? ""); setSelIds([]); setMsg(""); setDirty(false); fitTo(r.graph); } catch (e) { setErr(e); }
  }
  // Ajout depuis la bibliothèque (?ajout=<id>), ouverture (?schema=<id>), génération (?generer=) ; sinon brouillon local.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const add = sp.get("ajout"), open = sp.get("schema"), gen = sp.get("generer");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- paramètres lus dans l'URL après le montage
    if (gen) { setShowGen(true); if (gen !== "1") { setGk(gen); let p: Record<string, string | number> = {}; try { p = JSON.parse(sp.get("p") ?? "{}"); } catch { p = {}; } void generate(gen, p); } }
    if (open) void openDiagram(open);
    else if (add) api<{ items: Comp[] }>(`/api/components?q=`).then((r) => { const c = r.items.find((x) => x.id === add); if (c) addComponent(c); }).catch(setErr);
    else if (!gen) { try { const s = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null"); const g = s && diagramSchema.safeParse(s.graph); if (g?.success && g.data.blocks.length) setDraft({ title: s.title ?? "", graph: g.data, at: s.at }); } catch { /* stockage indisponible */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Brouillon local automatique (chaque modification, une seconde après la dernière).
  useEffect(() => {
    if (hist.past.length === 0 && !dirty) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marque le document modifié
    setDirty(true);
    const h = setTimeout(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ title, id, graph: d, at: new Date().toISOString() })); } catch { /* stockage plein ou interdit */ } }, 1000);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, title]);

  const save = useCallback(async (auto = false) => {
    setErr(null); if (!auto) setMsg("");
    try {
      if (id) { const r = await put<{ version: number }>(`/api/diagrams/${id}`, { title: title || t("dia.untitled"), graph: d }); setMsg(auto ? t("ed.autosaved", { v: r.version }) : t("dia.savedV", { v: r.version })); }
      else { const r = await post<{ id: string }>("/api/diagrams", { title: title || t("dia.untitled"), graph: d, project_id: pid || null }); setId(r.id); setMsg(t("dia.savedV", { v: 1 })); }
      setDirty(false); reloadSaved();
    } catch (e) { setErr(e); }
  }, [id, title, d, pid, t, reloadSaved]);
  // Enregistrement automatique sur le serveur (option ; toutes les 2 minutes si le schéma a changé).
  useEffect(() => {
    if (!autoServer || !id) return;
    const h = setInterval(() => { if (dirty) void save(true); }, 120_000);
    return () => clearInterval(h);
  }, [autoServer, id, dirty, save]);

  // Molette : zoom centré sur le curseur (écouteur non passif pour empêcher le défilement de la page).
  useEffect(() => {
    const el = svg.current; if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const [x, y] = toSvgPoint(e); setView((v) => zoomAt(v, e.deltaY > 0 ? 1.12 : 1 / 1.12, x, y)); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // ── Opérations ─────────────────────────────────────────────────────────────────────────────────────────
  const clearSel = () => { setSelIds([]); setSelWire(null); setSelNote(null); };
  const undo = () => { setHist(historyUndo); clearSel(); };
  const redo = () => { setHist(historyRedo); clearSel(); };
  const copy = () => { if (selIds.length) { clip.current = copySelection(d, selIds); setMsg(t("ed.copied", { n: selIds.length })); } };
  const pasteClip = (dx = 40, dy = 40) => { if (!clip.current?.blocks.length) return; const r = paste(d, clip.current, dx, dy, uid); setD(r.diagram); setSelIds(r.ids); clip.current = copySelection(r.diagram, r.ids); };
  const duplicate = () => { if (!selIds.length) return; const r = paste(d, copySelection(d, selIds), 40, 40, uid); setD(r.diagram); setSelIds(r.ids); };
  const remove = () => {
    if (selIds.length) { setD(deleteBlocks(d, selIds)); setSelIds([]); }
    else if (selWire != null) { setD((x) => ({ ...x, wires: x.wires.filter((_, i) => i !== selWire) })); setSelWire(null); }
    else if (selNote != null) { setD((x) => ({ ...x, notes: x.notes.filter((_, i) => i !== selNote) })); setSelNote(null); }
  };
  const rotate = (by: 90 | 180 | 270) => selIds.length && setD(rotateBlocks(d, selIds, by));
  const doAlign = (m: Align) => setD(align(d, selIds, m));
  const selectAll = () => { setSelIds(d.blocks.map((b) => b.id)); setSelWire(null); setSelNote(null); };
  const nudge = (dx: number, dy: number) => selIds.length && setD(moveBlocks(d, selIds, dx, dy));
  const updateSel = (patch: Partial<Block>) => setD((x) => ({ ...x, blocks: x.blocks.map((b) => (b.id === sel ? { ...b, ...patch } : b)) }));
  const newDoc = () => { reset(EMPTY); setId(null); setTitle(""); clearSel(); setDirty(false); try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ } };
  const toggleFull = async () => {
    const next = !full; setFull(next);
    try { if (next && root.current?.requestFullscreen && !document.fullscreenElement) await root.current.requestFullscreen(); else if (!next && document.fullscreenElement) await document.exitFullscreen(); } catch { /* plein écran du navigateur refusé : l'espace occupe quand même toute la fenêtre */ }
    setTimeout(() => setView((v) => ({ ...v, h: v.w / aspect() })), 50);
  };
  useEffect(() => { const f = () => { if (!document.fullscreenElement) setFull(false); }; document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); }, []);
  async function exportPng() {
    const s = diagramSvg(d, title);
    const img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = img.width * 2 || 1600; c.height = img.height * 2 || 1200; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => b && download(`${title || "schema"}.png`, b)); };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
  }
  const exportSvg = () => download(`${title || "schema"}.svg`, new Blob([diagramSvg(d, title)], { type: "image/svg+xml" }));
  const exportJson = () => download(`${title || "schema"}.json`, new Blob([JSON.stringify({ title, graph: d }, null, 2)], { type: "application/json" }));
  const printNow = () => {
    const w = window.open("", "_blank"); if (!w) return;
    w.document.write(`<!doctype html><title>${(title || "Schéma").replace(/</g, "")}</title><style>@page{size:landscape;margin:10mm}body{margin:0}svg{width:100%;height:auto}</style>${diagramSvg(d, title)}<script>onload=()=>{print()}</script>`);
    w.document.close();
  };
  async function importJson(f: File) {
    try {
      const j = JSON.parse(await f.text()); const g = diagramSchema.safeParse(j.graph ?? j);
      if (!g.success) throw new Error(t("ed.importInvalid"));
      reset(g.data); setTitle(typeof j.title === "string" ? j.title.slice(0, 140) : f.name.replace(/\.json$/i, "")); setId(null); clearSel(); fitTo(g.data); setMsg(t("ed.imported"));
    } catch (e) { setErr(e); }
  }
  async function toBom() {
    if (!pid) { setErr(new Error(t("dia.needProject"))); return; }
    try { await post(`/api/projects/${pid}/components`, { items: bomOf(d).map((l) => ({ component_id: l.component_id, name: l.name, qty: l.qty, note: l.labels.join(", ") })) }); setMsg(t("dia.bomDone")); } catch (e) { setErr(e); }
  }

  // ── Raccourcis clavier ─────────────────────────────────────────────────────────────────────────────────
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      const act = (fn: () => void) => { e.preventDefault(); fn(); };
      if (mod && k === "z" && !e.shiftKey) return act(undo);
      if (mod && (k === "y" || (k === "z" && e.shiftKey))) return act(redo);
      if (mod && k === "c") return act(copy);
      if (mod && k === "x") return act(() => { copy(); remove(); });
      if (mod && k === "v") return act(() => pasteClip());
      if (mod && k === "d") return act(duplicate);
      if (mod && k === "a") return act(selectAll);
      if (mod && k === "s") return act(() => void save());
      if (mod) return;
      if (k === "delete" || k === "backspace") return act(remove);
      if (k === "escape") { setPending(null); setDimStart(null); setBand(null); clearSel(); if (full) void toggleFull(); return; }
      if (k === "r") return act(() => rotate(e.shiftKey ? 270 : 90));
      if (k === "v") return act(() => setTool("select"));
      if (k === "h") return act(() => setTool("hand"));
      if (k === "t") return act(() => setTool("text"));
      if (k === "m") return act(() => { setTool(tool === "dim" ? "select" : "dim"); setDimStart(null); });
      if (k === "f") return act(() => void toggleFull());
      if (k === "0") return act(() => setView(fitView(d, aspect())));
      if (k === "+" || k === "=") return act(() => zoom(0.8));
      if (k === "-") return act(() => zoom(1.25));
      const s = e.shiftKey ? 50 : step;
      if (k === "arrowleft") return act(() => nudge(-s, 0));
      if (k === "arrowright") return act(() => nudge(s, 0));
      if (k === "arrowup") return act(() => nudge(0, -s));
      if (k === "arrowdown") return act(() => nudge(0, s));
    };
  });
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);

  // ── Pointeur ───────────────────────────────────────────────────────────────────────────────────────────
  const onPinClick = (block: string, pin: number) => {
    if (!pending) { setPending({ block, pin }); return; }
    if (pending.block !== block || pending.pin !== pin) setD((x) => ({ ...x, wires: [...x.wires, { a: pending, b: { block, pin } }] }));
    setPending(null);
  };
  const commitDrag = () => {
    const g = drag.current; drag.current = null;
    if (g && g.kind !== "pan") setHist((h) => (h.present === g.base ? h : { past: [...h.past, g.base].slice(-200), present: h.present, future: [] }));
  };
  /** Le pointeur reste attaché à la feuille pendant un geste, même s'il passe au-dessus d'un autre élément de la page. */
  const capture = (e: React.PointerEvent) => { try { svg.current?.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique */ } };
  const onBgDown = (e: React.PointerEvent) => {
    const [x, y] = toSvgPoint(e);
    if (tool !== "text") capture(e);
    if (tool === "hand" || e.button === 1) { drag.current = { kind: "pan", cx: e.clientX, cy: e.clientY, v: view }; return; }
    if (tool === "text") { const text = prompt(t("dia.noteText")); if (text) { setD((dd) => ({ ...dd, notes: [...dd.notes, { x: snap(x, step), y: snap(y, step), text: text.slice(0, 300) }] })); setSelNote(d.notes.length); setSelIds([]); } return; }
    setPending(null); setSelWire(null); setSelNote(null);
    setBand({ x0: x, y0: y, x1: x, y1: y, add: e.shiftKey });
    if (!e.shiftKey) setSelIds([]);
  };
  const onMove = (e: React.PointerEvent) => {
    const pts = pointers.current;
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch.current) {
      const [a, b] = [...pts.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
      const [mx, my] = toSvgPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      setView(zoomAt(pinch.current.v, pinch.current.dist / Math.max(10, dist), mx, my)); return;
    }
    const [x, y] = toSvgPoint(e);
    if (pending) setMouse([x, y]);
    const g = drag.current;
    if (!g) { if (band) setBand({ ...band, x1: x, y1: y }); return; }
    if (g.kind === "pan") { const k = g.v.w / (svg.current?.getBoundingClientRect().width || 1); setView({ ...g.v, x: g.v.x - (e.clientX - g.cx) * k, y: g.v.y - (e.clientY - g.cy) * k }); return; }
    if (g.kind === "blocks") setLive(() => moveBlocks(g.base, g.ids, snap(x - g.sx, step), snap(y - g.sy, step)));
    else if (g.kind === "note") setLive((dd) => ({ ...dd, notes: dd.notes.map((n, i) => (i === g.i ? { ...n, x: snap(x - g.dx, step), y: snap(y - g.dy, step) } : n)) }));
    else setLive(() => moveWaypoint(g.base, g.w, g.k, snap(x, step), snap(y, step)));
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null;
    commitDrag();
    if (band) {
      const r = normRect(band.x0, band.y0, band.x1, band.y1);
      if (r.w > 4 || r.h > 4) { const ids = blocksInRect(d, r); setSelIds((s) => (band.add ? [...new Set([...s, ...ids])] : ids)); }
      setBand(null);
    }
  };
  const startBlockDrag = (e: React.PointerEvent, b: Block) => {
    e.stopPropagation();
    if (tool === "hand") { drag.current = { kind: "pan", cx: e.clientX, cy: e.clientY, v: view }; capture(e); return; }
    let ids = selIds;
    if (e.shiftKey) { ids = selIds.includes(b.id) ? selIds.filter((x) => x !== b.id) : [...selIds, b.id]; setSelIds(ids); }
    else if (!selIds.includes(b.id)) { ids = [b.id]; setSelIds(ids); }
    setSelWire(null); setSelNote(null);
    const [x, y] = toSvgPoint(e);
    if (ids.includes(b.id)) { drag.current = { kind: "blocks", ids, sx: x, sy: y, base: d }; capture(e); }
  };

  const hidden = new Set(d.blocks.filter((b) => (d.hidden_layers ?? []).includes(layerOf(b))).map((b) => b.id));
  const byId = new Map(d.blocks.map((b) => [b.id, b]));
  const fs = view.w / 90;
  const rx = rulerTicks(view.x, view.w, 12), ry = rulerTicks(view.y, view.h, 8);
  const unit = (v: number) => (d.scale ? `${Math.round(v * d.scale)}` : `${Math.round(v)}`);
  const nSel = selIds.length;

  // ── Menus ──────────────────────────────────────────────────────────────────────────────────────────────
  const menus: { label: string; id: string; items: MenuItem[] }[] = [
    { label: t("ed.m.file"), id: "file", items: [
      { label: t("dia.new"), run: newDoc }, { label: t("ed.import"), run: () => importInput.current?.click() },
      { label: t("c.save"), key: "Ctrl+S", run: () => void save(), testId: "menu-save" }, "-",
      { label: t("ed.exportSvg"), run: exportSvg }, { label: t("ed.exportPng"), run: () => void exportPng() }, { label: t("ed.exportJson"), run: exportJson },
      { label: t("ed.exportPdf"), disabled: !id, run: () => window.open(`/api/diagrams/${id}?format=pdf&${new URLSearchParams({ size: pr.size, orientation: pr.orientation, margin: pr.margin || "10", project: pr.project, number: pr.number, designer: pr.designer })}`, "_blank") },
      { label: t("ed.exportDxf"), disabled: !id, run: () => { const a = document.createElement("a"); a.href = `/api/diagrams/${id}?format=dxf`; a.click(); } },
      { label: t("ed.print"), key: "", run: printNow }, "-", { label: t("dia.toBom"), run: () => void toBom() } ] },
    { label: t("ed.m.edit"), id: "edit", items: [
      { label: t("ed.undo"), key: "Ctrl+Z", disabled: !hist.past.length, run: undo, testId: "menu-undo" }, { label: t("ed.redo"), key: "Ctrl+Y", disabled: !hist.future.length, run: redo, testId: "menu-redo" }, "-",
      { label: t("ed.cut"), key: "Ctrl+X", disabled: !nSel, run: () => { copy(); remove(); } }, { label: t("ed.copy"), key: "Ctrl+C", disabled: !nSel, run: copy },
      { label: t("ed.paste"), key: "Ctrl+V", run: () => pasteClip() }, { label: t("ed.duplicate"), key: "Ctrl+D", disabled: !nSel, run: duplicate },
      { label: t("c.delete"), key: "Suppr", run: remove }, { label: t("ed.selectAll"), key: "Ctrl+A", run: selectAll } ] },
    { label: t("ed.m.view"), id: "view", items: [
      { label: t("ed.zoomIn"), key: "+", run: () => zoom(0.8) }, { label: t("ed.zoomOut"), key: "−", run: () => zoom(1.25) }, { label: t("ed.fit"), key: "0", run: () => setView(fitView(d, aspect())) }, "-",
      { label: `${grid ? "✓ " : ""}${t("ed.grid")}`, run: () => setGrid(!grid) }, { label: `${snapOn ? "✓ " : ""}${t("ed.snap")}`, run: () => setSnapOn(!snapOn) },
      { label: `${rulers ? "✓ " : ""}${t("ed.rulers")}`, run: () => setRulers(!rulers) }, { label: `${libOpen ? "✓ " : ""}${t("ed.library")}`, run: () => setLibOpen(!libOpen) },
      { label: `${propsOpen ? "✓ " : ""}${t("ed.properties")}`, run: () => setPropsOpen(!propsOpen) }, "-", { label: t(full ? "ed.exitFull" : "ed.full"), key: "F", run: () => void toggleFull() } ] },
    { label: t("ed.m.arrange"), id: "arrange", items: [
      { label: t("ed.rot90"), key: "R", disabled: !nSel, run: () => rotate(90) }, { label: t("ed.rot180"), disabled: !nSel, run: () => rotate(180) }, { label: t("ed.rot270"), key: "Maj+R", disabled: !nSel, run: () => rotate(270) }, "-",
      ...(["left", "hcenter", "right", "top", "vcenter", "bottom"] as const).map((m) => ({ label: t(`ed.al.${m}` as MsgKey), disabled: nSel < 2, run: () => doAlign(m), testId: `align-${m}` })),
      { label: t("ed.al.hdist"), disabled: nSel < 3, run: () => doAlign("hdist") }, { label: t("ed.al.vdist"), disabled: nSel < 3, run: () => doAlign("vdist") } ] },
    { label: t("ed.m.tools"), id: "tools", items: [
      { label: t("ed.tool.select"), key: "V", run: () => setTool("select") }, { label: t("ed.tool.hand"), key: "H", run: () => setTool("hand") },
      { label: t("ed.tool.text"), key: "T", run: () => setTool("text") }, { label: t("dia.dim"), key: "M", run: () => setTool("dim") }, "-",
      { label: t("gen.title"), run: () => setShowGen(true) } ] },
  ];

  const canvasH = full ? "calc(100vh - 128px)" : "62vh";
  const library = (
    <Card title={t("nav.components")} className={full ? "h-full overflow-hidden" : ""} actions={<button type="button" className="text-xs underline" onClick={() => setLibOpen(false)} data-testid="library-collapse">{t("ed.collapse")}</button>}>
      <Select aria-label={t("comp.discipline")} name="palette-discipline" value={disc} onChange={(e) => setDisc(e.target.value)} className="mb-2"><option value="">{t("comp.allDisciplines")}</option>{Object.entries(DISCIPLINE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      <Input aria-label={t("c.search")} placeholder={t("c.search")} value={q} onChange={(e) => setQ(e.target.value)} className="mb-2" />
      <ul className="space-y-1 overflow-y-auto text-sm" style={{ maxHeight: full ? "calc(100vh - 260px)" : "52vh" }} data-testid="palette">{lib?.items.slice(0, 150).map((c) => (
        <li key={c.id}><button className="w-full rounded px-2 py-1 text-left hover:bg-[var(--panel-2)]" draggable data-palette={c.name} onClick={() => addComponent(c)}
          onDragStart={(e) => { e.dataTransfer.setData("application/x-xx-component", c.id); e.dataTransfer.effectAllowed = "copy"; }}>
          <span className="inline-flex items-center gap-2"><SymbolIcon name={c.name} code={c.symbol2d} size={34} /><span>＋ {c.name}</span></span> <span className="text-xs text-[var(--fg-3)]">{c.discipline ? DISCIPLINE_LABEL[c.discipline as Discipline] : c.category}</span></button></li>))}</ul>
      <p className="mt-1 text-[10px] text-[var(--fg-3)]">{t("ed.dragHint")}</p>
    </Card>);

  const props = (
    <div className="space-y-3">
      {selected && (
        <Card title={`${selected.label} — ${selected.name}`} testId="block-props">
          <div className="grid gap-2">
            <Field label={t("dia.label")}><Input name="block-label" value={selected.label} onChange={(e) => updateSel({ label: e.target.value.slice(0, 40) })} /></Field>
            <Field label={t("dia.layer")}><Input name="block-layer" list="dia-layers" value={selected.layer ?? ""} placeholder="Général" onChange={(e) => updateSel({ layer: e.target.value.slice(0, 30) || undefined })} /><datalist id="dia-layers">{layersOf(d).map((l) => <option key={l} value={l} />)}</datalist></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="X"><Input name="block-x" inputMode="numeric" value={selected.x} onChange={(e) => Number.isFinite(Number(e.target.value)) && updateSel({ x: Number(e.target.value) })} /></Field><Field label="Y"><Input name="block-y" inputMode="numeric" value={selected.y} onChange={(e) => Number.isFinite(Number(e.target.value)) && updateSel({ y: Number(e.target.value) })} /></Field></div>
            <div className="flex flex-wrap gap-1 text-xs">{([0, 90, 180, 270] as const).map((r) => <ToolBtn key={r} on={selected.rot === r} data-rot={r} onClick={() => updateSel({ rot: r })}>{r}°</ToolBtn>)}</div>
            {(selected.meta ?? Object.keys(selected.params).map((k) => ({ key: k, label: k, unit: "" }))).map((m) => (
              <Field key={m.key} label={`${m.label}${m.unit ? ` (${m.unit})` : ""}`}><Input name={`param-${m.key}`} value={selected.params[m.key] ?? ""} onChange={(e) => updateSel({ params: { ...selected.params, [m.key]: e.target.value.slice(0, 80) } })} /></Field>
            ))}
          </div>
        </Card>)}
      {nSel > 1 && (
        <Card title={t("ed.nSelected", { n: nSel })} testId="multi-props">
          <div className="grid grid-cols-3 gap-1 text-xs">{(["left", "hcenter", "right", "top", "vcenter", "bottom", "hdist", "vdist"] as const).map((m) => <ToolBtn key={m} disabled={(m === "hdist" || m === "vdist") && nSel < 3} onClick={() => doAlign(m)} data-align={m}>{t(`ed.al.${m}` as MsgKey)}</ToolBtn>)}</div>
          <div className="mt-2 flex flex-wrap gap-1 text-xs"><ToolBtn onClick={() => rotate(90)}>⟳ 90°</ToolBtn><ToolBtn onClick={duplicate}>{t("ed.duplicate")}</ToolBtn><ToolBtn onClick={remove} className="text-[var(--danger)]">{t("c.delete")}</ToolBtn></div>
        </Card>)}
      {selWire != null && d.wires[selWire] && (
        <Card title={t("ed.wire")} testId="wire-props">
          <Field label={t("ed.wireLabel")}><Input name="wire-label" value={d.wires[selWire].label ?? ""} onChange={(e) => setD((x) => ({ ...x, wires: x.wires.map((w, i) => (i === selWire ? { ...w, label: e.target.value.slice(0, 40) || undefined } : w)) }))} /></Field>
          <p className="mt-1 text-xs text-[var(--fg-3)]">{t("ed.wireHelp", { n: d.wires[selWire].via?.length ?? 0 })}</p>
          <div className="mt-2 flex flex-wrap gap-1 text-xs"><ToolBtn disabled={!d.wires[selWire].via?.length} onClick={() => setD((x) => ({ ...x, wires: x.wires.map((w, i) => (i === selWire ? { ...w, via: undefined } : w)) }))}>{t("ed.wireAuto")}</ToolBtn><ToolBtn onClick={remove} className="text-[var(--danger)]">{t("dia.deleteWire")}</ToolBtn></div>
        </Card>)}
      {selNote != null && d.notes[selNote] && (
        <Card title={t("ed.text")} testId="note-props">
          <Field label={t("ed.textValue")}><Input name="note-text" value={d.notes[selNote].text} onChange={(e) => setD((x) => ({ ...x, notes: x.notes.map((n, i) => (i === selNote ? { ...n, text: e.target.value.slice(0, 300) } : n)) }))} /></Field>
          <Field label={t("ed.textSize")}><Input name="note-size" inputMode="numeric" value={d.notes[selNote].size ?? 11} onChange={(e) => { const v = Number(e.target.value); if (v >= 6 && v <= 72) setD((x) => ({ ...x, notes: x.notes.map((n, i) => (i === selNote ? { ...n, size: v } : n)) })); }} /></Field>
          <ToolBtn onClick={remove} className="mt-2 text-[var(--danger)]">{t("c.delete")}</ToolBtn>
        </Card>)}
      {!nSel && selWire == null && selNote == null && (
        <Card title={t("ed.document")} testId="doc-props">
          <p className="text-xs text-[var(--fg-3)]">{t("dia.stats", { b: d.blocks.length, w: d.wires.length, n: check.nets })}</p>
          <label className="mt-2 flex items-center gap-1 text-sm">{t("dia.scale")}<Input aria-label={t("dia.scale")} name="dia-scale" inputMode="decimal" className="!w-20" value={d.scale ?? ""} onChange={(e) => { const v = Number(e.target.value.replace(",", ".")); setD((x) => ({ ...x, scale: e.target.value && v > 0 ? v : undefined })); }} />mm/u</label>
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} />{t("ed.snap")}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} />{t("ed.grid")}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rulers} onChange={(e) => setRulers(e.target.checked)} />{t("ed.rulers")}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="auto-server" checked={autoServer} disabled={!id} onChange={(e) => setAutoServer(e.target.checked)} />{t("ed.autoServer")}</label>
          <p className="mt-2 text-[11px] text-[var(--fg-3)]">{t("ed.shortcuts")}</p>
        </Card>)}
      {layersOf(d).length > 1 || (d.hidden_layers ?? []).length ? (
        <Card title={t("dia.layers")} testId="layers">
          <ul className="flex flex-wrap gap-3 text-sm">{[...new Set([...layersOf(d), ...(d.hidden_layers ?? [])])].map((l) => { const off = (d.hidden_layers ?? []).includes(l); return <li key={l}><label className="flex items-center gap-1"><input type="checkbox" data-layer={l} checked={!off} onChange={() => setD((x) => ({ ...x, hidden_layers: off ? (x.hidden_layers ?? []).filter((y) => y !== l) : [...(x.hidden_layers ?? []), l] }))} />{l} ({d.blocks.filter((b) => layerOf(b) === l).length})</label></li>; })}</ul>
          <p className="mt-1 text-xs text-[var(--fg-3)]">{t("dia.layersInfo")}</p>
        </Card>) : null}
    </div>);

  const results = (
    <Card title={t("dia.check")} testId="diagram-check">
      <p className="text-sm">{check.errors.length ? <Pill tone="danger">{t("dia.errors", { n: check.errors.length })}</Pill> : <Pill tone="ok">{t("dia.noError")}</Pill>} <span className="text-xs text-[var(--fg-3)]">{t("dia.stats", { b: d.blocks.length, w: d.wires.length, n: check.nets })}</span></p>
      <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5 text-xs">{check.errors.map((x, i) => <li key={`e${i}`} className="text-[var(--danger)]">{x}</li>)}{check.warnings.slice(0, 30).map((x, i) => <li key={`w${i}`} className="text-[var(--warn)]">{x}</li>)}</ul>
      <p className="mt-2 text-xs text-[var(--fg-3)]">{t("dia.notSim")} <a className="underline" href="/lab/electronics">{t("ed.simElectronics")}</a> · <a className="underline" href="/lab/automatisme">{t("ed.simPlc")}</a> · <a className="underline" href="/lab/iot">{t("ed.simIot")}</a></p>
    </Card>);

  const canvas = (
    <div className="relative">
      <svg ref={svg} data-testid="diagram-canvas" data-tool={tool} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} className="w-full touch-none select-none rounded-lg border border-[var(--line)] bg-[var(--bg-2)]"
        style={{ height: canvasH, cursor: tool === "hand" ? "grab" : tool === "text" ? "text" : tool === "dim" ? "crosshair" : "default" }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("application/x-xx-component")) e.preventDefault(); }}
        onDrop={(e) => { e.preventDefault(); const cid = e.dataTransfer.getData("application/x-xx-component"); const c = lib?.items.find((x) => x.id === cid); if (c) addComponent(c, toSvgPoint(e) as [number, number]); }}
        onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => { commitDrag(); setMouse(null); }} onPointerCancel={onUp}
        onPointerDownCapture={(e) => {
          // Pincement à deux doigts : contacts tactiles uniquement (la souris et le stylet n'y entrent jamais).
          if (e.pointerType === "touch") pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (e.pointerType === "touch" && pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), v: view }; drag.current = null; setBand(null); e.stopPropagation(); return; }
          // Mode cotation : prioritaire sur la sélection et le déplacement des blocs.
          if (!dimMode) return;
          e.stopPropagation();
          const [x, y] = toSvgPoint(e).map((v) => Math.round(v / 10) * 10) as [number, number];
          if (!dimStart) setDimStart([x, y]); else { setD((dd) => ({ ...dd, dims: [...(dd.dims ?? []), { x1: dimStart[0], y1: dimStart[1], x2: x, y2: y }] })); setDimStart(null); } }}
        onPointerDown={(e) => { if (e.target === svg.current || (e.target as Element).getAttribute("data-bg") != null) onBgDown(e); }}>
        <defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--line)" strokeWidth="0.5" /></pattern></defs>
        <rect data-bg x={view.x} y={view.y} width={view.w} height={view.h} fill={grid ? "url(#grid)" : "transparent"} />
        {pending && mouse && (() => { const b = byId.get(pending.block); if (!b) return null; const [x, y] = pinPoint(b, pending.pin); return <line x1={x} y1={y} x2={mouse[0]} y2={mouse[1]} stroke="var(--warn)" strokeDasharray="6 4" pointerEvents="none" />; })()}
        {d.blocks.map((b) => { if (hidden.has(b.id)) return null; const h = blockHeight(b); const gl = blockGlyph(b); const on = selIds.includes(b.id); return (
          <g key={b.id} data-block={b.label} data-symbol={gl?.glyph.key ?? ""} data-selected={on || undefined}>
            <g transform={`rotate(${b.rot} ${b.x} ${b.y})`} onPointerDown={(e) => startBlockDrag(e, b)} style={{ cursor: tool === "hand" ? "grab" : "move" }}>
              <rect x={b.x - BLOCK_W / 2} y={b.y - h / 2} width={BLOCK_W} height={h} rx={6} fill="var(--panel)" stroke={on ? "var(--cyan)" : gl ? "var(--line)" : "var(--fg-2)"} strokeWidth={on ? 2.5 : gl ? 1 : 1.5} strokeDasharray={on && nSel > 1 ? "6 3" : undefined} />
            </g>
            {gl ? <>
              <title>{`${b.name} — ${gl.glyph.title} (${gl.glyph.norm})`}</title>
              {gl.lines.map((l, i) => <polyline key={i} points={l.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="var(--fg)" strokeWidth={1.3} strokeLinejoin="round" pointerEvents="none" />)}
              {gl.texts.map((tx, i) => <text key={`t${i}`} x={tx.x} y={tx.y} fontSize={tx.size} textAnchor="middle" fill="var(--fg)" pointerEvents="none">{tx.s}</text>)}
              <text x={b.x} y={b.y + h / 2 - 6} textAnchor="middle" fontSize={11} fontWeight="bold" fill="var(--fg)" pointerEvents="none">{b.label}</text>
            </> : <>
              <text x={b.x} y={b.y - 4} textAnchor="middle" fontSize={12} fontWeight="bold" fill="var(--fg)" pointerEvents="none">{b.label}</text>
              <text x={b.x} y={b.y + 12} textAnchor="middle" fontSize={9} fill="var(--fg-3)" pointerEvents="none">{b.name.slice(0, 22)}</text>
            </>}
          </g>); })}
        {/* Ordre de tracé : corps des blocs, liaisons, broches (les fils restent cliquables au-dessus des blocs). */}
        {d.wires.map((w, i) => { if (hidden.has(w.a.block) || hidden.has(w.b.block)) return null; const a = byId.get(w.a.block), b = byId.get(w.b.block); if (!a || !b) return null; const pts = wirePoints(a, w.a.pin, b, w.b.pin, w.via); const on = selWire === i;
          return <g key={i}>
            <polyline data-wire={i} points={pts.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke={on ? "var(--warn)" : "var(--cyan)"} strokeWidth={on ? 4 : 2} strokeLinejoin="round"
              onPointerDown={(e) => { e.stopPropagation(); setSelWire(i); setSelIds([]); setSelNote(null); }}
              onDoubleClick={(e) => { e.stopPropagation(); const [x, y] = toSvgPoint(e); setD(addWaypoint(d, i, snap(x, step), snap(y, step))); setSelWire(i); }} />
            {w.label && <text x={pts[Math.floor(pts.length / 2)][0] + 4} y={pts[Math.floor(pts.length / 2)][1] - 4} fontSize={10} fill="var(--cyan)" pointerEvents="none">{w.label}</text>}
            {on && (w.via ?? []).map((v, k) => <rect key={k} data-via={`${i}.${k}`} x={v.x - 5} y={v.y - 5} width={10} height={10} fill="var(--warn)" stroke="var(--bg)" style={{ cursor: "move" }}
              onPointerDown={(e) => { e.stopPropagation(); drag.current = { kind: "via", w: i, k, base: d }; }} onDoubleClick={(e) => { e.stopPropagation(); setD(removeWaypoint(d, i, k)); }} />)}
          </g>; })}
        {d.blocks.map((b) => hidden.has(b.id) ? null : <g key={`p${b.id}`} data-pins={b.label}>{b.pins.map((p, i) => { const [px, py] = pinPoint(b, i); const pon = pending?.block === b.id && pending.pin === i; return (
          <g key={i} data-pin={`${b.label}.${p}`} onPointerDown={(e) => { e.stopPropagation(); onPinClick(b.id, i); }} style={{ cursor: "crosshair" }}>
            <circle cx={px} cy={py} r={pon ? 7 : 5} fill={pon ? "var(--warn)" : "var(--cyan)"} /><text x={px} y={py - 8} textAnchor="middle" fontSize={8} fill="var(--fg-2)" pointerEvents="none">{p}</text>
          </g>); })}</g>)}
        {d.notes.map((n, i) => <text key={i} data-note={i} x={n.x} y={n.y} fontSize={n.size ?? 11} fill={selNote === i ? "var(--cyan)" : "var(--fg-2)"} style={{ cursor: "move" }} textDecoration={selNote === i ? "underline" : undefined}
          onPointerDown={(e) => { e.stopPropagation(); setSelNote(i); setSelIds([]); setSelWire(null); const [x, y] = toSvgPoint(e); drag.current = { kind: "note", i, dx: x - n.x, dy: y - n.y, base: d }; }}
          onDoubleClick={(e) => { e.stopPropagation(); const text = prompt(t("dia.noteText"), n.text); if (text) setD((x) => ({ ...x, notes: x.notes.map((nn, k) => (k === i ? { ...nn, text: text.slice(0, 300) } : nn)) })); }}>{n.text}</text>)}
        {(d.dims ?? []).map((c, i) => <g key={`dim${i}`} data-dim={i}><line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke="var(--warn)" strokeWidth={1.2} /><circle cx={c.x1} cy={c.y1} r={2.5} fill="var(--warn)" /><circle cx={c.x2} cy={c.y2} r={2.5} fill="var(--warn)" /><text x={(c.x1 + c.x2) / 2} y={(c.y1 + c.y2) / 2 - 5} fontSize={10} textAnchor="middle" fill="var(--warn)">{dimText(d, c)}</text></g>)}
        {dimStart && <circle cx={dimStart[0]} cy={dimStart[1]} r={4} fill="var(--warn)" />}
        {band && (() => { const r = normRect(band.x0, band.y0, band.x1, band.y1); return <rect data-testid="selection-band" x={r.x} y={r.y} width={r.w} height={r.h} fill="var(--cyan)" fillOpacity={0.08} stroke="var(--cyan)" strokeDasharray="5 3" pointerEvents="none" />; })()}
        {rulers && <g pointerEvents="none" data-testid="rulers" fontFamily="monospace">
          <rect x={view.x} y={view.y} width={view.w} height={fs * 1.8} fill="var(--panel)" opacity={0.92} />
          <rect x={view.x} y={view.y} width={fs * 1.8} height={view.h} fill="var(--panel)" opacity={0.92} />
          {rx.ticks.map((v) => <g key={`rx${v}`}><line x1={v} y1={view.y} x2={v} y2={view.y + fs * 0.7} stroke="var(--fg-3)" strokeWidth={view.w / 1200} /><text x={v + fs * 0.2} y={view.y + fs * 1.5} fontSize={fs * 0.8} fill="var(--fg-3)">{unit(v)}</text></g>)}
          {ry.ticks.map((v) => <g key={`ry${v}`}><line x1={view.x} y1={v} x2={view.x + fs * 0.7} y2={v} stroke="var(--fg-3)" strokeWidth={view.w / 1200} /><text x={view.x + fs * 0.15} y={v - fs * 0.2} fontSize={fs * 0.7} fill="var(--fg-3)">{unit(v)}</text></g>)}
          {mouse && <><line x1={mouse[0]} y1={view.y} x2={mouse[0]} y2={view.y + fs * 1.8} stroke="var(--warn)" strokeWidth={view.w / 600} /><line x1={view.x} y1={mouse[1]} x2={view.x + fs * 1.8} y2={mouse[1]} stroke="var(--warn)" strokeWidth={view.w / 600} /></>}
        </g>}
      </svg>
      <p className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-[var(--fg-3)]" data-testid="status-line">
        <span>{t("dia.help")}</span>
        <span>{d.scale ? t("ed.unitMm") : t("ed.unitU")} · {t("ed.zoomPct", { n: Math.round((800 / view.w) * 100) })}{mouse ? ` · x ${unit(mouse[0])} y ${unit(mouse[1])}` : ""}{dirty ? ` · ${t("ed.unsaved")}` : ""}</span>
      </p>
    </div>);

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1 text-xs" data-testid="editor-toolbar">
      <ToolBtn on={tool === "select"} onClick={() => setTool("select")} title="V" data-tool-btn="select">⬚ {t("ed.tool.select")}</ToolBtn>
      <ToolBtn on={tool === "hand"} onClick={() => setTool("hand")} title="H" data-tool-btn="hand">✋ {t("ed.tool.hand")}</ToolBtn>
      <ToolBtn on={tool === "text"} onClick={() => setTool("text")} title="T" data-tool-btn="text">T {t("ed.tool.text")}</ToolBtn>
      <ToolBtn on={dimMode} data-testid="dim-mode" onClick={() => { setTool(dimMode ? "select" : "dim"); setDimStart(null); }}>↔ {t("dia.dim")}</ToolBtn>
      {!!(d.dims ?? []).length && <ToolBtn onClick={() => setD((x) => ({ ...x, dims: (x.dims ?? []).slice(0, -1) }))}>{t("dia.dimUndo")}</ToolBtn>}
      <span className="mx-1 h-5 border-l border-[var(--line)]" />
      <ToolBtn onClick={undo} disabled={!hist.past.length} aria-label={t("ed.undo")} data-testid="undo">↶</ToolBtn><ToolBtn onClick={redo} disabled={!hist.future.length} aria-label={t("ed.redo")} data-testid="redo">↷</ToolBtn>
      <ToolBtn onClick={copy} disabled={!nSel} data-testid="copy">{t("ed.copy")}</ToolBtn><ToolBtn onClick={() => pasteClip()} data-testid="paste">{t("ed.paste")}</ToolBtn><ToolBtn onClick={duplicate} disabled={!nSel} data-testid="duplicate">{t("ed.duplicate")}</ToolBtn>
      <ToolBtn onClick={() => rotate(90)} disabled={!nSel} data-testid="rotate">⟳ {t("dia.rotate")}</ToolBtn>
      <ToolBtn onClick={remove} disabled={!nSel && selWire == null && selNote == null} className="text-[var(--danger)]" data-testid="delete-selection">{selWire != null && !nSel ? t("dia.deleteWire") : t("c.delete")}</ToolBtn>
      <span className="mx-1 h-5 border-l border-[var(--line)]" />
      <ToolBtn onClick={() => zoom(0.8)} aria-label="zoom +">＋</ToolBtn><ToolBtn onClick={() => zoom(1.25)} aria-label="zoom −">−</ToolBtn><ToolBtn onClick={() => setView(fitView(d, aspect()))} data-testid="fit">{t("ed.fit")}</ToolBtn>
      <ToolBtn onClick={() => pan(-0.2, 0)} aria-label="←">←</ToolBtn><ToolBtn onClick={() => pan(0.2, 0)} aria-label="→">→</ToolBtn><ToolBtn onClick={() => pan(0, -0.2)} aria-label="↑">↑</ToolBtn><ToolBtn onClick={() => pan(0, 0.2)} aria-label="↓">↓</ToolBtn>
      <ToolBtn on={snapOn} onClick={() => setSnapOn(!snapOn)} data-testid="snap">⌗ {t("ed.snap")}</ToolBtn>
      <ToolBtn on={full} onClick={() => void toggleFull()} data-testid="fullscreen">⛶ {t(full ? "ed.exitFull" : "ed.full")}</ToolBtn>
      {!libOpen && <ToolBtn onClick={() => setLibOpen(true)} data-testid="library-open">☰ {t("ed.library")}</ToolBtn>}
      {pending && <Pill tone="info">{t("dia.pickSecond")}</Pill>}
      {dimMode && <Pill tone="info">{dimStart ? t("dia.dimSecond") : t("dia.dimFirst")}</Pill>}
      {nSel > 1 && <Pill tone="info">{t("ed.nSelected", { n: nSel })}</Pill>}
    </div>);

  return (
    <div className="space-y-4">
      {draft && !full && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--warn)] p-2 text-sm" data-testid="draft-banner">
          <span>{t("ed.draftFound", { date: new Date(draft.at).toLocaleString() })}</span>
          <Btn data-testid="draft-resume" onClick={() => { reset(draft.graph); setTitle(draft.title); setId(null); setDraft(null); fitTo(draft.graph); }}>{t("ed.resume")}</Btn>
          <Btn kind="ghost" onClick={() => { setDraft(null); try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ } }}>{t("ed.discard")}</Btn>
        </div>)}
      {!full && <Card>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("c.title")}><Input name="diagram-title" value={title} onChange={(e) => setTitle(e.target.value)} className="!w-56" /></Field>
          <ProjectPicker value={pid} onChange={setPid} />
          <Btn onClick={() => void save()} data-testid="diagram-save">{t("c.save")}</Btn>
          <Btn kind="ghost" onClick={newDoc}>{t("dia.new")}</Btn>
          <Select aria-label={t("dia.open")} value="" onChange={(e) => e.target.value && openDiagram(e.target.value)} className="!w-auto"><option value="">{t("dia.open")}…</option>{saved?.items.map((s) => <option key={s.id} value={s.id}>{s.title} (v{s.version}){s.project_title ? ` · ${s.project_title}` : ""}</option>)}</Select>
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <Btn kind="ghost" onClick={exportSvg} data-testid="export-svg">SVG</Btn>
          <Btn kind="ghost" onClick={exportPng}>PNG</Btn>
          <Btn kind="ghost" onClick={exportJson}>JSON</Btn>
          <Btn kind="ghost" onClick={toBom} data-testid="diagram-bom">{t("dia.toBom")}</Btn>
          {msg && <Pill tone="ok">{msg}</Pill>}
        </div>
        <details className="mt-2 rounded-lg border border-[var(--line)] p-2 text-sm" data-testid="print-panel">
          <summary className="cursor-pointer">{t("dia.print")}</summary>
          {!id ? <p className="mt-1 text-xs text-[var(--fg-3)]">{t("dia.printSaveFirst")}</p> : (
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <Select aria-label={t("dia.sheet")} value={pr.size} onChange={(e) => setPr({ ...pr, size: e.target.value })} name="print-size">{["A4", "A3", "A2", "A1"].map((x) => <option key={x}>{x}</option>)}</Select>
              <Select aria-label={t("dia.orientation")} value={pr.orientation} onChange={(e) => setPr({ ...pr, orientation: e.target.value })}><option value="landscape">{t("dia.landscape")}</option><option value="portrait">{t("dia.portrait")}</option></Select>
              <Input aria-label={t("dia.margin")} placeholder={t("dia.margin")} inputMode="decimal" value={pr.margin} onChange={(e) => setPr({ ...pr, margin: e.target.value })} />
              <Input aria-label={t("dia.project")} placeholder={t("dia.project")} value={pr.project} onChange={(e) => setPr({ ...pr, project: e.target.value })} />
              <Input aria-label={t("dia.number")} placeholder={t("dia.number")} value={pr.number} onChange={(e) => setPr({ ...pr, number: e.target.value })} name="print-number" />
              <Input aria-label={t("dia.designer")} placeholder={t("dia.designer")} value={pr.designer} onChange={(e) => setPr({ ...pr, designer: e.target.value })} />
              <a className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-center" target="_blank" rel="noreferrer" data-testid="print-pdf" href={`/api/diagrams/${id}?format=pdf&${new URLSearchParams({ size: pr.size, orientation: pr.orientation, margin: pr.margin || "10", project: pr.project, number: pr.number, designer: pr.designer }).toString()}`}>{t("dia.printPdf")}</a>
              <a className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-center" data-testid="export-dxf" href={`/api/diagrams/${id}?format=dxf`}>DXF</a>
              <p className="text-xs text-[var(--fg-3)] sm:col-span-3">{t("dia.printInfo")}</p>
            </div>
          )}
        </details>
        <ErrorBox error={err} />
      </Card>}
      {!full && <Card title={t("gen.title")} testId="generator" actions={<Btn kind="ghost" onClick={() => setShowGen((x) => !x)} data-testid="gen-toggle">{showGen ? t("c.close") : t("gen.open")}</Btn>}>
        {showGen ? (<div className="space-y-2">
          <Select name="gen-kind" aria-label={t("gen.kind")} value={gk} onChange={(e) => { setGk(e.target.value); setGp({}); }}><option value="">{t("gen.kind")}…</option>{gens?.items.map((g) => <option key={g.kind} value={g.kind}>{g.title}</option>)}</Select>
          {gk && <div className="grid gap-2 md:grid-cols-3">{gens?.items.find((g) => g.kind === gk)?.params.map((p) => <Field key={p.key} label={`${p.label}${p.unit ? ` (${p.unit})` : ""}`}><Input name={`gen-${p.key}`} value={gp[p.key] ?? String(p.default)} onChange={(e) => setGp({ ...gp, [p.key]: e.target.value })} /></Field>)}</div>}
          <Btn disabled={!gk} onClick={() => generate(gk, gp)} data-testid="gen-run">{t("gen.run")}</Btn>
          {gres && <div className="rounded-lg bg-[var(--bg-2)] p-2 text-xs" data-testid="gen-result">{gres.description.map((x) => <p key={x}>{x}</p>)}<ul className="mt-1 space-y-0.5">{gres.checks.map((c) => <li key={c.text} className={c.ok ? "text-[var(--ok)]" : "text-[var(--danger)]"}>{c.ok ? "✓" : "✗"} {c.text}</li>)}{gres.warnings.map((w) => <li key={w} className="text-[var(--warn)]">⚠ {w}</li>)}</ul><p className="mt-1 text-[var(--fg-3)]">{t("gen.validate")}</p></div>}
        </div>) : <p className="text-xs text-[var(--fg-3)]">{t("gen.info")}</p>}
      </Card>}
      <div ref={root} data-testid="editor-workspace" data-full={full || undefined} className={full ? "fixed inset-0 z-50 flex flex-col gap-2 overflow-hidden bg-[var(--bg)] p-2" : "space-y-2"}>
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-1" role="menubar" data-testid="menubar">
          {/* eslint-disable-next-line react-hooks/refs -- les actions des menus ne s'exécutent qu'au clic, jamais pendant le rendu */}
          {menus.map((m) => <Menu key={m.id} label={m.label} items={m.items} testId={m.id} />)}
          {full && <><span className="ml-2 truncate text-sm font-semibold">{title || t("dia.untitled")}</span>{msg && <Pill tone="ok">{msg}</Pill>}<ErrorBox error={err} /></>}
        </div>
        {toolbar}
        <input ref={importInput} type="file" accept="application/json,.json" className="sr-only" aria-hidden tabIndex={-1} data-testid="import-json" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importJson(f); }} />
        <div className={`grid min-h-0 grid-cols-1 gap-3 ${full ? "flex-1" : ""} ${libOpen && propsOpen ? "lg:grid-cols-[260px_minmax(0,1fr)_300px]" : libOpen ? "lg:grid-cols-[260px_minmax(0,1fr)]" : propsOpen ? "lg:grid-cols-[minmax(0,1fr)_300px]" : ""}`}>
          {libOpen && <div className="order-2 min-h-0 lg:order-none">{library}</div>}
          <div className="order-1 min-w-0 space-y-3 lg:order-none">{canvas}{!full && results}</div>
          {propsOpen && <div className={`order-3 min-h-0 lg:order-none ${full ? "overflow-y-auto" : ""}`}>{props}{full && <div className="mt-3">{results}</div>}</div>}
        </div>
      </div>
    </div>
  );
}
