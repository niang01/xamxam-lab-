/**
 * Cartes compilées et simulées dans le navigateur (émulateur libre avr8js) : microcontrôleur, variante du cœur
 * Arduino, mémoire, ports, correspondance broche Arduino → port/bit (tables reprises des fichiers pins_arduino.h du
 * cœur Arduino AVR installé sur le serveur). Les autres cartes du catalogue sont représentées, câblées et vérifiées,
 * sans simulation (aucun émulateur libre intégré pour ESP32, ESP8266, RP2040, STM32, Raspberry Pi).
 */
export type Port = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "J" | "K" | "L";
export interface SimBoard { key: string; name: string; mcu: "atmega328p" | "atmega2560"; variant: "standard" | "eightanaloginputs" | "mega"; define: string; flashBytes: number; ports: Port[]; pinMap: Record<number, [Port, number]>; analogBase: number; analogCount: number; ledPin: number }

const UNO_PIN_MAP: Record<number, [Port, number]> = Object.fromEntries([
  ...Array.from({ length: 8 }, (_, i) => [i, ["D", i]]), ...Array.from({ length: 6 }, (_, i) => [8 + i, ["B", i]]), ...Array.from({ length: 6 }, (_, i) => [14 + i, ["C", i]]),
]) as Record<number, [Port, number]>;
export const MEGA_PIN_MAP: Record<number, [Port, number]> = {0: ["E", 0], 1: ["E", 1], 2: ["E", 4], 3: ["E", 5], 4: ["G", 5], 5: ["E", 3], 6: ["H", 3], 7: ["H", 4], 8: ["H", 5], 9: ["H", 6], 10: ["B", 4], 11: ["B", 5], 12: ["B", 6], 13: ["B", 7], 14: ["J", 1], 15: ["J", 0], 16: ["H", 1], 17: ["H", 0], 18: ["D", 3], 19: ["D", 2], 20: ["D", 1], 21: ["D", 0], 22: ["A", 0], 23: ["A", 1], 24: ["A", 2], 25: ["A", 3], 26: ["A", 4], 27: ["A", 5], 28: ["A", 6], 29: ["A", 7], 30: ["C", 7], 31: ["C", 6], 32: ["C", 5], 33: ["C", 4], 34: ["C", 3], 35: ["C", 2], 36: ["C", 1], 37: ["C", 0], 38: ["D", 7], 39: ["G", 2], 40: ["G", 1], 41: ["G", 0], 42: ["L", 7], 43: ["L", 6], 44: ["L", 5], 45: ["L", 4], 46: ["L", 3], 47: ["L", 2], 48: ["L", 1], 49: ["L", 0], 50: ["B", 3], 51: ["B", 2], 52: ["B", 1], 53: ["B", 0], 54: ["F", 0], 55: ["F", 1], 56: ["F", 2], 57: ["F", 3], 58: ["F", 4], 59: ["F", 5], 60: ["F", 6], 61: ["F", 7], 62: ["K", 0], 63: ["K", 1], 64: ["K", 2], 65: ["K", 3], 66: ["K", 4], 67: ["K", 5], 68: ["K", 6], 69: ["K", 7]};

export const SIM_BOARDS: SimBoard[] = [
  { key: "arduino-uno-r3", name: "Arduino UNO R3", mcu: "atmega328p", variant: "standard", define: "ARDUINO_AVR_UNO", flashBytes: 32256, ports: ["B", "C", "D"], pinMap: UNO_PIN_MAP, analogBase: 14, analogCount: 6, ledPin: 13 },
  // A6 et A7 du Nano sont des entrées analogiques seules (pas de port numérique) : lues par le convertisseur, pas par digitalRead.
  { key: "arduino-nano", name: "Arduino Nano (ATmega328P)", mcu: "atmega328p", variant: "eightanaloginputs", define: "ARDUINO_AVR_NANO", flashBytes: 30720, ports: ["B", "C", "D"], pinMap: UNO_PIN_MAP, analogBase: 14, analogCount: 8, ledPin: 13 },
  { key: "arduino-mega-2560", name: "Arduino Mega 2560", mcu: "atmega2560", variant: "mega", define: "ARDUINO_AVR_MEGA2560", flashBytes: 253952, ports: ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L"], pinMap: MEGA_PIN_MAP, analogBase: 54, analogCount: 16, ledPin: 13 },
];
export const simBoard = (key: string) => SIM_BOARDS.find((b) => b.key === key) ?? null;
export const SIM_BOARD_KEYS = SIM_BOARDS.map((b) => b.key) as [string, ...string[]];
