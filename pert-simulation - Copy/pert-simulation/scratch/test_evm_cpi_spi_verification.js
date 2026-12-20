// scratch/test_evm_cpi_spi_verification.js
const fs = require('fs');
const path = require('path');

// Setup minimal browser-like environment
global.window = global;
global.document = {
  getElementById: (id) => {
    return {
      innerHTML: '',
      style: {},
      value: '',
      dataset: {},
      classList: { toggle: () => {}, add: () => {}, remove: () => {} },
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      closest: () => ({ querySelector: () => null })
    };
  },
  querySelectorAll: () => [],
  addEventListener: () => {}
};
global.localStorage = {
  _store: {},
  getItem: function(k) { return this._store[k] || null; },
  setItem: function(k, v) { this._store[k] = String(v); },
  removeItem: function(k) { delete this._store[k]; },
  clear: function() { this._store = {}; }
};

// Mock PERT CPM compute & randomDurationFast
global.compute = function(acts) {
  let time = 0;
  const computedActs = acts.map((a, i) => {
    const te = ((Number(a.a)||0) + 4*(Number(a.m)||0) + (Number(a.b)||0))/6;
    const es = time;
    const ef = es + te;
    time = ef;
    return {
      ...a,
      te,
      es,
      ef,
      ls: es,
      lf: ef,
      slack: 0,
      critical: true
    };
  });
  return {
    valid: true,
    activities: computedActs,
    criticalPath: acts.map(a => a.id),
    totalTe: time
  };
};

global.topo = function(acts) {
  return acts.map(a => a.id);
};

global.randomDurationFast = function(a, m, b) {
  return ((Number(a)||0) + 4*(Number(m)||0) + (Number(b)||0))/6;
};

// Load modules
const stateJs = fs.readFileSync(path.join(__dirname, '../frontend/js/state.js'), 'utf-8');
eval(stateJs);

const evmJs = fs.readFileSync(path.join(__dirname, '../frontend/js/evm.js'), 'utf-8');
eval(evmJs);

const costJs = fs.readFileSync(path.join(__dirname, '../frontend/js/cost.js'), 'utf-8');
eval(costJs);

console.log('========================================================');
console.log('   DEEP EVM, CPI, SPI & COST VERIFICATION SUITE');
console.log('========================================================\n');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
  }
}

// ---------------------------------------------------------
// TEST 1: Baseline Creation & Deterministic EVM Math
// ---------------------------------------------------------
console.log('--- Test 1: Baseline Creation & Deterministic EVM Math ---');
window.projectState.activities = [
  { id: 'A', a: 2, m: 5, b: 8, a_cost: 100, m_cost: 200, b_cost: 300, predecessors: [] },
  { id: 'B', a: 3, m: 6, b: 9, a_cost: 200, m_cost: 400, b_cost: 600, predecessors: ['A'] }
];
window.projectState.settings.startDate = '2026-01-01';

const baseline = pertEvm.setBaseline('Baseline v1');
assert(baseline !== null, 'Baseline created successfully');
assert(baseline.snapshot.activities.length === 2, 'Snapshot contains 2 activities');
assert(Math.abs(baseline.snapshot.bac - 600) < 0.01, `BAC matches expected sum: 200 + 400 = 600 (got ${baseline.snapshot.bac})`);

// ---------------------------------------------------------
// TEST 2: Hand-calculated Scenario for CPI and SPI
// ---------------------------------------------------------
console.log('\n--- Test 2: Standard Status Update & CPI / SPI Verification ---');
// Day 0: 2026-01-01. Activity A: te=5 days (2026-01-01 to 2026-01-06). BAC=200
// Activity B: te=6 days (2026-01-06 to 2026-01-12). BAC=400
// Status date: 2026-01-06 (End of day 5). Activity A is 100% complete, actualCost = 180.
// Activity B is 25% complete, actualCost = 120.
// Expected:
// PV: A is 100% scheduled (PV=200), B is 0% scheduled (PV=0). Total PV = 200
// EV: A is 100% (EV=200), B is 25% (EV=100). Total EV = 300
// AC: A spent 180, B spent 120. Total AC = 300
// SPI = EV / PV = 300 / 200 = 1.50 (Ahead of schedule)
// CPI = EV / AC = 300 / 300 = 1.00 (Exactly on budget)
const update = pertEvm.createStatusUpdate('2026-01-06', 'First review');
const actA = update.activities.find(x => x.id === 'A');
actA.percentComplete = 100;
actA.actualStart = '2026-01-01';
actA.actualFinish = '2026-01-06';
actA.actualCost = 180;

