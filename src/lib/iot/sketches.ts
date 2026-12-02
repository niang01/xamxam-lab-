/**
 * Programmes d'exemple pour la carte Arduino Uno, compilés et simulés dans le laboratoire IoT (aucune bibliothèque
 * externe). Les seuils sont des paramètres d'exemple à adapter à l'installation réelle.
 */
/** Montage fourni avec un exemple : composants et liaisons « composant.broche » ↔ « carte:repère sérigraphié ». */
export interface SketchBench { board?: string; parts: { id: string; kind: string; label: string; x: number; y: number; params?: Record<string, string | number> }[]; links: [string, string, string?][] }
export interface Sketch { key: string; title: string; description: string; inputs: { pin: number; kind: "analog" | "digital"; label: string; idle?: boolean }[]; outputs: { pin: number; label: string }[]; source: string; bench?: SketchBench }

export const SKETCHES: Sketch[] = [
  { key: "clignotant", title: "LED clignotante (Blink)", description: "La LED de la broche 13 s'allume et s'éteint toutes les 500 ms.", inputs: [], outputs: [{ pin: 13, label: "LED D13" }],
    source: `// LED clignotante : broche 13, période 1 s
const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Demarrage");
}

void loop() {
  digitalWrite(LED, HIGH);
  delay(500);
  digitalWrite(LED, LOW);
  delay(500);
}
` },
  { key: "seuil", title: "Commande par seuil avec hystérésis (capteur analogique → relais)", description: "Le relais (D7) s'enclenche quand la tension sur A0 dépasse le seuil haut et retombe sous le seuil bas ; la mesure est envoyée sur la liaison série.", inputs: [{ pin: 14, kind: "analog", label: "Capteur sur A0" }], outputs: [{ pin: 7, label: "Relais D7" }],
    source: `// Commande par seuil avec hysteresis : capteur analogique sur A0, relais sur D7
const int CAPTEUR = A0;
const int RELAIS = 7;
const int SEUIL_HAUT = 700;   // a regler apres etalonnage (0-1023)
const int SEUIL_BAS = 500;
bool actif = false;

void setup() {
  pinMode(RELAIS, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int mesure = analogRead(CAPTEUR);
  if (!actif && mesure > SEUIL_HAUT) actif = true;
  if (actif && mesure < SEUIL_BAS) actif = false;
  digitalWrite(RELAIS, actif ? HIGH : LOW);
  Serial.print("mesure=");
  Serial.print(mesure);
  Serial.print(" relais=");
  Serial.println(actif ? 1 : 0);
  delay(200);
}
` },
  { key: "alarme", title: "Alarme : contact d'ouverture et sirène", description: "Un contact (D2, entrée avec résistance de tirage) déclenche la sirène (D8) après une temporisation ; un bouton (D3) l'acquitte.", inputs: [{ pin: 2, kind: "digital", label: "Contact de porte D2 (ouvert = haut)", idle: false }, { pin: 3, kind: "digital", label: "Bouton d'acquittement D3 (appui = bas)", idle: true }], outputs: [{ pin: 8, label: "Sirène D8" }],
    source: `// Alarme : contact D2 (INPUT_PULLUP, ouvert = HIGH), acquittement D3, sirene D8
const int CONTACT = 2, ACQUIT = 3, SIRENE = 8;
const unsigned long TEMPO_MS = 1000;
unsigned long ouvertDepuis = 0;
bool alarme = false;

void setup() {
  pinMode(CONTACT, INPUT_PULLUP);
  pinMode(ACQUIT, INPUT_PULLUP);
  pinMode(SIRENE, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  bool ouvert = digitalRead(CONTACT) == HIGH;
  if (ouvert && ouvertDepuis == 0) ouvertDepuis = millis();
  if (!ouvert) ouvertDepuis = 0;
  if (ouvert && millis() - ouvertDepuis >= TEMPO_MS && !alarme) { alarme = true; Serial.println("ALARME"); }
  if (digitalRead(ACQUIT) == LOW && alarme) { alarme = false; Serial.println("acquittee"); }
  digitalWrite(SIRENE, alarme ? HIGH : LOW);
  delay(20);
}
` },
  { key: "niveau", title: "Niveau de réservoir et pompe (deux capteurs analogiques)", description: "La pompe (D6) démarre si le niveau (A0) est bas et s'arrête au niveau haut ; elle est interdite si la pression (A1) est trop basse (marche à sec).", inputs: [{ pin: 14, kind: "analog", label: "Niveau A0" }, { pin: 15, kind: "analog", label: "Pression A1" }], outputs: [{ pin: 6, label: "Pompe D6" }],
    source: `// Reservoir : niveau sur A0, pression d'aspiration sur A1, pompe sur D6
const int NIVEAU = A0, PRESSION = A1, POMPE = 6;
const int NIVEAU_BAS = 300, NIVEAU_HAUT = 800, PRESSION_MIN = 150;
bool marche = false;

void setup() { pinMode(POMPE, OUTPUT); Serial.begin(9600); }

void loop() {
  int n = analogRead(NIVEAU), p = analogRead(PRESSION);
  if (n < NIVEAU_BAS) marche = true;
  if (n > NIVEAU_HAUT) marche = false;
  bool securite = p >= PRESSION_MIN;
  digitalWrite(POMPE, (marche && securite) ? HIGH : LOW);
  Serial.print("niveau="); Serial.print(n); Serial.print(" pression="); Serial.print(p);
  Serial.print(" pompe="); Serial.println((marche && securite) ? 1 : 0);
  delay(250);
}
` },
  { key: "servo_balayage", title: "Servomoteur : balayage 0° → 180° (bibliothèque Servo)", description: "Le servo sur D9 balaie de 0° à 180° puis revient ; l'angle est envoyé sur la liaison série.", inputs: [], outputs: [{ pin: 9, label: "Servo D9" }],
    bench: { parts: [{ id: "SV1", kind: "servo", label: "SV1", x: 420, y: 60 }], links: [["SV1.GND", "board:GND"], ["SV1.VCC", "board:5V"], ["SV1.SIG", "board:D9"]] },
    source: `#include <Servo.h>
Servo bras;
void setup() {
  Serial.begin(9600);
  bras.attach(9);
}
void loop() {
  for (int a = 0; a <= 180; a += 10) { bras.write(a); Serial.print("angle="); Serial.println(a); delay(150); }
  for (int a = 180; a >= 0; a -= 10) { bras.write(a); delay(150); }
}
` },
  { key: "telemetre", title: "Télémètre à ultrasons HC-SR04 + alerte de proximité", description: "Mesure la distance (µs / 58 = cm, fiche du module) et allume la LED D13 sous 20 cm (seuil d'exemple).", inputs: [], outputs: [{ pin: 13, label: "LED D13" }],
    bench: { parts: [{ id: "US1", kind: "hcsr04", label: "US1", x: 420, y: 60 }, { id: "R1", kind: "resistor", label: "R1", x: 560, y: 360, params: { ohms: 220 } }, { id: "D1", kind: "led", label: "D1", x: 700, y: 360, params: { color: "rouge" } }],
      links: [["US1.VCC", "board:5V"], ["US1.GND", "board:GND"], ["US1.TRIG", "board:D7"], ["US1.ECHO", "board:D8"], ["R1.1", "board:D13"], ["R1.2", "D1.A"], ["D1.K", "board:GND"]] },
    source: `// Télémètre HC-SR04 : TRIG sur D7, ECHO sur D8
const int TRIG = 7, ECHO = 8, LED = 13;
const float SEUIL_CM = 20.0;   // seuil d'exemple
void setup() { Serial.begin(9600); pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT); pinMode(LED, OUTPUT); }
void loop() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);
  if (us == 0) { Serial.println("hors de portee"); digitalWrite(LED, LOW); }
  else { float cm = us / 58.0; Serial.print("distance="); Serial.print(cm, 1); Serial.println(" cm"); digitalWrite(LED, cm < SEUIL_CM ? HIGH : LOW); }
  delay(200);
}
` },
  { key: "station_meteo", title: "Station météo : DHT22 et afficheur LCD 16×2 I2C", description: "Lit température et humidité (DHT22 sur D4) toutes les 2 s et les affiche sur le LCD I2C (adresse 0x27).", inputs: [], outputs: [],
    bench: { parts: [{ id: "TH1", kind: "dht22", label: "TH1", x: 420, y: 60 }, { id: "LCD1", kind: "lcd", label: "LCD1", x: 600, y: 60, params: { addr: 39 } }],
      links: [["TH1.VCC", "board:5V"], ["TH1.GND", "board:GND"], ["TH1.DATA", "board:D4"], ["LCD1.VCC", "board:5V"], ["LCD1.GND", "board:GND"], ["LCD1.SDA", "board:A4"], ["LCD1.SCL", "board:A5"]] },
    source: `#include <DHT.h>
#include <LiquidCrystal_I2C.h>
DHT dht(4, DHT22);
LiquidCrystal_I2C lcd(0x27, 16, 2);
void setup() { Serial.begin(9600); dht.begin(); lcd.init(); lcd.backlight(); }
void loop() {
  float t = dht.readTemperature(), h = dht.readHumidity();
  lcd.setCursor(0, 0);
  if (isnan(t) || isnan(h)) { lcd.print("Capteur absent  "); Serial.println("lecture impossible"); }
  else {
    lcd.print("T="); lcd.print(t, 1); lcd.print(" C       ");
    lcd.setCursor(0, 1); lcd.print("HR="); lcd.print(h, 1); lcd.print(" %      ");
    Serial.print("t="); Serial.print(t, 1); Serial.print(" h="); Serial.println(h, 1);
  }
  delay(2000);
}
` },
  { key: "oled_temperature", title: "Thermomètre : LM35 et écran OLED 128×64 I2C (SSD1306)", description: "Lit le LM35 sur A0 (10 mV/°C, référence 5 V) toutes les 500 ms et affiche la température en grands caractères sur l'écran OLED (adresse 0x3C), avec une barre proportionnelle de 0 à 50 °C.", inputs: [], outputs: [],
    bench: { parts: [{ id: "U1", kind: "lm35", label: "U1", x: 420, y: 60 }, { id: "OLED1", kind: "oled", label: "OLED1", x: 600, y: 60, params: { addr: 60 } }],
      links: [["U1.VS", "board:5V"], ["U1.GND", "board:GND"], ["U1.OUT", "board:A0"], ["OLED1.VCC", "board:5V"], ["OLED1.GND", "board:GND"], ["OLED1.SDA", "board:A4"], ["OLED1.SCL", "board:A5"]] },
    source: `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 ecran(128, 64, &Wire, -1);
void setup() {
  Serial.begin(9600);
  if (!ecran.begin(SSD1306_SWITCHCAPVCC, 0x3C)) { Serial.println("ecran absent"); for (;;); }
  ecran.setTextColor(SSD1306_WHITE);
}
void loop() {
  float t = analogRead(A0) * 5.0 / 1023.0 * 100.0;   // LM35 : 10 mV/°C, référence 5 V
  ecran.clearDisplay();
  ecran.setTextSize(1); ecran.setCursor(0, 0); ecran.print("Temperature");
  ecran.setTextSize(3); ecran.setCursor(0, 20); ecran.print(t, 1); ecran.print("C");
  ecran.drawRect(0, 54, 128, 10, SSD1306_WHITE);
  ecran.fillRect(2, 56, constrain((int)(t * 124 / 50), 0, 124), 6, SSD1306_WHITE);
  ecran.display();
  Serial.print("t="); Serial.println(t, 1);
  delay(500);
}
` },
  { key: "pas_a_pas", title: "Moteur pas à pas 28BYJ-48 (ULN2003) : un tour dans chaque sens", description: "Séquence en demi-pas sur D8–D11 ; le nombre de pas est compté dans l'atelier. Pas par tour : voir la fiche du moteur.", inputs: [], outputs: [],
    bench: { parts: [{ id: "MPP1", kind: "stepper", label: "MPP1", x: 420, y: 60 }], links: [["MPP1.IN1", "board:D8"], ["MPP1.IN2", "board:D9"], ["MPP1.IN3", "board:D10"], ["MPP1.IN4", "board:D11"], ["MPP1.VCC", "board:5V"], ["MPP1.GND", "board:GND"]] },
    source: `const int P[4] = {8, 9, 10, 11};
const byte SEQ[8] = {B1000, B1100, B0100, B0110, B0010, B0011, B0001, B1001};
const int PAS = 512;   // nombre de demi-pas d'exemple (adapter à la fiche du moteur)
void sortie(int i) { for (int k = 0; k < 4; k++) digitalWrite(P[k], bitRead(SEQ[i & 7], 3 - k)); }
void setup() { Serial.begin(9600); for (int k = 0; k < 4; k++) pinMode(P[k], OUTPUT); }
void loop() {
  for (int i = 0; i < PAS; i++) { sortie(i); delay(2); }
  Serial.println("sens horaire termine");
  for (int i = PAS; i >= 0; i--) { sortie(i); delay(2); }
  Serial.println("sens inverse termine");
  delay(500);
}
` },
  { key: "moteur_cc", title: "Moteur à courant continu : vitesse par potentiomètre (MLI) et sens", description: "Le potentiomètre sur A0 règle la vitesse (analogWrite sur D5) ; le bouton D2 inverse le sens (IN1 = D6, IN2 = D7).", inputs: [{ pin: 14, kind: "analog", label: "Potentiomètre A0" }, { pin: 2, kind: "digital", label: "Bouton D2 (appui = bas)", idle: true }], outputs: [],
    bench: { parts: [{ id: "RV1", kind: "pot", label: "RV1", x: 420, y: 40 }, { id: "S1", kind: "button", label: "S1", x: 420, y: 160 }, { id: "MCC1", kind: "motor", label: "MCC1", x: 640, y: 80 }],
      links: [["RV1.VCC", "board:5V"], ["RV1.GND", "board:GND"], ["RV1.OUT", "board:A0"], ["S1.1", "board:D2"], ["S1.2", "board:GND"], ["MCC1.EN", "board:D5"], ["MCC1.IN1", "board:D6"], ["MCC1.IN2", "board:D7"], ["MCC1.VCC", "board:VIN"], ["MCC1.GND", "board:GND"]] },
    source: `const int EN = 5, IN1 = 6, IN2 = 7, BP = 2;
bool avant = true, dernier = HIGH;
void setup() { Serial.begin(9600); pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT); pinMode(BP, INPUT_PULLUP); }
void loop() {
  bool b = digitalRead(BP);
  if (dernier == HIGH && b == LOW) avant = !avant;
  dernier = b;
  int v = analogRead(A0) / 4;          // 0-1023 → 0-255
  digitalWrite(IN1, avant ? HIGH : LOW); digitalWrite(IN2, avant ? LOW : HIGH);
  analogWrite(EN, v);
  Serial.print("vitesse="); Serial.print(v * 100 / 255); Serial.print("% sens="); Serial.println(avant ? "avant" : "arriere");
  delay(100);
}
` },
  { key: "alarme_pir", title: "Alarme : détecteur de mouvement PIR et buzzer", description: "Le PIR (D3) déclenche le buzzer (D8) et un message ; la mise à l'arrêt se fait après 5 s sans mouvement (durée d'exemple).", inputs: [], outputs: [{ pin: 8, label: "Buzzer D8" }],
    bench: { parts: [{ id: "PIR1", kind: "pir", label: "PIR1", x: 420, y: 60 }, { id: "BZ1", kind: "buzzer", label: "BZ1", x: 640, y: 60 }],
      links: [["PIR1.VCC", "board:5V"], ["PIR1.GND", "board:GND"], ["PIR1.OUT", "board:D3"], ["BZ1.+", "board:D8"], ["BZ1.-", "board:GND"]] },
    source: `const int PIR = 3, BUZ = 8;
unsigned long dernier = 0;
void setup() { Serial.begin(9600); pinMode(PIR, INPUT); pinMode(BUZ, OUTPUT); }
void loop() {
  if (digitalRead(PIR) == HIGH) { if (millis() - dernier > 1000) Serial.println("mouvement detecte"); dernier = millis(); }
  digitalWrite(BUZ, millis() - dernier < 5000 && dernier != 0 ? HIGH : LOW);
  delay(20);
}
` },
];
