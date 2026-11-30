/**
 * Simulation des cartes AVR (Arduino UNO, Nano : ATmega328P ; Mega 2560 : ATmega2560, 16 MHz) avec l'émulateur libre
 * avr8js : le programme COMPILÉ (.hex) est exécuté instruction par instruction. Émulés : minuteries 0, 1 et 2
 * (millis, delay, PWM, Servo), ports, convertisseur analogique-numérique, liaison série USART0 (émission et réception),
 * bus I2C (TWI). Périphériques externes reproduisant le protocole de leur fiche : servomoteur (largeur d'impulsion),
 * module ultrasons HC-SR04 (écho de durée distance × 58 µs), capteur DHT22 (trame 40 bits), afficheur LCD I2C
 * (PCF8574 + HD44780, mode 4 bits), moteur pas à pas (séquence des 4 bobines), sortie MLI (rapport cyclique).
 * C'est la simulation du microcontrôleur et du protocole des modules, pas de leur physique.
 */
import { AVRADC, AVRIOPort, AVRTimer, AVRTWI, AVRUSART, CPU, PinState, adcConfig, avrInstruction, portAConfig, portBConfig, portCConfig, portDConfig, portEConfig, portFConfig, portGConfig, portHConfig, portJConfig, portKConfig, portLConfig, timer0Config, timer1Config, timer2Config, twiConfig, usart0Config, type TWIEventHandler } from "avr8js";
import { simBoard, type Port, type SimBoard } from "./sim-boards";

export const F_CPU = 16e6;
const PORT_CONFIGS = { A: portAConfig, B: portBConfig, C: portCConfig, D: portDConfig, E: portEConfig, F: portFConfig, G: portGConfig, H: portHConfig, J: portJConfig, K: portKConfig, L: portLConfig };

/** Fichier Intel HEX → mémoire programme (enregistrements 00, 01, 02, 04 ; jusqu'à 256 Kio). */
export function parseHex(hex: string, flash = 0x8000): Uint16Array {
  const bytes = new Uint8Array(flash);
  let base = 0;
  for (const raw of hex.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith(":")) continue;
    const n = parseInt(line.slice(1, 3), 16), addr = parseInt(line.slice(3, 7), 16), type = parseInt(line.slice(7, 9), 16);
    if (type === 0) for (let i = 0; i < n; i++) { const a = base + addr + i; if (a < flash) bytes[a] = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16); }
    else if (type === 2) base = parseInt(line.slice(9, 13), 16) << 4;
    else if (type === 4) base = parseInt(line.slice(9, 13), 16) << 16;
    else if (type === 1) break;
  }
  return new Uint16Array(bytes.buffer);
}

/** Compatibilité : broche Arduino UNO → port et bit. */
export const PIN_MAP = simBoard("arduino-uno-r3")!.pinMap;

export type Device =
  | { kind: "servo"; id: string; pin: number }
  | { kind: "pwm"; id: string; pin: number }
  | { kind: "hcsr04"; id: string; trig: number; echo: number }
  | { kind: "dht22"; id: string; pin: number }
  | { kind: "lcd"; id: string; addr: number; cols: number; rows: number }
  | { kind: "stepper"; id: string; pins: [number, number, number, number] };
export type DeviceState = { angle?: number | null; pulseUs?: number | null; duty?: number | null; lines?: string[]; backlight?: boolean; steps?: number; distanceCm?: number; temperature?: number; humidity?: number };

/** Décodeur HD44780 (mode 4 bits) derrière un PCF8574 : P0 = RS, P1 = RW, P2 = E, P3 = rétroéclairage, P4–P7 = D4–D7. */
export class LcdModel {
  ddram = new Uint8Array(128).fill(0x20); cursor = 0; backlight = false; private nibble: number | null = null; private rs = 0; private lastE = false; increment = true;
  constructor(readonly cols: number, readonly rows: number) {}
  write(v: number) {
    this.backlight = !!(v & 0x08);
    const e = !!(v & 0x04);
    if (this.lastE && !e) this.latch((v >> 4) & 0x0f, v & 0x01);   // front descendant de E : quartet lu
    this.lastE = e;
  }
  private latch(n: number, rs: number) {
    if (this.nibble == null) { this.nibble = n; this.rs = rs; return; }
    const byte = (this.nibble << 4) | n; this.nibble = null;
    if (this.rs) { this.ddram[this.cursor & 0x7f] = byte; this.cursor = (this.cursor + (this.increment ? 1 : -1)) & 0x7f; return; }
    if (byte === 0x01) { this.ddram.fill(0x20); this.cursor = 0; }
    else if ((byte & 0xfe) === 0x02) this.cursor = 0;
    else if ((byte & 0xfc) === 0x04) this.increment = !!(byte & 0x02);
    else if (byte & 0x80) this.cursor = byte & 0x7f;
    else if ((byte & 0xf0) === 0x30 || (byte & 0xf0) === 0x20) { /* fonction : 8 bits puis 4 bits — la suite des quartets reste alignée */ }
  }
  /** Réinitialisation de l'alignement des quartets (séquence d'initialisation 0x3, 0x3, 0x3, 0x2 en demi-octets). */
  resync() { this.nibble = null; }
  lines(): string[] {
    const starts = [0x00, 0x40, this.cols, 0x40 + this.cols];
    return Array.from({ length: this.rows }, (_, r) => String.fromCharCode(...this.ddram.slice(starts[r], starts[r] + this.cols)).replace(/[^\x20-\x7e]/g, "?"));
  }
}

