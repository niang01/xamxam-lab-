/**
 * Brochages détaillés des cartes de développement (données de brochage = faits techniques ; rendu graphique propre à
 * XAM-XAM LAB). Pour chaque broche : repère sérigraphié, GPIO, nature (entrée seule, entrée/sortie, alimentation,
 * masse, ne pas connecter), sortie PWM, fonctions (ADC, DAC, TOUCH, SPI, I2C, UART, LED).
 * Sources indiquées pour chaque carte ; les broches sont listées de haut en bas, connecteur USB en bas.
 */
export type FnType = "ADC" | "DAC" | "TOUCH" | "SPI" | "I2C" | "UART" | "LED" | "RESET" | "POWER" | "GND" | "NC" | "AREF";
export interface BoardPin { label: string; gpio: number | null; kind: "io" | "input" | "power" | "gnd" | "nc" | "control"; pwm?: boolean; fns: { type: FnType; name: string }[] }
export interface BoardPinout { key: string; name: string; manufacturer: string; mcu: string; logic: string; left: BoardPin[]; right: BoardPin[]; buttons: string[]; usb: string; sources: { label: string; url: string | null }[]; notes: string[] }

const io = (gpio: number, ...fns: [FnType, string][]): BoardPin => ({ label: String(gpio), gpio, kind: "io", pwm: true, fns: fns.map(([type, name]) => ({ type, name })) });
const inp = (gpio: number, ...fns: [FnType, string][]): BoardPin => ({ label: String(gpio), gpio, kind: "input", fns: fns.map(([type, name]) => ({ type, name })) });
const pw = (label: string): BoardPin => ({ label, gpio: null, kind: "power", fns: [{ type: "POWER", name: label }] });
const gnd = (): BoardPin => ({ label: "GND", gpio: null, kind: "gnd", fns: [{ type: "GND", name: "GND" }] });


/** Connecteur 40 broches du Raspberry Pi (numéro de broche physique → fonction, numérotation GPIO BCM). */
const RPI_HEADER: Record<number, string | number> = { 1: "3V3", 2: "5V", 3: 2, 4: "5V", 5: 3, 6: "GND", 7: 4, 8: 14, 9: "GND", 10: 15, 11: 17, 12: 18, 13: 27, 14: "GND", 15: 22, 16: 23, 17: "3V3", 18: 24, 19: 10, 20: "GND",
  21: 9, 22: 25, 23: 11, 24: 8, 25: "GND", 26: 7, 27: "ID_SD", 28: "ID_SC", 29: 5, 30: "GND", 31: 6, 32: 12, 33: 13, 34: "GND", 35: 19, 36: 16, 37: 26, 38: 20, 39: "GND", 40: 21 };
const RPI_FN: Record<number, [FnType, string]> = { 2: ["I2C", "SDA1"], 3: ["I2C", "SCL1"], 14: ["UART", "TXD"], 15: ["UART", "RXD"], 10: ["SPI", "MOSI"], 9: ["SPI", "MISO"], 11: ["SPI", "SCLK"], 8: ["SPI", "CE0"], 7: ["SPI", "CE1"], 18: ["UART", "PCM_CLK / PWM0"], 12: ["UART", "PWM0"], 13: ["UART", "PWM1"], 19: ["UART", "PWM1"] };
function rpiPin(n: number): BoardPin {
  const v = RPI_HEADER[n];
  if (v === "GND") return { label: `${n} GND`, gpio: null, kind: "gnd", fns: [{ type: "GND", name: "GND" }] };
  if (v === "3V3" || v === "5V") return { label: `${n} ${v}`, gpio: null, kind: "power", fns: [{ type: "POWER", name: String(v) }] };
  if (typeof v === "string") return { label: `${n} ${v}`, gpio: null, kind: "nc", fns: [{ type: "NC", name: `${v} (EEPROM HAT)` }] };
  const f = RPI_FN[v];
  return { label: `${n} GPIO${v}`, gpio: v, kind: "io", pwm: [12, 13, 18, 19].includes(v), fns: f ? [{ type: f[0], name: f[1] }] : [] };
}

