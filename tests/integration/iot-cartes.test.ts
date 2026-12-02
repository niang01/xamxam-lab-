import { describe, expect, it } from "vitest";
import { compileFor, librariesOf, toolchainStatus } from "@/server/firmware";
import { AvrSim, type Device } from "@/lib/iot/avr-sim";

const tc = toolchainStatus().available;
async function build(src: string, board = "arduino-uno-r3") { const r = await compileFor(src, board); expect(r.ok, r.log).toBe(true); return r; }

describe.skipIf(!tc)("Atelier IoT : compilation multi-cartes et périphériques simulés (avr-gcc + avr8js)", () => {
  it("Mega 2560 : la LED D13 (PB7) clignote ; Nano : A7 lu par le convertisseur", async () => {
    const r = await build("void setup(){pinMode(13,OUTPUT);} void loop(){digitalWrite(13,HIGH);delay(100);digitalWrite(13,LOW);delay(100);}", "arduino-mega-2560");
    const s = new AvrSim(r.hex!, undefined, "arduino-mega-2560");
    const seen = new Set<boolean>(); for (let i = 0; i < 30; i++) { s.runMs(10); seen.add(s.pin(13)); }
    expect([...seen].sort()).toEqual([false, true]);
    const n = await build("void setup(){Serial.begin(9600);} void loop(){Serial.println(analogRead(A7));delay(50);}", "arduino-nano");
    let out = ""; const sn = new AvrSim(n.hex!, (c) => { out += c; }, "arduino-nano"); sn.setAnalog(7, 2.5); sn.runMs(120);
    expect(Number(out.trim().split(/\s+/)[0])).toBeGreaterThan(505); expect(Number(out.trim().split(/\s+/)[0])).toBeLessThan(518);
  }, 120_000);

  it("table des lignes (débogage) et bibliothèques détectées ; bibliothèque inconnue refusée", async () => {
    const r = await build("void setup(){\n  pinMode(7,OUTPUT);\n}\nvoid loop(){\n  digitalWrite(7,HIGH);\n}\n");
    expect(r.lines!.some(([, l]) => l === 5)).toBe(true);
    expect(librariesOf("#include <LiquidCrystal_I2C.h>").libs.sort()).toEqual(["LiquidCrystal_I2C", "Wire"]);
    const bad = await compileFor("#include <FastLED.h>\nvoid setup(){} void loop(){}", "arduino-uno-r3");
    expect(bad.ok).toBe(false); expect(bad.log).toMatch(/FastLED/);
    expect((await compileFor("void setup(){} void loop(){}", "esp32")).log).toMatch(/non disponible/);
  }, 120_000);

  it("servomoteur : write(90) → impulsion ≈ 1472 µs → 90° ; write(0) → 0°", async () => {
    const r = await build("#include <Servo.h>\nServo s; void setup(){s.attach(9);s.write(90);} void loop(){}");
    const sim = new AvrSim(r.hex!); const d: Device = { kind: "servo", id: "M1", pin: 9 }; sim.attach([d]); sim.runMs(60);
    const st = sim.deviceState(d);
    expect(st.pulseUs!).toBeGreaterThan(1460); expect(st.pulseUs!).toBeLessThan(1490); expect(Math.abs(st.angle! - 90)).toBeLessThanOrEqual(1);   // latence d'interruption, comme sur la carte réelle
    const r0 = await build("#include <Servo.h>\nServo s; void setup(){s.attach(9);s.write(0);} void loop(){}");
    const s0 = new AvrSim(r0.hex!); s0.attach([d]); s0.runMs(60); expect(s0.deviceState(d).angle).toBeLessThanOrEqual(1);
  }, 120_000);

  it("HC-SR04 (pulseIn) et DHT22 (trame 40 bits) : valeurs lues par le programme = valeurs imposées", async () => {
    const r = await build(`#include <DHT.h>
DHT dht(4, DHT22);
void setup(){ Serial.begin(115200); pinMode(7,OUTPUT); pinMode(8,INPUT); dht.begin(); }
void loop(){
  digitalWrite(7,LOW); delayMicroseconds(2); digitalWrite(7,HIGH); delayMicroseconds(10); digitalWrite(7,LOW);
  long us = pulseIn(8, HIGH, 30000);
  Serial.print("d="); Serial.println(us / 58.0, 1);
  Serial.print("t="); Serial.println(dht.readTemperature(), 1);
  Serial.print("h="); Serial.println(dht.readHumidity(), 1);
  delay(2100);
}`);
    let out = ""; const sim = new AvrSim(r.hex!, (c) => { out += c; });
    sim.attach([{ kind: "hcsr04", id: "U1", trig: 7, echo: 8 }, { kind: "dht22", id: "T1", pin: 4 }]);
    sim.setDeviceInput("U1", "distanceCm", 42); sim.setDeviceInput("T1", "temperature", -3.4); sim.setDeviceInput("T1", "humidity", 61.2);
    sim.runMs(300);
    expect(Number(/d=([\d.]+)/.exec(out)![1])).toBeCloseTo(42, 0); expect(out).toMatch(/t=-3\.4/); expect(out).toMatch(/h=61\.2/);
  }, 120_000);

  it("afficheur LCD 16×2 I2C (PCF8574 + HD44780) : texte décodé sur les deux lignes", async () => {
    const r = await build(`#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);
void setup(){ lcd.init(); lcd.backlight(); lcd.setCursor(0,0); lcd.print("XAM-XAM LAB"); lcd.setCursor(2,1); lcd.print("T=24.5 C"); }
void loop(){}`);
    const sim = new AvrSim(r.hex!); const d: Device = { kind: "lcd", id: "LCD1", addr: 0x27, cols: 16, rows: 2 }; sim.attach([d]); sim.runMs(200);
    const st = sim.deviceState(d);
    expect(st.lines![0].trimEnd()).toBe("XAM-XAM LAB"); expect(st.lines![1]).toBe("  T=24.5 C      "); expect(st.backlight).toBe(true);
  }, 120_000);

  it("écran OLED SSD1306 (bibliothèques Adafruit d'origine) : rectangle, pixel, texte, inversion", async () => {
    expect(librariesOf("#include <Adafruit_SSD1306.h>").libs.sort()).toEqual(["Adafruit_BusIO", "Adafruit_GFX", "Adafruit_SSD1306", "SPI", "Wire"]);
    const r = await build(`#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 ecran(128, 64, &Wire, -1);
void setup() {
  Serial.begin(9600);
  if (!ecran.begin(SSD1306_SWITCHCAPVCC, 0x3C)) { Serial.println("echec"); for (;;); }
  ecran.clearDisplay();
  ecran.fillRect(0, 0, 10, 10, SSD1306_WHITE);
  ecran.drawPixel(127, 63, SSD1306_WHITE);
  ecran.display();
  Serial.println("ok");
}
void loop() {}`);
    const sim = new AvrSim(r.hex!); const d: Device = { kind: "oled", id: "OLED1", addr: 0x3c, width: 128, height: 64 }; sim.attach([d]); sim.runMs(600);
    const o = sim.deviceState(d).oled!;
    expect(o.on).toBe(true);
    const at = (x: number, y: number) => o.pixels[y * 128 + x];
    expect(at(0, 0)).toBe(1); expect(at(9, 9)).toBe(1); expect(at(10, 10)).toBe(0); expect(at(127, 63)).toBe(1); expect(at(64, 32)).toBe(0);
    expect(o.pixels.reduce((a, v) => a + v, 0)).toBe(101);
    // Texte (police 5×7 de la bibliothèque GFX) puis inversion matérielle
    const t = await build(`#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 e(128, 64, &Wire, -1);
void setup() { e.begin(SSD1306_SWITCHCAPVCC, 0x3C); e.clearDisplay(); e.setTextSize(1); e.setTextColor(SSD1306_WHITE); e.setCursor(0, 0); e.print("XAM"); e.display(); delay(1000); e.invertDisplay(true); }
void loop() {}`);
    const s2 = new AvrSim(t.hex!); s2.attach([d]); s2.runMs(300);
    const a = s2.deviceState(d).oled!, litText = a.pixels.reduce((x, v) => x + v, 0);
    expect(a.inverse).toBe(false); expect(litText).toBeGreaterThan(20);
    for (let y = 8; y < 64; y++) for (let x = 0; x < 128; x++) expect(a.pixels[y * 128 + x]).toBe(0);   // texte sur la première ligne de 8 points
    expect(Math.max(...Array.from({ length: 64 }, (_, x) => x).filter((x) => [...Array(8)].some((_, y) => a.pixels[y * 128 + x])))).toBeLessThan(18);   // 3 caractères de 6 points
    s2.runMs(1200);
    const b = s2.deviceState(d).oled!;
    expect(b.inverse).toBe(true); expect(b.pixels.reduce((x, v) => x + v, 0)).toBe(128 * 64 - litText);
  }, 180_000);

  it("moteur pas à pas (ULN2003) : 64 demi-pas en avant, 16 en arrière ; réception série", async () => {
    const r = await build(`const int P[4]={8,9,10,11};
const byte SEQ[8]={B1000,B1100,B0100,B0110,B0010,B0011,B0001,B1001};
void out(int i){ for(int k=0;k<4;k++) digitalWrite(P[k], bitRead(SEQ[i&7],3-k)); }
void setup(){ for(int k=0;k<4;k++) pinMode(P[k],OUTPUT); for(int i=0;i<=64;i++){ out(i); delay(2);} for(int i=64;i>=48;i--){ out(i); delay(2);} Serial.begin(9600); }
void loop(){ if(Serial.available()){ char c=Serial.read(); Serial.print((char)(c+1)); } }`);
    let out = ""; const sim = new AvrSim(r.hex!, (c) => { out += c; }); const d: Device = { kind: "stepper", id: "M1", pins: [8, 9, 10, 11] }; sim.attach([d]);
    sim.runMs(300);
    expect(sim.deviceState(d).steps).toBe(64 - 16);
    sim.sendSerial("HAL"); sim.runMs(20);
    expect(out).toBe("IBM");
  }, 120_000);
});

