/**
 * MAVLink v2 (et lecture v1) — fonctions pures : encodage et décodage de trames, CRC X.25 (CRC-16/MCRF4XX) avec
 * CRC_EXTRA, troncature des zéros finaux de la charge utile (v2). Définitions des messages reprises du dialecte
 * « common » (common.xml) telles que publiées par pymavlink 2.4.50 : identifiant, CRC_EXTRA, champs dans l'ordre de
 * transmission (tri par taille, extensions à la fin). Vérifié octet par octet avec pymavlink (tests d'intégration).
 * Les trames signées (MAVLink 2 signing) ne sont pas vérifiées : signalé dans le résultat du décodage.
 */
type T = "uint8_t" | "int8_t" | "uint16_t" | "int16_t" | "uint32_t" | "int32_t" | "uint64_t" | "float";
export interface MsgDef { id: number; name: string; crcExtra: number; fields: [string, T][] }
const F = (s: string): [string, T][] => s.split(" ").map((x) => { const [n, t] = x.split(":"); return [n, t as T]; });
export const MESSAGES: MsgDef[] = [
  { id: 0, name: "HEARTBEAT", crcExtra: 50, fields: F("custom_mode:uint32_t type:uint8_t autopilot:uint8_t base_mode:uint8_t system_status:uint8_t mavlink_version:uint8_t") },
  { id: 1, name: "SYS_STATUS", crcExtra: 124, fields: F("onboard_control_sensors_present:uint32_t onboard_control_sensors_enabled:uint32_t onboard_control_sensors_health:uint32_t load:uint16_t voltage_battery:uint16_t current_battery:int16_t drop_rate_comm:uint16_t errors_comm:uint16_t errors_count1:uint16_t errors_count2:uint16_t errors_count3:uint16_t errors_count4:uint16_t battery_remaining:int8_t onboard_control_sensors_present_extended:uint32_t onboard_control_sensors_enabled_extended:uint32_t onboard_control_sensors_health_extended:uint32_t") },
  { id: 24, name: "GPS_RAW_INT", crcExtra: 24, fields: F("time_usec:uint64_t lat:int32_t lon:int32_t alt:int32_t eph:uint16_t epv:uint16_t vel:uint16_t cog:uint16_t fix_type:uint8_t satellites_visible:uint8_t alt_ellipsoid:int32_t h_acc:uint32_t v_acc:uint32_t vel_acc:uint32_t hdg_acc:uint32_t yaw:uint16_t") },
  { id: 30, name: "ATTITUDE", crcExtra: 39, fields: F("time_boot_ms:uint32_t roll:float pitch:float yaw:float rollspeed:float pitchspeed:float yawspeed:float") },
  { id: 33, name: "GLOBAL_POSITION_INT", crcExtra: 104, fields: F("time_boot_ms:uint32_t lat:int32_t lon:int32_t alt:int32_t relative_alt:int32_t vx:int16_t vy:int16_t vz:int16_t hdg:uint16_t") },
  { id: 74, name: "VFR_HUD", crcExtra: 20, fields: F("airspeed:float groundspeed:float alt:float climb:float heading:int16_t throttle:uint16_t") },
  { id: 76, name: "COMMAND_LONG", crcExtra: 152, fields: F("param1:float param2:float param3:float param4:float param5:float param6:float param7:float command:uint16_t target_system:uint8_t target_component:uint8_t confirmation:uint8_t") },
  { id: 77, name: "COMMAND_ACK", crcExtra: 143, fields: F("command:uint16_t result:uint8_t progress:uint8_t result_param2:int32_t target_system:uint8_t target_component:uint8_t") },
];
const SIZE: Record<T, number> = { uint8_t: 1, int8_t: 1, uint16_t: 2, int16_t: 2, uint32_t: 4, int32_t: 4, uint64_t: 8, float: 4 };
export const byName = (n: string) => MESSAGES.find((m) => m.name === n);
export const byId = (id: number) => MESSAGES.find((m) => m.id === id);

