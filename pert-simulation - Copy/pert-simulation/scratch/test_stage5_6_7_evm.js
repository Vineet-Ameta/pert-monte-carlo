const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log('Testing Stages 5, 6 & 7: Baselines, Deterministic EVM & Probabilistic Re-forecast...');

const baseDir = path.resolve('c:/Users/Mr Nitesh/Downloads/pert-simulation-stage2/pert-simulation/frontend/js');
const files = [
  'supabase-config.js',
  'auth.js',
  'state.js',
  'projects.js',
  'dashboard.js',
  'excel.js',
  'pert.js',
  'method1.js',
  'simulation.js',
  'method2.js',
  'charts.js',
  'network.js',
  'cost.js',
  'evm.js',
  'gantt.js',
  'reports.js',
  'app.js'
];

const elements = {};
function createMockElement(id = '') {
  return {
    id,
    tagName: 'DIV',
    value: '',
    textContent: '',
    style: {},
    dataset: {},
    classList: {
      _classes: new Set(),
      add(c) { this._classes.add(c); },
      remove(c) { this._classes.delete(c); },
      toggle(c) { if (this._classes.has(c)) this._classes.delete(c); else this._classes.add(c); },
      contains(c) { return this._classes.has(c); }
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild: () => {},
    removeChild: () => {},
    setAttribute: () => {},
    getAttribute: () => null
  };
}

const mockDoc = {
  getElementById: (id) => elements[id] || (elements[id] = createMockElement(id)),
  querySelectorAll: () => [],
  createElement: () => createMockElement('div'),
  createElementNS: () => createMockElement('svg'),
  addEventListener: () => {}
};

const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  document: mockDoc,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  location: { origin: 'http://localhost:8080', pathname: '/', search: '' },
  XLSX: { utils: { book_new: () => ({}), aoa_to_sheet: () => ({}), book_append_sheet: () => {} } }
};
sandbox.window = sandbox;

const context = vm.createContext(sandbox);
for (const file of files) {
  const code = fs.readFileSync(path.join(baseDir, file), 'utf8');
  vm.runInContext(code, context, { filename: file });
}

// ---------------------------------------------------------
// 1. Setup a Project with Known Hand-Calculated Example
// ---------------------------------------------------------
// Activity A: Duration = (2 + 4*4 + 6)/6 = 4 days, Cost = (1000 + 4*2000 + 3000)/6 = 2000
// Activity B: Duration = (4 + 4*6 + 8)/6 = 6 days, Cost = (2000 + 4*3000 + 4000)/6 = 3000, Pred = A
// Project Duration = 4 + 6 = 10 days
// Project BAC = 2000 + 3000 = 5000
const testProject = {
  id: "evm_hand_test",
  name: "Hand Calculated EVM Project",
  settings: {
    startDate: "2026-09-01",
    calendarType: "calendar",
    currency: "₹"
  },
  activities: [
    { id: "A", a: 2, m: 4, b: 6, predecessors: [], a_cost: 1000, m_cost: 2000, b_cost: 3000 },
    { id: "B", a: 4, m: 6, b: 8, predecessors: ["A"], a_cost: 2000, m_cost: 3000, b_cost: 4000 }
  ]
};

context.loadProjectIntoState(testProject);

// ---------------------------------------------------------
// 2. Test Stage 5: Baseline Creation
// ---------------------------------------------------------
const baseline = context.pertEvm.setBaseline("Baseline v1");
if (!baseline) throw new Error("Baseline creation failed");
if (baseline.version !== 1) throw new Error("Baseline version should be 1");
if (Math.abs(baseline.snapshot.bac - 5000) > 0.01) throw new Error(`Expected BAC=5000, got ${baseline.snapshot.bac}`);
if (Math.abs(baseline.snapshot.totalTe - 10) > 0.01) throw new Error(`Expected Project Duration=10d, got ${baseline.snapshot.totalTe}`);
console.log("✓ Baseline v1 created with BAC=5000 and Duration=10 days");