const actB = update.activities.find(x => x.id === 'B');
actB.percentComplete = 25;
actB.actualStart = '2026-01-06';
actB.actualCost = 120;

const metrics = pertEvm.getMetrics();
assert(Math.abs(metrics.pv - 200) < 0.01, `Total PV = 200 (got ${metrics.pv})`);
assert(Math.abs(metrics.ev - 300) < 0.01, `Total EV = 300 (got ${metrics.ev})`);
assert(Math.abs(metrics.ac - 300) < 0.01, `Total AC = 300 (got ${metrics.ac})`);
assert(Math.abs(metrics.spi - 1.50) < 0.01, `SPI = 1.50 (got ${metrics.spi.toFixed(2)})`);
assert(Math.abs(metrics.cpi - 1.00) < 0.01, `CPI = 1.00 (got ${metrics.cpi.toFixed(2)})`);
assert(metrics.sv === 100, `Schedule Variance SV = EV - PV = +100 (got ${metrics.sv})`);
assert(metrics.cv === 0, `Cost Variance CV = EV - AC = 0 (got ${metrics.cv})`);
assert(metrics.scheduleStatus === 'Ahead / On Plan', `Schedule status text = 'Ahead / On Plan' (got ${metrics.scheduleStatus})`);
assert(metrics.costStatus === 'Under / On Budget', `Cost status text = 'Under / On Budget' (got ${metrics.costStatus})`);

// ---------------------------------------------------------
// TEST 2b: Late Start & Low Completion Status Badge Verification
// ---------------------------------------------------------
console.log('\n--- Test 2b: Late Actual Dates Status Badge Verification ---');
// User scenario: Planned Window: 2026-01-01 -> 2026-01-06
// Actual Start: 2026-01-07 (Late start), % Complete: 10%
// Must NOT show "Ahead"! Must show "Late".
const updateLate = pertEvm.createStatusUpdate('2026-01-08', 'Late review');
const lateA = updateLate.activities.find(x => x.id === 'A');
lateA.percentComplete = 10;
lateA.actualStart = '2026-01-07'; // after planned start 2026-01-01
lateA.actualFinish = '2026-01-08';
lateA.actualCost = 50;

const lateMetrics = pertEvm.getMetrics();
const actALate = lateMetrics.activities.find(x => x.id === 'A');
assert(actALate.statusBadge === 'Late', `Activity with actual start after planned window is 'Late' (got '${actALate.statusBadge}')`);
assert(actALate.statusBadge !== 'Ahead', `Activity with late start and low progress is NOT 'Ahead'`);

// Restore first update for subsequent tests
pertEvm.selectUpdate(update.id);

// ---------------------------------------------------------
// TEST 3: EAC Calculation Methods
// ---------------------------------------------------------
console.log('\n--- Test 3: EAC Calculation Methods ---');
// 1. CPI Method: BAC / CPI = 600 / 1.00 = 600
pertEvm.setEacMethod('cpi');
let mCPI = pertEvm.getMetrics();
assert(Math.abs(mCPI.eac - 600) < 0.01, `EAC (CPI method) = 600 (got ${mCPI.eac})`);

// Change AC to 360 (CPI = 300 / 360 = 0.8333) -> EAC = 600 / 0.8333 = 720
actA.actualCost = 240; // Total AC = 240 + 120 = 360
pertEvm.saveActiveUpdate();
mCPI = pertEvm.getMetrics();
assert(Math.abs(mCPI.cpi - (300/360)) < 0.01, `Updated CPI = 0.833 (got ${mCPI.cpi.toFixed(3)})`);
assert(Math.abs(mCPI.eac - 720) < 0.01, `EAC with CPI=0.833 is 720 (got ${mCPI.eac.toFixed(1)})`);

// 2. Additive Method: AC + (BAC - EV) = 360 + (600 - 300) = 660
pertEvm.setEacMethod('additive');
let mAdd = pertEvm.getMetrics();
assert(Math.abs(mAdd.eac - 660) < 0.01, `EAC (Additive method) = 660 (got ${mAdd.eac})`);

// 3. Composite Method: AC + (BAC - EV) / (0.8 * CPI + 0.2 * SPI)
// eff = 0.8 * (300/360) + 0.2 * 1.50 = 0.6667 + 0.30 = 0.9667
// EAC = 360 + 300 / 0.9667 = 670.34
pertEvm.setEacMethod('composite');
let mComp = pertEvm.getMetrics();
assert(mComp.eac > 660 && mComp.eac < 680, `EAC (Composite method) in valid range: ${mComp.eac.toFixed(2)}`);

