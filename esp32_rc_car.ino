#include <WiFi.h>
#include <WebServer.h>
#include <ArduinoJson.h>

const char* WIFI_SSID = "Abcd";
const char* WIFI_PASSWORD = "12345678910";

#define MOTOR_A_IN1 12
#define MOTOR_A_IN2 14
#define MOTOR_A_EN  13

#define MOTOR_B_IN3 26
#define MOTOR_B_IN4 27
#define MOTOR_B_EN  25

#define PWM_FREQ    1000
#define PWM_RES     8

int currentSpeed = 200;

WebServer server(80);

//allow ip front end request to web server
void setCORS() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

void motorStop() {
  digitalWrite(MOTOR_A_IN1, LOW);
  digitalWrite(MOTOR_A_IN2, LOW);
  digitalWrite(MOTOR_B_IN3, LOW);
  digitalWrite(MOTOR_B_IN4, LOW);
  ledcWrite(MOTOR_A_EN, 0);
  ledcWrite(MOTOR_B_EN, 0);
}

void motorForward(int spd) {
  digitalWrite(MOTOR_A_IN1, HIGH);
  digitalWrite(MOTOR_A_IN2, LOW);
  digitalWrite(MOTOR_B_IN3, HIGH);
  digitalWrite(MOTOR_B_IN4, LOW);
  ledcWrite(MOTOR_A_EN, spd);
  ledcWrite(MOTOR_B_EN, spd);
}

void motorBackward(int spd) {
  digitalWrite(MOTOR_A_IN1, LOW);
  digitalWrite(MOTOR_A_IN2, HIGH);
  digitalWrite(MOTOR_B_IN3, LOW);
  digitalWrite(MOTOR_B_IN4, HIGH);
  ledcWrite(MOTOR_A_EN, spd);
  ledcWrite(MOTOR_B_EN, spd);
}

void motorLeft(int spd) {
  digitalWrite(MOTOR_A_IN1, LOW);
  digitalWrite(MOTOR_A_IN2, HIGH);
  digitalWrite(MOTOR_B_IN3, HIGH);
  digitalWrite(MOTOR_B_IN4, LOW);
  ledcWrite(MOTOR_A_EN, spd);
  ledcWrite(MOTOR_B_EN, spd);
}

void motorRight(int spd) {
  digitalWrite(MOTOR_A_IN1, HIGH);
  digitalWrite(MOTOR_A_IN2, LOW);
  digitalWrite(MOTOR_B_IN3, LOW);
  digitalWrite(MOTOR_B_IN4, HIGH);
  ledcWrite(MOTOR_A_EN, spd);
  ledcWrite(MOTOR_B_EN, spd);
}

void handleRoot() {
  setCORS();
  server.send(200, "text/plain", "ESP32 RC Car Running");
}

void handleStatus() {
  setCORS();

  JsonDocument res;
  res["ip"]     = WiFi.localIP().toString();
  res["cam_ip"] = camIP;
  res["speed"]  = currentSpeed;
  res["rssi"]   = WiFi.RSSI();

  String out;
  serializeJson(res, out);
  server.send(200, "application/json", out);
}

void handleControl() {
  setCORS();

  if (server.method() != HTTP_POST) {
    server.send(405, "text/plain", "Method Not Allowed");
    return;
  }

  String body = server.arg("plain");

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, body);

  if (err) {
    server.send(400, "text/plain", "Bad JSON");
    return;
  }

  String cmd   = doc["cmd"] | "stop";
  int spd      = doc["speed"] | currentSpeed;
  currentSpeed = constrain(spd, 0, 255);

  if      (cmd == "forward")  motorForward(currentSpeed);
  else if (cmd == "backward") motorBackward(currentSpeed);
  else if (cmd == "left")     motorLeft(currentSpeed);
  else if (cmd == "right")    motorRight(currentSpeed);
  else                        motorStop();

  JsonDocument res;
  res["ok"]    = true;
  res["cmd"]   = cmd;
  res["speed"] = currentSpeed;

  String out;
  serializeJson(res, out);
  server.send(200, "application/json", out);
}

void handleOptions() {
  setCORS();
  server.send(204);
}

void setup() {
  Serial.begin(115200);

  // Motor direction pins
  pinMode(MOTOR_A_IN1, OUTPUT);
  pinMode(MOTOR_A_IN2, OUTPUT);
  pinMode(MOTOR_B_IN3, OUTPUT);
  pinMode(MOTOR_B_IN4, OUTPUT);

  ledcAttach(MOTOR_A_EN, PWM_FREQ, PWM_RES);
  ledcAttach(MOTOR_B_EN, PWM_FREQ, PWM_RES);

  motorStop();

  // WiFi
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.println("WiFi Connected");
  Serial.print("IP Address: ");
  Serial.println(WiFi.localIP());

  // Routes
  server.on("/",        HTTP_GET,     handleRoot);
  server.on("/",        HTTP_OPTIONS, handleOptions);

  server.on("/status",  HTTP_GET,     handleStatus);
  server.on("/status",  HTTP_OPTIONS, handleOptions);

  server.on("/control", HTTP_POST,    handleControl);
  server.on("/control", HTTP_OPTIONS, handleOptions);

  server.begin();
  Serial.println("Server Started");
}

void loop() {
  server.handleClient();
}