import { SKETCHES } from "@/lib/iot/sketches";
import { benchForSketch } from "@/components/iot/Workbench";
import { resolveBench } from "@/lib/iot/workbench";

describe.skipIf(!tc)("Atelier IoT : chaque exemple se compile et son montage est correct", () => {
  for (const s of SKETCHES) {
    it(`${s.key} : compilation réelle, montage sans erreur`, async () => {
      const r = await compileFor(s.source, "arduino-uno-r3");
      expect(r.ok, r.log).toBe(true);
      const issues = resolveBench(benchForSketch(s)).issues.filter((i) => i.level === "error");
      expect(issues).toEqual([]);
    }, 120_000);
  }
  it("station météo : modules issus du montage, DHT22 → LCD", async () => {
    const s = SKETCHES.find((x) => x.key === "station_meteo")!;
    const r = await compileFor(s.source, "arduino-uno-r3");
    const res = resolveBench(benchForSketch(s));
    expect(res.devices.map((d) => d.kind).sort()).toEqual(["dht22", "lcd"]);
    const sim = new AvrSim(r.hex!); sim.attach(res.devices);
    sim.setDeviceInput("TH1", "temperature", 31.2); sim.setDeviceInput("TH1", "humidity", 48.5);
    sim.runMs(400);
    const lcd = sim.deviceState(res.devices.find((d) => d.kind === "lcd")!);
    expect(lcd.lines![0]).toMatch(/^T=31\.2 C/); expect(lcd.lines![1]).toMatch(/^HR=48\.5 %/);
  }, 120_000);
});
