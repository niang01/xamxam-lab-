import { describe, expect, it } from "vitest";
import { ATMEGA328P_SIGNATURE, STK, flash, frames, hexToBinary, type Transport } from "@/lib/iot/stk500";

/** Modèle du chargeur STK500v1 (réponses de la spécification AVR061) : sert à vérifier les trames émises, PAS un essai sur matériel. */
class BootloaderModel implements Transport {
  mem = new Uint8Array(32768).fill(0xff); private out: number[] = []; private addr = 0; prog = false; resets = 0; log: number[] = [];
  async reset() { this.resets++; this.out = []; }
  async write(b: Uint8Array) {
    const c = [...b]; this.log.push(c[0]);
    if (c[c.length - 1] !== STK.CRC_EOP) return;
    const ok = (...payload: number[]) => this.out.push(STK.INSYNC, ...payload, STK.OK);
    switch (c[0]) {
      case STK.GET_SYNC: ok(); break;
      case STK.READ_SIGN: ok(...ATMEGA328P_SIGNATURE); break;
      case STK.ENTER_PROGMODE: this.prog = true; ok(); break;
      case STK.LEAVE_PROGMODE: this.prog = false; ok(); break;
      case STK.LOAD_ADDRESS: this.addr = (c[1] | (c[2] << 8)) * 2; ok(); break;
      case STK.PROG_PAGE: { const len = (c[1] << 8) | c[2]; if (!this.prog || c[3] !== 0x46) return; this.mem.set(c.slice(4, 4 + len), this.addr); ok(); break; }
      case STK.READ_PAGE: { const len = (c[1] << 8) | c[2]; ok(...this.mem.slice(this.addr, this.addr + len)); break; }
    }
  }
  async read(n: number) { const r = this.out.slice(0, n); this.out = this.out.slice(n); return new Uint8Array(r); }
}
/** Ligne Intel HEX avec sa somme de contrôle calculée (complément à deux). */
const line = (addr: number, bytes: number[], type = 0) => {
  const all = [bytes.length, addr >> 8, addr & 0xff, type, ...bytes];
  const sum = (0x100 - (all.reduce((a, b) => a + b, 0) & 0xff)) & 0xff;
  return ":" + [...all, sum].map((x) => x.toString(16).padStart(2, "0").toUpperCase()).join("");
};
const BYTES = [0x0c, 0x94, 0x34, 0x00, 0x0c, 0x94, 0x3e, 0x00, 0x0c, 0x94, 0x3e, 0x00, 0x0c, 0x94, 0x3e, 0x00, 0xf8, 0x94, 0x0c, 0x94, 0x3e, 0x00, 0xff, 0xcf, 1, 2, 3, 4, 5, 6, 7, 8];
const HEX = `${line(0, BYTES.slice(0, 16))}\n${line(16, BYTES.slice(16))}\n:00000001FF\n`;

describe("Téléversement STK500v1 (Web Serial)", () => {
  it("fichier HEX : somme de contrôle vérifiée, image binaire", () => {
    const bin = hexToBinary(HEX);
    expect(bin.length).toBe(32); expect([...bin.slice(0, 4)]).toEqual([0x0c, 0x94, 0x34, 0x00]);
    const bad = line(0, BYTES.slice(0, 16)).slice(0, -2) + "00";
    expect(() => hexToBinary(`${bad}\n`)).toThrow(/somme de contrôle/);
  });
  it("trames : adresse en mots, page avec type F, fin de trame 0x20", () => {
    const f = frames();
    expect([...f.address(256)]).toEqual([0x55, 0x80, 0x00, 0x20]);
    expect([...f.program(new Uint8Array([1, 2]))]).toEqual([0x64, 0x00, 0x02, 0x46, 1, 2, 0x20]);
  });
  it("écriture puis relecture : mémoire identique au fichier ; séquence complète", async () => {
    const m = new BootloaderModel(); const steps: string[] = [];
    const r = await flash(m, HEX, (s) => steps.push(s));
    expect(r).toEqual({ bytes: 32, pages: 1 });
    expect([...m.mem.slice(0, 32)]).toEqual([...hexToBinary(HEX)]);
    expect(m.resets).toBe(1); expect(m.prog).toBe(false);
    expect(steps).toContain("verify");
  });
  it("signature inattendue ou absence de réponse : erreur explicite", async () => {
    const silent: Transport = { reset: async () => undefined, write: async () => undefined, read: async () => new Uint8Array() };
    await expect(flash(silent, HEX)).rejects.toThrow(/non synchronisée/);
    const m = new BootloaderModel(); const w = m.write.bind(m);
    m.write = async (b) => { if (b[0] === STK.READ_SIGN) { (m as unknown as { out: number[] }).out.push(STK.INSYNC, 0x1e, 0x98, 0x01, STK.OK); return; } return w(b); };
    await expect(flash(m, HEX)).rejects.toThrow(/ATmega328P attendu/);
  });
});
