import { describe, expect, it } from "vitest";
import { benchInputs, benchOutputs, benchSchema, boardOf, boardPins, ledCurrent, resolveBench, type Bench } from "@/lib/iot/workbench";

const uno = boardOf("arduino-uno-r3")!;
const P = (label: string) => boardPins(uno).find((p) => p.label === label)!.id;
const B = (label: string) => ({ part: "board", pin: P(label) });
const bench = (parts: Bench["parts"], wires: [ { part: string; pin: string }, { part: string; pin: string } ][]): Bench => benchSchema.parse({ board: "arduino-uno-r3", parts, wires: wires.map(([a, b]) => ({ a, b })) });
const part = (id: string, kind: Bench["parts"][number]["kind"], params = {}) => ({ id, kind, label: id, x: 0, y: 0, params });

describe("Atelier IoT : résolution du câblage", () => {
  it("LED + résistance sur D13 : commandée par la broche 13, aucune erreur", () => {
    const b = bench([part("R1", "resistor", { ohms: 220 }), part("L1", "led")], [[B("D13"), { part: "R1", pin: "1" }], [{ part: "R1", pin: "2" }, { part: "L1", pin: "A" }], [{ part: "L1", pin: "K" }, B("GND")]]);
    const r = resolveBench(b);
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.outputs).toEqual([{ pin: 13, part: "L1", active: "high" }]);
    expect(benchOutputs(r, (n) => n === 13)).toEqual({ L1: true });
    expect(benchOutputs(r, () => false)).toEqual({ L1: false });
  });
  it("LED sans résistance, LED inversée, court-circuit 5V–GND", () => {
    const direct = resolveBench(bench([part("L1", "led")], [[B("D7"), { part: "L1", pin: "A" }], [{ part: "L1", pin: "K" }, B("GND")]]));
    expect(direct.issues.some((i) => i.level === "error" && /résistance/.test(i.text))).toBe(true);
    const inv = resolveBench(bench([part("R1", "resistor"), part("L1", "led")], [[B("D7"), { part: "R1", pin: "1" }], [{ part: "R1", pin: "2" }, { part: "L1", pin: "K" }], [{ part: "L1", pin: "A" }, B("GND")]]));
    expect(inv.issues.some((i) => /inversée/.test(i.text))).toBe(true); expect(inv.outputs).toEqual([]);
    const sc = resolveBench(bench([], [[B("5V"), B("GND")]]));
    expect(sc.issues[0]).toMatchObject({ level: "error" }); expect(sc.issues[0].text).toMatch(/Court-circuit/);
  });
  it("potentiomètre sur A0 et LM35 sur A1 : tensions imposées à l'entrée analogique", () => {
    const b = bench([part("P1", "pot"), part("T1", "lm35")], [
      [{ part: "P1", pin: "VCC" }, B("5V")], [{ part: "P1", pin: "GND" }, B("GND")], [{ part: "P1", pin: "OUT" }, B("A0")],
      [{ part: "T1", pin: "VS" }, B("5V")], [{ part: "T1", pin: "GND" }, B("GND")], [{ part: "T1", pin: "OUT" }, B("A1")]]);
    const r = resolveBench(b);
    expect(r.analog).toEqual([{ ch: 0, part: "P1" }, { ch: 1, part: "T1" }]);
    expect(benchInputs(b, r, { P1: 0.8, T1: 31 }).analog).toEqual({ 0: 4, 1: 0.31 });
  });
  it("bouton vers la masse : tirage interne requis ; vers 5 V sans rappel : entrée flottante ; rappel par résistance", () => {
    const g = bench([part("S1", "button")], [[B("D2"), { part: "S1", pin: "1" }], [{ part: "S1", pin: "2" }, B("GND")]]);
    const rg = resolveBench(g);
    expect(rg.digital).toEqual([{ pin: 2, part: "S1", pressed: false, idle: true }]);
    expect(rg.issues.some((i) => /INPUT_PULLUP/.test(i.text))).toBe(true);
    expect(benchInputs(g, rg, { S1: true }).digital).toEqual({ 2: false });
    const f = resolveBench(bench([part("S1", "button")], [[B("D3"), { part: "S1", pin: "1" }], [{ part: "S1", pin: "2" }, B("5V")]]));
    expect(f.issues.some((i) => /flottante/.test(i.text))).toBe(true);
    const pd = bench([part("S1", "button"), part("R1", "resistor", { ohms: 10000 })], [[B("D3"), { part: "S1", pin: "1" }], [{ part: "S1", pin: "2" }, B("5V")], [B("D3"), { part: "R1", pin: "1" }], [{ part: "R1", pin: "2" }, B("GND")]]);
    const rp = resolveBench(pd);
    expect(rp.digital[0]).toMatchObject({ pin: 3, pressed: true, idle: false });
    expect(benchInputs(pd, rp, {}).digital).toEqual({ 3: false });
  });
  it("relais actif à l'état bas ; potentiomètre en 5 V sur une carte 3,3 V refusé", () => {
    const r = resolveBench(bench([part("K1", "relay", { active: "low" })], [[{ part: "K1", pin: "VCC" }, B("5V")], [{ part: "K1", pin: "GND" }, B("GND")], [{ part: "K1", pin: "IN" }, B("D8")]]));
    expect(benchOutputs(r, () => false)).toEqual({ K1: true });
    const esp = boardOf("upesy-esp32-wroom-devkit")!, ep = (l: string) => ({ part: "board", pin: boardPins(esp).find((p) => p.label === l)!.id });
    const e = resolveBench(benchSchema.parse({ board: esp.key, parts: [part("P1", "pot")], wires: [{ a: { part: "P1", pin: "VCC" }, b: ep("5V") }, { a: { part: "P1", pin: "GND" }, b: ep("GND") }, { a: { part: "P1", pin: "OUT" }, b: ep("34") }] }));
    expect(e.issues.some((i) => i.level === "error" && /3,3 V/.test(i.text))).toBe(true);
  });
  it("courant de LED calculé seulement avec la tension directe saisie", () => {
    expect(ledCurrent(5, 2, 220)).toBe(13.64); expect(ledCurrent(5, null, 220)).toBeNull();
  });
});
