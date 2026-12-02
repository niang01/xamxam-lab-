/**
 * Atelier de câblage IoT (fonctions pures, testées) : une carte réelle (brochage du catalogue), des composants à
 * broches identifiées, des fils broche à broche. La résolution du montage calcule les équipotentielles, contrôle le
 * câblage (court-circuit, LED sans résistance ou inversée, entrée flottante, tension supérieure à la logique de la
 * carte, broches libres) et relie les composants aux broches du microcontrôleur pour la simulation (Arduino UNO :
 * émulateur avr8js). Les valeurs physiques viennent des paramètres saisis ou des fiches techniques citées.
 */
import { z } from "zod";
import { BOARDS, type BoardPinout, type BoardPin } from "@/lib/catalogue/boards";
import { SIM_BOARDS, simBoard } from "./sim-boards";
import type { Device } from "./avr-sim";

export type PartKind = "led" | "resistor" | "button" | "pot" | "lm35" | "relay" | "buzzer" | "servo" | "hcsr04" | "dht22" | "lcd" | "oled" | "stepper" | "motor" | "pir" | "ldr" | "asensor";
export const PART_KINDS = ["led", "resistor", "button", "pot", "lm35", "relay", "buzzer", "servo", "hcsr04", "dht22", "lcd", "oled", "stepper", "motor", "pir", "ldr", "asensor"] as const;
export interface PartDef { kind: PartKind; name: string; pins: string[]; pinNames: string[]; description: string; source?: string }
export const PART_DEFS: Record<PartKind, PartDef> = {
  led: { kind: "led", name: "LED 5 mm", pins: ["A", "K"], pinNames: ["Anode (+, patte longue)", "Cathode (−, méplat)"], description: "Diode électroluminescente : s'allume quand l'anode est à un potentiel plus élevé que la cathode. Toujours en série avec une résistance." },
  resistor: { kind: "resistor", name: "Résistance", pins: ["1", "2"], pinNames: ["Borne 1", "Borne 2"], description: "Résistance (valeur à saisir, en ohms). Limite le courant d'une LED, sert de résistance de tirage." },
  button: { kind: "button", name: "Bouton-poussoir", pins: ["1", "2"], pinNames: ["Borne 1", "Borne 2"], description: "Contact fermé tant que le bouton est appuyé." },
  pot: { kind: "pot", name: "Potentiomètre 10 kΩ", pins: ["VCC", "OUT", "GND"], pinNames: ["Extrémité (alimentation)", "Curseur (sortie)", "Extrémité (masse)"], description: "Diviseur de tension réglable : la sortie va de 0 V à la tension d'alimentation selon la position du curseur." },
  lm35: { kind: "lm35", name: "Capteur de température LM35", pins: ["VS", "OUT", "GND"], pinNames: ["+VS (4 à 30 V)", "Sortie (10 mV/°C)", "Masse"], description: "Capteur analogique : 10 mV par °C (0 V à 0 °C).", source: "Texas Instruments, fiche LM35 (facteur d'échelle 10 mV/°C)" },
  relay: { kind: "relay", name: "Module relais 1 voie", pins: ["VCC", "GND", "IN"], pinNames: ["Alimentation du module", "Masse", "Entrée de commande"], description: "Module relais avec transistor de commande. Selon le module, l'entrée est active à l'état haut ou bas : à régler d'après la fiche du module." },
  buzzer: { kind: "buzzer", name: "Buzzer actif", pins: ["+", "-"], pinNames: ["+", "−"], description: "Buzzer avec oscillateur intégré : sonne quand il est alimenté." },
  servo: { kind: "servo", name: "Servomoteur (type SG90)", pins: ["GND", "VCC", "SIG"], pinNames: ["Masse (marron)", "Alimentation (rouge)", "Signal de commande (orange)"], description: "Position commandée par la largeur d'une impulsion répétée toutes les 20 ms (bibliothèque Servo : 544 µs = 0°, 2400 µs = 180°)." },
  hcsr04: { kind: "hcsr04", name: "Capteur à ultrasons HC-SR04", pins: ["VCC", "TRIG", "ECHO", "GND"], pinNames: ["Alimentation 5 V", "Déclenchement (impulsion ≥ 10 µs)", "Écho (durée ∝ distance)", "Masse"], description: "Mesure de distance : durée du niveau haut de ECHO en µs / 58 = distance en cm (fiche du module).", source: "Fiche du module HC-SR04 (formule µs / 58 = cm)" },
  dht22: { kind: "dht22", name: "Capteur de température et d'humidité DHT22 (module)", pins: ["VCC", "DATA", "GND"], pinNames: ["Alimentation 3,3–6 V", "Données (une ligne, résistance de tirage sur le module)", "Masse"], description: "Trame numérique de 40 bits : humidité et température au dixième, somme de contrôle (bibliothèque DHT).", source: "Fiche AM2302 / DHT22 (protocole une ligne)" },
  lcd: { kind: "lcd", name: "Afficheur LCD 16×2 I2C (PCF8574)", pins: ["GND", "VCC", "SDA", "SCL"], pinNames: ["Masse", "Alimentation 5 V", "Données I2C", "Horloge I2C"], description: "Afficheur HD44780 piloté par un extenseur PCF8574 (adresse I2C 0x27 ou 0x3F selon le module) ; bibliothèque LiquidCrystal_I2C." },
  oled: { kind: "oled", name: "Écran OLED 0,96\" 128×64 I2C (SSD1306)", pins: ["GND", "VCC", "SCL", "SDA"], pinNames: ["Masse", "Alimentation 3,3–5 V (régulateur du module)", "Horloge I2C", "Données I2C"], description: "Écran monochrome à contrôleur SSD1306 (adresse I2C 0x3C ou 0x3D selon le module) ; bibliothèques Adafruit_SSD1306 et Adafruit_GFX.", source: "Solomon Systech, fiche SSD1306 (jeu de commandes, mémoire GDDRAM)" },
  stepper: { kind: "stepper", name: "Moteur pas à pas 28BYJ-48 + carte ULN2003", pins: ["IN1", "IN2", "IN3", "IN4", "VCC", "GND"], pinNames: ["Bobine A", "Bobine B", "Bobine C", "Bobine D", "Alimentation 5 V du moteur", "Masse"], description: "Quatre bobines commandées en séquence (pas ou demi-pas) ; le sens dépend de l'ordre de la séquence." },
  motor: { kind: "motor", name: "Moteur à courant continu + pont en H (type L298N)", pins: ["IN1", "IN2", "EN", "VCC", "GND"], pinNames: ["Sens 1", "Sens 2", "Validation / vitesse (MLI)", "Alimentation du moteur", "Masse commune"], description: "Sens donné par IN1/IN2, vitesse par le rapport cyclique de EN (sortie MLI, analogWrite)." },
  pir: { kind: "pir", name: "Détecteur de mouvement PIR (type HC-SR501)", pins: ["VCC", "OUT", "GND"], pinNames: ["Alimentation 5 V", "Sortie (haut = mouvement)", "Masse"], description: "Sortie au niveau haut pendant la temporisation réglée sur le module après une détection." },
  ldr: { kind: "ldr", name: "Photorésistance en diviseur de tension", pins: ["VCC", "AO", "GND"], pinNames: ["Alimentation", "Sortie analogique", "Masse"], description: "Photorésistance côté alimentation, résistance fixe côté masse : U = Vcc × Rfixe / (Rfixe + R_LDR). La résistance de la LDR selon l'éclairement se lit sur sa fiche." },
  asensor: { kind: "asensor", name: "Capteur analogique (sortie en tension)", pins: ["VCC", "OUT", "GND"], pinNames: ["Alimentation", "Sortie analogique", "Masse"], description: "Capteur à sortie en tension (pression, humidité du sol, gaz…) : la tension est réglée à la main ; la conversion en grandeur physique se fait d'après la fiche du capteur." },
};