/** CRC X.25 (CRC-16/MCRF4XX) utilisé par MAVLink. */
export function crcX25(bytes: Iterable<number>, crc = 0xffff): number {
  for (const b of bytes) { let t = (b ^ (crc & 0xff)) & 0xff; t = (t ^ (t << 4)) & 0xff; crc = ((crc >> 8) ^ (t << 8) ^ (t << 3) ^ (t >> 4)) & 0xffff; }
  return crc;
}
export type Values = Record<string, number | bigint>;
function payload(def: MsgDef, v: Values): Uint8Array {
  const len = def.fields.reduce((s, [, t]) => s + SIZE[t], 0), buf = new ArrayBuffer(len), dv = new DataView(buf);
  let o = 0;
  for (const [n, t] of def.fields) {
    const x = v[n] ?? 0;
    switch (t) {
      case "uint8_t": dv.setUint8(o, Number(x)); break; case "int8_t": dv.setInt8(o, Number(x)); break;
      case "uint16_t": dv.setUint16(o, Number(x), true); break; case "int16_t": dv.setInt16(o, Number(x), true); break;
      case "uint32_t": dv.setUint32(o, Number(x), true); break; case "int32_t": dv.setInt32(o, Number(x), true); break;
      case "uint64_t": dv.setBigUint64(o, BigInt(x), true); break; case "float": dv.setFloat32(o, Number(x), true); break;
    }
    o += SIZE[t];
  }
  return new Uint8Array(buf);
}
/** Trame MAVLink v2 (sans signature) ; charge utile tronquée de ses zéros finaux (au moins 1 octet). */
export function encodeV2(name: string, v: Values, h: { seq: number; sysid: number; compid: number }): Uint8Array {
  const def = byName(name); if (!def) throw new Error(`Message MAVLink non pris en charge : ${name}`);
  let p = payload(def, v), n = p.length; while (n > 1 && p[n - 1] === 0) n--; p = p.subarray(0, n);
  const head = [n, 0, 0, h.seq & 0xff, h.sysid & 0xff, h.compid & 0xff, def.id & 0xff, (def.id >> 8) & 0xff, (def.id >> 16) & 0xff];
  const crc = crcX25([def.crcExtra], crcX25([...head, ...p]));
  return new Uint8Array([0xfd, ...head, ...p, crc & 0xff, crc >> 8]);
}
export interface Decoded { name: string; id: number; version: 1 | 2; seq: number; sysid: number; compid: number; fields: Values; signed: boolean }
function decodePayload(def: MsgDef, p: Uint8Array): Values {
  const len = def.fields.reduce((s, [, t]) => s + SIZE[t], 0), full = new Uint8Array(len); full.set(p.subarray(0, len));   // zéros tronqués restitués
  const dv = new DataView(full.buffer), out: Values = {}; let o = 0;
  for (const [n, t] of def.fields) {
    out[n] = t === "uint8_t" ? dv.getUint8(o) : t === "int8_t" ? dv.getInt8(o) : t === "uint16_t" ? dv.getUint16(o, true) : t === "int16_t" ? dv.getInt16(o, true)
      : t === "uint32_t" ? dv.getUint32(o, true) : t === "int32_t" ? dv.getInt32(o, true) : t === "uint64_t" ? dv.getBigUint64(o, true) : dv.getFloat32(o, true);
    o += SIZE[t];
  }
  return out;
}
/** Lecteur de flux : accepte des octets par morceaux, renvoie les messages valides (CRC contrôlé) ; compte les rejets. */
export class MavlinkReader {
  private buf: number[] = [];
  stats = { ok: 0, badCrc: 0, unknown: 0 };
  push(chunk: Iterable<number>): Decoded[] {
    for (const b of chunk) this.buf.push(b);
    const out: Decoded[] = [];
    for (;;) {
      const i = this.buf.findIndex((b) => b === 0xfd || b === 0xfe); if (i < 0) { this.buf = []; break; }
      if (i > 0) this.buf.splice(0, i);
      const v2 = this.buf[0] === 0xfd, hl = v2 ? 10 : 6; if (this.buf.length < hl) break;
      const len = this.buf[1], signed = v2 && (this.buf[2] & 1) === 1, total = hl + len + 2 + (signed ? 13 : 0);
      if (this.buf.length < total) break;
      const frame = this.buf.slice(0, total);
      const id = v2 ? frame[7] | (frame[8] << 8) | (frame[9] << 16) : frame[5];
      const def = byId(id);
      if (!def) { this.stats.unknown++; this.buf.splice(0, 1); continue; }
      const crc = crcX25([def.crcExtra], crcX25(frame.slice(1, hl + len)));
      if ((crc & 0xff) !== frame[hl + len] || crc >> 8 !== frame[hl + len + 1]) { this.stats.badCrc++; this.buf.splice(0, 1); continue; }
      out.push({ name: def.name, id, version: v2 ? 2 : 1, seq: v2 ? frame[4] : frame[2], sysid: v2 ? frame[5] : frame[3], compid: v2 ? frame[6] : frame[4], fields: decodePayload(def, new Uint8Array(frame.slice(hl, hl + len))), signed });
      this.stats.ok++; this.buf.splice(0, total);
    }
    return out;
  }
}
