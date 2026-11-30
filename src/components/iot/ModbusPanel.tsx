"use client";
/**
 * Maître Modbus RTU par liaison série du navigateur (Web Serial : Chrome, Edge ; adaptateur USB–RS485) : lecture de
 * bobines, entrées, registres ; écriture d'un registre ou d'une bobine après confirmation explicite (commande physique).
 * Trames construites et vérifiées par src/lib/iot/modbus.ts (CRC contrôlé, exceptions décodées). Aucune valeur simulée.
 */
import { useRef, useState } from "react";
import { useT } from "../providers";
import { Btn, Card, ErrorBox, Field, Input, Pill, Select } from "../ui";
import { expectedRtuLength, parseRtu, requestPdu, rtuFrame, type Decoded } from "@/lib/iot/modbus";
import { webSerialTransport } from "@/lib/iot/stk500";

type Port = Parameters<typeof webSerialTransport>[0];
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(" ");

export function ModbusPanel() {
  const t = useT();
  const io = useRef<Awaited<ReturnType<typeof webSerialTransport>> | null>(null);
  const [connected, setConnected] = useState(false);
  const [f, setF] = useState({ baud: "9600", unit: "1", fc: "3", address: "0", count: "2", value: "0" });
  const [log, setLog] = useState<{ tx: string; rx: string; res: Decoded | null; err?: string }[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const supported = typeof navigator !== "undefined" && "serial" in navigator;
  const n = (s: string) => Number(s);
  async function connect() {
    setErr(null);
    try {
      const port = await (navigator as unknown as { serial: { requestPort(): Promise<Port> } }).serial.requestPort();
      io.current = await webSerialTransport(port, n(f.baud)); setConnected(true);
    } catch (e) { setErr(e); }
  }
  async function disconnect() { await io.current?.close(); io.current = null; setConnected(false); }
  async function send() {
    if (!io.current) return;
    const fc = n(f.fc) as 1 | 2 | 3 | 4 | 5 | 6;
    if ((fc === 5 || fc === 6) && !confirm(t("mb.confirmWrite", { a: f.address, v: f.value }))) return;
    let tx: Uint8Array;
    try {
      const pdu = fc <= 4 ? requestPdu({ fc: fc as 1 | 2 | 3 | 4, address: n(f.address), count: n(f.count) }) : fc === 5 ? requestPdu({ fc: 5, address: n(f.address), value: n(f.value) !== 0 }) : requestPdu({ fc: 6, address: n(f.address), value: n(f.value) });
      tx = rtuFrame(n(f.unit), pdu);
    } catch (e) { setErr(e); return; }
    await io.current.write(tx);
    // Réponse : longueur attendue, ou trame d'exception (5 octets) ; délai 1 s.
    const head = await io.current.read(3, 1000);
    let rx = head;
    if (head.length === 3) rx = new Uint8Array([...head, ...(await io.current.read((head[1] & 0x80 ? 5 : expectedRtuLength(tx)) - 3, 1000))]);
    let res: Decoded | null = null, e: string | undefined;
    try { if (!rx.length) throw new Error(t("mb.timeout")); res = parseRtu(rx, fc <= 2 ? n(f.count) : undefined); } catch (x) { e = (x as Error).message; }
    setLog((l) => [{ tx: hex(tx), rx: hex(rx), res, err: e }, ...l].slice(0, 30));
  }
  return (
    <Card title={t("mb.title")} testId="modbus">
      <p className="text-xs text-[var(--fg-3)]">{t("mb.desc")}</p>
      {!supported ? <p className="mt-2 text-xs"><Pill tone="warn">{t("c.unavailable")}</Pill> {t("mb.unsupported")}</p> : (<>
        <div className="mt-2 grid gap-2 sm:grid-cols-6">
          <Field label={t("mb.baud")}><Select name="mb-baud" value={f.baud} disabled={connected} onChange={(e) => setF({ ...f, baud: e.target.value })}>{["4800", "9600", "19200", "38400", "57600", "115200"].map((b) => <option key={b}>{b}</option>)}</Select></Field>
          <Field label={t("mb.unit")}><Input name="mb-unit" inputMode="numeric" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
          <Field label={t("mb.fc")}><Select name="mb-fc" value={f.fc} onChange={(e) => setF({ ...f, fc: e.target.value })}>{["1", "2", "3", "4", "5", "6"].map((x) => <option key={x} value={x}>{t(`mb.fc${x}` as "mb.fc1")}</option>)}</Select></Field>
          <Field label={t("mb.address")}><Input name="mb-address" inputMode="numeric" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          {n(f.fc) <= 4 ? <Field label={t("mb.count")}><Input name="mb-count" inputMode="numeric" value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} /></Field>
            : <Field label={t("mb.value")}><Input name="mb-value" inputMode="numeric" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {!connected ? <Btn onClick={connect} data-testid="mb-connect">{t("mb.connect")}</Btn> : <><Btn onClick={send} data-testid="mb-send">{t("mb.send")}</Btn><Btn kind="ghost" onClick={disconnect}>{t("mb.disconnect")}</Btn></>}
        </div>
        <ul className="mt-2 space-y-1 font-mono text-xs" data-testid="mb-log">{log.map((l, i) => (
          <li key={i} className="rounded border border-[var(--line)] p-1">→ {l.tx}<br />← {l.rx || "—"}<br />
            {l.err ? <span className="text-[var(--danger)]">{l.err}</span> : l.res && (l.res.ok
              ? <span data-mb-result>{l.res.registers ? `${t("mb.registers")} : ${l.res.registers.join(", ")}` : l.res.bits ? `${t("mb.bits")} : ${l.res.bits.map((b) => (b ? 1 : 0)).join("")}` : `${t("mb.ack")} ${l.res.address} = ${l.res.value ?? l.res.quantity}`}</span>
              : <span className="text-[var(--warn)]" data-mb-result>{t("mb.exception")} {l.res.exception} : {l.res.message}</span>)}
          </li>))}</ul>
      </>)}
      <ErrorBox error={err} />
    </Card>
  );
}
