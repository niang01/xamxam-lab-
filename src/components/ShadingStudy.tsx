"use client";
/**
 * Étude d'ombrage 3D d'un champ photovoltaïque : obstacles saisis (bâtiments, murs, arbres…), scène 3D (three.js) avec
 * ombres portées au mois et à l'heure choisis, pertes mensuelles sur le direct et le diffus (moteur géométrique
 * src/lib/studies/shading.ts), masque d'horizon, pondération par l'irradiation NASA POWER (données modélisées).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useT } from "@/components/providers";
import { Btn, Card, ErrorBox, Field, Input, Nature, Pill, Select } from "@/components/ui";
import { api } from "@/lib/client/api";
import { fieldPoints, shadedFraction, shadingStudy, sunPosition, type Field as PvField, type Obstacle } from "@/lib/studies/shading";
import { MEAN_DAYS, MONTH_DAYS, monthlyPoa } from "@/lib/studies/solar-geometry";

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const num = (s: string) => Number(s.replace(",", "."));

function Scene({ field, obstacles, sun }: { field: PvField; obstacles: Obstacle[]; sun: [number, number, number] | null }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current; if (!el) return;
    const w = el.clientWidth || 600, h = 360;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(w, h); renderer.shadowMap.enabled = true; el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0xdbeafe);
    // Repère three.js : x = est, y = haut, z = sud (−nord).
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 500);
    camera.position.copy(P(18, -22, 16)); camera.lookAt(P(0, 0, 0));
    scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshLambertMaterial({ color: 0xd9f99d }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const grid = new THREE.GridHelper(80, 40, 0x94a3b8, 0xcbd5e1); scene.add(grid);
    const g = (field.azimuth * Math.PI) / 180, b = (field.tilt * Math.PI) / 180;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(field.width, 0.05, field.length), new THREE.MeshLambertMaterial({ color: 0x1e3a8a }));
    panel.position.copy(P(field.cx, field.cy, field.z)); panel.rotation.order = "YXZ"; panel.rotation.y = -g; panel.rotation.x = -b;   // face vers l'azimut, inclinée
    panel.receiveShadow = true; panel.castShadow = true; scene.add(panel);
    for (const ob of obstacles) {
      const z0 = ob.z0 ?? 0;
      const mesh = ob.kind === "box" ? new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), new THREE.MeshLambertMaterial({ color: 0xa8a29e }))
        : new THREE.Mesh(new THREE.CylinderGeometry(ob.r, ob.r, ob.h, 24), new THREE.MeshLambertMaterial({ color: 0x15803d }));
      mesh.position.copy(P(ob.x, ob.y, z0 + ob.h / 2)); if (ob.kind === "box") mesh.rotation.y = ((ob.rot ?? 0) * Math.PI) / 180;
      mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
    }
    // Repère cardinal : flèche vers le nord.
    scene.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), P(-12, 0, 0.05), 4, 0xdc2626));
    if (sun && sun[2] > 0) {
      const light = new THREE.DirectionalLight(0xffffff, 1.2);
      light.position.copy(P(sun[0] * 60, sun[1] * 60, sun[2] * 60)); light.castShadow = true;
      Object.assign(light.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 200 });
      light.shadow.mapSize.set(2048, 2048); scene.add(light);
      const s = new THREE.Mesh(new THREE.SphereGeometry(1.2), new THREE.MeshBasicMaterial({ color: 0xfacc15 })); s.position.copy(P(sun[0] * 30, sun[1] * 30, sun[2] * 30)); scene.add(s);
    }
    let raf = 0, ang = 0, drag = false, lx = 0;
    const down = (e: PointerEvent) => { drag = true; lx = e.clientX; }, up = () => { drag = false; };
    const move = (e: PointerEvent) => { if (!drag) return; ang += (e.clientX - lx) * 0.01; lx = e.clientX; const r = Math.hypot(18, 22); camera.position.copy(P(r * Math.sin(ang + 0.68), -r * Math.cos(ang + 0.68), 16)); camera.lookAt(P(0, 0, 0)); };
    renderer.domElement.addEventListener("pointerdown", down); window.addEventListener("pointerup", up); renderer.domElement.addEventListener("pointermove", move);
    const loop = () => { renderer.render(scene, camera); raf = requestAnimationFrame(loop); }; loop();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointerup", up); renderer.dispose(); el.removeChild(renderer.domElement); };
  }, [field, obstacles, sun]);
  return <div ref={host} className="w-full touch-none overflow-hidden rounded-lg border border-[var(--line)]" data-testid="shading-3d" />;
}

export function ShadingStudy({ lat: lat0, lon: lon0 }: { lat?: number | null; lon?: number | null }) {
  const t = useT();
  const [lat, setLat] = useState(lat0 != null ? String(lat0) : "");
  const [lon, setLon] = useState(lon0 != null ? String(lon0) : "");
  const [f, setF] = useState({ width: "10", length: "4", tilt: "15", azimuth: "0", z: "1", cx: "0", cy: "0" });
  const [obs, setObs] = useState<Obstacle[]>([]);
  const [ghi, setGhi] = useState<number[] | null>(null);
  const [month, setMonth] = useState(11), [hour, setHour] = useState(10);
  const [err, setErr] = useState<unknown>(null);
  const field: PvField | null = useMemo(() => { const v = Object.values(f).map(num); return v.every(Number.isFinite) ? { width: num(f.width), length: num(f.length), tilt: num(f.tilt), azimuth: num(f.azimuth), z: num(f.z), cx: num(f.cx), cy: num(f.cy) } : null; }, [f]);
  const latN = num(lat);
  const ok = field && Number.isFinite(latN) && Math.abs(latN) <= 90;
  const poa = useMemo(() => (ok && ghi ? monthlyPoa({ lat: latN, ghi, tilt: field!.tilt, azimuth: field!.azimuth, albedo: 0.2 }).months : null), [ok, ghi, latN, field]);
  const res = useMemo(() => (ok ? shadingStudy(latN, field!, obs, poa?.map((m) => (m.poa > 0 ? ((m.h - m.hd) * m.rb) / m.poa : 0)), poa?.map((m, i) => m.poa * MONTH_DAYS[i])) : null), [ok, latN, field, obs, poa]);
  const sun = ok ? sunPosition(latN, MEAN_DAYS[month], (hour - 12) * 15) : null;
  const sunShade = ok && sun ? shadedFraction(fieldPoints(field!), sun.vector, obs) : null;
  const add = (kind: Obstacle["kind"]) => setObs([...obs, kind === "box" ? { kind, name: `Bâtiment ${obs.length + 1}`, x: 0, y: -8, w: 8, d: 4, h: 6, rot: 0 } : { kind, name: `Arbre ${obs.length + 1}`, x: 6, y: -6, r: 2, h: 7 }]);
  const upd = (i: number, k: string, v: string) => setObs(obs.map((o, j) => (j === i ? { ...o, [k]: k === "name" ? v : num(v) } as Obstacle : o)));
  const nasa = async () => {
    setErr(null);
    try { const r = await api<{ parameters: Record<string, { values: { value: number | null }[] }> }>(`/api/geo/climatology?lat=${latN}&lon=${num(lon)}&params=ALLSKY_SFC_SW_DWN`); const v = r.parameters.ALLSKY_SFC_SW_DWN.values.map((x) => x.value); if (v.some((x) => x == null)) throw new Error(t("sh.nasaGap")); setGhi(v as number[]); }
    catch (e) { setErr(e); }
  };
  const pct = (x: number | null) => (x == null ? "—" : `${(x * 100).toFixed(1)} %`);
  return (
    <Card title={t("sh.title")} testId="shading-study">
      <p className="text-xs text-[var(--fg-3)]">{t("sh.intro")}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Field label={t("sh.lat")}><Input name="sh-lat" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} /></Field>
        <Field label={t("sh.lon")}><Input name="sh-lon" inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} /></Field>
        {(["width", "length", "tilt", "azimuth", "z", "cx", "cy"] as const).map((k) => <Field key={k} label={t(`sh.f.${k}`)}><Input name={`sh-${k}`} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-sm">
        <Btn kind="ghost" data-testid="sh-add-box" onClick={() => add("box")}>＋ {t("sh.addBox")}</Btn><Btn kind="ghost" data-testid="sh-add-cyl" onClick={() => add("cyl")}>＋ {t("sh.addCyl")}</Btn>
        <Btn kind="ghost" data-testid="sh-nasa" disabled={!ok || !Number.isFinite(num(lon))} onClick={nasa}>{t("sh.nasa")}</Btn>{ghi && <Pill tone="info">NASA POWER · <Nature kind="modelled" /></Pill>}
      </div>
      <ErrorBox error={err} />
      {obs.length > 0 && <table className="mt-2 w-full text-xs" data-testid="sh-obstacles"><thead><tr className="text-left text-[var(--fg-3)]"><th>{t("sh.o.name")}</th><th>x (m)</th><th>y (m)</th><th>{t("sh.o.size")}</th><th>h (m)</th><th /></tr></thead><tbody>
        {obs.map((o, i) => <tr key={i} data-obstacle={i}>
          <td><Input aria-label={t("sh.o.name")} value={o.name} onChange={(e) => upd(i, "name", e.target.value)} /></td>
          <td><Input aria-label="x" name={`ob-${i}-x`} inputMode="decimal" value={String(o.x)} onChange={(e) => upd(i, "x", e.target.value)} className="!w-16" /></td>
          <td><Input aria-label="y" name={`ob-${i}-y`} inputMode="decimal" value={String(o.y)} onChange={(e) => upd(i, "y", e.target.value)} className="!w-16" /></td>
          <td className="flex gap-1">{o.kind === "box" ? <><Input aria-label="largeur" value={String(o.w)} onChange={(e) => upd(i, "w", e.target.value)} className="!w-14" /><Input aria-label="profondeur" value={String(o.d)} onChange={(e) => upd(i, "d", e.target.value)} className="!w-14" /><Input aria-label="rotation" value={String(o.rot ?? 0)} onChange={(e) => upd(i, "rot", e.target.value)} className="!w-14" /></> : <Input aria-label="rayon" value={String(o.r)} onChange={(e) => upd(i, "r", e.target.value)} className="!w-14" />}</td>
          <td><Input aria-label="hauteur" name={`ob-${i}-h`} inputMode="decimal" value={String(o.h)} onChange={(e) => upd(i, "h", e.target.value)} className="!w-16" /></td>
          <td><button type="button" className="text-[var(--danger)]" onClick={() => setObs(obs.filter((_, j) => j !== i))}>✕</button></td></tr>)}
      </tbody></table>}
      {ok && field && (<>
        <div className="mt-3 flex flex-wrap items-end gap-2 text-xs">
          <Field label={t("sh.month")}><Select name="sh-month" value={String(month)} onChange={(e) => setMonth(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</Select></Field>
          <label className="flex-1">{t("sh.hour")} : {hour} h (TSV)<input type="range" min={5} max={19} step={0.5} value={hour} onChange={(e) => setHour(Number(e.target.value))} className="w-full" name="sh-hour" /></label>
          <span data-testid="sh-sun">{sun ? `☀ ${sun.elevation.toFixed(1)}° / ${sun.azimuth.toFixed(1)}°` : ""} · {t("sh.shadedNow")} {pct(sunShade)}</span>
        </div>
        <Scene field={field} obstacles={obs} sun={sun ? sun.vector : null} />
      </>)}
      {res && (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <table className="text-xs" data-testid="sh-results"><thead><tr className="text-left text-[var(--fg-3)]"><th>{t("sh.month")}</th><th>{t("sh.beam")}</th><th>{t("sh.diffuse")}</th><th>{t("sh.total")}</th></tr></thead>
            <tbody>{res.months.map((m) => <tr key={m.month} className="border-t border-[var(--line)] font-mono" data-month={m.month}><td>{MONTHS[m.month - 1]}</td><td>{pct(m.beamLoss)}</td><td>{pct(m.diffuseLoss)}</td><td>{pct(m.totalLoss)}</td></tr>)}</tbody></table>
          <div>
            <p className="text-sm"><strong>{t("sh.annual")}</strong> <span data-testid="sh-annual">{res.annualLoss == null ? t("sh.needGhi") : pct(res.annualLoss)}</span> <Nature kind="calculation" /></p>
            <svg viewBox="0 0 360 120" className="mt-2 w-full rounded border border-[var(--line)] bg-white" data-testid="sh-mask" role="img" aria-label={t("sh.mask")}>
              <polyline fill="#94a3b8" stroke="#475569" points={`0,110 ${res.mask.map((m) => `${m.azimuth + 180},${110 - m.elevation * (100 / 90)}`).join(" ")} 360,110`} />
              {[-90, 0, 90].map((a) => <text key={a} x={a + 180} y={118} fontSize={8} textAnchor="middle" fill="#334155">{a === 0 ? "S" : a < 0 ? "E" : "O"}</text>)}
              {res.months[month].hours.map((h) => <circle key={h.hour} cx={h.azimuth + 180} cy={110 - h.elevation * (100 / 90)} r={2} fill={h.shaded > 0 ? "#dc2626" : "#f59e0b"} />)}
            </svg>
            <p className="text-[11px] text-[var(--fg-3)]">{t("sh.maskNote")}</p>
            <ul className="mt-1 list-disc pl-4 text-[11px] text-[var(--fg-3)]">{res.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        </div>)}
      {!ok && <p className="mt-2 text-xs text-[var(--warn)]">{t("sh.needLat")}</p>}
    </Card>
  );
}
