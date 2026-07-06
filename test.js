'use strict';

/**
 * ============================================================================
 *  GREEN-TECH ENERGY OPTIMIZER — AUTOMATED TEST SUITE
 * ----------------------------------------------------------------------------
 *  Uses Node's built-in `assert` module only — zero external dependencies.
 *  Run with:  npm test   (or  node test.js)
 *
 *  Provides a tiny custom test-runner on top of `assert` so we get:
 *    - Descriptive, readable test names
 *    - Clear ✅ / ❌ console output per test
 *    - A final pass/fail summary
 *    - A non-zero process exit code on failure (CI-friendly)
 * ============================================================================
 */

const assert = require('assert');
const { EnergyManagementSystem, EnergyInputError } = require('./app.js');

// ---------------------------------------------------------------------------
// Minimal test-runner
// ---------------------------------------------------------------------------
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function assertThrowsType(fn, ErrorType, message) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof ErrorType, `Expected error of type ${ErrorType.name}, got ${err.constructor.name}`);
    return true;
  }, message);
}

async function run() {
  let passed = 0;
  let failed = 0;

  console.log('\n============================================================');
  console.log(' GREEN-TECH ENERGY OPTIMIZER — TEST SUITE');
  console.log('============================================================\n');

  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`✅  PASS  — ${name}`);
      passed++;
    } catch (err) {
      console.log(`❌  FAIL  — ${name}`);
      console.log(`     ↳ ${err.message}`);
      failed++;
    }
  }

  console.log('\n------------------------------------------------------------');
  console.log(` RESULTS: ${passed} passed, ${failed} failed, ${tests.length} total`);
  console.log('------------------------------------------------------------\n');

  process.exitCode = failed > 0 ? 1 : 0;
}

// ============================================================================
// POSITIVE CASES — Standard operations
// ============================================================================

test('Standard day: production > consumption → charges the battery', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 5,
    homeConsumption: 3,
    batteryLevel: 40,
    peakHours: false,
  });
  assert.ok(result.actions.includes('Charging Battery'));
  assert.strictEqual(result.netBalance, 2);
});

test('Battery reaches full (100%) while charging → sells excess to grid', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 6,
    homeConsumption: 2,
    batteryLevel: 100,
    peakHours: false,
  });
  assert.ok(result.actions.includes('Charging Battery'));
  assert.ok(result.actions.includes('Selling excess power to the grid'));
});

test('Consumption > production → discharges the battery', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 1,
    homeConsumption: 4,
    batteryLevel: 60,
    peakHours: false,
  });
  assert.ok(result.actions.includes('Drawing power from Battery'));
  assert.strictEqual(result.netBalance, -3);
});

test('Battery below 20% while discharging → switches to Grid Power', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 0.5,
    homeConsumption: 3,
    batteryLevel: 15,
    peakHours: false,
  });
  assert.ok(result.actions.includes('Drawing power from Battery'));
  assert.ok(result.actions.includes('Switching to Grid Power'));
});

test('Peak hours + battery > 50% → sheds non-essential loads', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 2,
    homeConsumption: 2,
    batteryLevel: 75,
    peakHours: true,
  });
  assert.ok(result.actions.includes('Shedding Non-Essential Loads'));
});

test('Peak hours but battery exactly at 50% → does NOT shed loads (strict >)', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 2,
    homeConsumption: 2,
    batteryLevel: 50,
    peakHours: true,
  });
  assert.ok(!result.actions.includes('Shedding Non-Essential Loads'));
});

test('Production exactly equals consumption → reports balanced state', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 3,
    homeConsumption: 3,
    batteryLevel: 55,
    peakHours: false,
  });
  assert.ok(result.actions.includes('Energy balanced — no battery action required'));
  assert.strictEqual(result.netBalance, 0);
});

test('calculateNetBalance() returns correct surplus/deficit values', () => {
  const ems = new EnergyManagementSystem();
  ems.optimize({ solarProduction: 7.5, homeConsumption: 2.25, batteryLevel: 30, peakHours: false });
  assert.strictEqual(ems.calculateNetBalance(), 5.25);
});

test('logStatus() runs safely both before and after readings (smoke test)', () => {
  const ems = new EnergyManagementSystem();
  // Before any reading — should not throw
  assert.doesNotThrow(() => ems.logStatus());
  ems.optimize({ solarProduction: 4, homeConsumption: 2, batteryLevel: 50, peakHours: false });
  // After a reading — should not throw
  assert.doesNotThrow(() => ems.logStatus());
});

// ============================================================================
// EDGE CASES
// ============================================================================

test('Edge case: battery completely drained (0%) while discharging still switches to grid', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 0,
    homeConsumption: 5,
    batteryLevel: 0,
    peakHours: false,
  });
  assert.ok(result.actions.includes('Drawing power from Battery'));
  assert.ok(result.actions.includes('Switching to Grid Power'));
});

