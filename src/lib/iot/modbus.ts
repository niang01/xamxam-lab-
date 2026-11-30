/**
 * Modbus (spécification Modbus Application Protocol V1.1b3, Modbus over Serial Line V1.02) — fonctions pures :
 * requêtes maître (codes 1, 2, 3, 4, 5, 6, 15, 16), CRC-16 (polynôme 0xA001, octet de poids faible en premier),
 * trames RTU et en-tête MBAP (Modbus TCP), décodage des réponses et des exceptions. Vérifié octet par octet avec pymodbus.
 */
export type Fc = 1 | 2 | 3 | 4 | 5 | 6 | 15 | 16;
export const EXCEPTIONS: Record<number, string> = { 1: "Fonction non reconnue", 2: "Adresse de donnée invalide", 3: "Valeur invalide", 4: "Défaillance de l'esclave", 5: "Acquittement (traitement long)", 6: "Esclave occupé", 8: "Erreur de parité mémoire", 10: "Passerelle : chemin indisponible", 11: "Passerelle : l'équipement cible ne répond pas" };

export function crc16(b: Uint8Array): number {
  let c = 0xffff;
  for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1; }
  return c;
}
const u16 = (v: number) => [(v >> 8) & 0xff, v & 0xff];
function check(n: number, lo: number, hi: number, what: string) { if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`${what} hors limites (${lo}–${hi}) : ${n}`); }

/** PDU d'une requête maître. */
export function requestPdu(r: { fc: 1 | 2 | 3 | 4; address: number; count: number } | { fc: 5; address: number; value: boolean } | { fc: 6; address: number; value: number } | { fc: 15; address: number; values: boolean[] } | { fc: 16; address: number; values: number[] }): Uint8Array {
  check(r.address, 0, 0xffff, "Adresse");
  switch (r.fc) {
    case 1: case 2: check(r.count, 1, 2000, "Nombre de bits"); return new Uint8Array([r.fc, ...u16(r.address), ...u16(r.count)]);
    case 3: case 4: check(r.count, 1, 125, "Nombre de registres"); return new Uint8Array([r.fc, ...u16(r.address), ...u16(r.count)]);
    case 5: return new Uint8Array([5, ...u16(r.address), r.value ? 0xff : 0, 0]);
    case 6: check(r.value, 0, 0xffff, "Valeur"); return new Uint8Array([6, ...u16(r.address), ...u16(r.value)]);
    case 15: {
      check(r.values.length, 1, 1968, "Nombre de bits");
      const bytes = new Uint8Array(Math.ceil(r.values.length / 8)); r.values.forEach((v, i) => { if (v) bytes[i >> 3] |= 1 << (i & 7); });
      return new Uint8Array([15, ...u16(r.address), ...u16(r.values.length), bytes.length, ...bytes]);
    }
    case 16: {
      check(r.values.length, 1, 123, "Nombre de registres"); r.values.forEach((v) => check(v, 0, 0xffff, "Valeur"));
      return new Uint8Array([16, ...u16(r.address), ...u16(r.values.length), r.values.length * 2, ...r.values.flatMap(u16)]);
    }
  }
}
/** Trame RTU : adresse de l'esclave + PDU + CRC (poids faible puis poids fort). */
export function rtuFrame(unit: number, pdu: Uint8Array): Uint8Array {
  check(unit, 0, 247, "Adresse d'esclave");
  const body = new Uint8Array([unit, ...pdu]), c = crc16(body);
  return new Uint8Array([...body, c & 0xff, c >> 8]);
}
/** Trame Modbus TCP : en-tête MBAP (transaction, protocole 0, longueur, unité) + PDU. */
export function tcpFrame(transaction: number, unit: number, pdu: Uint8Array): Uint8Array {
  return new Uint8Array([...u16(transaction & 0xffff), 0, 0, ...u16(pdu.length + 1), unit & 0xff, ...pdu]);
}

export type Decoded = { ok: true; unit: number; fc: number; registers?: number[]; bits?: boolean[]; address?: number; value?: number; quantity?: number } | { ok: false; unit: number; fc: number; exception: number; message: string };
/** Décodage d'une réponse RTU (CRC vérifié). `count` : nombre de bits demandés (codes 1 et 2). */
export function parseRtu(frame: Uint8Array, count?: number): Decoded {
  if (frame.length < 5) throw new Error("Trame trop courte");
  const body = frame.subarray(0, frame.length - 2), c = crc16(body);
  if ((c & 0xff) !== frame[frame.length - 2] || c >> 8 !== frame[frame.length - 1]) throw new Error("CRC incorrect");
  return parsePdu(body[0], body.subarray(1), count);
}
export function parsePdu(unit: number, p: Uint8Array, count?: number): Decoded {
  const fc = p[0];
  if (fc & 0x80) return { ok: false, unit, fc: fc & 0x7f, exception: p[1], message: EXCEPTIONS[p[1]] ?? `Exception ${p[1]}` };
  const w = (i: number) => (p[i] << 8) | p[i + 1];
  if (fc === 3 || fc === 4) { const n = p[1] / 2; return { ok: true, unit, fc, registers: Array.from({ length: n }, (_, i) => w(2 + 2 * i)) }; }
  if (fc === 1 || fc === 2) { const n = count ?? p[1] * 8; return { ok: true, unit, fc, bits: Array.from({ length: n }, (_, i) => !!(p[2 + (i >> 3)] & (1 << (i & 7)))) }; }
  if (fc === 5 || fc === 6) return { ok: true, unit, fc, address: w(1), value: w(3) };
  if (fc === 15 || fc === 16) return { ok: true, unit, fc, address: w(1), quantity: w(3) };
  throw new Error(`Code fonction non géré : ${fc}`);
}
/** Longueur attendue d'une réponse RTU pour une requête donnée (pour découper le flux série). */
export function expectedRtuLength(req: Uint8Array): number {
  const fc = req[1], n = (req[4] << 8) | req[5];
  if (fc === 1 || fc === 2) return 5 + Math.ceil(n / 8);
  if (fc === 3 || fc === 4) return 5 + 2 * n;
  return 8;
}
