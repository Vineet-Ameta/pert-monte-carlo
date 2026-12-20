const fs = require('fs');
const path = require('path');
const vm = require('vm');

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
  'gantt.js',
  'reports.js',
  'app.js'
];

const elements = {};
function createMockElement(tag = '') {
  return {
    tagName: tag.toUpperCase(),
    value: '',
    textContent: '',
    dataset: {},
    style: {},
    classList: { add: () => {}, remove: () => {}, toggle: () => {} },
    appendChild: () => {},
    removeChild: () => {},
    setAttribute: () => {},
    getAttribute: () => null,
    addEventListener: () => {},
    getElementsByTagName: () => [],
    querySelectorAll: () => []
  };
}

const mockDoc = {
  getElementById: (id) => elements[id] || (elements[id] = createMockElement(id)),
  createElement: (tag) => createMockElement(tag),
  createElementNS: () => createMockElement('svg'),
  querySelectorAll: () => [],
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
  XLSX: { utils: { book_new: () => ({}), aoa_to_sheet: () => ({}), book_append_sheet: () => {} }, writeFile: () => {} }
};
sandbox.window = sandbox;

const context = vm.createContext(sandbox);
for (const file of files) {
  const code = fs.readFileSync(path.join(baseDir, file), 'utf8');
  vm.runInContext(code, context, { filename: file });
}

console.log('--- Benchmarking 2,000 Activities Import & Simulation ---');

const count = 2000;
const acts = [];
for (let i = 1; i <= count; i++) {
  const id = 'A' + i;
  const preds = i === 1 ? [] : ['A' + Math.max(1, i - 1)];
  if (i > 6 && i % 4 === 0) preds.push('A' + (i - 3));
  acts.push({
    id,
    _row: i,
    description: 'Task ' + i,
    a: 2,
    m: 4,
    b: 6,
    predecessors: preds
  });
}

// 1. Validation test
console.time('Validation of 2,000 activities');
const valResult = context.validateActivities(acts);
console.timeEnd('Validation of 2,000 activities');
console.log('Validation passed:', valResult.valid, 'Errors:', valResult.errors.length);
if (!valResult.valid) throw new Error('Validation failed');

// 2. PERT CPM Compute test
console.time('CPM schedule calculation of 2,000 activities');
const cpm = context.compute(acts);
console.timeEnd('CPM schedule calculation of 2,000 activities');
console.log(`CPM Result: Project Duration = ${cpm.criticalTe.toFixed(2)} days, Critical Path Length = ${cpm.criticalPath.length} activities`);

// 3. Monte Carlo Simulation test (100 runs x 2,000 activities = 200,000 runs)
console.time('100 Monte Carlo runs (200,000 sampled activities)');
const order = context.topo(acts);
const meta = {};
acts.forEach(x => {
  meta[x.id] = {
    alpha: context.alpha(x.a, x.m, x.b),
    beta: context.beta(x.a, x.m, x.b),
    successors: []
  };
});
acts.forEach(x => x.predecessors.forEach(p => { if (meta[p]) meta[p].successors.push(x.id); }));

const simResults = [];
for (let s = 0; s < 100; s++) {
  simResults.push(context.simulate(acts, order, meta));
}
console.timeEnd('100 Monte Carlo runs (200,000 sampled activities)');
console.log(`Sample completed successfully. 100 runs generated without stack overflow or delay!`);
console.log('🎉 2,000 Activities Performance Test PASSED!');
