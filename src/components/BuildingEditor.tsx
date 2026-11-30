"use client";
/**
 * Éditeur de bâtiment (BIM) : plan 2D par niveau (murs tracés au clic, portes et fenêtres logées dans les murs,
 * escaliers, dalles), cotations automatiques, vue 3D (three.js), contrôles, métré, exports IFC4, DXF et SVG,
 * enregistrement versionné. Les valeurs par défaut (épaisseurs, hauteurs, dimensions d'ouvertures) sont des valeurs
 * de saisie modifiables, pas des prescriptions.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useT } from "./providers";
import { Btn, Card, ErrorBox, Field, Input, Pill, Select } from "./ui";
import { ToolBtn } from "./editor/Menu";
import { useData } from "@/lib/client/hooks";
import { api, post, put } from "@/lib/client/api";
import { along, check, footprintBox, len, levelOf, quantities, roofGeometry, sampleBuilding, stairCheck, stairProfile, toDxf, toIfc, wallDimensions, wallOutline, type Building, type Opening, type Wall, type XY } from "@/lib/bim/building";

type Tool = "select" | "wall" | "door" | "window" | "stair";
type Sel = { kind: "wall" | "opening" | "stair"; id: string } | null;
const SNAP = 0.1;
const sn = (v: number) => Number((Math.round(v / SNAP) * SNAP).toFixed(2));
const num = (s: string) => Number(s.replace(",", "."));
function dl(name: string, data: BlobPart, type: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "_"); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
const nextId = (prefix: string, ids: string[]) => { let i = 1; while (ids.includes(`${prefix}${i}`)) i++; return `${prefix}${i}`; };
/** Projection d'un point sur l'axe d'un mur : abscisse le long du mur et distance à l'axe. */
function project(w: Wall, p: XY) { const L = len(w), ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L, dx = p[0] - w.a[0], dy = p[1] - w.a[1]; const t = dx * ux + dy * uy; return { t, d: Math.abs(dx * uy - dy * ux) }; }

