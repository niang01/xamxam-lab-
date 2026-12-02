/**
 * Compilation de programmes Arduino Uno (ATmega328P) côté serveur avec la chaîne libre avr-gcc et le cœur Arduino
 * AVR (paquets Debian/Ubuntu « gcc-avr », « avr-libc », « arduino-core-avr », installés dans l'image Docker).
 * Le programme n'est JAMAIS exécuté sur le serveur : seul le fichier .hex est produit, puis simulé dans le navigateur
 * (émulateur libre avr8js) ou téléversé par l'utilisateur sur sa carte. Processus isolé, sans shell, durée limitée.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { simBoard, type SimBoard } from "@/lib/iot/sim-boards";

const CORE_DIR = process.env.XX_ARDUINO_CORE ?? "/usr/share/arduino/hardware/arduino/avr";
/** Bibliothèques originales de XAM-XAM LAB (Servo, DHT, LiquidCrystal_I2C), compatibles avec l'usage courant. */
const XX_LIBS = path.join(/* turbopackIgnore: true */ process.cwd(), "src", "server", "arduino-libs");
// DECIMAL_DIG : avr-gcc 5 (Debian bookworm) ne le définit pas en C++11 alors que le cœur Arduino l'utilise (WString.cpp) ;
// on reprend la constante interne du compilateur (float.h fait #undef avant de la redéfinir dans les versions récentes).
const flagsFor = (b: SimBoard) => ["-DDECIMAL_DIG=__DECIMAL_DIG__", `-mmcu=${b.mcu}`, "-DF_CPU=16000000L", "-DARDUINO=10806", `-D${b.define}`, "-DARDUINO_ARCH_AVR", "-Os", "-ffunction-sections", "-fdata-sections", "-w"];
const INCLUDES = (b: SimBoard) => ["-I", path.join(CORE_DIR, "cores", "arduino"), "-I", path.join(CORE_DIR, "variants", b.variant)];