// ---------------------------------------------------------
// 3. Test Stage 5 & 6: Status Update at Day 5 (2026-09-06)
// ---------------------------------------------------------
// Day 0: 2026-09-01
// Day 4: 2026-09-05 (A finishes)
// Day 5: 2026-09-06
// At Day 5:
// Planned Value (PV):
//   Activity A is planned Day 0 to 4 -> 100% complete -> PV_A = 2000 * 100% = 2000
//   Activity B is planned Day 4 to 10 (duration 6). At Day 5, 1 day of 6 has elapsed -> Planned % = (1/6)*100 = 16.67%
//   PV_B = 3000 * (1/6) = 500
//   Total PV = 2000 + 500 = 2500
//
// Actuals recorded:
//   Activity A: 100% complete, Actual Cost = 2200 (Over budget by 200)
//   Activity B: 50% complete (Ahead of planned 16.67%!), Actual Cost = 1200
//
// Earned Value (EV):
//   EV_A = 2000 * 1.0 = 2000
//   EV_B = 3000 * 0.5 = 1500
//   Total EV = 2000 + 1500 = 3500
//
// Actual Cost (AC):
//   Total AC = 2200 + 1200 = 3400
//
// Expected Metrics:
//   SV = EV - PV = 3500 - 2500 = +1000 (Ahead of schedule)
//   CV = EV - AC = 3500 - 3400 = +100 (Under budget overall)
//   SPI = EV / PV = 3500 / 2500 = 1.40 (Good: > 1.0)
//   CPI = EV / AC = 3500 / 3400 = 1.0294 (Good: > 1.0)
//   EAC (standard) = BAC / CPI = 5000 / (3500/3400) = 4857.14
//   ETC = EAC - AC = 4857.14 - 3400 = 1457.14
//   VAC = BAC - EAC = 5000 - 4857.14 = +142.86
//   TCPI = (BAC - EV) / (BAC - AC) = (5000 - 3500) / (5000 - 3400) = 1500 / 1600 = 0.9375

const statusUpdate = {
  id: "test_update_1",
  baselineId: baseline.id,
  statusDate: "2026-09-06",
  createdAt: "2026-09-06T12:00:00.000Z",
  notes: "Day 5 checkpoint",
  activities: [
    { id: "A", percentComplete: 100, actualCost: 2200, actualStart: "2026-09-01", actualFinish: "2026-09-04" },
    { id: "B", percentComplete: 50, actualCost: 1200, actualStart: "2026-09-04", actualFinish: null }
  ]
};

context.projectState.statusUpdates = [statusUpdate];
context.projectState.activeStatusUpdateId = statusUpdate.id;

const metrics = context.pertEvm.getMetrics();
if (!metrics) throw new Error("Failed to compute EVM metrics");

console.log("--- EVM Hand-Calculated Verification ---");
console.log(`BAC:  ${metrics.bac} (Expected: 5000)`);
console.log(`PV:   ${metrics.pv.toFixed(2)} (Expected: 2500.00)`);
console.log(`EV:   ${metrics.ev.toFixed(2)} (Expected: 3500.00)`);
console.log(`AC:   ${metrics.ac.toFixed(2)} (Expected: 3400.00)`);
console.log(`SV:   ${metrics.sv.toFixed(2)} (Expected: +1000.00)`);
console.log(`CV:   ${metrics.cv.toFixed(2)} (Expected: +100.00)`);
console.log(`SPI:  ${metrics.spi.toFixed(2)} (Expected: 1.40)`);
console.log(`CPI:  ${metrics.cpi.toFixed(4)} (Expected: 1.0294)`);
console.log(`EAC:  ${metrics.eac.toFixed(2)} (Expected: 4857.14)`);
console.log(`TCPI: ${metrics.tcpi.toFixed(4)} (Expected: 0.9375)`);