const endSchema = z.object({ part: z.string().max(40), pin: z.string().max(12) });
export const benchSchema = z.object({
  board: z.string().max(60),
  parts: z.array(z.object({
    id: z.string().min(1).max(40), kind: z.enum(PART_KINDS), label: z.string().max(20),
    x: z.number().finite(), y: z.number().finite(),
    params: z.record(z.string().max(20), z.union([z.string().max(40), z.number().finite()])).default({}),
  })).max(60),
  wires: z.array(z.object({ a: endSchema, b: endSchema, color: z.string().max(16).optional() })).max(300),
});
export type Bench = z.infer<typeof benchSchema>;
export type BenchPart = Bench["parts"][number];
export const BOARD_ID = "board";

/** Broches de la carte avec identifiant stable (côté + rang ; plusieurs « GND » existent). */
export function boardPins(b: BoardPinout): (BoardPin & { id: string })[] {
  return [...b.left.map((p, i) => ({ ...p, id: `L${i}` })), ...b.right.map((p, i) => ({ ...p, id: `R${i}` }))];
}
export const boardOf = (key: string) => BOARDS.find((b) => b.key === key) ?? null;
/** Carte simulée : seule l'Arduino UNO (ATmega328P, avr8js) l'est ; les autres sont câblées et vérifiées. */
export const SIMULATED_BOARDS = SIM_BOARDS.map((b) => b.key);
const logicVolts = (b: BoardPinout) => (/3[,.]3/.test(b.logic) ? 3.3 : 5);
const supplyVolts = (label: string): number | null => (/^5V$|VBUS/.test(label) ? 5 : /3V3|3\.3/.test(label) ? 3.3 : null);