const STEP_SEQ = [0b1000, 0b1100, 0b0100, 0b0110, 0b0010, 0b0011, 0b0001, 0b1001];   // demi-pas (bobines A, B, C, D)

export class AvrSim {
  readonly cpu: CPU;
  readonly board: SimBoard;
  private ports: Partial<Record<Port, AVRIOPort>> = {};
  private adc: AVRADC;
  readonly usart: AVRUSART;
  readonly twi: AVRTWI;
  serial = "";
  private watch = new Map<number, { level: boolean; out: boolean; rise: number; high: number | null; period: number | null }>();
  private devices: Device[] = [];
  private inputs: Record<string, number> = {};
  private stepIdx = new Map<string, number>();
  private steps = new Map<string, number>();
  readonly lcds = new Map<number, { id: string; model: LcdModel }>();
  private rx: number[] = [];

  constructor(hex: string, onSerial?: (c: string) => void, boardKey = "arduino-uno-r3") {
    this.board = simBoard(boardKey) ?? simBoard("arduino-uno-r3")!;
    // ATmega2560 : 8 Kio de SRAM à partir de 0x200 (registres d'E/S étendus jusqu'à 0x1FF) → 256 octets de plus que l'ATmega328P.
    this.cpu = this.board.mcu === "atmega2560" ? new CPU(parseHex(hex, 0x40000), 8192 + 0x100) : new CPU(parseHex(hex, 0x8000));
    // ATmega2560 : mêmes registres que l'ATmega328P, vecteurs d'interruption différents (avr/iom2560.h : adresse = numéro × 2).
    const mega = this.board.mcu === "atmega2560";
    const t0 = mega ? { ...timer0Config, compAInterrupt: 42, compBInterrupt: 44, ovfInterrupt: 46 } : timer0Config;
    const t1 = mega ? { ...timer1Config, captureInterrupt: 32, compAInterrupt: 34, compBInterrupt: 36, compCInterrupt: 38, ovfInterrupt: 40 } : timer1Config;
    const t2 = mega ? { ...timer2Config, compAInterrupt: 26, compBInterrupt: 28, ovfInterrupt: 30 } : timer2Config;
    new AVRTimer(this.cpu, t0); new AVRTimer(this.cpu, t1); new AVRTimer(this.cpu, t2);
    for (const p of this.board.ports) this.ports[p] = new AVRIOPort(this.cpu, PORT_CONFIGS[p]);
    this.adc = new AVRADC(this.cpu, mega ? { ...adcConfig, adcInterrupt: 58, numChannels: 16 } as typeof adcConfig : adcConfig);
    this.usart = new AVRUSART(this.cpu, mega ? { ...usart0Config, rxCompleteInterrupt: 50, dataRegisterEmptyInterrupt: 52, txCompleteInterrupt: 54 } : usart0Config, F_CPU);
    this.usart.onByteTransmit = (b) => { const c = String.fromCharCode(b); this.serial += c; if (this.serial.length > 20000) this.serial = this.serial.slice(-10000); onSerial?.(c); };
    this.usart.onRxComplete = () => this.feedRx();
    this.twi = new AVRTWI(this.cpu, mega ? { ...twiConfig, twiInterrupt: 78 } : twiConfig, F_CPU);
    this.twi.eventHandler = this.twiHandler();
    // Écritures dans DDR/PORT : détection des fronts au cycle près (impulsions, MLI, protocoles des modules).
    for (const p of this.board.ports) {
      const cfg = PORT_CONFIGS[p];
      for (const addr of [cfg.DDR, cfg.PORT]) {
        const prev = this.cpu.writeHooks[addr];
        this.cpu.writeHooks[addr] = (value, old, a, mask) => { const r = prev?.(value, old, a, mask); this.onPortWrite(p); return r; };
      }
    }
  }

