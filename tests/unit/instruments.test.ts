import { describe, expect, it } from "vitest";
import { signalStats, si, valueAt, waveToSource } from "@/lib/spice/instruments";
import { erc, toNetlist, validModel, validValue, type Graph } from "@/lib/spice/netlist";

describe("Générateur de fonctions", () => {
  it("formes d'onde → sources SPICE valides", () => {
    expect(waveToSource({ kind: "sine", amplitude: 1, offset: 0, frequency: 1000 })).toBe("SIN(0 1 1000)");
    expect(waveToSource({ kind: "square", amplitude: 2.5, offset: 2.5, frequency: 1000 })).toBe("PULSE(0 5 0 0.000001 0.000001 0.000499 0.001)");
    expect(waveToSource({ kind: "triangle", amplitude: 1, offset: 0, frequency: 500 })).toBe("PULSE(-1 1 0 0.001 0.001 0 0.002)");
    expect(waveToSource({ kind: "dc", amplitude: 0, offset: 12, frequency: 0, ac: true })).toBe("DC 12 AC 1");
    for (const k of ["sine", "square", "triangle", "pulse"] as const) expect(validValue("V", waveToSource({ kind: k, amplitude: 1, offset: 0.5, frequency: 50, duty: 0.2 }))).toBe(true);
  });
});

describe("Oscilloscope : mesures", () => {
  it("sinusoïde 1 kHz, 2 V crête : moyenne 0, efficace √2, fréquence 1 kHz", () => {
    const t = Array.from({ length: 4001 }, (_, i) => i * 1e-6), v = t.map((x) => 2 * Math.sin(2 * Math.PI * 1000 * x));
    const s = signalStats(t, v)!;
    expect(s.pp).toBeCloseTo(4, 3); expect(s.mean).toBeCloseTo(0, 3); expect(s.rms).toBeCloseTo(Math.SQRT2, 3); expect(s.frequency!).toBeCloseTo(1000, 0);
    expect(valueAt(t, v, 0.00025)).toBeCloseTo(2, 3); expect(valueAt(t, v, 1)).toBeNull();
    expect(signalStats([0, 1], [3, 3])).toMatchObject({ pp: 0, mean: 3, frequency: null });
    expect(si(0.00347, "A")).toBe("3.47 mA"); expect(si(4700, "Ω")).toBe("4.7 kΩ"); expect(si(null, "V")).toBe("—");
  });
});

describe("Netlist : nouveaux composants", () => {
  const amp: Graph = { parts: [
    { id: "V1", type: "V", x: 0, y: 0, rot: 0, value: "DC 12" }, { id: "RC", type: "R", x: 0, y: 0, rot: 0, value: "1k" }, { id: "RB", type: "R", x: 0, y: 0, rot: 0, value: "100k" },
    { id: "Q1", type: "Q", x: 0, y: 0, rot: 0, value: "", model: "BF=100" }, { id: "A1", type: "AM", x: 0, y: 0, rot: 0, value: "" }, { id: "O", type: "LBL", x: 0, y: 0, rot: 0, value: "out" },
    { id: "G1", type: "GND", x: 0, y: 0, rot: 0, value: "" }], wires: [
    { a: { part: "V1", pin: 0 }, b: { part: "A1", pin: 0 } }, { a: { part: "A1", pin: 1 }, b: { part: "RC", pin: 0 } }, { a: { part: "RC", pin: 1 }, b: { part: "Q1", pin: 0 } },
    { a: { part: "V1", pin: 0 }, b: { part: "RB", pin: 0 } }, { a: { part: "RB", pin: 1 }, b: { part: "Q1", pin: 1 } }, { a: { part: "Q1", pin: 2 }, b: { part: "G1", pin: 0 } },
    { a: { part: "V1", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "O", pin: 0 }, b: { part: "Q1", pin: 0 } }] };
  it("transistor, ampèremètre, étiquette de nœud, carte de modèle", () => {
    const { netlist, issues } = toNetlist(amp, { kind: "op" });
    expect(issues.filter((i) => i.level === "error")).toEqual([]);
    expect(netlist).toMatch(/QQ1 out \S+ 0 M_Q1/); expect(netlist).toContain(".model M_Q1 NPN(BF=100)"); expect(netlist).toMatch(/VA1 \S+ \S+ DC 0/);
  });
  it("paramètres de modèle filtrés (aucune directive injectable)", () => {
    expect(validModel("BF=200 IS=1e-14 VAF=74")).toBe(true);
    expect(validModel("BF=100)\n.include /etc/passwd")).toBe(false); expect(validModel("BF")).toBe(false);
    expect(erc({ ...amp, parts: amp.parts.map((p) => (p.id === "Q1" ? { ...p, model: "BF=1) .control" } : p)) }).some((i) => /modèle invalides/.test(i.message))).toBe(true);
  });
  it("ampli-op idéal : source commandée ; sortie à la masse refusée", () => {
    const g: Graph = { parts: [{ id: "U1", type: "OA", x: 0, y: 0, rot: 0, value: "100k" }, { id: "G1", type: "GND", x: 0, y: 0, rot: 0, value: "" }, { id: "V1", type: "V", x: 0, y: 0, rot: 0, value: "DC 1" }],
      wires: [{ a: { part: "U1", pin: 2 }, b: { part: "G1", pin: 0 } }, { a: { part: "U1", pin: 0 }, b: { part: "V1", pin: 0 } }, { a: { part: "U1", pin: 1 }, b: { part: "G1", pin: 0 } }, { a: { part: "V1", pin: 1 }, b: { part: "G1", pin: 0 } }] };
    expect(erc(g).some((i) => /Sortie de l'amplificateur/.test(i.message))).toBe(true);
  });
});
