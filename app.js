'use strict';

/**
 * ============================================================================
 *  GREEN-TECH ENERGY OPTIMIZER
 *  Core Energy Management System (EMS)
 * ----------------------------------------------------------------------------
 *  Pure JavaScript / Node.js implementation — ZERO external dependencies.
 *
 *  Responsibilities:
 *    - Accept real-time energy telemetry (production, consumption, battery,
 *      peak-hour flag).
 *    - Validate & safeguard against malformed / dangerous input values.
 *    - Run an automated decision-making algorithm to decide the optimal
 *      energy routing action(s) for the current tick.
 *    - Provide utility methods for net-balance calculation and status logging.
 * ============================================================================
 */

/**
 * Custom error type used for all input-validation / safety failures.
 * Keeping a dedicated error class makes it trivial for calling code
 * (and the test suite) to distinguish "bad input" from unexpected bugs.
 */
class EnergyInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'EnergyInputError';
  }
}

/**
 * Enumeration of the canonical action strings returned by the optimizer.
 * Centralizing these avoids "magic string" typos across app.js and test.js.
 */
const ACTIONS = Object.freeze({
  CHARGE_BATTERY: 'Charging Battery',
  SELL_TO_GRID: 'Selling excess power to the grid',
  DISCHARGE_BATTERY: 'Drawing power from Battery',
  SWITCH_TO_GRID: 'Switching to Grid Power',
  SHED_LOADS: 'Shedding Non-Essential Loads',
  BALANCED: 'Energy balanced — no battery action required',
});

class EnergyManagementSystem {
  /**
   * @param {Object} [config] Optional safety / threshold configuration.
   * @param {number} [config.maxSafeKw=1000] Absolute ceiling (kW) for either
   *        production or consumption before the input is considered an
   *        "overload" and rejected outright.
   * @param {number} [config.lowBatteryThreshold=20] % below which the system
   *        forces a switch to grid power while discharging.
   * @param {number} [config.fullBatteryThreshold=100] % at/above which the
   *        battery is considered full and excess power is sold to the grid.
   * @param {number} [config.peakShedThreshold=50] % above which
   *        non-essential loads are shed during peak hours.
   */
  constructor(config = {}) {
    this.maxSafeKw = this._defaultNumber(config.maxSafeKw, 1000);
    this.lowBatteryThreshold = this._defaultNumber(config.lowBatteryThreshold, 20);
    this.fullBatteryThreshold = this._defaultNumber(config.fullBatteryThreshold, 100);
    this.peakShedThreshold = this._defaultNumber(config.peakShedThreshold, 50);

    // Keeps a rolling history of every processed reading. Useful for
    // detecting things like "sudden production drops" and for debugging.
    this.history = [];

    // Most recent validated state (null until the first successful reading).
    this.state = null;
  }

  _defaultNumber(value, fallback) {
    return typeof value === 'number' && !Number.isNaN(value) ? value : fallback;
  }

  // --------------------------------------------------------------------
  // VALIDATION / SAFEGUARDS
  // --------------------------------------------------------------------

  /**
   * Validates a raw reading object. Throws EnergyInputError on any
   * malformed, missing, negative, out-of-range, or overloaded value.
   *
   * @param {Object} input
   * @param {number} input.solarProduction   kW, must be >= 0
   * @param {number} input.homeConsumption   kW, must be >= 0
   * @param {number} input.batteryLevel      %, must be within [0, 100]
   * @param {boolean} input.peakHours        true/false
   */
  validateInputs(input) {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      throw new EnergyInputError('Input reading must be a plain object.');
    }

    const { solarProduction, homeConsumption, batteryLevel, peakHours } = input;

