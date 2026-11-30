/**
 * Téléversement d'un programme sur une vraie carte Arduino UNO / Nano depuis le navigateur (Web Serial) :
 * protocole STK500 version 1 du chargeur d'amorçage (Optiboot à 115 200 bauds ; ancien chargeur du Nano à 57 600 bauds).
 * Séquence : réinitialisation par DTR/RTS, synchronisation, mode programmation, pages de 128 octets écrites puis
 * relues pour vérification, sortie du mode programmation. Le transport est abstrait (testable sans matériel).
 */
export const STK = { OK: 0x10, INSYNC: 0x14, CRC_EOP: 0x20, GET_SYNC: 0x30, ENTER_PROGMODE: 0x50, LEAVE_PROGMODE: 0x51, LOAD_ADDRESS: 0x55, PROG_PAGE: 0x64, READ_PAGE: 0x74, READ_SIGN: 0x75 } as const;
export const PAGE_SIZE = 128;   // ATmega328P : pages de 64 mots (fiche du composant)
export const ATMEGA328P_SIGNATURE = [0x1e, 0x95, 0x0f];

export interface Transport { write(b: Uint8Array): Promise<void>; read(n: number, timeoutMs: number): Promise<Uint8Array>; reset(): Promise<void> }

/** Image binaire contiguë (à partir de l'adresse 0) d'un fichier Intel HEX. */
export function hexToBinary(hex: string): Uint8Array {
  const mem = new Map<number, number>(); let base = 0, max = 0;
  for (const raw of hex.split(/\r?\n/)) {
    const l = raw.trim(); if (!l.startsWith(":")) continue;
    const n = parseInt(l.slice(1, 3), 16), addr = parseInt(l.slice(3, 7), 16), type = parseInt(l.slice(7, 9), 16);
    let sum = 0; for (let i = 1; i < l.length; i += 2) sum = (sum + parseInt(l.slice(i, i + 2), 16)) & 0xff;
    if (sum !== 0) throw new Error(`Fichier HEX invalide (somme de contrôle) : ${l.slice(0, 20)}…`);
    if (type === 0) for (let i = 0; i < n; i++) { const a = base + addr + i; mem.set(a, parseInt(l.slice(9 + i * 2, 11 + i * 2), 16)); max = Math.max(max, a + 1); }
    else if (type === 2) base = parseInt(l.slice(9, 13), 16) << 4;
    else if (type === 4) base = parseInt(l.slice(9, 13), 16) << 16;
    else if (type === 1) break;
  }
  const out = new Uint8Array(max).fill(0xff);
  for (const [a, v] of mem) out[a] = v;
  return out;
}

const cmd = (...b: number[]) => new Uint8Array([...b, STK.CRC_EOP]);
export function frames() {
  return {
    sync: () => cmd(STK.GET_SYNC),
    signature: () => cmd(STK.READ_SIGN),
    enter: () => cmd(STK.ENTER_PROGMODE),
    leave: () => cmd(STK.LEAVE_PROGMODE),
    /** Adresse en MOTS (octet / 2), poids faible d'abord. */
    address: (byteAddr: number) => cmd(STK.LOAD_ADDRESS, (byteAddr >> 1) & 0xff, (byteAddr >> 9) & 0xff),
    program: (data: Uint8Array) => cmd(STK.PROG_PAGE, (data.length >> 8) & 0xff, data.length & 0xff, 0x46, ...data),
    read: (len: number) => cmd(STK.READ_PAGE, (len >> 8) & 0xff, len & 0xff, 0x46),
  };
}

export type Progress = (step: string, done: number, total: number) => void;
/** Écriture complète avec vérification ; lève une erreur explicite à la moindre réponse inattendue. */
export async function flash(t: Transport, hex: string, onProgress: Progress = () => undefined, flashLimit = 32256): Promise<{ bytes: number; pages: number }> {
  const bin = hexToBinary(hex);
  if (bin.length > flashLimit) throw new Error(`Programme trop grand (${bin.length} octets > ${flashLimit})`);
  const f = frames();
  const expect = async (frame: Uint8Array, payload: number, what: string) => {
    await t.write(frame);
    const r = await t.read(payload + 2, 1000);
    if (r.length < payload + 2 || r[0] !== STK.INSYNC || r[r.length - 1] !== STK.OK) throw new Error(`Pas de réponse correcte du chargeur d'amorçage (${what}) : ${[...r].map((x) => x.toString(16).padStart(2, "0")).join(" ") || "aucune"}`);
    return r.slice(1, 1 + payload);
  };
  onProgress("reset", 0, 1);
  await t.reset();
  let synced = false;
  for (let i = 0; i < 10 && !synced; i++) { try { await expect(f.sync(), 0, "synchronisation"); synced = true; } catch { /* nouvelle tentative */ } }
  if (!synced) throw new Error("Carte non synchronisée : vérifier le port, la vitesse (115 200 pour l'UNO, 57 600 pour un ancien Nano) et le câble.");
  const sig = await expect(f.signature(), 3, "signature");
  if (sig.join() !== ATMEGA328P_SIGNATURE.join()) throw new Error(`Microcontrôleur inattendu (signature ${[...sig].map((x) => x.toString(16)).join(" ")}) : ATmega328P attendu`);
  await expect(f.enter(), 0, "mode programmation");
  const pages = Math.ceil(bin.length / PAGE_SIZE);
  for (let p = 0; p < pages; p++) {
    const data = bin.slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE);
    await expect(f.address(p * PAGE_SIZE), 0, `adresse ${p * PAGE_SIZE}`);
    await expect(f.program(data), 0, `écriture page ${p}`);
    onProgress("write", p + 1, pages);
  }
  for (let p = 0; p < pages; p++) {
    const data = bin.slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE);
    await expect(f.address(p * PAGE_SIZE), 0, `adresse ${p * PAGE_SIZE}`);
    const back = await expect(f.read(data.length), data.length, `lecture page ${p}`);
    if (back.some((v, i) => v !== data[i])) throw new Error(`Vérification échouée page ${p} : contenu relu différent`);
    onProgress("verify", p + 1, pages);
  }
  await expect(f.leave(), 0, "fin de programmation");
  return { bytes: bin.length, pages };
}

/** Transport Web Serial (navigateurs Chromium) : réinitialisation de la carte par impulsion sur DTR/RTS. */
type SerialPortLike = { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null; setSignals(s: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void> };
export async function webSerialTransport(port: SerialPortLike, baud: number): Promise<Transport & { close(): Promise<void> }> {
  await port.open({ baudRate: baud });
  const reader = port.readable!.getReader(), writer = port.writable!.getWriter();
  let buf: number[] = [];
  let pump: Promise<void> | null = (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf.push(...value); } } catch { /* port fermé */ } })();
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return {
    write: (b) => writer.write(b),
    async read(n, timeoutMs) { const end = Date.now() + timeoutMs; while (buf.length < n && Date.now() < end) await sleep(5); const out = buf.slice(0, n); buf = buf.slice(n); return new Uint8Array(out); },
    async reset() { await port.setSignals({ dataTerminalReady: false, requestToSend: false }); await sleep(100); await port.setSignals({ dataTerminalReady: true, requestToSend: true }); await sleep(60); buf = []; },
    async close() { try { await reader.cancel(); } catch { /* */ } reader.releaseLock(); writer.releaseLock(); await pump; pump = null; await port.close(); },
  };
}