// Restore CPI method
pertEvm.setEacMethod('cpi');

// ---------------------------------------------------------
// TEST 4: Validation Engine
// ---------------------------------------------------------
console.log('\n--- Test 4: Validation Engine & Inline Errors ---');
// Test 4a: 100% complete without actual finish date
actA.actualFinish = null;
let val = pertEvm.validate();
assert(!val.isValid, 'Validation fails when 100% activity has no Actual Finish date');
assert(val.errors.some(e => e.includes('requires an Actual Finish')), 'Error message mentions Actual Finish');

// Test 4b: Actual Finish before Actual Start
actA.actualFinish = '2025-12-31'; // before 2026-01-01
val = pertEvm.validate();
assert(!val.isValid, 'Validation fails when finish precedes start');
assert(val.errors.some(e => e.includes('cannot be before Actual Start')), 'Error message mentions order');

// Test 4c: Negative cost
actA.actualFinish = '2026-01-06';
actA.actualCost = -50;
val = pertEvm.validate();
assert(!val.isValid, 'Validation fails on negative cost');
assert(val.errors.some(e => e.includes('negative')), 'Error message mentions negative cost');

// Restore valid values
actA.actualCost = 180;
actB.actualCost = 120;
val = pertEvm.validate();
assert(val.isValid, 'Validation passes with clean data');

// ---------------------------------------------------------
// TEST 5: Quick Actions (markActivity & copyFromPreviousUpdate)
// ---------------------------------------------------------
console.log('\n--- Test 5: Quick Actions (Mark 100%, Mark 0%, Copy) ---');
pertEvm.markActivity('B', 100);
let mB = pertEvm.getMetrics();
const actBMetrics = mB.activities.find(x => x.id === 'B');
assert(actBMetrics.actualPct === 100, 'markActivity(B, 100) sets percent to 100%');
assert(actBMetrics.actualFinish !== null, 'markActivity auto-populates actualFinish');

pertEvm.markActivity('B', 0);
mB = pertEvm.getMetrics();
assert(mB.activities.find(x => x.id === 'B').actualPct === 0, 'markActivity(B, 0) resets percent to 0%');

// ---------------------------------------------------------
// TEST 6: Probabilistic Re-Forecast & Slippage
// ---------------------------------------------------------
console.log('\n--- Test 6: Probabilistic Conditional Monte Carlo Re-forecast ---');
const reforecast = pertEvm.getReforecast();
assert(reforecast !== null, 'Reforecast generated');
assert(reforecast.medianDur > 0, `Median duration = ${reforecast.medianDur.toFixed(1)} days`);
assert(reforecast.forecastFinishDateStr.length > 0, `Projected finish date = ${reforecast.forecastFinishDateStr}`);
assert(reforecast.probFinishOnTime >= 0 && reforecast.probFinishOnTime <= 100, `Finish on time probability = ${reforecast.probFinishOnTime.toFixed(1)}%`);

// ---------------------------------------------------------
// TEST 7: Cost Modeling & Probability Sync
// ---------------------------------------------------------
console.log('\n--- Test 7: Cost Modeling & Probability Inversion ---');
pertCost.runAll();
const costStats = pertCost.getStats();
assert(costStats !== null, 'Cost simulation produced stats');
assert(costStats.mean > 0, `Cost mean = ${costStats.mean.toFixed(2)}`);
assert(costStats.drivers && costStats.drivers.length === 2, 'Cost drivers identified');

// Test required budget probability
window.projectState.settings.requiredBudget = costStats.mean;
// Commit probability 50%
const sortedCosts = [...window.projectState.cost.projectCosts].sort((a,b)=>a-b);
const p50 = sortedCosts[Math.floor(sortedCosts.length * 0.5)];
assert(Math.abs(p50 - costStats.p50) < 0.01, `P50 percentile matches: ${p50.toFixed(2)}`);

// ---------------------------------------------------------
// TEST 8: State Sync
// ---------------------------------------------------------
console.log('\n--- Test 8: State Synchronization Across Modules ---');
pertEvm.saveActiveUpdate();
const exported = exportProjectState();
assert(exported.baselines.length > 0, 'Baselines exported');
assert(exported.statusUpdates.length > 0, 'Status updates exported');
assert(exported.activities[0].percent_complete === 100, 'Activity A progress synced to projectState.activities');

console.log('\n========================================================');
console.log(`TOTAL: ${passed} Passed, ${failed} Failed`);
console.log('========================================================');

if (failed > 0) process.exit(1);
process.exit(0);
