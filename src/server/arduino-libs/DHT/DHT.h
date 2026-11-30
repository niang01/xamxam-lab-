// DHT — implémentation originale XAM-XAM LAB (licence MIT) pour capteurs DHT22 / AM2302 et DHT11, interface
// compatible avec l'usage courant (DHT dht(broche, DHT22); dht.begin(); dht.readTemperature(); dht.readHumidity()).
// Protocole de la fiche : signal de départ bas, réponse 80 µs bas / 80 µs haut, 40 bits (bit = durée du niveau haut).
#pragma once
#include <Arduino.h>
#define DHT11 11
#define DHT22 22
#define AM2302 22
class DHT {
public:
  DHT(uint8_t pin, uint8_t type);
  void begin();
  float readTemperature(bool fahrenheit = false);
  float readHumidity();
  bool read();
private:
  uint8_t pin, type; uint8_t data[5]; unsigned long last; bool lastOk;
  uint32_t expectLevel(bool level, uint32_t timeoutUs);
};
