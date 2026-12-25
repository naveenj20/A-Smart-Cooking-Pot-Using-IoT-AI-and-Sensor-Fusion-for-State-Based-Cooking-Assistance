# A Smart Cooking Pot Using IoT, AI and Sensor Fusion for State-Based Cooking Assistance

A prototype that combines AI, IoT and sensor fusion to guide you through a recipe step by step, using live weight and temperature readings.


## Features

- Step-by-step instructions with start, pause, resume and complete controls
- Ingredient checklist with selectable alternatives (essential ingredients are locked)
- Weight check: a step advances only when the measured weight is correct
- Temperature monitoring
- Per-step timer that signals when to switch off the stove
- Normal, attention and critical status levels, with buzzer and on-screen alerts
- Nutritional analysis
- AI suggestions for recipes, alternatives, nutrition and tips
- Built-in demo recipe (Vegetable Upma) that works without AI

## How it works

The ESP32 reads the sensors. The app processes the readings with its own logic, using the limits defined for each ingredient and step. AI is used only for suggestions. The user stays in control of the stove.

## Hardware

| Component | Purpose |
|---|---|
| ESP32-WROOM-32 dev board | Microcontroller |
| 5 kg load cell + HX711 | Ingredient weighing (separate scale unit) |
| HT-NTC100K thermistor + 4.7 kΩ resistor | Temperature sensing |
| Buzzer | Critical alerts |

### Pin connections

| Signal | ESP32 pin |
|---|---|
| HX711 DT | GPIO32 |
| HX711 SCK | GPIO33 |
| Buzzer | GPIO25 |
| Thermistor (voltage divider) | GPIO34 |

Thermistor divider: `3V3 → 4.7 kΩ → GPIO34 → thermistor → GND`

## Software

- **Web app:** React
- **Firmware:** ESP32 (Arduino)

## Project structure

```
celery/
├── app/          # React web app
├── firmware/     # ESP32 sketch
├── docs/         # Circuit diagram, photos, screenshots
└── README.md
```

## Getting started

### Web app

```bash
git clone https://github.com/<your-username>/celery.git
cd celery/app
npm install
npm run dev      # use `npm start` if built with Create React App
```

### Firmware

1. Open the sketch in `firmware/` using the Arduino IDE.
2. Install the ESP32 board package and the HX711 and LCD libraries.
3. Select **ESP32 Dev Module**, choose the port and upload.
4. Calibrate the load cell with a known weight.

## Usage

1. Pick a recipe.
2. Tick the ingredients you have and choose alternatives if needed.
3. Weigh each ingredient when asked.
4. Follow the steps and respond to alerts.

## Diagrams

### Architecture Diagram
<img width="840" height="714" alt="image" src="https://github.com/user-attachments/assets/ee2e1ef6-f983-4755-a377-ef117e55edc6" />

### Sequence Diagram
<img width="1052" height="1474" alt="image" src="https://github.com/user-attachments/assets/e6e51bd7-ac9a-49ba-832e-d863098cb543" />

### Flow Diagram
<img width="1051" height="376" alt="image" src="https://github.com/user-attachments/assets/f885f12b-a4e2-4495-819a-a99423acc535" />

### Temperature  vs. Time Graph
<img width="1020" height="568" alt="image" src="https://github.com/user-attachments/assets/41c3f99f-faf0-485a-aa55-a43fd4edde40" />

### Class Diagram
<img width="1325" height="1178" alt="classdiagram" src="https://github.com/user-attachments/assets/2e9fd8b5-ec10-4fa2-9270-bafd81542199" />

### Use Case Diagram
<img width="1347" height="1159" alt="usecasedi" src="https://github.com/user-attachments/assets/4d69ac16-273d-4f55-ba21-fc6e364738bb" />


## Future work

- Steam or humidity sensing
- User evaluation of the prototype

## Safety

This is a prototype. Never leave a lit stove unattended.

# Unit Tests

<img width="1045" height="747" alt="Screenshot 2026-12-25 183155" src="https://github.com/user-attachments/assets/91749c6c-16b6-4afe-bf8a-e77b9d7de9fb" />


## Screenshots

<img width="1043" height="494" alt="image" src="https://github.com/user-attachments/assets/5eb43328-4104-4058-bfac-6a780bf482fc" />

<img width="600" height="800" alt="image" src="https://github.com/user-attachments/assets/5e328144-ce41-4812-a36a-2c9dd5d1615c" />

<img width="567" height="494" alt="image" src="https://github.com/user-attachments/assets/9571749f-a002-41e4-be95-fd1775d87455" />

<img width="840" height="684" alt="image" src="https://github.com/user-attachments/assets/fb23d023-711d-43d7-a2a1-234ac05733dd" />


# Video Demo

https://youtu.be/WLgVBbgS0KI

## Prepared by

- Naveen Jaisanker
- CSE (IoT)
- 212224110039
- Saveetha Engineering College
