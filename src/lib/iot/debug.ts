/** Débogage des croquis : table adresse → ligne issue des informations DWARF du compilateur (fonctions pures). */
export function lineIndex(table: [number, number][]) {
  const sorted = [...table].sort((a, b) => a[0] - b[0]);
  const starts = new Set(sorted.map(([a]) => a));
  const lineAt = (addr: number): number | null => {
    let lo = 0, hi = sorted.length - 1, best = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (sorted[mid][0] <= addr) { best = mid; lo = mid + 1; } else hi = mid - 1; }
    return best < 0 ? null : sorted[best][1];
  };
  /** Adresses de début de ligne pour des points d'arrêt sur des numéros de ligne. */
  const addrsOf = (lines: number[]) => new Set(sorted.filter(([, l]) => lines.includes(l)).map(([a]) => a));
  const lines = [...new Set(sorted.map(([, l]) => l))].sort((a, b) => a - b);
  return { lineAt, starts, addrsOf, lines };
}
/** Bits du registre d'état SREG (I T H S V N Z C). */
export const sregFlags = (v: number) => "ITHSVNZC".split("").map((f, i) => ((v >> (7 - i)) & 1 ? f : "·")).join("");
