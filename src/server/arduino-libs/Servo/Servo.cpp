// Servo — implémentation originale XAM-XAM LAB (licence MIT). Minuterie 1 en mode normal, prédiviseur 8 (0,5 µs).
#include "Servo.h"
#include <avr/interrupt.h>
static volatile uint8_t sPins[XX_MAX_SERVOS];
static volatile uint16_t sTicks[XX_MAX_SERVOS];
static volatile bool sActive[XX_MAX_SERVOS];
static uint8_t sCount = 0;
static volatile int8_t sCurrent = -1;
static bool sTimerOn = false;
static const uint16_t FRAME_TICKS = 40000;   // 20 ms à 0,5 µs par pas
static inline uint16_t usToTicks(int us) { return (uint16_t)(us * 2); }

ISR(TIMER1_COMPA_vect) {
  static uint16_t used = 0;
  if (sCurrent >= 0 && sCurrent < sCount && sActive[sCurrent]) digitalWrite(sPins[sCurrent], LOW);
  sCurrent++;
  if (sCurrent < sCount) {
    uint16_t t = sActive[sCurrent] ? sTicks[sCurrent] : 200;
    if (sActive[sCurrent]) digitalWrite(sPins[sCurrent], HIGH);
    OCR1A = TCNT1 + t; used += t;
  } else {
    uint16_t rest = used + 200 < FRAME_TICKS ? FRAME_TICKS - used : 200;
    OCR1A = TCNT1 + rest; used = 0; sCurrent = -1;
  }
}
static void startTimer() {
  if (sTimerOn) return;
  TCCR1A = 0; TCCR1B = _BV(CS11); TCNT1 = 0; OCR1A = 2000;
  TIFR1 = _BV(OCF1A); TIMSK1 |= _BV(OCIE1A); sTimerOn = true;
}
Servo::Servo() : index(-1), minUs(MIN_PULSE_WIDTH), maxUs(MAX_PULSE_WIDTH) {}
uint8_t Servo::attach(int pin) { return attach(pin, MIN_PULSE_WIDTH, MAX_PULSE_WIDTH); }
uint8_t Servo::attach(int pin, int min, int max) {
  if (index < 0) { if (sCount >= XX_MAX_SERVOS) return 255; index = sCount++; }
  minUs = min; maxUs = max;
  pinMode(pin, OUTPUT); digitalWrite(pin, LOW);
  uint8_t old = SREG; cli();
  sPins[index] = pin; sTicks[index] = usToTicks(DEFAULT_PULSE_WIDTH); sActive[index] = true;
  SREG = old;
  startTimer();
  return index;
}
void Servo::detach() { if (index >= 0) { sActive[index] = false; digitalWrite(sPins[index], LOW); } }
void Servo::write(int value) {
  if (value < MIN_PULSE_WIDTH) { if (value < 0) value = 0; if (value > 180) value = 180; value = map(value, 0, 180, minUs, maxUs); }
  writeMicroseconds(value);
}
void Servo::writeMicroseconds(int us) {
  if (index < 0) return;
  if (us < minUs) us = minUs; if (us > maxUs) us = maxUs;
  uint8_t old = SREG; cli(); sTicks[index] = usToTicks(us); SREG = old;
}
int Servo::readMicroseconds() { return index < 0 ? 0 : sTicks[index] / 2; }
int Servo::read() { return map(readMicroseconds() + 1, minUs, maxUs, 0, 180); }
bool Servo::attached() { return index >= 0 && sActive[index]; }