  /** Exécute le programme pendant `ms` millisecondes de temps simulé. */
  runMs(ms: number) { this.runCycles((ms / 1000) * F_CPU); }
  runCycles(n: number) { const end = this.cpu.cycles + n; while (this.cpu.cycles < end) { avrInstruction(this.cpu); this.cpu.tick(); } }
  /** Une instruction (débogueur). */
  step() { avrInstruction(this.cpu); this.cpu.tick(); }
  /** Adresse (octets) de l'instruction suivante. */
  get pcByte() { return this.cpu.pc * 2; }
  /** Exécute au plus `n` cycles ; s'arrête avant une instruction située à une adresse de `stops` (points d'arrêt). */
  runCyclesUntil(n: number, stops: Set<number>): boolean {
    const end = this.cpu.cycles + n;
    while (this.cpu.cycles < end) { if (stops.has(this.cpu.pc * 2)) return true; avrInstruction(this.cpu); this.cpu.tick(); }
    return false;
  }
  /** Avance jusqu'au début d'une autre ligne du croquis (table adresse → ligne) ; null si non atteinte dans la limite. */
  stepLine(lineAt: (addr: number) => number | null, starts: Set<number>, maxCycles = 4e7): number | null {
    const from = lineAt(this.pcByte), end = this.cpu.cycles + maxCycles;
    do { avrInstruction(this.cpu); this.cpu.tick(); } while (this.cpu.cycles < end && !(starts.has(this.pcByte) && lineAt(this.pcByte) !== from));
    return this.cpu.cycles < end ? lineAt(this.pcByte) : null;
  }
  /** Registres pour l'affichage du débogueur. */
  registers() { const d = this.cpu.data; return { r: Array.from(d.slice(0, 32)), sreg: d[0x5f], sp: d[0x5d] | (d[0x5e] << 8), pc: this.pcByte, cycles: this.cpu.cycles }; }

  private port(n: number) { const m = this.board.pinMap[n]; return m ? { port: this.ports[m[0]]!, bit: m[1] } : null; }
  /** Niveau d'une broche (true = niveau haut) telle que pilotée par le programme. */
  pin(n: number): boolean { const p = this.port(n); return !!p && p.port.pinState(p.bit) === PinState.High; }
  isOutput(n: number): boolean { const p = this.port(n); if (!p) return false; const s = p.port.pinState(p.bit); return s === PinState.High || s === PinState.Low; }
  /** Tension appliquée sur une entrée analogique (0–5 V), canal 0 = A0. */
  setAnalog(ch: number, volts: number) { this.adc.channelValues[ch] = Math.max(0, Math.min(5, volts)); }
  /** Niveau imposé sur une entrée numérique (bouton, contact, module). */
  setInput(n: number, high: boolean) { const p = this.port(n); p?.port.setPin(p.bit, high); }
  /** Octets envoyés au programme par la liaison série (moniteur série). */
  sendSerial(text: string) { for (const c of text) this.rx.push(c.charCodeAt(0) & 0xff); this.feedRx(); }
  private feedRx() { if (this.rx.length && !this.usart.rxBusy) this.usart.writeByte(this.rx.shift()!); }

  // ── Périphériques ───────────────────────────────────────────────────────────────────────────────────────
  attach(devices: Device[]) {
    this.devices = devices;
    for (const d of devices) {
      if (d.kind === "servo" || d.kind === "pwm") this.watchPin(d.pin);
      if (d.kind === "hcsr04") { this.watchPin(d.trig); this.setInput(d.echo, false); }
      if (d.kind === "dht22") { this.watchPin(d.pin); this.setInput(d.pin, true); }
      if (d.kind === "stepper") d.pins.forEach((p) => this.watchPin(p));
      if (d.kind === "lcd") this.lcds.set(d.addr, { id: d.id, model: new LcdModel(d.cols, d.rows) });
    }
  }
  /** Grandeur imposée à un module (distance en cm, température en °C, humidité en %). */
  setDeviceInput(id: string, key: "distanceCm" | "temperature" | "humidity", v: number) { this.inputs[`${id}:${key}`] = v; }
  deviceState(d: Device): DeviceState {
    const w = (p: number) => this.watch.get(p);
    if (d.kind === "servo") {
      const x = w(d.pin), us = x?.high != null ? (x.high / F_CPU) * 1e6 : null;
      // Correspondance de la bibliothèque Servo : 544 µs → 0°, 2400 µs → 180° (valeurs par défaut de attach()).
      return { pulseUs: us, angle: us == null ? null : Math.max(0, Math.min(180, Math.round(((us - 544) / (2400 - 544)) * 180))) };
    }
    if (d.kind === "pwm") { const x = w(d.pin); const lvl = this.pin(d.pin); return { duty: x?.high != null && x.period ? Math.min(1, x.high / x.period) : lvl ? 1 : 0 }; }
    if (d.kind === "lcd") { const l = this.lcds.get(d.addr)?.model; return { lines: l?.lines() ?? [], backlight: l?.backlight ?? false }; }
    if (d.kind === "stepper") return { steps: this.steps.get(d.id) ?? 0 };
    if (d.kind === "hcsr04") return { distanceCm: this.inputs[`${d.id}:distanceCm`] };
    return { temperature: this.inputs[`${d.id}:temperature`], humidity: this.inputs[`${d.id}:humidity`] };
  }

