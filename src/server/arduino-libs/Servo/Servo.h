// Servo — implémentation originale XAM-XAM LAB (licence MIT) pour cartes AVR, interface compatible avec la
// bibliothèque Servo d'Arduino (attach, write, writeMicroseconds, read, attached, detach). Minuterie 1, impulsions
// successives sur chaque sortie puis complément jusqu'à une trame de 20 ms.
#pragma once
#include <Arduino.h>
#define MIN_PULSE_WIDTH 544
#define MAX_PULSE_WIDTH 2400
#define DEFAULT_PULSE_WIDTH 1500
#define XX_MAX_SERVOS 8
class Servo {
public:
  Servo();
  uint8_t attach(int pin);
  uint8_t attach(int pin, int min, int max);
  void detach();
  void write(int value);
  void writeMicroseconds(int us);
  int read();
  int readMicroseconds();
  bool attached();
private:
  int8_t index; int minUs, maxUs;
};
