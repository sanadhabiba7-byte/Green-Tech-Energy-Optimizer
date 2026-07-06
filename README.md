# 🌱 Green-Tech Energy Optimizer

A lightweight, **zero-dependency** Node.js Energy Management System (EMS) that makes real-time, automated decisions about solar production, battery storage, and grid usage — built for speed, safety, and full test coverage.

---

## 📖 Overview

The **Green-Tech Energy Optimizer** simulates the "brain" of a smart home energy system. On every tick, it ingests live telemetry — solar production, home consumption, battery charge level, and whether it's currently peak electricity pricing hours — and runs an automated decision engine to determine the most cost-effective and efficient energy routing action(s).

Built entirely in **pure JavaScript** with **zero external dependencies**, the project is fast to install, easy to audit, and simple to extend.

---

## ⚡ Key Smart Features

| Feature | Description |
|---|---|
| 🔋 **Automated Battery Charging** | When solar production exceeds consumption, the system automatically routes surplus power to charge the battery. |
| 💰 **Grid Sell-Back** | Once the battery hits 100%, any further surplus is automatically sold back to the grid instead of being wasted. |
| 🔌 **Smart Discharging** | When consumption exceeds production, the system draws from the battery to cover the gap. |
| ⚠️ **Low Battery Failover** | If the battery drops below 20% while discharging, the system automatically switches to grid power to avoid a full drain. |
| ⏱️ **Peak-Hour Load Shedding** | During peak electricity pricing hours, if the battery is above 50%, non-essential loads are automatically shed to reduce cost. |
| 📊 **Net Balance Calculation** | Instantly computes the real-time surplus/deficit between production and consumption. |
| 📉 **Sudden Drop Detection** | Detects abrupt drops in solar production (e.g. cloud cover) by comparing consecutive readings. |
| 🛡️ **Input Safeguards** | Rejects negative values, non-numeric input, out-of-range battery percentages, and unrealistic "overload" readings before they can corrupt system state. |
| 🖥️ **Status Logging** | Human-readable console snapshots of the system's current state and the actions it just took. |

---

## 📂 Project Structure

```
green-tech-energy-optimizer/
├── app.js          # Core EnergyManagementSystem class & decision engine
├── test.js         # Full automated test suite (Node's built-in assert)
├── package.json    # Project config + npm test script
└── README.md       # This file
```

---

## 🚀 Installation & Execution

This project has **no external dependencies**, so setup is instant.

### 1. Clone / copy the project files
Place `app.js`, `test.js`, and `package.json` into a single project folder.

### 2. (Optional) Install
```bash
npm install
```
> Since there are zero dependencies, this step is optional — it will simply validate `package.json`.

### 3. Run the automated test suite
```bash
npm test
```

### 4. Use the module in your own code
```js
const { EnergyManagementSystem } = require('./app.js');

const ems = new EnergyManagementSystem();

const result = ems.optimize({
  solarProduction: 6,     // kW
  homeConsumption: 3,     // kW
  batteryLevel: 82,       // %
  peakHours: true,
});

console.log(result.actions);   // e.g. ["Charging Battery", "Shedding Non-Essential Loads"]
ems.logStatus();
```

---

## ✅ Automated Test Cases (`test.js`)

The suite runs **27 tests** using Node's built-in `assert` module, with clear ✅ / ❌ console output and a final pass/fail summary.

### Positive Cases
- Standard day operation — production > consumption charges the battery
- Battery reaches 100% while charging → sells excess power to the grid
- Consumption > production → discharges the battery
- Battery below 20% while discharging → switches to Grid Power
- Peak hours + battery > 50% → sheds non-essential loads
- Peak hours at exactly 50% battery → correctly does **not** shed loads
- Production exactly equals consumption → reports a balanced state
- `calculateNetBalance()` returns correct surplus/deficit values
- `logStatus()` runs safely before and after readings are recorded

### Edge Cases
- Battery completely drained (0%) while discharging still fails over to grid power
- Battery at 0% with zero production/consumption → balanced, no crash
- Sudden production drop (e.g. cloud cover) is correctly detected
- Gradual, non-sudden production change is **not** falsely flagged
- Extreme peak-hour load (999kW consumption) with high battery still sheds loads correctly

### Negative / Validation Cases
- Negative `solarProduction` → throws `EnergyInputError`
- Negative `homeConsumption` → throws `EnergyInputError`
- `batteryLevel` above 100 → throws `EnergyInputError`
- `batteryLevel` below 0 → throws `EnergyInputError`
- Non-boolean `peakHours` → throws `EnergyInputError`
- Non-numeric (string) `solarProduction` → throws `EnergyInputError`
- `NaN` value for `homeConsumption` → throws `EnergyInputError`
- `null` input object → throws `EnergyInputError`
- Missing required fields → throws `EnergyInputError`
- Overloaded `solarProduction` beyond the safe ceiling → throws `EnergyInputError`
- Overloaded `homeConsumption` beyond the safe ceiling → throws `EnergyInputError`
- Custom `maxSafeKw` configuration is correctly respected
- `calculateNetBalance()` throws if called before any reading has been processed

---

## 🧠 Decision Algorithm Summary

```
IF   solarProduction > homeConsumption:
        → "Charging Battery"
        IF batteryLevel >= 100:
            → "Selling excess power to the grid"

ELSE IF homeConsumption > solarProduction:
        → "Drawing power from Battery"
        IF batteryLevel < 20:
            → "Switching to Grid Power"

ELSE:
        → "Energy balanced — no battery action required"

-- independently, on every tick --
IF peakHours AND batteryLevel > 50:
        → "Shedding Non-Essential Loads"
```

---

## 🛡️ Safety & Validation Model

Every reading passed to `optimize()` is validated before it can affect system state:

- **Type safety** — all numeric fields must be finite numbers; `peakHours` must be a boolean.
- **Sign safety** — `solarProduction` and `homeConsumption` cannot be negative.
- **Range safety** — `batteryLevel` must fall between 0 and 100 inclusive.
- **Overload safety** — production/consumption values above a configurable `maxSafeKw` ceiling (default `1000`) are rejected as unrealistic sensor errors.

Any violation throws a dedicated `EnergyInputError`, keeping bad data from ever reaching the decision engine.

---

## 📜 License

MIT — free to use, modify, and extend for your competition submission.
