const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log('Testing Stage 2: Database Migration & Persistence Extension...');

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

let localDb = {};
const mockLocalStorage = {
  getItem: (k) => localDb[k] || null,
  setItem: (k, v) => { localDb[k] = String(v); },
  removeItem: (k) => { delete localDb[k]; }
};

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
  localStorage: mockLocalStorage,
  location: { origin: 'http://localhost:8080', pathname: '/', search: '' },
  XLSX: { utils: { book_new: () => ({}), aoa_to_sheet: () => ({}), book_append_sheet: () => {} } }
};
sandbox.window = sandbox;

const context = vm.createContext(sandbox);
for (const file of files) {
  const code = fs.readFileSync(path.join(baseDir, file), 'utf8');
  vm.runInContext(code, context, { filename: file });
}

// 1. Test saving project with Cost, Baseline, and Status Update
const sampleProject = {
  id: "test_proj_stage2",
  name: "Stage 2 Extended Project",
  activities: [
    { id: "A", a: 2, m: 4, b: 6, predecessors: [], a_cost: 100, m_cost: 200, b_cost: 400 },
    { id: "B", a: 3, m: 5, b: 7, predecessors: ["A"], a_cost: 150, m_cost: 300, b_cost: 600 }
  ],
  baselines: [
    {
      id: "base_1",
      version: 1,
      name: "Baseline v1",
      createdAt: "2026-09-01T00:00:00.000Z",
      snapshot: { totalTe: 9 }
    }
  ],
  statusUpdates: [
    {
      id: "update_1",
      baselineId: "base_1",
      statusDate: "2026-09-05",
      notes: "First update",
      activities: [
        { id: "A", percentComplete: 100, actualCost: 210, actualStart: "2026-09-01", actualFinish: "2026-09-04" },
        { id: "B", percentComplete: 30, actualCost: 80, actualStart: "2026-09-04", actualFinish: null }
      ]
    }
  ],
  settings: {
    currency: "USD",
    requiredBudget: 500
  }
};

const ok = context.loadProjectIntoState(sampleProject);
if (!ok) throw new Error('Failed to load project into state');
console.log('✓ Loaded project into state successfully');

// Verify projectState carries the new fields
if (context.projectState.activities[0].a_cost !== 100) throw new Error('Cost a_cost not loaded');
if (context.projectState.baselines.length !== 1) throw new Error('Baselines not loaded');
if (context.projectState.statusUpdates.length !== 1) throw new Error('Status updates not loaded');
if (context.projectState.settings.currency !== 'USD') throw new Error('Currency setting not loaded');
console.log('✓ projectState carries cost, baselines, and status updates');

// 2. Test exportProjectState
const exported = context.exportProjectState();
if (exported.activities[0].a_cost !== 100) throw new Error('Export missed a_cost');
if (exported.baselines.length !== 1) throw new Error('Export missed baselines');
if (exported.statusUpdates.length !== 1) throw new Error('Export missed statusUpdates');
console.log('✓ exportProjectState correctly captures extended state');

// 3. Test saving to local storage
const savedId = context.saveToLocalStorage(exported);
if (!savedId) throw new Error('saveToLocalStorage failed');
const retrieved = context.getLocalProjectById(savedId);
if (!retrieved || retrieved.baselines.length !== 1) throw new Error('Local storage retrieval failed');
console.log('✓ Local storage save and load verified for extended fields');

// 4. Test loading old legacy project with no cost or progress data
const legacyProject = {
  id: "legacy_proj",
  name: "Old Legacy Project",
  activities: [
    { id: "X", a: 1, m: 2, b: 3, predecessors: [] }
  ]
};
const legacyOk = context.loadProjectIntoState(legacyProject);
if (!legacyOk) throw new Error('Failed to load legacy project');
if (context.projectState.activities[0].a_cost !== 0) throw new Error('Default a_cost should be 0');
if (!Array.isArray(context.projectState.baselines) || context.projectState.baselines.length !== 0) throw new Error('Legacy baselines should be empty array');
console.log('✓ Legacy project loads seamlessly without errors or missing fields');

console.log('🎉 Stage 2 Test Passed!');
process.exit(0);
