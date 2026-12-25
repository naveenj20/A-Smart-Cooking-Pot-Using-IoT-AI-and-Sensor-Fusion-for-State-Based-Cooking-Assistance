/*
  Smart Cooking Pot - ESP32 firmware (V7)
  Board: ESP32 Dev Module
  Libraries: HX711_ADC (Olav Kallhovd), LiquidCrystal I2C (Frank de Brabander)

  HX711    : VCC 3V3, GND, DT GPIO32, SCK GPIO33   (5 kg load cell)
  LCD 16x2 : VCC 5V, GND, SDA GPIO26, SCL GPIO27
  Buzzer   : VCC 3V3, GND, Signal GPIO25
  NTC 100K : 3V3 -> NTC -> GPIO34 -> 4.7K -> GND

  API: /data  /tare  /calibrate?known=500  /calibrate_temp?actual=30
       /buzzer?state=on|off
*/
#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <HX711_ADC.h>
#include <math.h>

const char* WIFI_SSID = "name";
const char* WIFI_PASS = "shhhh";

const int HX_DT = 32, HX_SCK = 33, BUZZER = 25, THERM_PIN = 34;
const int LCD_SDA = 26, LCD_SCL = 27;

// Swap these two if your buzzer sounds all the time
const int BUZZER_ON = HIGH, BUZZER_OFF = LOW;

const float R_FIXED = 4700.0, R_NTC_25 = 100000.0, BETA = 3950.0, VCC_MV = 3300.0;
const float MAX_LOAD_G = 5000.0;

HX711_ADC LoadCell(HX_DT, HX_SCK);
LiquidCrystal_I2C* lcd = nullptr;
WebServer server(80);
Preferences prefs;

float calFactor = 1.0, tempOffset = 0.0, currentWeight = 0.0;
bool hasWeightData = false, tareInProgress = false, calibrated = false, buzzerOn = false;
unsigned long buzzerUntil = 0, lastLcd = 0, lastPrint = 0, lastWifiCheck = 0;

// ---------- LCD ----------
void lcdLine(int row, const String& text) {
  if (!lcd) return;
  char buf[17];
  snprintf(buf, sizeof(buf), "%-16s", text.c_str());
  lcd->setCursor(0, row);
  lcd->print(buf);
}

bool i2cFound(byte addr) {
  Wire.beginTransmission(addr);
  return Wire.endTransmission() == 0;
}

void startLcd() {
  Wire.begin(LCD_SDA, LCD_SCL);
  byte addr = i2cFound(0x27) ? 0x27 : (i2cFound(0x3F) ? 0x3F : 0);
  if (!addr) { Serial.println("LCD not found. Check wiring."); return; }
  lcd = new LiquidCrystal_I2C(addr, 16, 2);
  lcd->init();
  lcd->backlight();
  lcdLine(0, "Smart Cook Pot");
  lcdLine(1, "Starting...");
}

// ---------- Buzzer ----------
void setBuzzer(bool on) {
  buzzerOn = on;
  if (on) buzzerUntil = millis() + 10000;
  digitalWrite(BUZZER, on ? BUZZER_ON : BUZZER_OFF);
}

// ---------- Temperature ----------
float readTemperature() {
  long sum = 0;
  for (int i = 0; i < 16; i++) { sum += analogReadMilliVolts(THERM_PIN); delay(2); }
  float mv = sum / 16.0;
  if (mv < 10 || mv > 3050) return NAN;            // probe open or shorted
  float r = R_FIXED * (VCC_MV - mv) / mv;
  if (r <= 0) return NAN;
  float t = 1.0 / (1.0 / 298.15 + log(r / R_NTC_25) / BETA) - 273.15;
  if (!isfinite(t) || t < -50 || t > 400) return NAN;
  return t;
}

// ---------- Web API ----------
void cors() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}
void reply(int code, const String& body) { cors(); server.send(code, "application/json", body); }
void fail(int code, const char* msg) { reply(code, String("{\"error\":\"") + msg + "\"}"); }

void handleData() {
  float t = readTemperature();
  String wj = hasWeightData ? String(currentWeight, 1) : String("null");
  String tj = isnan(t) ? String("null") : String(t + tempOffset, 1);
  reply(200, "{\"weight\":" + wj + ",\"temp\":" + tj + "}");
}

void handleTare() {
  if (tareInProgress) { fail(409, "Tare already in progress"); return; }
  LoadCell.tareNoDelay();
  tareInProgress = true;
  hasWeightData = false;
  reply(200, "{\"ok\":true}");
}

