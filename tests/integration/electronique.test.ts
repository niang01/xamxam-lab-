import { describe, expect, it } from "vitest";
import { runSpice } from "@/server/spice";
import { toNetlist, type Graph, type Part } from "@/lib/spice/netlist";
import { signalStats, waveToSource } from "@/lib/spice/instruments";

const P = (id: string, type: Part["type"], value = "", model?: string): Part => ({ id, type, x: 0, y: 0, rot: 0, value, ...(model ? { model } : {}) });
const W = (a: string, ap: number, b: string, bp: number) => ({ a: { part: a, pin: ap }, b: { part: b, pin: bp } });
const v = (out: Awaited<ReturnType<typeof runSpice>>, name: string) => out.traces.find((t) => t.name.toLowerCase() === name.toLowerCase())?.values;

describe("Laboratoire d'électronique : simulations réelles ngspice", () => {
  it("amplificateur inverseur (ampli-op idéal) : gain −10", async () => {
    const g: Graph = { parts: [P("V1", "V", "DC 0.5"), P("R1", "R", "1k"), P("R2", "R", "10k"), P("U1", "OA", "100k"), P("G1", "GND"), P("O", "LBL", "out")],
      wires: [W("V1", 0, "R1", 0), W("R1", 1, "U1", 1), W("R2", 0, "U1", 1), W("R2", 1, "U1", 2), W("U1", 0, "G1", 0), W("V1", 1, "G1", 0), W("O", 0, "U1", 2)] };
    const { netlist, issues } = toNetlist(g, { kind: "op" });
    expect(issues.filter((i) => i.level === "error")).toEqual([]);
    const r = await runSpice(netlist);
    expect(r.ok).toBe(true);
    expect(v(r, "v(out)")![0]).toBeCloseTo(-5, 2);
  }, 60_000);

  it("transistor NPN en commutation : collecteur proche de 0 V, courant mesuré par l'ampèremètre", async () => {
    const g: Graph = { parts: [P("V1", "V", "DC 5"), P("RB", "R", "10k"), P("RC", "R", "1k"), P("Q1", "Q", "", "BF=100"), P("A1", "AM"), P("G1", "GND"), P("C", "LBL", "col")],
      wires: [W("V1", 0, "RB", 0), W("RB", 1, "Q1", 1), W("V1", 0, "A1", 0), W("A1", 1, "RC", 0), W("RC", 1, "Q1", 0), W("Q1", 2, "G1", 0), W("V1", 1, "G1", 0), W("C", 0, "Q1", 0)] };
    const r = await runSpice(toNetlist(g, { kind: "op" }).netlist);
    expect(r.ok).toBe(true);
    expect(v(r, "v(col)")![0]).toBeLessThan(0.3);
    const ia = r.traces.find((t) => /^i\(va1\)$/i.test(t.name))!.values[0];
    expect(ia).toBeGreaterThan(0.0045); expect(ia).toBeLessThan(0.0051);
  }, 60_000);

  it("MOSFET canal N (paramètres saisis) et diode Zener 5,1 V", async () => {
    const g: Graph = { parts: [P("V1", "V", "DC 10"), P("RD", "R", "1k"), P("M1", "M", "", "VTO=2 KP=0.05"), P("RZ", "R", "1k"), P("Z1", "Z", "5.1"), P("G1", "GND"), P("D", "LBL", "drain"), P("K", "LBL", "zk")],
      wires: [W("V1", 0, "RD", 0), W("RD", 1, "M1", 0), W("M1", 1, "V1", 0), W("M1", 2, "G1", 0), W("V1", 1, "G1", 0), W("D", 0, "M1", 0),
        W("V1", 0, "RZ", 0), W("RZ", 1, "Z1", 1), W("Z1", 0, "G1", 0), W("K", 0, "Z1", 1)] };
    const { netlist } = toNetlist(g, { kind: "op" });
    expect(netlist).toContain(".model M_M1 NMOS(LEVEL=1 VTO=2 KP=0.05)"); expect(netlist).toContain(".model M_Z1 D(BV=5.1)");
    const r = await runSpice(netlist);
    expect(r.ok).toBe(true);
    expect(v(r, "v(drain)")![0]).toBeLessThan(1);
    expect(v(r, "v(zk)")![0]).toBeGreaterThan(4.9); expect(v(r, "v(zk)")![0]).toBeLessThan(5.3);
  }, 60_000);

  it("générateur sinusoïdal + RC : oscilloscope (fréquence, crête à crête) sur la trace simulée", async () => {
    const g: Graph = { parts: [P("V1", "V", waveToSource({ kind: "sine", amplitude: 1, offset: 0, frequency: 1000 })), P("R1", "R", "1k"), P("C1", "C", "100n"), P("G1", "GND"), P("O", "LBL", "out")],
      wires: [W("V1", 0, "R1", 0), W("R1", 1, "C1", 0), W("C1", 1, "G1", 0), W("V1", 1, "G1", 0), W("O", 0, "C1", 0)] };
    const r = await runSpice(toNetlist(g, { kind: "tran", step: "5u", stop: "5m" }).netlist);
    expect(r.ok).toBe(true);
    const t = r.traces[0].values, out = v(r, "v(out)")!;
    const half = t.findIndex((x) => x >= 0.002);
    const s = signalStats(t.slice(half), out.slice(half))!;
    expect(s.frequency!).toBeGreaterThan(980); expect(s.frequency!).toBeLessThan(1020);
    // |H| = 1/√(1+(2πfRC)²) = 0,847 → crête à crête ≈ 1,69 V
    expect(s.pp).toBeGreaterThan(1.62); expect(s.pp).toBeLessThan(1.76);
  }, 60_000);
});
