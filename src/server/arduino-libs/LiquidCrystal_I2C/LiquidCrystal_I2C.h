// LiquidCrystal_I2C — implémentation originale XAM-XAM LAB (licence MIT) pour afficheurs HD44780 pilotés par un
// extenseur PCF8574 (P0 = RS, P1 = RW, P2 = E, P3 = rétroéclairage, P4–P7 = D4–D7), interface compatible avec
// l'usage courant (init, begin, backlight, clear, setCursor, print).
#pragma once
#include <Arduino.h>
#include <Wire.h>
class LiquidCrystal_I2C : public Print {
public:
  LiquidCrystal_I2C(uint8_t addr, uint8_t cols, uint8_t rows);
  void init();
  void begin(uint8_t cols = 0, uint8_t rows = 0);
  void clear();
  void home();
  void setCursor(uint8_t col, uint8_t row);
  void backlight();
  void noBacklight();
  virtual size_t write(uint8_t c);
  using Print::write;
private:
  uint8_t addr, cols, rows, bl;
  void expander(uint8_t v);
  void pulse(uint8_t v);
  void nibble(uint8_t v, uint8_t rs);
  void send(uint8_t v, uint8_t rs);
  void command(uint8_t v) { send(v, 0); }
};