  private watchPin(n: number) { if (!this.watch.has(n)) this.watch.set(n, { level: this.pin(n), out: this.isOutput(n), rise: this.cpu.cycles, high: null, period: null }); }
  private onPortWrite(port: Port) {
    for (const [n, st] of this.watch) {
      const m = this.board.pinMap[n]; if (!m || m[0] !== port) continue;
      const level = this.pin(n), out = this.isOutput(n), now = this.cpu.cycles;
      if (level && !st.level) { st.period = now - st.rise; st.rise = now; }
      if (!level && st.level) st.high = now - st.rise;
      const wasOut = st.out; st.level = level; st.out = out;
      for (const d of this.devices) {
        if (d.kind === "hcsr04" && d.trig === n && !level && st.high != null && st.high >= 8e-6 * F_CPU) this.echo(d);
        if (d.kind === "dht22" && d.pin === n && wasOut && !out) this.dhtRespond(d);
        if (d.kind === "stepper" && d.pins.includes(n)) this.stepperUpdate(d);
      }
    }
  }
  private at(us: number, fn: () => void) { this.cpu.addClockEvent(fn, Math.max(1, Math.round((us / 1e6) * F_CPU))); }
  private echo(d: Extract<Device, { kind: "hcsr04" }>) {
    const cm = this.inputs[`${d.id}:distanceCm`];
    if (!(cm > 0)) return;   // distance non réglée : aucun écho (comme hors de portée)
    this.at(450, () => { this.setInput(d.echo, true); this.at(cm * 58, () => this.setInput(d.echo, false)); });
  }
  /** Trame DHT22 : réponse 80 µs bas + 80 µs haut, puis 40 bits (50 µs bas ; 26 µs haut = 0, 70 µs haut = 1). */
  private dhtRespond(d: Extract<Device, { kind: "dht22" }>) {
    const t = this.inputs[`${d.id}:temperature`], h = this.inputs[`${d.id}:humidity`];
    if (t == null || h == null) { this.setInput(d.pin, true); return; }
    const hh = Math.round(h * 10) & 0xffff, tt = (Math.round(Math.abs(t) * 10) & 0x7fff) | (t < 0 ? 0x8000 : 0);
    const bytes = [hh >> 8, hh & 0xff, tt >> 8, tt & 0xff]; bytes.push((bytes[0] + bytes[1] + bytes[2] + bytes[3]) & 0xff);
    const seq: [boolean, number][] = [[true, 30], [false, 80], [true, 80]];
    for (const b of bytes) for (let i = 7; i >= 0; i--) seq.push([false, 50], [true, (b >> i) & 1 ? 70 : 26]);
    seq.push([false, 50], [true, 0]);
    let k = 0;
    const next = () => { if (k >= seq.length) return; const [lvl, us] = seq[k++]; this.setInput(d.pin, lvl); if (k < seq.length) this.at(us, next); };
    next();
  }
  private stepperUpdate(d: Extract<Device, { kind: "stepper" }>) {
    const pattern = d.pins.reduce((acc, p, i) => acc | ((this.pin(p) ? 1 : 0) << (3 - i)), 0);
    const idx = STEP_SEQ.indexOf(pattern); if (idx < 0) return;
    const prev = this.stepIdx.get(d.id);
    if (prev != null && prev !== idx) { const diff = (idx - prev + 8) % 8; const delta = diff <= 4 ? diff : diff - 8; this.steps.set(d.id, (this.steps.get(d.id) ?? 0) + delta); }
    this.stepIdx.set(d.id, idx);
  }
  private twiHandler(): TWIEventHandler {
    let target: LcdModel | null = null;
    return {
      start: () => this.twi.completeStart(),
      stop: () => { target = null; this.twi.completeStop(); },
      connectToSlave: (addr, write) => { const l = this.lcds.get(addr); target = write && l ? l.model : null; this.twi.completeConnect(!!l); },
      writeByte: (v) => { target?.write(v); this.twi.completeWrite(!!target); },
      readByte: () => this.twi.completeRead(0xff),
    };
  }
}

/** Compatibilité avec le premier simulateur (Arduino UNO). */
export class UnoSim extends AvrSim {
  constructor(hex: string, onSerial?: (c: string) => void) { super(hex, onSerial, "arduino-uno-r3"); }
}
