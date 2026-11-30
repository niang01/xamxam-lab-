// DHT — implémentation originale XAM-XAM LAB (licence MIT).
#include "DHT.h"
DHT::DHT(uint8_t p, uint8_t t) : pin(p), type(t), last(0), lastOk(false) {}
void DHT::begin() { pinMode(pin, INPUT_PULLUP); last = millis() - 2000; }
// Durée (µs) pendant laquelle la ligne reste au niveau donné ; 0 si dépassement du délai.
uint32_t DHT::expectLevel(bool level, uint32_t timeoutUs) {
  uint32_t start = micros();
  while (digitalRead(pin) == level) { if (micros() - start > timeoutUs) return 0; }
  return micros() - start;
}
bool DHT::read() {
  if (millis() - last < 2000 && last != 0) return lastOk;   // fiche : une mesure toutes les 2 s au plus
  last = millis();
  for (uint8_t i = 0; i < 5; i++) data[i] = 0;
  pinMode(pin, OUTPUT); digitalWrite(pin, LOW);
  if (type == DHT11) delay(20); else delayMicroseconds(1100);
  pinMode(pin, INPUT_PULLUP);
  delayMicroseconds(10);
  if (!expectLevel(HIGH, 200)) { lastOk = false; return false; }   // attente du niveau bas de réponse
  if (!expectLevel(LOW, 200)) { lastOk = false; return false; }
  if (!expectLevel(HIGH, 200)) { lastOk = false; return false; }
  for (uint8_t i = 0; i < 40; i++) {
    if (!expectLevel(LOW, 200)) { lastOk = false; return false; }
    uint32_t high = expectLevel(HIGH, 200);
    if (!high) { lastOk = false; return false; }
    data[i / 8] <<= 1;
    if (high > 48) data[i / 8] |= 1;
  }
  lastOk = ((data[0] + data[1] + data[2] + data[3]) & 0xFF) == data[4];
  return lastOk;
}
float DHT::readHumidity() {
  if (!read()) return NAN;
  if (type == DHT11) return data[0] + data[1] * 0.1f;
  return ((data[0] << 8) | data[1]) * 0.1f;
}
float DHT::readTemperature(bool fahrenheit) {
  if (!read()) return NAN;
  float t;
  if (type == DHT11) t = data[2] + data[3] * 0.1f;
  else { t = (((data[2] & 0x7F) << 8) | data[3]) * 0.1f; if (data[2] & 0x80) t = -t; }
  return fahrenheit ? t * 1.8f + 32 : t;
}