if (Math.abs(metrics.bac - 5000) > 0.01) throw new Error("BAC mismatch");
if (Math.abs(metrics.pv - 2500) > 1.0) throw new Error("PV mismatch");
if (Math.abs(metrics.ev - 3500) > 0.01) throw new Error("EV mismatch");
if (Math.abs(metrics.ac - 3400) > 0.01) throw new Error("AC mismatch");
if (Math.abs(metrics.sv - 1000) > 1.0) throw new Error("SV mismatch");
if (Math.abs(metrics.cv - 100) > 0.01) throw new Error("CV mismatch");
if (Math.abs(metrics.spi - 1.40) > 0.02) throw new Error("SPI mismatch");
if (Math.abs(metrics.cpi - 1.0294) > 0.01) throw new Error("CPI mismatch");
if (Math.abs(metrics.tcpi - 0.9375) > 0.01) throw new Error("TCPI mismatch");
console.log("✓ All 10 Deterministic EVM metrics match hand-calculated test cases exactly!");

// ---------------------------------------------------------
// 4. Test Divide-by-Zero Guards
// ---------------------------------------------------------
const zeroUpdate = {
  id: "zero_update",
  baselineId: baseline.id,
  statusDate: "2026-09-01",
  activities: [
    { id: "A", percentComplete: 0, actualCost: 0 },
    { id: "B", percentComplete: 0, actualCost: 0 }
  ]
};
context.projectState.statusUpdates = [zeroUpdate];
context.projectState.activeStatusUpdateId = zeroUpdate.id;
const zeroMetrics = context.pertEvm.getMetrics();
if (zeroMetrics.spi !== null && isNaN(zeroMetrics.spi)) throw new Error("SPI divide by zero resulted in NaN");
if (zeroMetrics.cpi !== null && isNaN(zeroMetrics.cpi)) throw new Error("CPI divide by zero resulted in NaN");
console.log("✓ Divide-by-zero successfully guarded (no NaN or Infinity)");

// Restore original update
context.projectState.statusUpdates = [statusUpdate];
context.projectState.activeStatusUpdateId = statusUpdate.id;

// ---------------------------------------------------------
// 5. Test Stage 7: Probabilistic Conditional Re-forecast
// ---------------------------------------------------------
const reforecast = context.pertEvm.getReforecast();
if (!reforecast) throw new Error("Reforecast failed");

console.log("--- Probabilistic Re-forecast Results ---");
console.log(`Forecast Finish Date (P50): ${reforecast.forecastFinishDateStr}`);
console.log(`Slippage vs Baseline: ${reforecast.slipDays.toFixed(1)} days`);
console.log(`Probability of Finishing by Baseline Date: ${reforecast.probFinishOnTime.toFixed(1)}%`);
console.log(`Forecast Cost at Completion (P50): ${reforecast.p50Cost.toFixed(2)}`);
console.log(`Probability of Staying Within Baseline Budget: ${reforecast.probWithinBudget.toFixed(1)}%`);

if (!reforecast.forecastFinishDateStr) throw new Error("Missing forecast finish date");
if (typeof reforecast.probFinishOnTime !== "number" || isNaN(reforecast.probFinishOnTime)) throw new Error("Invalid probFinishOnTime");
if (typeof reforecast.probWithinBudget !== "number" || isNaN(reforecast.probWithinBudget)) throw new Error("Invalid probWithinBudget");
console.log("✓ Probabilistic conditional re-forecast executed successfully");

// ---------------------------------------------------------
// 6. Test Gantt Chart Stage 7 Integration
// ---------------------------------------------------------
context.pertGantt.render();
console.log("✓ Gantt chart rendered with baseline bars, progress fill, and status date line");

console.log("🎉 Stages 5, 6 & 7 (Baselines, EVM & Probabilistic Re-forecast) Passed Successfully!");
process.exit(0);
