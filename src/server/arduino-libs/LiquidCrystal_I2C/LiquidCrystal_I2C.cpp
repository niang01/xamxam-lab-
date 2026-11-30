// LiquidCrystal_I2C — implémentation originale XAM-XAM LAB (licence MIT). Séquence d'initialisation 4 bits de la
// fiche HD44780 : trois fois 0x3, puis 0x2, puis réglages (2 lignes, affichage allumé, incrément, effacement).
#include "LiquidCrystal_I2C.h"
#define XX_RS 0x01
#define XX_EN 0x04
#define XX_BL 0x08
LiquidCrystal_I2C::LiquidCrystal_I2C(uint8_t a, uint8_t c, uint8_t r) : addr(a), cols(c), rows(r), bl(XX_BL) {}
void LiquidCrystal_I2C::expander(uint8_t v) { Wire.beginTransmission(addr); Wire.write(v | bl); Wire.endTransmission(); }
void LiquidCrystal_I2C::pulse(uint8_t v) { expander(v | XX_EN); delayMicroseconds(1); expander(v & ~XX_EN); delayMicroseconds(50); }
void LiquidCrystal_I2C::nibble(uint8_t v, uint8_t rs) { uint8_t b = (v << 4) | (rs ? XX_RS : 0); expander(b); pulse(b); }
void LiquidCrystal_I2C::send(uint8_t v, uint8_t rs) { nibble(v >> 4, rs); nibble(v & 0x0F, rs); }
void LiquidCrystal_I2C::init() {
  Wire.begin();
  delay(50);
  expander(0);
  nibble(0x03, 0); delayMicroseconds(4500);
  nibble(0x03, 0); delayMicroseconds(4500);
  nibble(0x03, 0); delayMicroseconds(150);
  nibble(0x02, 0);
  command(rows > 1 ? 0x28 : 0x20);   // 4 bits, nombre de lignes
  command(0x0C);                      // affichage allumé, sans curseur
  command(0x06);                      // incrément
  clear();
}
void LiquidCrystal_I2C::begin(uint8_t c, uint8_t r) { if (c) cols = c; if (r) rows = r; init(); }
void LiquidCrystal_I2C::clear() { command(0x01); delayMicroseconds(2000); }
void LiquidCrystal_I2C::home() { command(0x02); delayMicroseconds(2000); }
void LiquidCrystal_I2C::setCursor(uint8_t col, uint8_t row) {
  static const uint8_t offs[4] = { 0x00, 0x40, 0x14, 0x54 };
  if (row >= rows) row = rows - 1;
  uint8_t base = offs[row];
  if (rows == 4 && cols == 16) { static const uint8_t o16[4] = { 0x00, 0x40, 0x10, 0x50 }; base = o16[row]; }
  command(0x80 | (base + col));
}
void LiquidCrystal_I2C::backlight() { bl = XX_BL; expander(0); }
void LiquidCrystal_I2C::noBacklight() { bl = 0; expander(0); }
size_t LiquidCrystal_I2C::write(uint8_t c) { send(c, 1); return 1; }