function View3D({ b }: { b: Building }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current; if (!el) return;
    const w = el.clientWidth || 600, h = 380;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); } catch { el.textContent = "WebGL indisponible sur cet appareil."; return; }
    renderer.setSize(w, h); el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe0f2fe);
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);   // x est, y nord → three : y haut
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.copy(P(20, -30, 40)); scene.add(sun);
    const box = footprintBox(b) ?? { x0: 0, y0: 0, x1: 10, y1: 8, z: 3 };
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, span = Math.max(box.x1 - box.x0, box.y1 - box.y0, 6);
    const grid = new THREE.GridHelper(Math.ceil(span * 3), Math.ceil(span * 3), 0x94a3b8, 0xcbd5e1); grid.position.copy(P(cx, cy, -0.001)); scene.add(grid);
    const mat = (c: number, o = 1) => new THREE.MeshLambertMaterial({ color: c, transparent: o < 1, opacity: o });
    const piece = (w: Wall, z0: number, t0: number, t1: number, zb: number, zt: number, m: THREE.Material) => {
      if (t1 - t0 < 1e-6 || zt - zb < 1e-6) return;
      const g = new THREE.Mesh(new THREE.BoxGeometry(t1 - t0, zt - zb, w.thickness), m);
      const c = along(w, (t0 + t1) / 2); g.position.copy(P(c[0], c[1], z0 + (zb + zt) / 2));
      g.rotation.y = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]); scene.add(g);
    };
    const wallM = mat(0xf5f5f4), doorM = mat(0x92400e), glassM = mat(0x38bdf8, 0.45);
    for (const w of b.walls) {
      const z0 = levelOf(b, w.level).elevation, ops = b.openings.filter((o) => o.wall === w.id).sort((p, q) => p.offset - q.offset);
      let d = 0;
      for (const o of ops) {
        piece(w, z0, d, o.offset, 0, w.height, wallM);
        piece(w, z0, o.offset, o.offset + o.width, 0, o.sill, wallM); piece(w, z0, o.offset, o.offset + o.width, o.sill + o.height, w.height, wallM);
        piece({ ...w, thickness: 0.05 }, z0, o.offset, o.offset + o.width, o.sill, o.sill + o.height, o.kind === "door" ? doorM : glassM);
        d = Math.max(d, o.offset + o.width);
      }
      piece(w, z0, d, len(w), 0, w.height, wallM);
    }
    for (const s of b.slabs) {
      const sh = new THREE.Shape(s.points.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: s.thickness, bevelEnabled: false }), mat(0xd6d3d1));
      g.rotation.x = -Math.PI / 2; g.position.y = levelOf(b, s.level).elevation - s.thickness; scene.add(g);
    }
    for (const s of b.stairs) {
      const sh = new THREE.Shape(stairProfile(b, s).map(([u, v]) => new THREE.Vector2(u, v)));
      const g = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: s.width, bevelEnabled: false }), mat(0xa8a29e));
      // Profil dans (u, v) ; extrusion vers la droite de la montée.
      const a = (s.rot * Math.PI) / 180; g.position.copy(P(s.x, s.y, levelOf(b, s.level).elevation)); g.rotation.y = a; scene.add(g);
    }
    const r = roofGeometry(b);
    if (r && b.roof) {
      const t = b.roof.thickness, m = mat(0xb91c1c);
      if (r.kind === "flat") { const g = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, t, r.y1 - r.y0), m); g.position.copy(P((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.z + t / 2)); scene.add(g); }
      else for (const side of [-1, 1]) {
        // Versant : de l'égout (y0 ou y1, z égout) au faîtage (yr, z faîtage), épaisseur posée sur la pente.
        const ye = side < 0 ? r.y0 : r.y1, ze = r.z - (r.eaveDrop ?? 0), a = (b.roof.pitch * Math.PI) / 180;
        const g = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, t, Math.hypot(r.yr! - ye, r.ridge - ze)), m);
        g.position.copy(P((r.x0 + r.x1) / 2, (ye + r.yr!) / 2, (ze + r.ridge) / 2 + t / 2)); g.rotation.x = -side * a; scene.add(g);
      }
    }
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 1000);
    let ang = -0.7, drag = false, lx = 0; const R = span * 1.8, zc = (r?.ridge ?? box.z) / 2;
    const place = () => { camera.position.copy(P(cx + R * Math.sin(ang), cy - R * Math.cos(ang), R * 0.7)); camera.lookAt(P(cx, cy, zc)); };
    place();
    const down = (e: PointerEvent) => { drag = true; lx = e.clientX; }, up = () => { drag = false; };
    const move = (e: PointerEvent) => { if (!drag) return; ang += (e.clientX - lx) * 0.01; lx = e.clientX; place(); };
    renderer.domElement.addEventListener("pointerdown", down); window.addEventListener("pointerup", up); renderer.domElement.addEventListener("pointermove", move);
    let raf = 0; const loop = () => { renderer.render(scene, camera); raf = requestAnimationFrame(loop); }; loop();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointerup", up); renderer.dispose(); el.removeChild(renderer.domElement); };
  }, [b]);
  return <div ref={host} className="w-full touch-none overflow-hidden rounded-lg border border-[var(--line)]" data-testid="bim-3d" />;
}

