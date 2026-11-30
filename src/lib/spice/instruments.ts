/**
 * Instruments du laboratoire d'électronique (fonctions pures, testées) : générateur de fonctions (forme d'onde →
 * source SPICE), mesures d'oscilloscope sur une trace simulée (min, max, crête à crête, moyenne, valeur efficace,
 * fréquence par passages au niveau moyen) et curseurs. Les mesures portent sur les points calculés par ngspice.
 */
export type Wave = { kind: "dc" | "sine" | "square" | "triangle" | "pulse"; amplitude: number; offset: number; frequency: number; duty?: number; ac?: boolean };

const fmt = (n: number) => Number(n.toPrecision(6)).toString();
/** Source SPICE équivalente à un réglage du générateur. */
export function waveToSource(w: Wave): string {
  if (!(w.frequency > 0) && w.kind !== "dc") throw new Error("Fréquence > 0 requise");
  const ac = w.ac ? " AC 1" : "";
  const T = w.kind === "dc" ? 0 : 1 / w.frequency;
  switch (w.kind) {
    case "dc": return `DC ${fmt(w.offset)}${ac}`;
    case "sine": return `SIN(${fmt(w.offset)} ${fmt(w.amplitude)} ${fmt(w.frequency)})${ac}`;
    case "square": case "pulse": {
      const d = Math.min(0.99, Math.max(0.01, w.kind === "square" ? 0.5 : w.duty ?? 0.5)), edge = T / 1000;
      return `PULSE(${fmt(w.offset - w.amplitude)} ${fmt(w.offset + w.amplitude)} 0 ${fmt(edge)} ${fmt(edge)} ${fmt(d * T - edge)} ${fmt(T)})${ac}`;
    }
    case "triangle": return `PULSE(${fmt(w.offset - w.amplitude)} ${fmt(w.offset + w.amplitude)} 0 ${fmt(T / 2)} ${fmt(T / 2)} 0 ${fmt(T)})${ac}`;
  }
}

export interface Stats { min: number; max: number; pp: number; mean: number; rms: number; frequency: number | null; period: number | null }
/** Mesures d'une trace (temps croissant) : moyenne et efficace intégrées (trapèzes), fréquence par fronts montants au niveau moyen. */
export function signalStats(t: number[], v: number[]): Stats | null {
  const n = Math.min(t.length, v.length);
  if (n < 2) return null;
  let min = Infinity, max = -Infinity, area = 0, area2 = 0;
  for (let i = 0; i < n; i++) { min = Math.min(min, v[i]); max = Math.max(max, v[i]); }
  for (let i = 1; i < n; i++) { const dt = t[i] - t[i - 1]; area += ((v[i] + v[i - 1]) / 2) * dt; area2 += ((v[i] ** 2 + v[i - 1] ** 2) / 2) * dt; }
  const T = t[n - 1] - t[0];
  const mean = T > 0 ? area / T : v[0], rms = T > 0 ? Math.sqrt(area2 / T) : Math.abs(v[0]);
  const level = (max + min) / 2, cross: number[] = [];
  if (max - min > 1e-12) for (let i = 1; i < n; i++) if (v[i - 1] < level && v[i] >= level) cross.push(t[i - 1] + ((level - v[i - 1]) / (v[i] - v[i - 1])) * (t[i] - t[i - 1]));
  const period = cross.length >= 2 ? (cross[cross.length - 1] - cross[0]) / (cross.length - 1) : null;
  return { min, max, pp: max - min, mean, rms, period, frequency: period ? 1 / period : null };
}
/** Valeur d'une trace à l'abscisse x (interpolation linéaire) — curseurs de l'oscilloscope. */
export function valueAt(xs: number[], ys: number[], x: number): number | null {
  if (!xs.length || x < xs[0] || x > xs[xs.length - 1]) return null;
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
  const k = xs[hi] === xs[lo] ? 0 : (x - xs[lo]) / (xs[hi] - xs[lo]);
  return ys[lo] + k * (ys[hi] - ys[lo]);
}
/** Unités SI lisibles (mesures affichées). */
export function si(v: number | null, unit: string): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const a = Math.abs(v), P: [number, string][] = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]];
  const [f, p] = a === 0 ? [1, ""] : P.find(([f]) => a >= f) ?? [1e-12, "p"];
  return `${Number((v / f).toPrecision(4))} ${p}${unit}`;
}