test('Edge case: battery completely drained (0%) with zero production and zero consumption is balanced', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 0,
    homeConsumption: 0,
    batteryLevel: 0,
    peakHours: false,
  });
  assert.ok(result.actions.includes('Energy balanced — no battery action required'));
});

test('Edge case: sudden production drop is correctly detected', () => {
  const ems = new EnergyManagementSystem();
  ems.optimize({ solarProduction: 8, homeConsumption: 3, batteryLevel: 60, peakHours: false });
  const dropped = ems.optimize({ solarProduction: 1, homeConsumption: 3, batteryLevel: 60, peakHours: false });

  const wasSuddenDrop = ems.detectSuddenProductionDrop(8, 1);
  assert.strictEqual(wasSuddenDrop, true);
  assert.ok(dropped.actions.includes('Drawing power from Battery'));
});

test('Edge case: gradual (non-sudden) production change is NOT flagged as a sudden drop', () => {
  const ems = new EnergyManagementSystem();
  const wasSuddenDrop = ems.detectSuddenProductionDrop(8, 6.5); // ~19% drop
  assert.strictEqual(wasSuddenDrop, false);
});

test('Edge case: extreme peak-hour load with high battery still sheds loads correctly', () => {
  const ems = new EnergyManagementSystem();
  const result = ems.optimize({
    solarProduction: 0,
    homeConsumption: 999,
    batteryLevel: 99,
    peakHours: true,
  });
  assert.ok(result.actions.includes('Drawing power from Battery'));
  assert.ok(result.actions.includes('Shedding Non-Essential Loads'));
});

// ============================================================================
// NEGATIVE / VALIDATION CASES
// ============================================================================

test('Validation: negative solarProduction throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(
    () => ems.optimize({ solarProduction: -5, homeConsumption: 2, batteryLevel: 50, peakHours: false }),
    EnergyInputError
  );
});

test('Validation: negative homeConsumption throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(
    () => ems.optimize({ solarProduction: 5, homeConsumption: -2, batteryLevel: 50, peakHours: false }),
    EnergyInputError
  );
});

test('Validation: batteryLevel above 100 throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(
    () => ems.optimize({ solarProduction: 5, homeConsumption: 2, batteryLevel: 150, peakHours: false }),
    EnergyInputError
  );
});

test('Validation: batteryLevel below 0 throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(
    () => ems.optimize({ solarProduction: 5, homeConsumption: 2, batteryLevel: -1, peakHours: false }),
    EnergyInputError
  );
});

test('Validation: non-boolean peakHours throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(
    () => ems.optimize({ solarProduction: 5, homeConsumption: 2, batteryLevel: 50, peakHours: 'yes' }),
    EnergyInputError
  );
});

test('Validation: non-numeric (string) solarProduction throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(
    () => ems.optimize({ solarProduction: 'lots', homeConsumption: 2, batteryLevel: 50, peakHours: false }),
    EnergyInputError
  );
});

test('Validation: NaN homeConsumption throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(
    () => ems.optimize({ solarProduction: 5, homeConsumption: NaN, batteryLevel: 50, peakHours: false }),
    EnergyInputError
  );
});

test('Validation: null input object throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(() => ems.optimize(null), EnergyInputError);
});

test('Validation: missing fields (undefined values) throw EnergyInputError', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(() => ems.optimize({ solarProduction: 5 }), EnergyInputError);
});

test('Safeguard: overloaded solarProduction beyond safe ceiling throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem({ maxSafeKw: 1000 });
  assertThrowsType(
    () => ems.optimize({ solarProduction: 5000, homeConsumption: 2, batteryLevel: 50, peakHours: false }),
    EnergyInputError
  );
});

test('Safeguard: overloaded homeConsumption beyond safe ceiling throws EnergyInputError', () => {
  const ems = new EnergyManagementSystem({ maxSafeKw: 1000 });
  assertThrowsType(
    () => ems.optimize({ solarProduction: 5, homeConsumption: 99999, batteryLevel: 50, peakHours: false }),
    EnergyInputError
  );
});

test('Safeguard: custom maxSafeKw configuration is respected', () => {
  const ems = new EnergyManagementSystem({ maxSafeKw: 10 });
  assertThrowsType(
    () => ems.optimize({ solarProduction: 15, homeConsumption: 2, batteryLevel: 50, peakHours: false }),
    EnergyInputError
  );
  // A value within the custom (lower) ceiling should still succeed
  assert.doesNotThrow(() =>
    ems.optimize({ solarProduction: 8, homeConsumption: 2, batteryLevel: 50, peakHours: false })
  );
});

test('calculateNetBalance() throws EnergyInputError when called before any reading exists', () => {
  const ems = new EnergyManagementSystem();
  assertThrowsType(() => ems.calculateNetBalance(), EnergyInputError);
});

run();
