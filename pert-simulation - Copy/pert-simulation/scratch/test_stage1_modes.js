const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log('Testing Stage 1: Mode Switch Shell...');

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
function createMockElement(id = '') {
  return {
    id,
    tagName: 'DIV',
    style: { display: '' },
    dataset: { mode: id.replace('mode', '').replace('Btn', '').toLowerCase() },
    classList: {
      _classes: new Set(id === 'modeScheduleBtn' ? ['active'] : []),
      add(c) { this._classes.add(c); },
      remove(c) { this._classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (this._classes.has(c)) this._classes.delete(c); else this._classes.add(c);
        } else if (force) this._classes.add(c); else this._classes.delete(c);
      },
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
  getElementById: (id) => {
    if (!elements[id]) elements[id] = createMockElement(id);
    return elements[id];
  },
  querySelectorAll: (sel) => {
    if (sel === '.mode-tab-btn') {
      return [
        mockDoc.getElementById('modeScheduleBtn'),
        mockDoc.getElementById('modeCostBtn'),
        mockDoc.getElementById('modeEvmBtn')
      ];
    }
    return [];
  },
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

// 1. Initial State Check
if (context.projectState.activeMode !== 'schedule') {
  throw new Error(`Expected activeMode to be 'schedule', got '${context.projectState.activeMode}'`);
}
console.log('✓ Initial activeMode is "schedule"');

// 2. Switch to Cost
context.setProjectMode('cost');
if (context.projectState.activeMode !== 'cost') throw new Error('Failed to switch to cost mode');
if (elements['scheduleModeContainer'].style.display !== 'none') throw new Error('Schedule container not hidden in cost mode');
if (elements['costModeContainer'].style.display !== 'block') throw new Error('Cost container not visible in cost mode');
console.log('✓ Successfully switched to "cost" mode');

// 3. Switch to EVM
context.setProjectMode('evm');
if (context.projectState.activeMode !== 'evm') throw new Error('Failed to switch to evm mode');
if (elements['costModeContainer'].style.display !== 'none') throw new Error('Cost container not hidden in evm mode');
if (elements['evmModeContainer'].style.display !== 'block') throw new Error('EVM container not visible in evm mode');
console.log('✓ Successfully switched to "evm" mode');

// 4. Switch back to Schedule
context.setProjectMode('schedule');
if (context.projectState.activeMode !== 'schedule') throw new Error('Failed to switch back to schedule mode');
if (elements['scheduleModeContainer'].style.display !== 'block') throw new Error('Schedule container not restored');
console.log('✓ Successfully returned to "schedule" mode');

console.log('🎉 Stage 1 Test Passed!');
process.exit(0);