class UF {
  p = new Map<string, string>();
  find(k: string): string { const p = this.p.get(k) ?? k; if (p === k) return k; const r = this.find(p); this.p.set(k, r); return r; }
  union(a: string, b: string) { const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.p.set(ra, rb); }
}
const key = (part: string, pin: string) => `${part}:${pin}`;

export type Issue = { level: "error" | "warning"; text: string };
export type Resolved = {
  analog: { ch: number; part: string }[];                        // entrées analogiques pilotées par un composant
  digital: { pin: number; part: string; pressed: boolean | null; idle: boolean | null }[];   // niveau appuyé / repos (null = flottant)
  outputs: { pin: number; part: string; active: "high" | "low" }[];   // composant commandé par une broche
  always: string[];                                              // composants alimentés en permanence
  devices: Device[];                                             // modules simulés par leur protocole (servo, ultrasons, DHT22, LCD…)
  motors: { part: string; en: number | null; in1: number | null; in2: number | null }[];
  issues: Issue[];
};

/** Résolution du montage : équipotentielles, contrôles, liens composants ↔ broches du microcontrôleur. */
export function resolveBench(bench: Bench): Resolved {
  const board = boardOf(bench.board);
  const out: Resolved = { analog: [], digital: [], outputs: [], always: [], devices: [], motors: [], issues: [] };
  if (!board) { out.issues.push({ level: "error", text: "Carte inconnue" }); return out; }
  const pins = boardPins(board), byId = new Map(pins.map((p) => [p.id, p]));
  const strict = new UF(), through = new UF();
  const both = (a: string, b: string) => { strict.union(a, b); through.union(a, b); };
  // Liaisons internes de la carte : toutes les masses ; alimentations de même nom ; SDA/SCL de l'UNO = A4/A5.
  const g0 = pins.find((p) => p.kind === "gnd");
  for (const p of pins) {
    if (p.kind === "gnd" && g0) both(key(BOARD_ID, p.id), key(BOARD_ID, g0.id));
    const same = pins.find((q) => q.kind === "power" && p.kind === "power" && q.label === p.label);
    if (same) both(key(BOARD_ID, p.id), key(BOARD_ID, same.id));
    const alias = p.label === "SDA" ? "A4" : p.label === "SCL" ? "A5" : null;
    const target = alias && pins.find((q) => q.label === alias);
    if (target && p.gpio == null) both(key(BOARD_ID, p.id), key(BOARD_ID, target.id));
  }
  const parts = new Map(bench.parts.map((p) => [p.id, p]));
  for (const w of bench.wires) {
    const ok = (e: { part: string; pin: string }) => (e.part === BOARD_ID ? byId.has(e.pin) : PART_DEFS[parts.get(e.part)?.kind as PartKind]?.pins.includes(e.pin));
    if (!ok(w.a) || !ok(w.b)) { out.issues.push({ level: "error", text: "Fil relié à une broche inexistante" }); continue; }
    both(key(w.a.part, w.a.pin), key(w.b.part, w.b.pin));
  }
  for (const p of bench.parts) if (p.kind === "resistor") through.union(key(p.id, "1"), key(p.id, "2"));

  // Attributs des équipotentielles strictes (sans traverser les résistances).
  type NetInfo = { gpio: Set<number>; gnd: boolean; supply: Set<number>; labels: Set<string> };
  const info = (uf: UF) => {
    const m = new Map<string, NetInfo>();
    for (const p of pins) {
      const r = uf.find(key(BOARD_ID, p.id)); const n = m.get(r) ?? { gpio: new Set(), gnd: false, supply: new Set(), labels: new Set() };
      if (p.kind === "gnd") n.gnd = true;
      const v = p.kind === "power" ? supplyVolts(p.label) : null; if (v) n.supply.add(v);
      if (p.gpio != null && (p.kind === "io" || p.kind === "input")) n.gpio.add(p.gpio);
      n.labels.add(p.label); m.set(r, n);
    }
    return (k: string) => m.get(uf.find(k)) ?? { gpio: new Set<number>(), gnd: false, supply: new Set<number>(), labels: new Set<string>() };
  };
  const S = info(strict), T = info(through);
  const used = new Set(bench.wires.flatMap((w) => [key(w.a.part, w.a.pin), key(w.b.part, w.b.pin)]));
  const one = (s: Set<number>) => (s.size === 1 ? [...s][0] : null);
  const name = (p: BenchPart) => `${p.label} (${PART_DEFS[p.kind].name})`;

  // Contrôles des équipotentielles de la carte.
  const seen = new Set<string>();
  for (const p of pins) {
    const r = strict.find(key(BOARD_ID, p.id)); if (seen.has(r)) continue; seen.add(r);
    const n = S(key(BOARD_ID, p.id));
    if (n.gnd && n.supply.size) out.issues.push({ level: "error", text: `Court-circuit : alimentation ${[...n.labels].filter((l) => supplyVolts(l)).join(", ")} reliée directement à la masse` });
    if (n.supply.size > 1) out.issues.push({ level: "error", text: "Deux alimentations de tensions différentes reliées entre elles" });
    if (n.gpio.size > 1) out.issues.push({ level: "warning", text: `Broches ${[...n.gpio].join(", ")} reliées directement entre elles : deux sorties opposées provoqueraient un court-circuit` });
    if (n.gpio.size && (n.gnd || n.supply.size)) out.issues.push({ level: "warning", text: `Broche ${[...n.gpio].join(", ")} reliée directement à ${n.gnd ? "la masse" : "l'alimentation"} : en sortie à l'état opposé, court-circuit` });
  }
  const logic = logicVolts(board);
  const sb = simBoard(board.key);
  const isAnalog = (g: number) => pins.some((p) => p.gpio === g && p.fns.some((f) => f.type === "ADC"));

  for (const p of bench.parts) {
    const k = (pin: string) => key(p.id, pin);
    for (const pin of PART_DEFS[p.kind].pins) if (!used.has(k(pin))) out.issues.push({ level: "warning", text: `${name(p)} : broche ${pin} non raccordée` });
    if (p.kind === "led") {
      const a = T(k("A")), c = T(k("K")), as = S(k("A")), cs = S(k("K"));
      const ga = one(a.gpio);
      if (one(c.gpio) != null && a.gnd) out.issues.push({ level: "warning", text: `${name(p)} : LED inversée (cathode côté broche de commande, anode à la masse) : elle ne s'allumera pas` });
      if ((as.gpio.size || as.supply.size) && cs.gnd) out.issues.push({ level: "error", text: `${name(p)} : aucune résistance de limitation en série (risque de destruction de la LED et de la broche)` });
      if (ga != null && c.gnd) out.outputs.push({ pin: ga, part: p.id, active: "high" });
      else if (a.supply.size && c.gnd) out.always.push(p.id);
      else if (a.supply.size && one(c.gpio) != null) out.outputs.push({ pin: one(c.gpio)!, part: p.id, active: "low" });
    } else if (p.kind === "buzzer") {
      const a = T(k("+")), c = T(k("-"));
      if (one(a.gpio) != null && c.gnd) out.outputs.push({ pin: one(a.gpio)!, part: p.id, active: "high" });
      else if (a.supply.size && c.gnd) out.always.push(p.id);
    } else if (p.kind === "relay") {
      const v = S(k("VCC")), gnd = S(k("GND")), inp = S(k("IN"));
      if (!v.supply.size || !gnd.gnd) out.issues.push({ level: "warning", text: `${name(p)} : module non alimenté (VCC vers 5V ou 3V3, GND vers la masse)` });
      else if (one(inp.gpio) != null) out.outputs.push({ pin: one(inp.gpio)!, part: p.id, active: p.params.active === "low" ? "low" : "high" });
      if (v.supply.has(5) && logic < 5) out.issues.push({ level: "warning", text: `${name(p)} : module alimenté en 5 V sur une carte en logique ${board.logic} — vérifier sur la fiche du module qu'il accepte une commande à ${board.logic}` });
    } else if (p.kind === "pot" || p.kind === "lm35") {
      const sup = S(k(p.kind === "pot" ? "VCC" : "VS")), gnd = S(k("GND")), o = S(k("OUT"));
      const g = one(o.gpio);
      if (!sup.supply.size || !gnd.gnd) { out.issues.push({ level: "warning", text: `${name(p)} : alimentation ou masse absente` }); continue; }
      if (g == null) continue;
      if (!isAnalog(g)) out.issues.push({ level: "warning", text: `${name(p)} : sortie analogique reliée à une broche sans convertisseur (${g})` });
      else if (p.kind === "pot" && Math.max(...sup.supply) > logic) out.issues.push({ level: "error", text: `${name(p)} : alimenté en ${Math.max(...sup.supply)} V alors que l'entrée analogique accepte au plus ${board.logic}` });
      else if (sb && g >= sb.analogBase) out.analog.push({ ch: g - sb.analogBase, part: p.id });
    } else if (p.kind === "ldr" || p.kind === "asensor") {
      const sup = S(k("VCC")), gnd = S(k("GND")), o = S(k(p.kind === "ldr" ? "AO" : "OUT")), g = one(o.gpio);
      if (!sup.supply.size || !gnd.gnd) { out.issues.push({ level: "warning", text: `${name(p)} : alimentation ou masse absente` }); continue; }
      if (g == null) continue;
      if (!isAnalog(g)) out.issues.push({ level: "warning", text: `${name(p)} : sortie analogique reliée à une broche sans convertisseur (${g})` });
      else if (Math.max(...sup.supply) > logic) out.issues.push({ level: "error", text: `${name(p)} : alimenté en ${Math.max(...sup.supply)} V alors que l'entrée analogique accepte au plus ${board.logic}` });
      else if (sb && g >= sb.analogBase) out.analog.push({ ch: g - sb.analogBase, part: p.id });
    } else if (p.kind === "servo" || p.kind === "dht22" || p.kind === "pir") {
      const v = S(k("VCC")), gnd = S(k("GND")), sig = S(k(p.kind === "servo" ? "SIG" : p.kind === "dht22" ? "DATA" : "OUT")), g = one(sig.gpio);
      if (!v.supply.size || !gnd.gnd) out.issues.push({ level: "warning", text: `${name(p)} : alimentation ou masse absente` });
      if (g == null) continue;
      if (p.kind === "servo") { if (!pins.find((x) => x.gpio === g)?.pwm) out.issues.push({ level: "warning", text: `${name(p)} : la bibliothèque Servo fonctionne sur toute broche numérique, mais la commande consomme la minuterie 1 (MLI de D9/D10 indisponible sur UNO)` }); out.devices.push({ kind: "servo", id: p.id, pin: g }); }
      if (p.kind === "dht22") out.devices.push({ kind: "dht22", id: p.id, pin: g });
      if (p.kind === "pir") { if (v.supply.has(5) && logic < 5) out.issues.push({ level: "warning", text: `${name(p)} : module alimenté en 5 V ; sortie à vérifier (3,3 V sur la plupart des modules) avant de la relier à une carte ${board.logic}` }); out.digital.push({ pin: g, part: p.id, pressed: true, idle: false }); }
    } else if (p.kind === "hcsr04") {
      const v = S(k("VCC")), gnd = S(k("GND")), tr = one(S(k("TRIG")).gpio), ec = one(S(k("ECHO")).gpio);
      if (!v.supply.size || !gnd.gnd) out.issues.push({ level: "warning", text: `${name(p)} : alimentation ou masse absente` });
      if (logic < 5 && ec != null) out.issues.push({ level: "error", text: `${name(p)} : la sortie ECHO (5 V) dépasse la logique ${board.logic} de la carte — ajouter un diviseur de tension` });
      if (tr != null && ec != null) out.devices.push({ kind: "hcsr04", id: p.id, trig: tr, echo: ec });
    } else if (p.kind === "lcd") {
      const sda = S(k("SDA")), scl = S(k("SCL"));
      const isFn = (n: NetInfo, f: string) => [...n.labels].some((l) => l === f) || [...n.gpio].some((g) => pins.some((x) => x.gpio === g && x.fns.some((fn) => fn.type === "I2C" && fn.name.startsWith(f))));
      if (!isFn(sda, "SDA") || !isFn(scl, "SCL")) out.issues.push({ level: "error", text: `${name(p)} : SDA et SCL doivent être reliées aux broches I2C de la carte (${pins.filter((x) => x.fns.some((f) => f.type === "I2C")).map((x) => x.label).join(", ")})` });
      else out.devices.push({ kind: "lcd", id: p.id, addr: Number(p.params.addr ?? 0x27) || 0x27, cols: 16, rows: 2 });
    } else if (p.kind === "oled") {
      const sda = S(k("SDA")), scl = S(k("SCL"));
      const isFn = (n: NetInfo, f: string) => [...n.labels].some((l) => l === f) || [...n.gpio].some((g) => pins.some((x) => x.gpio === g && x.fns.some((fn) => fn.type === "I2C" && fn.name.startsWith(f))));
      if (!S(k("VCC")).supply.size || !S(k("GND")).gnd) out.issues.push({ level: "warning", text: `${name(p)} : alimentation ou masse absente` });
      if (!isFn(sda, "SDA") || !isFn(scl, "SCL")) out.issues.push({ level: "error", text: `${name(p)} : SDA et SCL doivent être reliées aux broches I2C de la carte (${pins.filter((x) => x.fns.some((f) => f.type === "I2C")).map((x) => x.label).join(", ")})` });
      else out.devices.push({ kind: "oled", id: p.id, addr: Number(p.params.addr ?? 0x3c) || 0x3c, width: 128, height: 64 });
    } else if (p.kind === "stepper") {
      const g = ["IN1", "IN2", "IN3", "IN4"].map((x) => one(S(k(x)).gpio));
      if (!S(k("VCC")).supply.size || !S(k("GND")).gnd) out.issues.push({ level: "warning", text: `${name(p)} : alimentation du moteur absente` });
      if (g.every((x) => x != null)) out.devices.push({ kind: "stepper", id: p.id, pins: g as [number, number, number, number] });
    } else if (p.kind === "motor") {
      const en = one(S(k("EN")).gpio), in1 = one(S(k("IN1")).gpio), in2 = one(S(k("IN2")).gpio);
      if (!S(k("VCC")).supply.size || !S(k("GND")).gnd) out.issues.push({ level: "warning", text: `${name(p)} : alimentation ou masse commune absente` });
      if (en != null && !pins.find((x) => x.gpio === en)?.pwm) out.issues.push({ level: "warning", text: `${name(p)} : EN sur une broche sans MLI : vitesse tout ou rien seulement` });
      if (en != null) out.devices.push({ kind: "pwm", id: p.id, pin: en });
      out.motors.push({ part: p.id, en, in1, in2 });
    } else if (p.kind === "button") {
      const n1 = S(k("1")), n2 = S(k("2")), t1 = T(k("1")), t2 = T(k("2"));
      for (const [mine, other, tmine] of [[n1, n2, t1], [n2, n1, t2]] as const) {
        const g = one(mine.gpio); if (g == null) continue;
        const pressed = other.gnd ? false : other.supply.size ? true : null;
        if (pressed == null) continue;
        // Repos : résistance de tirage externe (vers la masse ou l'alimentation) ; sinon tirage interne supposé si le bouton va à la masse.
        const pullDown = tmine.gnd && !mine.gnd, pullUp = tmine.supply.size > 0 && !mine.supply.size;
        const idle = pullDown ? false : pullUp ? true : pressed === false ? true : null;
        if (idle === null) out.issues.push({ level: "warning", text: `${name(p)} : entrée ${g} flottante bouton relâché — ajouter une résistance de rappel vers la masse` });
        if (pressed === false && !pullUp) out.issues.push({ level: "warning", text: `${name(p)} : l'entrée ${g} doit être configurée avec pinMode(${g}, INPUT_PULLUP)` });
        out.digital.push({ pin: g, part: p.id, pressed, idle });
      }
    }
  }
  return out;
}

