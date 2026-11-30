"use client";
/**
 * Télémétrie MAVLink par liaison série directe du navigateur (Web Serial : contrôleur de vol en USB ou radio de
 * télémétrie). LECTURE SEULE : aucune commande n'est envoyée d'ici (les commandes passent par la proposition et la
 * confirmation humaine du Drone Command Center). Trames décodées et CRC contrôlés par src/lib/mavlink.ts.
 */
import { useRef, useState } from "react";
import { useT } from "../providers";
import { Btn, Card, ErrorBox, Field, Pill, Select } from "../ui";
import { MavlinkReader, type Values } from "@/lib/mavlink";

type Port = { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; readable: ReadableStream<Uint8Array> | null };
const MAV_AUTOPILOT: Record<number, string> = { 3: "ArduPilot", 12: "PX4" };

export function MavlinkSerial() {
  const t = useT();
  const [baud, setBaud] = useState("57600");
  const [state, setState] = useState<Record<string, Values>>({});
  const [stats, setStats] = useState({ ok: 0, badCrc: 0, unknown: 0 });
  const [running, setRunning] = useState(false); const [err, setErr] = useState<unknown>(null);
  const stop = useRef<(() => Promise<void>) | null>(null);
  const supported = typeof navigator !== "undefined" && "serial" in navigator;
  async function start() {
    setErr(null);
    try {
      const port = await (navigator as unknown as { serial: { requestPort(): Promise<Port> } }).serial.requestPort();
      await port.open({ baudRate: Number(baud) });
      const reader = port.readable!.getReader(), mav = new MavlinkReader(); setRunning(true);
      stop.current = async () => { try { await reader.cancel(); } catch { /* */ } reader.releaseLock(); await port.close(); setRunning(false); };
      (async () => {
        try { for (;;) { const { value, done } = await reader.read(); if (done) break; const msgs = mav.push(value); if (msgs.length) setState((s) => { const n = { ...s }; for (const m of msgs) n[m.name] = { ...m.fields, _sysid: m.sysid }; return n; }); setStats({ ...mav.stats }); } }
        catch (e) { setErr(e); } finally { setRunning(false); }
      })();
    } catch (e) { setErr(e); }
  }
  const hb = state.HEARTBEAT, pos = state.GLOBAL_POSITION_INT, att = state.ATTITUDE, sys = state.SYS_STATUS, hud = state.VFR_HUD;
  const deg = (r: unknown) => ((Number(r) * 180) / Math.PI).toFixed(1);
  return (
    <Card title={t("mav.title")} testId="mavlink-serial">
      <p className="text-xs text-[var(--fg-3)]">{t("mav.desc")}</p>
      {!supported ? <p className="mt-2 text-xs"><Pill tone="warn">{t("c.unavailable")}</Pill> {t("mb.unsupported")}</p> : (<>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Field label={t("mb.baud")}><Select name="mav-baud" value={baud} disabled={running} onChange={(e) => setBaud(e.target.value)}>{["57600", "115200", "921600"].map((b) => <option key={b}>{b}</option>)}</Select></Field>
          {!running ? <Btn onClick={start} data-testid="mav-connect">{t("mb.connect")}</Btn> : <Btn kind="ghost" onClick={() => stop.current?.()}>{t("mb.disconnect")}</Btn>}
          <span className="text-xs" data-testid="mav-stats">{t("mav.stats", { ok: stats.ok, bad: stats.badCrc, unk: stats.unknown })}</span>
        </div>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4" data-testid="mav-state">
          <dt className="text-[var(--fg-3)]">{t("drone.autopilot")}</dt><dd data-mav="autopilot">{hb ? `${MAV_AUTOPILOT[Number(hb.autopilot)] ?? `#${hb.autopilot}`} · sys ${hb._sysid}` : "—"}</dd>
          <dt className="text-[var(--fg-3)]">{t("drone.armed")}</dt><dd data-mav="armed">{hb ? ((Number(hb.base_mode) & 128) ? t("c.yes") : t("c.no")) : "—"}</dd>
          <dt className="text-[var(--fg-3)]">Position</dt><dd data-mav="position" className="font-mono">{pos ? `${(Number(pos.lat) / 1e7).toFixed(7)}, ${(Number(pos.lon) / 1e7).toFixed(7)}` : "—"}</dd>
          <dt className="text-[var(--fg-3)]">{t("drone.altitude")}</dt><dd data-mav="alt" className="font-mono">{pos ? `${(Number(pos.relative_alt) / 1000).toFixed(1)} m` : "—"}</dd>
          <dt className="text-[var(--fg-3)]">{t("mav.attitude")}</dt><dd className="font-mono">{att ? `${deg(att.roll)}° / ${deg(att.pitch)}° / ${deg(att.yaw)}°` : "—"}</dd>
          <dt className="text-[var(--fg-3)]">{t("drone.speed")}</dt><dd className="font-mono">{hud ? `${Number(hud.groundspeed).toFixed(1)} m/s` : "—"}</dd>
          <dt className="text-[var(--fg-3)]">{t("drone.battery")}</dt><dd data-mav="battery" className="font-mono">{sys ? `${(Number(sys.voltage_battery) / 1000).toFixed(2)} V${Number(sys.battery_remaining) >= 0 ? ` · ${sys.battery_remaining} %` : ""}` : "—"}</dd>
        </dl>
      </>)}
      <ErrorBox error={err} />
    </Card>
  );
}