/** Bibliothèques disponibles : nom de l'en-tête → dossiers d'inclusion, sources, dépendances. */
const LIBRARIES: Record<string, { dir: () => string; src: string[]; deps?: string[]; origin: string }> = {
  Wire: { dir: () => path.join(CORE_DIR, "libraries", "Wire", "src"), src: ["Wire.cpp", "utility/twi.c"], origin: "cœur Arduino AVR (LGPL)" },
  SPI: { dir: () => path.join(CORE_DIR, "libraries", "SPI", "src"), src: ["SPI.cpp"], origin: "cœur Arduino AVR (LGPL)" },
  EEPROM: { dir: () => path.join(CORE_DIR, "libraries", "EEPROM", "src"), src: [], origin: "cœur Arduino AVR (LGPL)" },
  SoftwareSerial: { dir: () => path.join(CORE_DIR, "libraries", "SoftwareSerial", "src"), src: ["SoftwareSerial.cpp"], origin: "cœur Arduino AVR (LGPL)" },
  Servo: { dir: () => path.join(XX_LIBS, "Servo"), src: ["Servo.cpp"], origin: "XAM-XAM LAB (MIT)" },
  DHT: { dir: () => path.join(XX_LIBS, "DHT"), src: ["DHT.cpp"], origin: "XAM-XAM LAB (MIT)" },
  LiquidCrystal_I2C: { dir: () => path.join(XX_LIBS, "LiquidCrystal_I2C"), src: ["LiquidCrystal_I2C.cpp"], deps: ["Wire"], origin: "XAM-XAM LAB (MIT)" },
  // Copies non modifiées des bibliothèques Adafruit (voir arduino-libs/ADAFRUIT_SOURCES.md)
  Adafruit_BusIO: { dir: () => path.join(XX_LIBS, "Adafruit_BusIO"), src: ["Adafruit_I2CDevice.cpp", "Adafruit_SPIDevice.cpp", "Adafruit_GenericDevice.cpp", "Adafruit_BusIO_Register.cpp"], deps: ["Wire", "SPI"], origin: "Adafruit BusIO 1.17.4 (MIT)" },
  Adafruit_GFX: { dir: () => path.join(XX_LIBS, "Adafruit_GFX"), src: ["Adafruit_GFX.cpp"], deps: ["Adafruit_BusIO"], origin: "Adafruit GFX 2.0.0 (BSD)" },
  Adafruit_SSD1306: { dir: () => path.join(XX_LIBS, "Adafruit_SSD1306"), src: ["Adafruit_SSD1306.cpp"], deps: ["Adafruit_GFX", "Wire", "SPI"], origin: "Adafruit SSD1306 2.5.18 (BSD)" },
};
export const AVAILABLE_LIBRARIES = Object.entries(LIBRARIES).map(([name, l]) => ({ name, origin: l.origin }));
/** Bibliothèques demandées par le croquis (#include <Nom.h>), dépendances comprises ; inconnues signalées. */
export function librariesOf(source: string): { libs: string[]; unknown: string[] } {
  const wanted = [...source.matchAll(/^\s*#\s*include\s*[<"]([A-Za-z0-9_]+)\.h[>"]/gm)].map((m) => m[1]);
  const libs = new Set<string>(), unknown: string[] = [];
  const add = (n: string) => { if (libs.has(n)) return; libs.add(n); for (const d of LIBRARIES[n].deps ?? []) add(d); };
  for (const w of wanted) { if (LIBRARIES[w]) add(w); else if (!["Arduino", "avr/io", "util/delay", "math", "stdio", "string", "stdlib"].includes(w)) unknown.push(w); }
  return { libs: [...libs], unknown };
}

export function toolchainStatus(): { available: boolean; reason: string | null } {
  if (!existsSync("/usr/bin/avr-g++") && !existsSync("/usr/local/bin/avr-g++")) return { available: false, reason: "chaîne avr-gcc absente du serveur" };
  if (!existsSync(path.join(CORE_DIR, "cores", "arduino", "Arduino.h"))) return { available: false, reason: `cœur Arduino AVR introuvable (${CORE_DIR})` };
  return { available: true, reason: null };
}

function run(cmd: string, args: string[], cwd: string, timeoutMs = 60_000): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const p = spawn(/* turbopackIgnore: true */ cmd, args, { cwd, env: { PATH: "/usr/bin:/bin:/usr/local/bin" } as unknown as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const t = setTimeout(() => { p.kill("SIGKILL"); out += "\nDurée de compilation dépassée."; }, timeoutMs);
    p.stdout.on("data", (d) => { out += d; if (out.length > 2_000_000) p.kill("SIGKILL"); });
    p.stderr.on("data", (d) => { out += d; if (out.length > 2_000_000) p.kill("SIGKILL"); });
    p.on("close", (code) => { clearTimeout(t); resolve({ code: code ?? 1, out }); });
    p.on("error", (e) => { clearTimeout(t); resolve({ code: 1, out: String(e) }); });
  });
}

const coreBuilding = new Map<string, Promise<string>>();
/** Bibliothèque du cœur Arduino compilée une fois par processus et par microcontrôleur / variante. */
async function coreArchive(b: SimBoard): Promise<string> {
  const dir = path.join(tmpdir(), `xx-avr-core-v3-${b.mcu}-${b.variant}`);
  const archive = path.join(dir, "core.a");
  if (existsSync(archive)) return archive;
  if (!coreBuilding.has(dir)) coreBuilding.set(dir, (async () => {
    mkdirSync(dir, { recursive: true });
    const src = path.join(CORE_DIR, "cores", "arduino");
    const objs: string[] = [];
    for (const f of readdirSync(src).sort()) {
      const ext = path.extname(f);
      if (![".c", ".cpp", ".S"].includes(ext)) continue;
      const obj = path.join(dir, `${f}.o`);
      const cc = ext === ".cpp" ? "avr-g++" : "avr-gcc";
      const extra = ext === ".cpp" ? ["-std=gnu++11", "-fno-exceptions", "-fno-threadsafe-statics"] : ext === ".S" ? ["-x", "assembler-with-cpp"] : ["-std=gnu11"];
      const r = await run(cc, ["-c", ...flagsFor(b), ...extra, ...INCLUDES(b), path.join(src, f), "-o", obj], dir);
      if (r.code) throw new Error(`Compilation du cœur Arduino impossible (${f}) : ${r.out.slice(0, 800)}`);
      objs.push(obj);
    }
    const r = await run("avr-ar", ["rcs", archive, ...objs], dir);
    if (r.code) throw new Error(`Archive du cœur impossible : ${r.out.slice(0, 400)}`);
    return archive;
  })().finally(() => coreBuilding.delete(dir)));
  return coreBuilding.get(dir)!;
}

/** Prototypes des fonctions du croquis (comme l'environnement Arduino), pour permettre l'appel avant définition. */
export function prototypes(source: string): string[] {
  const noComments = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const out: string[] = [];
  const re = /^[ \t]*((?:unsigned\s+|signed\s+|static\s+|inline\s+)*[A-Za-z_][\w:<>]*[\s*&]+)([A-Za-z_]\w*)\s*\(([^;{}()]*)\)\s*\{/gm;
  for (const m of noComments.matchAll(re)) {
    const name = m[2];
    if (["if", "for", "while", "switch", "setup", "loop", "return", "else"].includes(name)) continue;
    out.push(`${m[1].trim()} ${name}(${m[3].trim()});`);
  }
  return out;
}

/** Table adresse → ligne du croquis (informations DWARF), pour le débogage pas à pas. */
export function parseLineTable(dump: string): [number, number][] {
  const out: [number, number][] = [];
  for (const l of dump.split("\n")) {
    const m = /^croquis\.ino\s+(\d+)\s+(0x[0-9a-f]+|\d+)\b/i.exec(l.trim());
    if (m) out.push([Number(m[2]), Number(m[1])]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

export interface CompileResult { ok: boolean; hex: string | null; flashBytes: number | null; log: string; board?: string; lines?: [number, number][]; libraries?: string[] }

export async function compileUno(source: string): Promise<CompileResult> { return compileFor(source, "arduino-uno-r3"); }

export async function compileFor(source: string, boardKey: string): Promise<CompileResult> {
  const b = simBoard(boardKey);
  if (!b) return { ok: false, hex: null, flashBytes: null, log: `Carte « ${boardKey} » : compilation non disponible sur ce serveur (seules les cartes AVR UNO, Nano et Mega 2560 sont compilées).` };
  const st = toolchainStatus();
  if (!st.available) return { ok: false, hex: null, flashBytes: null, log: `Compilation indisponible sur ce serveur : ${st.reason}.` };
  const { libs, unknown } = librariesOf(source);
  if (unknown.length) return { ok: false, hex: null, flashBytes: null, log: `Bibliothèque(s) non disponible(s) sur le serveur : ${unknown.join(", ")}. Disponibles : ${Object.keys(LIBRARIES).join(", ")}.` };
  let core: string;
  try { core = await coreArchive(b); }
  catch (e) { return { ok: false, hex: null, flashBytes: null, log: `Compilation indisponible : ${e instanceof Error ? e.message : String(e)}` }; }
  const dir = mkdtempSync(path.join(tmpdir(), "xx-sketch-"));
  try {
    const flags = [...flagsFor(b), "-gdwarf-2"], inc = [...INCLUDES(b), ...libs.flatMap((l) => ["-I", LIBRARIES[l].dir()])];
    const objs: string[] = [];
    for (const l of libs) for (const f of LIBRARIES[l].src) {
      const ext = path.extname(f), obj = `lib-${l}-${path.basename(f)}.o`;
      const r = await run(ext === ".c" ? "avr-gcc" : "avr-g++", ["-c", ...flagsFor(b), ...(ext === ".c" ? ["-std=gnu11"] : ["-std=gnu++11", "-fno-exceptions", "-fno-threadsafe-statics"]), ...inc, path.join(LIBRARIES[l].dir(), f), "-o", obj], dir);
      if (r.code) return { ok: false, hex: null, flashBytes: null, log: `Bibliothèque ${l} : ${r.out.slice(0, 4000)}` };
      objs.push(obj);
    }
    const protos = prototypes(source);
    writeFileSync(path.join(dir, "sketch.cpp"), `#include <Arduino.h>\n${protos.join("\n")}\n#line 1 "croquis.ino"\n${source}\n`);
    const c = await run("avr-g++", ["-c", ...flags, "-std=gnu++11", "-fno-exceptions", "-fno-threadsafe-statics", "-Wall", ...inc, "sketch.cpp", "-o", "sketch.o"], dir);
    if (c.code) return { ok: false, hex: null, flashBytes: null, log: c.out.replaceAll(dir + "/", "").slice(0, 20_000) };
    const l = await run("avr-gcc", [`-mmcu=${b.mcu}`, "-Os", "-Wl,--gc-sections", "sketch.o", ...objs, core, "-lm", "-o", "sketch.elf"], dir);
    if (l.code) return { ok: false, hex: null, flashBytes: null, log: l.out.replaceAll(dir + "/", "").slice(0, 20_000) };
    const o = await run("avr-objcopy", ["-O", "ihex", "-R", ".eeprom", "sketch.elf", "sketch.hex"], dir);
    if (o.code) return { ok: false, hex: null, flashBytes: null, log: o.out.slice(0, 4000) };
    const size = await run("avr-size", ["-A", "sketch.elf"], dir);
    const dw = await run("avr-objdump", ["--dwarf=decodedline", "sketch.elf"], dir);
    const text = Number(/\.text\s+(\d+)/.exec(size.out)?.[1] ?? NaN), data = Number(/\.data\s+(\d+)/.exec(size.out)?.[1] ?? 0);
    const flash = Number.isFinite(text) ? text + data : null;
    const warn = c.out.replaceAll(dir + "/", "").trim();
    return { ok: true, board: b.key, libraries: libs, lines: dw.code ? [] : parseLineTable(dw.out), hex: readFileSync(path.join(dir, "sketch.hex"), "utf8"), flashBytes: flash,
      log: `${warn ? `${warn}\n` : ""}Compilation réussie pour ${b.name}${libs.length ? ` (bibliothèques : ${libs.join(", ")})` : ""}${flash != null ? ` : ${flash} octets de mémoire programme sur ${b.flashBytes.toLocaleString("fr-FR")} (${((100 * flash) / b.flashBytes).toFixed(1)} %)` : ""}.` };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