/** Entrées imposées au microcontrôleur par les composants, selon leur état (position, température, appui). */
export function benchInputs(bench: Bench, r: Resolved, state: Record<string, number | boolean>): { analog: Record<number, number>; digital: Record<number, boolean> } {
  const analog: Record<number, number> = {}, digital: Record<number, boolean> = {};
  const board = boardOf(bench.board);
  for (const a of r.analog) {
    const p = bench.parts.find((x) => x.id === a.part)!;
    if (p.kind === "pot") analog[a.ch] = Math.round(Number(state[p.id] ?? 0.5) * (board ? logicVolts(board) : 5) * 1000) / 1000;
    else if (p.kind === "lm35") analog[a.ch] = Math.max(0, Number(state[p.id] ?? 25)) / 100;   // 10 mV/°C (fiche LM35)
    else if (p.kind === "ldr") { const rf = Number(p.params.rfixed) || 0, rl = Number(state[p.id] ?? p.params.rldr) || 0; const vcc = board ? logicVolts(board) : 5; if (rf > 0 && rl > 0) analog[a.ch] = Math.round((vcc * rf / (rf + rl)) * 1000) / 1000; }
    else if (p.kind === "asensor") analog[a.ch] = Math.max(0, Math.min(board ? logicVolts(board) : 5, Number(state[p.id] ?? 0)));
  }
  for (const d of r.digital) {
    const pressed = state[d.part] === true;
    const v = pressed ? d.pressed : d.idle;
    if (v != null) digital[d.pin] = v;
  }
  return { analog, digital };
}
/** État des composants commandés, d'après le niveau des broches du microcontrôleur. */
export function benchOutputs(r: Resolved, pin: (n: number) => boolean): Record<string, boolean> {
  const o: Record<string, boolean> = Object.fromEntries(r.always.map((id) => [id, true]));
  for (const x of r.outputs) o[x.part] = (o[x.part] ?? false) || (x.active === "high" ? pin(x.pin) : !pin(x.pin));
  return o;
}
/** Courant dans une LED (mA) : (U − Vf) / R, seulement si la tension directe Vf (fiche de la LED) est saisie. */
export function ledCurrent(u: number, vf: number | null, ohms: number | null): number | null {
  if (vf == null || !ohms || ohms <= 0 || vf >= u) return null;
  return Math.round(((u - vf) / ohms) * 1e5) / 100;
}