export function BuildingEditor() {
  const t = useT();
  const [b, setB0] = useState<Building>(() => sampleBuilding());
  const hist = useRef<{ past: Building[]; future: Building[] }>({ past: [], future: [] });
  const setB = (f: (x: Building) => Building) => setB0((x) => { const n = f(x); if (n !== x) { hist.current.past.push(x); hist.current.future = []; } return n; });
  const undo = () => { const p = hist.current.past.pop(); if (p) { hist.current.future.push(b); setB0(p); } };
  const redo = () => { const n = hist.current.future.pop(); if (n) { hist.current.past.push(b); setB0(n); } };
  const [level, setLevel] = useState("rdc");
  const [tool, setTool] = useState<Tool>("select");
  const [sel, setSel] = useState<Sel>(null);
  const [start, setStart] = useState<XY | null>(null);
  const [mouse, setMouse] = useState<XY | null>(null);
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [defaults, setDefaults] = useState({ thickness: "0.20", height: "2.80", dw: "0.90", dh: "2.10", ww: "1.20", wh: "1.20", sill: "0.90" });
  const [title, setTitle] = useState("Bâtiment"); const [id, setId] = useState<string | null>(null); const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null);
  const { data: saved, reload } = useData<{ items: { id: string; title: string; version: number }[] }>("/api/batiments");
  const svg = useRef<SVGSVGElement>(null);
  const issues = useMemo(() => check(b), [b]);
  const q = useMemo(() => quantities(b), [b]);
  const lv = b.levels.find((l) => l.id === level) ?? b.levels[0];
  const walls = b.walls.filter((w) => w.level === lv.id);
  // Vue : emprise des murs du niveau + marge (y inversé : nord en haut).
  const ext = useMemo(() => { const xs = b.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = b.walls.flatMap((w) => [w.a[1], w.b[1]]); const x0 = Math.min(0, ...xs) - 2, x1 = Math.max(10, ...xs) + 2, y0 = Math.min(0, ...ys) - 2, y1 = Math.max(8, ...ys) + 2; return { x0, x1, y0, y1 }; }, [b.walls]);
  const Y = (y: number) => -y;
  const pt = (e: { clientX: number; clientY: number }): XY => { const m = svg.current!.getScreenCTM()!.inverse(); const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [p.x, -p.y]; };
  const snapPt = (p: XY): XY => { for (const w of walls) for (const e of [w.a, w.b]) if (Math.hypot(e[0] - p[0], e[1] - p[1]) < 0.3) return e; return [sn(p[0]), sn(p[1])]; };
  const nearestWall = (p: XY) => { let best: { w: Wall; t: number; d: number } | null = null; for (const w of walls) { const r = project(w, p); if (r.t >= 0 && r.t <= len(w) && r.d <= w.thickness / 2 + 0.3 && (!best || r.d < best.d)) best = { w, ...r }; } return best; };

  const onDown = (e: React.PointerEvent) => {
    const p = pt(e);
    if (tool === "wall") {
      const s = snapPt(p);
      if (!start) { setStart(s); return; }
      if (Math.hypot(s[0] - start[0], s[1] - start[1]) < 0.05) { setStart(null); return; }
      setB((x) => ({ ...x, walls: [...x.walls, { id: nextId("M", x.walls.map((w) => w.id)), level: lv.id, a: start, b: s, thickness: num(defaults.thickness), height: num(defaults.height) }] }));
      setStart(s); return;
    }
    if (tool === "door" || tool === "window") {
      const hit = nearestWall(p); if (!hit) return;
      const d = tool === "door", wd = num(d ? defaults.dw : defaults.ww);
      const o: Opening = { id: nextId(d ? "P" : "F", b.openings.map((x) => x.id)), wall: hit.w.id, kind: tool, offset: Math.max(0, Math.min(len(hit.w) - wd, sn(hit.t - wd / 2))), width: wd, height: num(d ? defaults.dh : defaults.wh), sill: d ? 0 : num(defaults.sill) };
      setB((x) => ({ ...x, openings: [...x.openings, o] })); setSel({ kind: "opening", id: o.id }); return;
    }
    if (tool === "stair") {
      const s = snapPt(p), nid = nextId("E", b.stairs.map((x) => x.id));
      setB((x) => ({ ...x, stairs: [...x.stairs, { id: nid, level: lv.id, x: s[0], y: s[1], rot: 0, width: 1, risers: Math.max(2, Math.round(lv.height / 0.17)), going: 0.28 }] }));
      setSel({ kind: "stair", id: nid }); setTool("select"); return;
    }
    setSel(null);
  };
  function del() {
    if (!sel) return;
    setB((x) => sel.kind === "wall" ? { ...x, walls: x.walls.filter((w) => w.id !== sel.id), openings: x.openings.filter((o) => o.wall !== sel.id) }
      : sel.kind === "opening" ? { ...x, openings: x.openings.filter((o) => o.id !== sel.id) } : { ...x, stairs: x.stairs.filter((s) => s.id !== sel.id) });
    setSel(null);
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName; if (tag === "INPUT" || tag === "SELECT") return;
      if (e.key === "Escape") { setStart(null); setTool("select"); }
      if ((e.key === "Delete" || e.key === "Backspace") && sel) del();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    };
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  });
  const patch = <K extends "walls" | "openings" | "stairs">(k: K, oid: string, v: Partial<Building[K][number]>) => setB((x) => ({ ...x, [k]: (x[k] as { id: string }[]).map((o) => (o.id === oid ? { ...o, ...v } : o)) }));
  function addLevel() {
    const top = [...b.levels].sort((p, q) => q.elevation - p.elevation)[0];
    const nid = nextId("n", b.levels.map((l) => l.id));
    setB((x) => ({ ...x, levels: [...x.levels, { id: nid, name: `Niveau ${x.levels.length}`, elevation: Math.round((top.elevation + top.height + 0.2) * 100) / 100, height: top.height }],
      walls: [...x.walls, ...x.walls.filter((w) => w.level === top.id).map((w) => ({ ...w, id: `${w.id}-${nid}`, level: nid }))] }));
    setLevel(nid);
  }
  function slabFromWalls() {
    const ws = walls; if (!ws.length) return;
    const tk = Math.max(...ws.map((w) => w.thickness)) / 2, xs = ws.flatMap((w) => [w.a[0], w.b[0]]), ys = ws.flatMap((w) => [w.a[1], w.b[1]]);
    const x0 = Math.min(...xs) - tk, x1 = Math.max(...xs) + tk, y0 = Math.min(...ys) - tk, y1 = Math.max(...ys) + tk;
    setB((x) => ({ ...x, slabs: [...x.slabs.filter((s) => s.level !== lv.id), { id: nextId("D", x.slabs.map((s) => s.id)), level: lv.id, points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], thickness: 0.2 }] }));
  }
  async function save() {
    setErr(null);
    try {
      const body = { title: title || "Bâtiment", building: { ...b, name: title || b.name } };
      if (id) { const r = await put<{ version: number }>(`/api/batiments/${id}`, body); setMsg(t("dia.savedV", { v: r.version })); }
      else { const r = await post<{ id: string }>("/api/batiments", body); setId(r.id); setMsg(t("dia.savedV", { v: 1 })); }
      reload();
    } catch (e) { setErr(e); }
  }
  async function open(oid: string) { try { const r = await api<{ id: string; title: string; building: Building }>(`/api/batiments/${oid}`); setB0(r.building); setTitle(r.title); setId(r.id); setLevel(r.building.levels[0].id); hist.current = { past: [], future: [] }; } catch (e) { setErr(e); } }
  const exportSvg = () => { const s = svg.current; if (s) dl(`${title}-${lv.name}.svg`, new XMLSerializer().serializeToString(s), "image/svg+xml"); };

  const selWall = sel?.kind === "wall" ? b.walls.find((w) => w.id === sel.id) : null;
  const selOp = sel?.kind === "opening" ? b.openings.find((o) => o.id === sel.id) : null;
  const selSt = sel?.kind === "stair" ? b.stairs.find((s) => s.id === sel.id) : null;
  const numIn = (name: string, v: number, on: (n: number) => void) => <Input name={name} inputMode="decimal" defaultValue={String(v)} key={`${name}-${v}`} onBlur={(e) => { const n = num(e.target.value); if (Number.isFinite(n)) on(n); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className="!w-20" />;
  const errors = issues.filter((i) => i.level === "error");
  return (
    <div className="space-y-3" data-testid="bim-editor">
      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("c.title")}><Input name="bim-title" value={title} onChange={(e) => setTitle(e.target.value)} className="!w-48" /></Field>
          <Btn onClick={save} data-testid="bim-save">{t("c.save")}</Btn>
          <Select aria-label={t("dia.open")} value="" onChange={(e) => e.target.value && open(e.target.value)} className="!w-auto"><option value="">{t("dia.open")}…</option>{saved?.items.map((x) => <option key={x.id} value={x.id}>{x.title} (v{x.version})</option>)}</Select>
          <Btn kind="ghost" onClick={() => { setB(() => ({ name: title, levels: [{ id: "rdc", name: "Rez-de-chaussée", elevation: 0, height: 2.8 }], walls: [], openings: [], slabs: [], stairs: [], roof: null })); setLevel("rdc"); setId(null); }} data-testid="bim-new">{t("bim.new")}</Btn>
          <Btn kind="ghost" onClick={() => dl(`${title}.ifc`, toIfc({ ...b, name: title || b.name }), "application/x-step")} data-testid="bim-ifc">IFC4</Btn>
          <Btn kind="ghost" onClick={() => dl(`${title}-${lv.name}.dxf`, toDxf(b, lv.id), "application/dxf")} data-testid="bim-dxf">DXF</Btn>
          <Btn kind="ghost" onClick={exportSvg} disabled={view !== "2d"}>SVG</Btn>
          {msg && <Pill tone="ok">{msg}</Pill>}
        </div>
        <ErrorBox error={err} />
      </Card>
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <Select name="bim-level" value={lv.id} onChange={(e) => setLevel(e.target.value)} className="!w-auto">{b.levels.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.elevation.toFixed(2)} m)</option>)}</Select>
        <ToolBtn onClick={addLevel} data-testid="bim-add-level">+ {t("bim.level")}</ToolBtn>
        <span className="mx-1 h-4 w-px bg-[var(--line)]" />
        {(["select", "wall", "door", "window", "stair"] as const).map((k) => <ToolBtn key={k} on={tool === k} onClick={() => { setTool(k); setStart(null); }} data-testid={`bim-tool-${k}`}>{t(`bim.tool.${k}`)}</ToolBtn>)}
        <ToolBtn onClick={slabFromWalls} data-testid="bim-slab">{t("bim.slab")}</ToolBtn>
        <ToolBtn onClick={undo} data-testid="bim-undo">↶</ToolBtn><ToolBtn onClick={redo} data-testid="bim-redo">↷</ToolBtn>
        <span className="mx-1 h-4 w-px bg-[var(--line)]" />
        <ToolBtn on={view === "2d"} onClick={() => setView("2d")} data-testid="bim-view-2d">2D</ToolBtn><ToolBtn on={view === "3d"} onClick={() => setView("3d")} data-testid="bim-view-3d">3D</ToolBtn>
        <span className="ml-2" data-testid="bim-status">{errors.length ? <Pill tone="danger">{t("bim.errors", { n: errors.length })}</Pill> : <Pill tone="ok">{t("bim.ok")}</Pill>}</span>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        {view === "3d" ? <View3D b={b} /> : (
          <svg ref={svg} xmlns="http://www.w3.org/2000/svg" viewBox={`${ext.x0} ${-ext.y1} ${ext.x1 - ext.x0} ${ext.y1 - ext.y0}`} className="h-[60vh] w-full touch-none select-none rounded-lg border border-[var(--line)] bg-white" data-testid="bim-canvas"
            onPointerDown={onDown} onPointerMove={(e) => setMouse(snapPt(pt(e)))}>
            <defs><pattern id="g1" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#e2e8f0" strokeWidth="0.02" /></pattern></defs>
            <rect x={ext.x0} y={-ext.y1} width={ext.x1 - ext.x0} height={ext.y1 - ext.y0} fill="url(#g1)" />
            {b.slabs.filter((s) => s.level === lv.id).map((s) => <polygon key={s.id} points={s.points.map(([x, y]) => `${x},${Y(y)}`).join(" ")} fill="#f5f5f4" stroke="#a8a29e" strokeWidth={0.02} />)}
            {walls.map((w) => <polygon key={w.id} data-wall={w.id} points={wallOutline(w).map(([x, y]) => `${x},${Y(y)}`).join(" ")} fill={sel?.id === w.id ? "#0891b2" : "#334155"} stroke="#0f172a" strokeWidth={0.02}
              onPointerDown={(e) => { if (tool !== "select") return; e.stopPropagation(); setSel({ kind: "wall", id: w.id }); }} />)}
            {b.openings.filter((o) => walls.some((w) => w.id === o.wall)).map((o) => {
              const w = b.walls.find((x) => x.id === o.wall)!, p = along(w, o.offset), q = along(w, o.offset + o.width), a = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
              const c = along(w, o.offset + o.width / 2);
              return (
                <g key={o.id} data-opening={o.id} onPointerDown={(e) => { if (tool !== "select") return; e.stopPropagation(); setSel({ kind: "opening", id: o.id }); }}>
                  <g transform={`translate(${c[0]} ${Y(c[1])}) rotate(${(-a * 180) / Math.PI})`}>
                    <rect x={-o.width / 2} y={-w.thickness / 2 - 0.01} width={o.width} height={w.thickness + 0.02} fill="#fff" stroke={sel?.id === o.id ? "#0891b2" : "#0f172a"} strokeWidth={0.03} />
                    {o.kind === "window" ? <><line x1={-o.width / 2} x2={o.width / 2} y1={0} y2={0} stroke="#0284c7" strokeWidth={0.03} /><line x1={-o.width / 2} x2={o.width / 2} y1={-w.thickness / 4} y2={-w.thickness / 4} stroke="#0284c7" strokeWidth={0.02} /></>
                      : <><line x1={-o.width / 2} y1={-w.thickness / 2} x2={-o.width / 2} y2={-w.thickness / 2 - o.width} stroke="#92400e" strokeWidth={0.03} /><path d={`M ${o.width / 2} ${-w.thickness / 2} A ${o.width} ${o.width} 0 0 0 ${-o.width / 2} ${-w.thickness / 2 - o.width}`} fill="none" stroke="#92400e" strokeWidth={0.02} strokeDasharray="0.06 0.04" /></>}
                  </g>
                  <text x={(p[0] + q[0]) / 2} y={Y((p[1] + q[1]) / 2) - w.thickness - 0.15} fontSize={0.25} textAnchor="middle" fill="#475569">{o.id}</text>
                </g>);
            })}
            {b.stairs.filter((s) => s.level === lv.id).map((s) => {
              const run = s.going * (s.risers - 1);
              return (
                <g key={s.id} data-stair={s.id} transform={`translate(${s.x} ${Y(s.y)}) rotate(${-s.rot})`} onPointerDown={(e) => { if (tool !== "select") return; e.stopPropagation(); setSel({ kind: "stair", id: s.id }); }}>
                  <rect x={0} y={0} width={run} height={s.width} fill="#fafaf9" stroke={sel?.id === s.id ? "#0891b2" : "#57534e"} strokeWidth={0.03} />
                  {Array.from({ length: s.risers - 1 }, (_, i) => <line key={i} x1={(i + 1) * s.going} x2={(i + 1) * s.going} y1={0} y2={s.width} stroke="#a8a29e" strokeWidth={0.015} />)}
                  <line x1={0.1} y1={s.width / 2} x2={run - 0.1} y2={s.width / 2} stroke="#57534e" strokeWidth={0.02} markerEnd="" /><text x={run / 2} y={s.width / 2 - 0.05} fontSize={0.22} textAnchor="middle" fill="#57534e">{s.id} ↑</text>
                </g>);
            })}
            {wallDimensions(b, lv.id).map((d) => {
              const a = Math.atan2(d.b[1] - d.a[1], d.b[0] - d.a[0]) * 180 / Math.PI, flip = a > 90 || a <= -90;
              const mx = (d.a[0] + d.b[0]) / 2, my = (d.a[1] + d.b[1]) / 2;
              return <g key={`c${d.id}`} data-dim={d.id} pointerEvents="none"><line x1={d.a[0]} y1={Y(d.a[1])} x2={d.b[0]} y2={Y(d.b[1])} stroke="#dc2626" strokeWidth={0.015} />
                {[d.a, d.b].map((p, k) => <circle key={k} cx={p[0]} cy={Y(p[1])} r={0.04} fill="#dc2626" />)}
                <text x={mx} y={Y(my)} transform={`rotate(${-(flip ? a + 180 : a)} ${mx} ${Y(my)})`} dy={-0.06} fontSize={0.24} textAnchor="middle" fill="#dc2626">{d.text}</text></g>;
            })}
            {tool === "wall" && start && mouse && <line x1={start[0]} y1={Y(start[1])} x2={mouse[0]} y2={Y(mouse[1])} stroke="#0891b2" strokeWidth={num(defaults.thickness) || 0.2} strokeOpacity={0.5} pointerEvents="none" />}
            {tool === "wall" && start && mouse && <text x={mouse[0] + 0.2} y={Y(mouse[1]) - 0.2} fontSize={0.3} fill="#0891b2" pointerEvents="none">{Math.hypot(mouse[0] - start[0], mouse[1] - start[1]).toFixed(2)} m</text>}
            <g transform={`translate(${ext.x1 - 1} ${-ext.y1 + 1.4})`} pointerEvents="none"><line x1={0} y1={0.8} x2={0} y2={-0.6} stroke="#dc2626" strokeWidth={0.06} /><text y={-0.7} fontSize={0.4} textAnchor="middle" fill="#dc2626">N</text></g>
          </svg>)}
        <div className="space-y-2 text-sm">
          {selWall && (
            <div className="rounded-lg border border-[var(--line)] p-2" data-testid="bim-props">
              <p className="font-semibold">{t("bim.wall")} {selWall.id} — {len(selWall).toFixed(2)} m</p>
              <label className="mt-1 flex items-center justify-between gap-1 text-xs">{t("bim.thickness")}{numIn("w-thickness", selWall.thickness, (v) => patch("walls", selWall.id, { thickness: v }))}</label>
              <label className="mt-1 flex items-center justify-between gap-1 text-xs">{t("bim.height")}{numIn("w-height", selWall.height, (v) => patch("walls", selWall.id, { height: v }))}</label>
              <Btn kind="danger" className="mt-2" onClick={del}>{t("c.delete")}</Btn>
            </div>)}
          {selOp && (
            <div className="rounded-lg border border-[var(--line)] p-2" data-testid="bim-props">
              <p className="font-semibold">{selOp.kind === "door" ? t("bim.tool.door") : t("bim.tool.window")} {selOp.id} ({selOp.wall})</p>
              {(["offset", "width", "height", "sill"] as const).map((k) => <label key={k} className="mt-1 flex items-center justify-between gap-1 text-xs">{t(`bim.op.${k}`)}{numIn(`o-${k}`, selOp[k], (v) => patch("openings", selOp.id, { [k]: v }))}</label>)}
              <Btn kind="danger" className="mt-2" onClick={del}>{t("c.delete")}</Btn>
            </div>)}
          {selSt && (() => { const c = stairCheck(b, selSt); return (
            <div className="rounded-lg border border-[var(--line)] p-2" data-testid="bim-props">
              <p className="font-semibold">{t("bim.tool.stair")} {selSt.id}</p>
              {(["risers", "going", "width", "rot", "x", "y"] as const).map((k) => <label key={k} className="mt-1 flex items-center justify-between gap-1 text-xs">{t(`bim.st.${k}`)}{numIn(`s-${k}`, selSt[k], (v) => patch("stairs", selSt.id, { [k]: k === "risers" ? Math.max(2, Math.round(v)) : v }))}</label>)}
              <p className="mt-1 text-xs" data-testid="bim-blondel">h = {c.riser.toFixed(3)} m · g = {c.going.toFixed(3)} m · 2h + g = {c.blondel.toFixed(3)} m</p>
              <Btn kind="danger" className="mt-2" onClick={del}>{t("c.delete")}</Btn>
            </div>); })()}
          <div className="rounded-lg border border-[var(--line)] p-2">
            <p className="text-xs font-semibold">{t("bim.levelProps")}</p>
            <label className="mt-1 flex items-center justify-between gap-1 text-xs">{t("c.name")}<Input name="lv-name" value={lv.name} onChange={(e) => setB((x) => ({ ...x, levels: x.levels.map((l) => (l.id === lv.id ? { ...l, name: e.target.value } : l)) }))} className="!w-32" /></label>
            <label className="mt-1 flex items-center justify-between gap-1 text-xs">{t("bim.elevation")}{numIn("lv-elev", lv.elevation, (v) => setB((x) => ({ ...x, levels: x.levels.map((l) => (l.id === lv.id ? { ...l, elevation: v } : l)) })))}</label>
            <label className="mt-1 flex items-center justify-between gap-1 text-xs">{t("bim.storeyHeight")}{numIn("lv-height", lv.height, (v) => setB((x) => ({ ...x, levels: x.levels.map((l) => (l.id === lv.id ? { ...l, height: v } : l)) })))}</label>
          </div>
          <div className="rounded-lg border border-[var(--line)] p-2">
            <p className="text-xs font-semibold">{t("bim.defaults")}</p>
            {(Object.keys(defaults) as (keyof typeof defaults)[]).map((k) => <label key={k} className="mt-1 flex items-center justify-between gap-1 text-xs">{t(`bim.def.${k}`)}<Input name={`def-${k}`} inputMode="decimal" value={defaults[k]} onChange={(e) => setDefaults({ ...defaults, [k]: e.target.value })} className="!w-20" /></label>)}
          </div>
          <div className="rounded-lg border border-[var(--line)] p-2" data-testid="bim-roof">
            <p className="text-xs font-semibold">{t("bim.roof")}</p>
            <Select name="roof-kind" value={b.roof?.kind ?? "none"} onChange={(e) => { const v = e.target.value; setB((x) => ({ ...x, roof: v === "none" ? null : { kind: v as "flat" | "gable", thickness: x.roof?.thickness ?? 0.2, overhang: x.roof?.overhang ?? 0.3, pitch: v === "gable" ? (x.roof?.pitch || 30) : 0 } })); }}>
              <option value="none">{t("bim.roof.none")}</option><option value="flat">{t("bim.roof.flat")}</option><option value="gable">{t("bim.roof.gable")}</option>
            </Select>
            {b.roof && (["thickness", "overhang", "pitch"] as const).filter((k) => k !== "pitch" || b.roof!.kind === "gable").map((k) => <label key={k} className="mt-1 flex items-center justify-between gap-1 text-xs">{t(`bim.roof.${k}`)}{numIn(`roof-${k}`, b.roof![k], (v) => setB((x) => ({ ...x, roof: x.roof ? { ...x.roof, [k]: v } : null })))}</label>)}
          </div>
          <div className="rounded-lg border border-[var(--line)] p-2" data-testid="bim-quantities">
            <p className="text-xs font-semibold">{t("bim.quantities")}</p>
            <table className="mt-1 w-full text-xs"><tbody>
              <tr><td>{t("bim.q.wallLength")}</td><td className="text-right" data-q="wallLength">{q.totals.wallLength.toFixed(2)} m</td></tr>
              <tr><td>{t("bim.q.wallArea")}</td><td className="text-right" data-q="wallNetArea">{q.totals.wallNetArea.toFixed(2)} m²</td></tr>
              <tr><td>{t("bim.q.wallVolume")}</td><td className="text-right" data-q="wallVolume">{q.totals.wallVolume.toFixed(3)} m³</td></tr>
              <tr><td>{t("bim.q.slab")}</td><td className="text-right">{q.totals.slabArea.toFixed(2)} m² · {q.totals.slabVolume.toFixed(2)} m³</td></tr>
              <tr><td>{t("bim.q.openings")}</td><td className="text-right" data-q="openings">{q.totals.doors} / {q.totals.windows}</td></tr>
              <tr><td>{t("bim.q.roof")}</td><td className="text-right">{q.totals.roofArea != null ? `${q.totals.roofArea.toFixed(2)} m²` : "—"}</td></tr>
            </tbody></table>
            <ul className="mt-1 list-disc pl-4 text-[11px] text-[var(--fg-3)]">{q.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
          <div className="rounded-lg border border-[var(--line)] p-2" data-testid="bim-checks">
            <p className="text-xs font-semibold">{t("bim.checks")} ({issues.length})</p>
            <ul className="max-h-40 list-disc overflow-y-auto pl-4 text-xs">{issues.map((i, k) => <li key={k} className={i.level === "error" ? "text-[var(--danger)]" : "text-[var(--warn)]"}>{i.text}</li>)}</ul>
          </div>
          <p className="text-[11px] text-[var(--fg-3)]">{t("bim.help")}</p>
        </div>
      </div>
    </div>
  );
}