export const BOARDS: BoardPinout[] = [
  {
    key: "upesy-esp32-wroom-devkit", name: "ESP32 Wroom DevKit (30 broches, USB-C)", manufacturer: "uPesy", mcu: "ESP32-WROOM-32 (Espressif ESP32-D0WD)", logic: "3,3 V",
    left: [
      { label: "EN", gpio: null, kind: "control", fns: [{ type: "RESET", name: "RESTART / EN" }] },
      inp(36, ["ADC", "ADC1_0"]), inp(39, ["ADC", "ADC1_3"]), inp(34, ["ADC", "ADC1_6"]), inp(35, ["ADC", "ADC1_7"]),
      io(32, ["TOUCH", "TOUCH_9"]), io(33, ["TOUCH", "TOUCH_8"]), io(25, ["DAC", "DAC_1"]), io(26, ["DAC", "DAC_2"]), io(27, ["TOUCH", "TOUCH_7"]),
      io(14, ["SPI", "HSPI_CLK"]), io(12, ["SPI", "HSPI_MISO"]), io(13, ["SPI", "HSPI_MOSI"]),
      { label: "VIN", gpio: null, kind: "power", fns: [{ type: "POWER", name: "VIN (entrée d'alimentation)" }] }, pw("5V"), gnd(),
    ],
    right: [
      io(23, ["SPI", "VSPI_MOSI"]), io(22, ["I2C", "I2C_SCL"]), { ...io(1, ["UART", "TX0"]), label: "TX0" }, { ...io(3, ["UART", "RX0"]), label: "RX0" }, io(21, ["I2C", "I2C_SDA"]),
      io(19, ["SPI", "VSPI_MISO"]), io(18, ["SPI", "VSPI_CLK"]), io(5, ["SPI", "VSPI_CS"]),
      { label: "NC", gpio: null, kind: "nc", fns: [{ type: "NC", name: "NE PAS CONNECTER" }] }, { label: "NC", gpio: null, kind: "nc", fns: [{ type: "NC", name: "NE PAS CONNECTER" }] },
      io(4, ["TOUCH", "TOUCH_0"]), io(0, ["TOUCH", "TOUCH_1"]), io(2, ["LED", "LED intégrée"]), io(15, ["SPI", "HSPI_CS"]), pw("3V3"), gnd(),
    ],
    buttons: ["EN (redémarrage)", "BOOT (mode programmation)"], usb: "USB-C",
    sources: [{ label: "Brochage uPesy ESP32 Wroom DevKit (visuel fourni par l'exploitant)", url: null }, { label: "Espressif — ESP32-WROOM-32 Datasheet", url: "https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32_datasheet_en.pdf" }],
    notes: ["GPIO 34, 35, 36 et 39 : entrées seulement, sans résistance de tirage interne.", "Niveaux logiques 3,3 V : une entrée ne tolère pas 5 V.", "GPIO 0, 2, 12 et 15 interviennent au démarrage (broches de configuration) : éviter d'y imposer un niveau au reset.", "GPIO 1 et 3 servent à la liaison série de programmation."],
  },
  {
    key: "arduino-uno-r3", name: "Arduino UNO R3", manufacturer: "Arduino", mcu: "Microchip ATmega328P", logic: "5 V",
    left: [
      { label: "IOREF", gpio: null, kind: "power", fns: [{ type: "POWER", name: "IOREF (tension logique)" }] },
      { label: "RESET", gpio: null, kind: "control", fns: [{ type: "RESET", name: "RESET (actif bas)" }] },
      pw("3V3"), pw("5V"), gnd(), gnd(), { label: "VIN", gpio: null, kind: "power", fns: [{ type: "POWER", name: "VIN (7-12 V conseillé)" }] },
      { label: "A0", gpio: 14, kind: "io", fns: [{ type: "ADC", name: "A0" }] }, { label: "A1", gpio: 15, kind: "io", fns: [{ type: "ADC", name: "A1" }] },
      { label: "A2", gpio: 16, kind: "io", fns: [{ type: "ADC", name: "A2" }] }, { label: "A3", gpio: 17, kind: "io", fns: [{ type: "ADC", name: "A3" }] },
      { label: "A4", gpio: 18, kind: "io", fns: [{ type: "ADC", name: "A4" }, { type: "I2C", name: "SDA" }] }, { label: "A5", gpio: 19, kind: "io", fns: [{ type: "ADC", name: "A5" }, { type: "I2C", name: "SCL" }] },
    ],
    right: [
      { label: "SCL", gpio: null, kind: "io", fns: [{ type: "I2C", name: "SCL (= A5)" }] }, { label: "SDA", gpio: null, kind: "io", fns: [{ type: "I2C", name: "SDA (= A4)" }] },
      { label: "AREF", gpio: null, kind: "power", fns: [{ type: "AREF", name: "Référence analogique" }] }, gnd(),
      { label: "D13", gpio: 13, kind: "io", fns: [{ type: "SPI", name: "SCK" }, { type: "LED", name: "LED « L »" }] },
      { label: "D12", gpio: 12, kind: "io", fns: [{ type: "SPI", name: "MISO" }] }, { label: "D11", gpio: 11, kind: "io", pwm: true, fns: [{ type: "SPI", name: "MOSI" }] },
      { label: "D10", gpio: 10, kind: "io", pwm: true, fns: [{ type: "SPI", name: "SS" }] }, { label: "D9", gpio: 9, kind: "io", pwm: true, fns: [] }, { label: "D8", gpio: 8, kind: "io", fns: [] },
      { label: "D7", gpio: 7, kind: "io", fns: [] }, { label: "D6", gpio: 6, kind: "io", pwm: true, fns: [] }, { label: "D5", gpio: 5, kind: "io", pwm: true, fns: [] },
      { label: "D4", gpio: 4, kind: "io", fns: [] }, { label: "D3", gpio: 3, kind: "io", pwm: true, fns: [] }, { label: "D2", gpio: 2, kind: "io", fns: [] },
      { label: "D1", gpio: 1, kind: "io", fns: [{ type: "UART", name: "TX" }] }, { label: "D0", gpio: 0, kind: "io", fns: [{ type: "UART", name: "RX" }] },
    ],
    buttons: ["RESET"], usb: "USB-B",
    sources: [{ label: "Bibliothèque KiCad MCU_Module : Arduino_UNO_R3 (noms des broches)", url: "https://gitlab.com/kicad/libraries/kicad-symbols" }, { label: "Arduino — UNO R3", url: "https://docs.arduino.cc/hardware/uno-rev3/" }],
    notes: ["Sorties PWM (~) : D3, D5, D6, D9, D10, D11.", "Convertisseur analogique 10 bits (0-1023) sur A0-A5.", "Courant par broche limité : consulter la fiche du ATmega328P avant de piloter une charge."],
  },
  {
    key: "raspberrypi-pico", name: "Raspberry Pi Pico", manufacturer: "Raspberry Pi", mcu: "RP2040", logic: "3,3 V",
    left: [0, 1, -1, 2, 3, 4, 5, -1, 6, 7, 8, 9, -1, 10, 11, 12, 13, -1, 14, 15].map((g) => g < 0 ? gnd() : io(g)).map((p) => (p.gpio != null ? { ...p, label: `GP${p.gpio}` } : p)),
    right: [
      pw("VBUS"), pw("VSYS"), gnd(), { label: "3V3_EN", gpio: null, kind: "control", fns: [{ type: "POWER", name: "Activation du régulateur 3,3 V" }] }, pw("3V3(OUT)"),
      { label: "ADC_VREF", gpio: null, kind: "power", fns: [{ type: "AREF", name: "Référence ADC" }] },
      { ...io(28, ["ADC", "ADC2"]), label: "GP28" }, { label: "AGND", gpio: null, kind: "gnd", fns: [{ type: "GND", name: "Masse analogique" }] },
      { ...io(27, ["ADC", "ADC1"]), label: "GP27" }, { ...io(26, ["ADC", "ADC0"]), label: "GP26" },
      { label: "RUN", gpio: null, kind: "control", fns: [{ type: "RESET", name: "RUN (reset actif bas)" }] },
      { ...io(22), label: "GP22" }, gnd(), { ...io(21), label: "GP21" }, { ...io(20), label: "GP20" }, { ...io(19), label: "GP19" }, { ...io(18), label: "GP18" }, gnd(), { ...io(17), label: "GP17" }, { ...io(16), label: "GP16" },
    ],
    buttons: ["BOOTSEL"], usb: "micro-USB",
    sources: [{ label: "Bibliothèque KiCad MCU_Module : RaspberryPi_Pico (broches 1 à 40)", url: "https://gitlab.com/kicad/libraries/kicad-symbols" }, { label: "Raspberry Pi — Pico Datasheet", url: "https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf" }],
    notes: ["Toutes les broches GPIO peuvent produire un signal PWM.", "ADC 12 bits sur GP26, GP27, GP28.", "Niveaux logiques 3,3 V."],
  },
  {
    key: "arduino-nano", name: "Arduino Nano (ATmega328P)", manufacturer: "Arduino", mcu: "Microchip ATmega328P", logic: "5 V",
    left: [
      { label: "D13", gpio: 13, kind: "io", fns: [{ type: "SPI", name: "SCK" }, { type: "LED", name: "LED « L »" }] }, pw("3V3"), { label: "REF", gpio: null, kind: "power", fns: [{ type: "AREF", name: "Référence analogique" }] },
      ...[0, 1, 2, 3, 4, 5].map((i): BoardPin => ({ label: `A${i}`, gpio: 14 + i, kind: "io", fns: [{ type: "ADC", name: `A${i}` }, ...(i === 4 ? [{ type: "I2C" as FnType, name: "SDA" }] : i === 5 ? [{ type: "I2C" as FnType, name: "SCL" }] : [])] })),
      { label: "A6", gpio: 20, kind: "input", fns: [{ type: "ADC", name: "A6 (analogique seule)" }] }, { label: "A7", gpio: 21, kind: "input", fns: [{ type: "ADC", name: "A7 (analogique seule)" }] },
      pw("5V"), { label: "RST", gpio: null, kind: "control", fns: [{ type: "RESET", name: "RESET" }] }, gnd(), { label: "VIN", gpio: null, kind: "power", fns: [{ type: "POWER", name: "VIN (7-12 V)" }] },
    ],
    right: [
      { label: "D12", gpio: 12, kind: "io", fns: [{ type: "SPI", name: "MISO" }] }, { label: "D11", gpio: 11, kind: "io", pwm: true, fns: [{ type: "SPI", name: "MOSI" }] }, { label: "D10", gpio: 10, kind: "io", pwm: true, fns: [{ type: "SPI", name: "SS" }] },
      { label: "D9", gpio: 9, kind: "io", pwm: true, fns: [] }, { label: "D8", gpio: 8, kind: "io", fns: [] }, { label: "D7", gpio: 7, kind: "io", fns: [] }, { label: "D6", gpio: 6, kind: "io", pwm: true, fns: [] },
      { label: "D5", gpio: 5, kind: "io", pwm: true, fns: [] }, { label: "D4", gpio: 4, kind: "io", fns: [] }, { label: "D3", gpio: 3, kind: "io", pwm: true, fns: [] }, { label: "D2", gpio: 2, kind: "io", fns: [] },
      gnd(), { label: "RST", gpio: null, kind: "control", fns: [{ type: "RESET", name: "RESET" }] }, { label: "RX0", gpio: 0, kind: "io", fns: [{ type: "UART", name: "RX (D0)" }] }, { label: "TX1", gpio: 1, kind: "io", fns: [{ type: "UART", name: "TX (D1)" }] },
    ],
    buttons: ["RESET"], usb: "mini-USB",
    sources: [{ label: "Arduino — Nano (documentation officielle)", url: "https://docs.arduino.cc/hardware/nano/" }, { label: "Cœur Arduino AVR, variante eightanaloginputs (pins_arduino.h)", url: null }],
    notes: ["A6 et A7 : entrées analogiques seules (pas de lecture numérique).", "Même microcontrôleur que l'UNO : programmes et bibliothèques identiques."],
  },
  {
    key: "arduino-mega-2560", name: "Arduino Mega 2560 Rev3", manufacturer: "Arduino", mcu: "Microchip ATmega2560", logic: "5 V",
    left: [
      { label: "IOREF", gpio: null, kind: "power", fns: [{ type: "POWER", name: "IOREF" }] }, { label: "RESET", gpio: null, kind: "control", fns: [{ type: "RESET", name: "RESET" }] },
      pw("3V3"), pw("5V"), gnd(), gnd(), { label: "VIN", gpio: null, kind: "power", fns: [{ type: "POWER", name: "VIN (7-12 V conseillé)" }] },
      ...Array.from({ length: 16 }, (_, i): BoardPin => ({ label: `A${i}`, gpio: 54 + i, kind: "io", fns: [{ type: "ADC", name: `A${i}` }] })),
    ],
    right: [
      { label: "AREF", gpio: null, kind: "power", fns: [{ type: "AREF", name: "Référence analogique" }] }, gnd(),
      ...Array.from({ length: 14 }, (_, k): BoardPin => { const i = 13 - k; return { label: `D${i}`, gpio: i, kind: "io", pwm: i >= 2, fns: i === 13 ? [{ type: "LED", name: "LED « L »" }] : i <= 1 ? [{ type: "UART", name: i ? "TX0" : "RX0" }] : [] }; }),
      ...[14, 15, 16, 17, 18, 19].map((i): BoardPin => ({ label: `D${i}`, gpio: i, kind: "io", fns: [{ type: "UART", name: ["TX3", "RX3", "TX2", "RX2", "TX1", "RX1"][i - 14] }] })),
      { label: "D20", gpio: 20, kind: "io", fns: [{ type: "I2C", name: "SDA" }] }, { label: "D21", gpio: 21, kind: "io", fns: [{ type: "I2C", name: "SCL" }] },
      ...Array.from({ length: 32 }, (_, k): BoardPin => { const i = 22 + k; return { label: `D${i}`, gpio: i, kind: "io", pwm: i >= 44 && i <= 46, fns: i >= 50 ? [{ type: "SPI", name: ["MISO", "MOSI", "SCK", "SS"][i - 50] }] : [] }; }),
    ],
    buttons: ["RESET"], usb: "USB-B",
    sources: [{ label: "Arduino — Mega 2560 Rev3 (documentation officielle)", url: "https://docs.arduino.cc/hardware/mega-2560/" }, { label: "Cœur Arduino AVR, variante mega (pins_arduino.h)", url: null }],
    notes: ["Sorties PWM : D2 à D13 et D44 à D46.", "4 liaisons série matérielles (Serial à Serial3).", "I2C sur D20 (SDA) et D21 (SCL)."],
  },
  {
    key: "nodemcu-esp8266", name: "NodeMCU v1.0 (ESP-12E, ESP8266)", manufacturer: "NodeMCU / Espressif", mcu: "Espressif ESP8266EX", logic: "3,3 V",
    left: [
      { label: "A0", gpio: 17, kind: "input", fns: [{ type: "ADC", name: "ADC0 (0–3,3 V sur cette carte)" }] }, { label: "RSV", gpio: null, kind: "nc", fns: [{ type: "NC", name: "Réservé" }] }, { label: "RSV", gpio: null, kind: "nc", fns: [{ type: "NC", name: "Réservé" }] },
      { label: "SD3", gpio: 10, kind: "nc", fns: [{ type: "NC", name: "Mémoire flash (ne pas utiliser)" }] }, { label: "SD2", gpio: 9, kind: "nc", fns: [{ type: "NC", name: "Mémoire flash (ne pas utiliser)" }] },
      { label: "SD1", gpio: null, kind: "nc", fns: [{ type: "NC", name: "Mémoire flash" }] }, { label: "CMD", gpio: null, kind: "nc", fns: [{ type: "NC", name: "Mémoire flash" }] }, { label: "SD0", gpio: null, kind: "nc", fns: [{ type: "NC", name: "Mémoire flash" }] }, { label: "CLK", gpio: null, kind: "nc", fns: [{ type: "NC", name: "Mémoire flash" }] },
      gnd(), pw("3V3"), { label: "EN", gpio: null, kind: "control", fns: [{ type: "RESET", name: "EN" }] }, { label: "RST", gpio: null, kind: "control", fns: [{ type: "RESET", name: "RST" }] }, gnd(),
      { label: "VIN", gpio: null, kind: "power", fns: [{ type: "POWER", name: "VIN (5 V)" }] },
    ],
    right: [
      { label: "D0", gpio: 16, kind: "io", fns: [{ type: "RESET", name: "GPIO16 (réveil)" }] }, { label: "D1", gpio: 5, kind: "io", pwm: true, fns: [{ type: "I2C", name: "SCL" }] }, { label: "D2", gpio: 4, kind: "io", pwm: true, fns: [{ type: "I2C", name: "SDA" }] },
      { label: "D3", gpio: 0, kind: "io", pwm: true, fns: [{ type: "RESET", name: "GPIO0 (FLASH)" }] }, { label: "D4", gpio: 2, kind: "io", pwm: true, fns: [{ type: "LED", name: "LED, TXD1" }] }, pw("3V3"), gnd(),
      { label: "D5", gpio: 14, kind: "io", pwm: true, fns: [{ type: "SPI", name: "SCK" }] }, { label: "D6", gpio: 12, kind: "io", pwm: true, fns: [{ type: "SPI", name: "MISO" }] }, { label: "D7", gpio: 13, kind: "io", pwm: true, fns: [{ type: "SPI", name: "MOSI" }] },
      { label: "D8", gpio: 15, kind: "io", pwm: true, fns: [{ type: "SPI", name: "CS" }] }, { label: "RX", gpio: 3, kind: "io", fns: [{ type: "UART", name: "RXD0" }] }, { label: "TX", gpio: 1, kind: "io", fns: [{ type: "UART", name: "TXD0" }] }, gnd(), pw("3V3"),
    ],
    buttons: ["RST", "FLASH"], usb: "micro-USB",
    sources: [{ label: "Espressif — ESP8266EX Datasheet", url: "https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf" }, { label: "NodeMCU — documentation du kit de développement", url: "https://github.com/nodemcu/nodemcu-devkit-v1.0" }],
    notes: ["Une seule entrée analogique (A0).", "GPIO0, GPIO2 et GPIO15 fixent le mode de démarrage : ne pas les forcer au démarrage.", "Logique 3,3 V : ne pas appliquer 5 V sur les broches."],
  },
  {
    key: "seeed-xiao-esp32c3", name: "Seeed Studio XIAO ESP32C3", manufacturer: "Seeed Studio", mcu: "Espressif ESP32-C3 (RISC-V)", logic: "3,3 V",
    left: [
      { label: "D0", gpio: 2, kind: "io", pwm: true, fns: [{ type: "ADC", name: "A0" }] }, { label: "D1", gpio: 3, kind: "io", pwm: true, fns: [{ type: "ADC", name: "A1" }] },
      { label: "D2", gpio: 4, kind: "io", pwm: true, fns: [{ type: "ADC", name: "A2" }] }, { label: "D3", gpio: 5, kind: "io", pwm: true, fns: [{ type: "ADC", name: "A3" }] },
      { label: "D4", gpio: 6, kind: "io", pwm: true, fns: [{ type: "I2C", name: "SDA" }] }, { label: "D5", gpio: 7, kind: "io", pwm: true, fns: [{ type: "I2C", name: "SCL" }] }, { label: "D6", gpio: 21, kind: "io", pwm: true, fns: [{ type: "UART", name: "TX" }] },
    ],
    right: [pw("5V"), gnd(), pw("3V3"), { label: "D10", gpio: 10, kind: "io", pwm: true, fns: [{ type: "SPI", name: "MOSI" }] }, { label: "D9", gpio: 9, kind: "io", pwm: true, fns: [{ type: "SPI", name: "MISO" }] },
      { label: "D8", gpio: 8, kind: "io", pwm: true, fns: [{ type: "SPI", name: "SCK" }] }, { label: "D7", gpio: 20, kind: "io", pwm: true, fns: [{ type: "UART", name: "RX" }] }],
    buttons: ["RESET", "BOOT"], usb: "USB-C",
    sources: [{ label: "Seeed Studio Wiki — XIAO ESP32C3 (brochage)", url: "https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/" }],
    notes: ["GPIO2, GPIO8 et GPIO9 sont des broches de démarrage : à ne pas forcer au démarrage.", "Logique 3,3 V."],
  },
  {
    key: "stm32-bluepill", name: "STM32 « Blue Pill » (STM32F103C8T6)", manufacturer: "STMicroelectronics (carte générique)", mcu: "STMicroelectronics STM32F103C8T6 (Cortex-M3)", logic: "3,3 V",
    left: ["B12", "B13", "B14", "B15", "A8", "A9", "A10", "A11", "A12", "A15", "B3", "B4", "B5", "B6", "B7", "B8", "B9"].map((l, i): BoardPin => ({ label: `P${l}`, gpio: 100 + i, kind: "io", pwm: ["A8", "A9", "A10", "B6", "B7", "B8", "B9"].includes(l),
      fns: ({ B13: [{ type: "SPI", name: "SCK2" }], B14: [{ type: "SPI", name: "MISO2" }], B15: [{ type: "SPI", name: "MOSI2" }], A9: [{ type: "UART", name: "TX1" }], A10: [{ type: "UART", name: "RX1" }], A11: [{ type: "UART", name: "USB D−" }], A12: [{ type: "UART", name: "USB D+" }], B6: [{ type: "I2C", name: "SCL1" }], B7: [{ type: "I2C", name: "SDA1" }] } as Record<string, { type: FnType; name: string }[]>)[l] ?? [] }))
      .concat([pw("5V"), gnd(), pw("3V3")]),
    right: [pw("VB"), { label: "PC13", gpio: 140, kind: "io", fns: [{ type: "LED", name: "LED intégrée (active à l'état bas)" }] }, { label: "PC14", gpio: 141, kind: "io", fns: [] }, { label: "PC15", gpio: 142, kind: "io", fns: [] },
      ...["A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "B0", "B1"].map((l, i): BoardPin => ({ label: `P${l}`, gpio: 120 + i, kind: "io", pwm: true, fns: [{ type: "ADC" as FnType, name: `ADC${i}` }, ...((({ A2: [{ type: "UART", name: "TX2" }], A3: [{ type: "UART", name: "RX2" }], A5: [{ type: "SPI", name: "SCK1" }], A6: [{ type: "SPI", name: "MISO1" }], A7: [{ type: "SPI", name: "MOSI1" }] } as Record<string, { type: FnType; name: string }[]>)[l]) ?? [])] })),
      { label: "PB10", gpio: 130, kind: "io", fns: [{ type: "I2C", name: "SCL2" }] }, { label: "PB11", gpio: 131, kind: "io", fns: [{ type: "I2C", name: "SDA2" }] },
      { label: "R", gpio: null, kind: "control", fns: [{ type: "RESET", name: "NRST" }] }, pw("3V3"), gnd(), gnd()],
    buttons: ["RESET", "BOOT0 (cavalier)"], usb: "micro-USB",
    sources: [{ label: "STMicroelectronics — STM32F103x8 Datasheet", url: "https://www.st.com/resource/en/datasheet/stm32f103c8.pdf" }],
    notes: ["Carte générique (plusieurs fabricants) : vérifier la sérigraphie de la carte utilisée.", "Numérotation interne de l'atelier (gpio ≥ 100) : les broches sont désignées par leur nom de port (PA0…).", "Logique 3,3 V ; certaines broches tolèrent 5 V (voir la fiche)."],
  },
  {
    key: "raspberrypi-gpio40", name: "Raspberry Pi — connecteur GPIO 40 broches", manufacturer: "Raspberry Pi", mcu: "Broadcom (selon le modèle : BCM2711, BCM2712…)", logic: "3,3 V",
    left: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31, 33, 35, 37, 39].map((n) => rpiPin(n)),
    right: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40].map((n) => rpiPin(n)),
    buttons: [], usb: "—",
    sources: [{ label: "Raspberry Pi — documentation officielle du connecteur GPIO", url: "https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#gpio" }],
    notes: ["Numéros GPIO = numérotation BCM. Broches impaires à gauche, paires à droite (broche 1 = 3V3).", "Logique 3,3 V, aucune entrée analogique : utiliser un convertisseur (ex. ADS1115, MCP3008).", "Ordinateur sous Linux : programmes en Python ou C, pas de croquis Arduino."],
  },
];

export const FN_COLORS: Record<FnType, string> = {
  ADC: "#f97316", DAC: "#8b5cf6", TOUCH: "#ec4899", SPI: "#84cc16", I2C: "#0ea5e9", UART: "#10b981", LED: "#2563eb", RESET: "#475569", POWER: "#dc2626", GND: "#111827", NC: "#6b7280", AREF: "#a16207",
};