    // --- type checks -----------------------------------------------------
    for (const [key, value] of Object.entries({ solarProduction, homeConsumption, batteryLevel })) {
      if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
        throw new EnergyInputError(`"${key}" must be a finite number. Received: ${JSON.stringify(value)}`);
      }
    }

    if (typeof peakHours !== 'boolean') {
      throw new EnergyInputError(`"peakHours" must be a boolean. Received: ${JSON.stringify(peakHours)}`);
    }

    // --- range / sign checks ----------------------------------------------
    if (solarProduction < 0) {
      throw new EnergyInputError('"solarProduction" cannot be negative.');
    }
    if (homeConsumption < 0) {
      throw new EnergyInputError('"homeConsumption" cannot be negative.');
    }
    if (batteryLevel < 0 || batteryLevel > 100) {
      throw new EnergyInputError('"batteryLevel" must be between 0 and 100 (inclusive).');
    }

    // --- overload safeguard -------------------------------------------------
    if (solarProduction > this.maxSafeKw) {
      throw new EnergyInputError(
        `"solarProduction" of ${solarProduction}kW exceeds the safe system ceiling of ${this.maxSafeKw}kW (overload).`
      );
    }
    if (homeConsumption > this.maxSafeKw) {
      throw new EnergyInputError(
        `"homeConsumption" of ${homeConsumption}kW exceeds the safe system ceiling of ${this.maxSafeKw}kW (overload).`
      );
    }

    return true;
  }

  // --------------------------------------------------------------------
  // CORE DECISION ENGINE
  // --------------------------------------------------------------------

  /**
   * Calculates the instantaneous net energy balance (production - consumption).
   * Positive => surplus energy. Negative => deficit (drawing on battery/grid).
   */
  calculateNetBalance(input = this.state) {
    if (!input) {
      throw new EnergyInputError('No state available yet. Call optimize() with a reading first.');
    }
    return +(input.solarProduction - input.homeConsumption).toFixed(4);
  }

  /**
   * Runs the full automated decision-making algorithm against a new reading.
   * Returns a structured result describing every action the system took.
   *
   * @param {Object} input see validateInputs() for shape.
   * @returns {{actions: string[], netBalance: number, batteryLevel: number,
   *            peakHours: boolean, timestamp: string}}
   */
  optimize(input) {
    this.validateInputs(input);

    const { solarProduction, homeConsumption, batteryLevel, peakHours } = input;
    const netBalance = this.calculateNetBalance(input);
    const actions = [];

    // --- Primary production vs. consumption logic -------------------------
    if (solarProduction > homeConsumption) {
      actions.push(ACTIONS.CHARGE_BATTERY);
      if (batteryLevel >= this.fullBatteryThreshold) {
        actions.push(ACTIONS.SELL_TO_GRID);
      }
    } else if (homeConsumption > solarProduction) {
      actions.push(ACTIONS.DISCHARGE_BATTERY);
      if (batteryLevel < this.lowBatteryThreshold) {
        actions.push(ACTIONS.SWITCH_TO_GRID);
      }
    } else {
      // production === consumption exactly
      actions.push(ACTIONS.BALANCED);
    }

    // --- Peak-hour cost-saving overlay --------------------------------------
    // This is independent of (and can co-occur with) the branch above.
    if (peakHours && batteryLevel > this.peakShedThreshold) {
      actions.push(ACTIONS.SHED_LOADS);
    }

    const result = {
      actions,
      netBalance,
      batteryLevel,
      peakHours,
      timestamp: new Date().toISOString(),
    };

    // Persist as current state + append to history for trend analysis
    this.state = { ...input };
    this.history.push(result);

    return result;
  }

  // --------------------------------------------------------------------
  // TREND / DIAGNOSTIC HELPERS
  // --------------------------------------------------------------------

  /**
   * Detects whether the most recent reading represents a "sudden" drop in
   * solar production compared to the previous reading, beyond a configurable
   * percentage threshold (default 50% relative drop).
   */
  detectSuddenProductionDrop(previousProduction, currentProduction, dropThresholdPct = 50) {
    if (previousProduction <= 0) return false;
    const dropPct = ((previousProduction - currentProduction) / previousProduction) * 100;
    return dropPct >= dropThresholdPct;
  }

  /**
   * Pretty-prints the current system status to the console.
   * Never throws — designed to be safe to call at any point, even before
   * the first reading (prints a friendly "no data yet" message instead).
   */
  logStatus() {
    if (!this.state || this.history.length === 0) {
      console.log('[EMS] No readings processed yet.');
      return;
    }

    const last = this.history[this.history.length - 1];
    console.log('----------------------------------------------------');
    console.log(`[EMS] Status @ ${last.timestamp}`);
    console.log(`  Solar Production   : ${this.state.solarProduction} kW`);
    console.log(`  Home Consumption   : ${this.state.homeConsumption} kW`);
    console.log(`  Net Balance        : ${last.netBalance} kW`);
    console.log(`  Battery Level      : ${last.batteryLevel}%`);
    console.log(`  Peak Hours         : ${last.peakHours ? 'YES' : 'no'}`);
    console.log(`  Actions Taken      : ${last.actions.join(', ')}`);
    console.log('----------------------------------------------------');
  }
}

module.exports = { EnergyManagementSystem, EnergyInputError, ACTIONS };
