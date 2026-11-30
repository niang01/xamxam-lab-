/** Codecs Modbus et MAVLink : comparaison octet par octet avec des implémentations de référence indépendantes (pymodbus, pymavlink). */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { crc16, expectedRtuLength, parseRtu, requestPdu, rtuFrame, tcpFrame } from "@/lib/iot/modbus";
import { crcX25, encodeV2, MavlinkReader, MESSAGES } from "@/lib/mavlink";

const PY = process.env.XX_PYTHON ? path.resolve(process.env.XX_PYTHON) : path.resolve(".venv/bin/python");
const hasPy = existsSync(PY) && (() => { try { execFileSync(PY, ["-c", "import pymodbus, pymavlink"]); return true; } catch { return false; } })();
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const fromHex = (h: string) => new Uint8Array(Buffer.from(h, "hex"));
const ref = (input: unknown) => JSON.parse(execFileSync(PY, ["scripts/validation/proto_check.py"], { input: JSON.stringify(input) }).toString());

describe("Modbus et MAVLink : propriétés de base", () => {
  it("CRC Modbus : exemple de la spécification (11 03 00 6B 00 03 → CRC 0x8776, transmis 76 87)", () => {
    expect(crc16(fromHex("1103006b0003"))).toBe(0x8776);
    expect(hex(rtuFrame(0x11, requestPdu({ fc: 3, address: 0x6b, count: 3 })))).toBe("1103006b00037687");
    expect(() => requestPdu({ fc: 3, address: 0, count: 126 })).toThrow(/hors limites/);
    expect(() => parseRtu(fromHex("1103006b00037688"))).toThrow("CRC incorrect");
    expect(expectedRtuLength(rtuFrame(1, requestPdu({ fc: 1, address: 0, count: 10 })))).toBe(7);
  });
  it("CRC X.25 de MAVLink : valeur de contrôle « 123456789 » = 0x6F91 (CRC-16/MCRF4XX)", () => {
    expect(crcX25(new TextEncoder().encode("123456789"))).toBe(0x6f91);
    // Flux perturbé : octets parasites, trame corrompue, puis trame valide
    const good = encodeV2("HEARTBEAT", { type: 2, autopilot: 12, base_mode: 0, custom_mode: 0, system_status: 3, mavlink_version: 3 }, { seq: 1, sysid: 1, compid: 1 });
    const bad = good.slice(); bad[12] ^= 0xff;
    const r = new MavlinkReader(), got = [...r.push([0x00, 0x13, ...bad.subarray(0, 7)]), ...r.push([...bad.subarray(7), ...good])];
    expect(got.map((m) => m.name)).toEqual(["HEARTBEAT"]); expect(r.stats.badCrc).toBe(1);
  });
});