void handleCalibrate() {
  float known = server.arg("known").toFloat();
  if (!isfinite(known) || known <= 0 || known > MAX_LOAD_G) {
    fail(400, "Use /calibrate?known=500 (grams, max 5000)"); return;
  }
  if (tareInProgress) { fail(409, "Wait for tare to complete"); return; }
  LoadCell.refreshDataSet();
  float f = LoadCell.getNewCalibration(known);
  if (!isfinite(f) || fabs(f) < 0.000001) {
    LoadCell.setCalFactor(calFactor);
    fail(500, "Calibration failed"); return;
  }
  calFactor = f;
  calibrated = true;
  LoadCell.setCalFactor(calFactor);
  prefs.putFloat("cal5k", calFactor);
  reply(200, "{\"calibration_factor\":" + String(calFactor, 6) + "}");
}

void handleCalibrateTemp() {
  if (!server.hasArg("actual")) { fail(400, "Use /calibrate_temp?actual=30"); return; }
  float raw = readTemperature();
  if (isnan(raw)) { fail(500, "Thermistor not detected"); return; }
  float offset = server.arg("actual").toFloat() - raw;
  if (fabs(offset) > 40) { fail(400, "Temperature offset too large"); return; }
  tempOffset = offset;
  prefs.putFloat("toff", tempOffset);
  reply(200, "{\"temp_offset\":" + String(tempOffset, 2) + "}");
}

void handleBuzzer() {
  String s = server.arg("state");
  if (s != "on" && s != "off") { fail(400, "Use state=on or state=off"); return; }
  setBuzzer(s == "on");
  reply(200, buzzerOn ? "{\"buzzer\":true}" : "{\"buzzer\":false}");
}

// ---------- Setup ----------
void setup() {
  Serial.begin(115200);
  pinMode(BUZZER, OUTPUT);
  setBuzzer(true); delay(200); setBuzzer(false);    // test beep
  analogSetPinAttenuation(THERM_PIN, ADC_11db);
  startLcd();

  prefs.begin("sca", false);
  calibrated = prefs.isKey("cal5k");                // new key for the 5 kg cell
  calFactor = prefs.getFloat("cal5k", 1.0);
  tempOffset = prefs.getFloat("toff", 0.0);

  lcdLine(1, "Keep pot empty");
  LoadCell.begin();
  LoadCell.start(2000, true);                       // stabilise and tare
  if (LoadCell.getTareTimeoutFlag() || LoadCell.getSignalTimeoutFlag()) {
    Serial.println("HX711 timeout. Check wiring.");
    lcdLine(1, "HX711 error");
    delay(2000);
  }
  LoadCell.setCalFactor(calFactor);

  lcdLine(1, "WiFi connecting");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 20000) delay(500);
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("IP address: http://");
    Serial.println(WiFi.localIP());
    lcdLine(0, "IP address:");
    lcdLine(1, WiFi.localIP().toString());
  } else {
    Serial.println("WiFi connection failed.");
    lcdLine(1, "WiFi failed");
  }
  delay(4000);

  server.on("/data", HTTP_GET, handleData);
  server.on("/tare", HTTP_GET, handleTare);
  server.on("/calibrate", HTTP_GET, handleCalibrate);
  server.on("/calibrate_temp", HTTP_GET, handleCalibrateTemp);
  server.on("/buzzer", HTTP_GET, handleBuzzer);
  server.onNotFound([]() {
    if (server.method() == HTTP_OPTIONS) { cors(); server.send(204); }
    else fail(404, "Endpoint not found");
  });
  server.begin();
}

// ---------- Loop ----------
void loop() {
  if (LoadCell.update() && !tareInProgress) {
    currentWeight = LoadCell.getData();
    hasWeightData = true;
  }
  if (tareInProgress && LoadCell.getTareStatus()) {
    tareInProgress = false;
    Serial.println("Tare complete.");
  }

  server.handleClient();

  if (buzzerOn && (long)(millis() - buzzerUntil) >= 0) setBuzzer(false);

  if (millis() - lastLcd >= 500) {
    lastLcd = millis();
    float t = readTemperature();
    lcdLine(0, isnan(t) ? String("Temp: --") : "Temp: " + String(t + tempOffset, 1) + " C");

    String w;
    if (!hasWeightData) w = "Wt: --";
    else if (!calibrated) w = "Calibrate scale";
    else if (currentWeight > MAX_LOAD_G) w = "OVERLOAD!";
    else w = "Wt: " + String(currentWeight, 0) + " g";
    lcdLine(1, w);

    if (millis() - lastPrint >= 2000) {
      lastPrint = millis();
      Serial.printf("Temp: %.1f C | Weight: %.1f g\n", t + tempOffset, currentWeight);
    }
  }

  if (WiFi.status() != WL_CONNECTED && millis() - lastWifiCheck >= 10000) {
    lastWifiCheck = millis();
    WiFi.reconnect();
  }
}