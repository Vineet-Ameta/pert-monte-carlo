const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log('Testing Stages 3 & 4: Cost Interface & Probabilistic Cost Engine...');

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

// 1. Setup a project with 3 activities having duration and cost estimates
const projectData = {
  id: "test_cost_project",
  name: "Cost Test Project",
  activities: [
    { id: "Design", a: 2, m: 4, b: 6, predecessors: [], a_cost: 1000, m_cost: 2000, b_cost: 3000 },
    { id: "Develop", a: 5, m: 10, b: 15, predecessors: ["Design"], a_cost: 5000, m_cost: 10000, b_cost: 21000 },
    { id: "Test", a: 2, m: 3, b: 4, predecessors: ["Develop"], a_cost: 1000, m_cost: 1500, b_cost: 2000 }
  ]
};

context.loadProjectIntoState(projectData);
console.log('✓ Project loaded with schedule & cost estimates');

// 2. Validate mathematical expected cost calculation
// Design: (1000 + 4*2000 + 3000)/6 = 12000/6 = 2000, SD = (3000-1000)/6 = 333.33, Var = 111111
// Develop: (5000 + 4*10000 + 21000)/6 = 66000/6 = 11000, SD = (21000-5000)/6 = 2666.67, Var = 7111111
// Test: (1000 + 4*1500 + 2000)/6 = 9000/6 = 1500, SD = (2000-1000)/6 = 166.67, Var = 27778
// Total Expected Cost = 2000 + 11000 + 1500 = 14500
// Total Variance = 111111 + 7111111 + 27778 = 7250000 (~98% driven by Develop!)

const expectedTotalCost = 2000 + 11000 + 1500;
console.log(`Expected Total Project Cost: ${expectedTotalCost}`);

// 3. Run Cost Monte Carlo Simulations (1200 runs)
context.pertCost.runAll();

const costStats = context.pertCost.getStats();
if (!costStats) throw new Error('pertCost.getStats() returned null');
console.log(`✓ Executed ${costStats.count} Cost Monte Carlo simulations`);
console.log(`  Simulated Mean: ${costStats.mean.toFixed(2)} (Expected: ${expectedTotalCost})`);
console.log(`  Simulated Min: ${costStats.min}, Max: ${costStats.max}`);
console.log(`  Percentiles: P10=${costStats.p10.toFixed(0)}, P50=${costStats.p50.toFixed(0)}, P90=${costStats.p90.toFixed(0)}`);

// Mean should be within 2.5% of analytical expected cost
const diffPercent = Math.abs(costStats.mean - expectedTotalCost) / expectedTotalCost * 100;
if (diffPercent > 2.5) {
  throw new Error(`Cost mean discrepancy too high: ${diffPercent.toFixed(2)}%`);
}
console.log(`✓ Mean cost closely matches sum of activity expected costs (${diffPercent.toFixed(2)}% diff)`);

// 4. Verify Cost Drivers Sensitivity Ranking
const topDriver = costStats.drivers[0];
if (topDriver.id !== "Develop") {
  throw new Error(`Expected Develop to be top driver, got: ${topDriver.id}`);
}
console.log(`✓ Top cost driver identified: ${topDriver.id} with ${topDriver.varianceShare.toFixed(1)}% of cost variance`);

// 5. Test Budget <-> Probability
// Test budget equal to P50: probability should be approx 50%
context.projectState.settings.requiredBudget = costStats.p50;
context.pertCost.render();
const pVal = context.projectState.settings.budgetProbability;
console.log(`✓ Budget set to P50 (${costStats.p50.toFixed(0)}) -> Probability: ${pVal?.toFixed(1)}%`);
if (Math.abs(pVal - 50) > 8) {
  throw new Error(`Expected P50 budget probability to be ~50%, got ${pVal}`);
}

// 6. Test Single Simulation Navigation
context.pertCost.nextSim();
if (context.projectState.cost.currentSimulation !== 1) throw new Error('Simulation navigation forward failed');
context.pertCost.prevSim();
if (context.projectState.cost.currentSimulation !== 0) throw new Error('Simulation navigation backward failed');
console.log('✓ Simulation next/prev navigation working');

// 7. Verify NO ES/EF or Critical Path was computed for cost
if (topDriver.ES !== undefined || topDriver.critical !== undefined) {
  throw new Error('Forbidden: ES/EF/Critical Path should not be computed for cost');
}
console.log('✓ Verified: Cost interface strictly computes cost drivers and sums, without ES/EF/critical path');

console.log('🎉 Stages 3 & 4 (Cost Interface & Engine) Passed Successfully!');
process.exit(0);