describe.skipIf(!hasPy)("Comparaison avec pymodbus 3.16 et pymavlink 2.4 (références indépendantes)", () => {
  it("Modbus : requêtes RTU et TCP identiques ; réponses de pymodbus correctement décodées", () => {
    const reqs = [
      { fc: 1, unit: 1, address: 19, count: 10 }, { fc: 2, unit: 2, address: 196, count: 22 }, { fc: 3, unit: 17, address: 107, count: 3 }, { fc: 4, unit: 247, address: 8, count: 1 },
      { fc: 5, unit: 1, address: 172, value: true }, { fc: 6, unit: 1, address: 1, value: 3 }, { fc: 15, unit: 1, address: 19, values: [true, false, true, true, false, false, true, true, true, false] },
      { fc: 16, unit: 1, address: 1, values: [10, 258] },
    ] as const;
    const r = ref({ modbus: [...reqs.map((x) => ({ kind: "request", ...x })), { kind: "request", tcp: true, transaction: 7, fc: 3, unit: 1, address: 1, count: 2 },
      { kind: "response", fc: 3, unit: 17, registers: [0x022b, 0, 0x64] }, { kind: "response", fc: 1, unit: 1, bits: [true, false, true, true, false, false, true, true, true, false] },
      { kind: "response", fc: 6, unit: 1, address: 1, value: 3 }, { kind: "response", fc: 16, unit: 1, address: 1, quantity: 2 }, { kind: "response", fc: "exc", function: 3, code: 2, unit: 1 }] }).modbus as string[];
    reqs.forEach((x, i) => expect(hex(rtuFrame(x.unit, requestPdu(x as never))), `requête ${i}`).toBe(r[i]));
    expect(hex(tcpFrame(7, 1, requestPdu({ fc: 3, address: 1, count: 2 })))).toBe(r[8]);
    expect(parseRtu(fromHex(r[9]))).toEqual({ ok: true, unit: 17, fc: 3, registers: [0x022b, 0, 0x64] });
    expect(parseRtu(fromHex(r[10]), 10)).toMatchObject({ ok: true, bits: [true, false, true, true, false, false, true, true, true, false] });
    expect(parseRtu(fromHex(r[11]))).toEqual({ ok: true, unit: 1, fc: 6, address: 1, value: 3 });
    expect(parseRtu(fromHex(r[12]))).toEqual({ ok: true, unit: 1, fc: 16, address: 1, quantity: 2 });
    expect(parseRtu(fromHex(r[13]))).toEqual({ ok: false, unit: 1, fc: 3, exception: 2, message: "Adresse de donnée invalide" });
  });
  it("MAVLink v2 : trames identiques à pymavlink (troncature des zéros comprise) et décodées par pymavlink", () => {
    const raw: { name: string; fields: Record<string, number> }[] = [
      { name: "HEARTBEAT", fields: { type: 2, autopilot: 3, base_mode: 81, custom_mode: 0, system_status: 4, mavlink_version: 3 } },
      { name: "ATTITUDE", fields: { time_boot_ms: 123456, roll: 0.1, pitch: -0.25, yaw: 3.0, rollspeed: 0, pitchspeed: 0.01, yawspeed: -0.02 } },
      { name: "GLOBAL_POSITION_INT", fields: { time_boot_ms: 5000, lat: 147167000, lon: -174677000, alt: 25000, relative_alt: 12000, vx: -120, vy: 35, vz: 0, hdg: 18000 } },
      { name: "COMMAND_LONG", fields: { target_system: 1, target_component: 1, command: 400, confirmation: 0, param1: 1, param2: 0, param3: 0, param4: 0, param5: 0, param6: 0, param7: 0 } },
      { name: "SYS_STATUS", fields: { onboard_control_sensors_present: 1, onboard_control_sensors_enabled: 1, onboard_control_sensors_health: 1, load: 500, voltage_battery: 12600, current_battery: -1, drop_rate_comm: 0, errors_comm: 0, errors_count1: 0, errors_count2: 0, errors_count3: 0, errors_count4: 0, battery_remaining: 87, onboard_control_sensors_present_extended: 0, onboard_control_sensors_enabled_extended: 0, onboard_control_sensors_health_extended: 0 } },
      { name: "VFR_HUD", fields: { airspeed: 12.5, groundspeed: 11.75, alt: 120.5, climb: -0.5, heading: 270, throttle: 55 } },
      { name: "COMMAND_ACK", fields: { command: 400, result: 0, progress: 0, result_param2: 0, target_system: 255, target_component: 190 } },
    ];
    const cases = raw.map((c, i) => ({ ...c, seq: 10 + i, sysid: 1, compid: 1 }));
    expect(new Set(cases.map((c) => c.name)).size).toBeLessThanOrEqual(MESSAGES.length);
    const ours = cases.map((c) => hex(encodeV2(c.name, c.fields, c)));
    const r = ref({ mavlink: cases, mavlink_decode: ours });
    expect(ours).toEqual(r.mavlink);
    r.mavlink_decode.forEach((d: Record<string, number>[], i: number) => {
      expect(d[0].name).toBe(cases[i].name);
      for (const [k, v] of Object.entries(cases[i].fields)) expect(d[0][k], `${cases[i].name}.${k}`).toBeCloseTo(v, 5);
    });
    // Et dans l'autre sens : trames de pymavlink décodées par notre lecteur
    const reader = new MavlinkReader(), back = reader.push(r.mavlink.flatMap((h: string) => [...fromHex(h)]));
    expect(back.map((m) => m.name)).toEqual(cases.map((c) => c.name));
    expect(back[2].fields).toMatchObject({ lat: 147167000, lon: -174677000, hdg: 18000 });
    expect(Number(back[1].fields.pitch)).toBeCloseTo(-0.25, 6);
  });
});
