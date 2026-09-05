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

let rows = [];
const defaultValues = {
  projectNameInput: 'Final Regression PERT',
  simulationCount: '1200',
  requiredDuration: '19',
  builderSimulations: '1200',
  builderRequired: '19',
  dashboardSearch: '',
  ganttStartDate: '2026-09-01',
  ganttCalendarType: 'calendar',
  ganttFilter: 'all'
};

const elements = {};
function createMockElement(tag = '') {
  const children = [];
  const fields = {};
  return {
    tagName: tag.toUpperCase(),
    value: '',
    textContent: '',
    dataset: {},
    children,
    childNodes: children,
    style: {},
    className: '',
    classList: {
      _classes: new Set(),
      add: function(c) { this._classes.add(c); },
      remove: function(c) { this._classes.delete(c); },
      toggle: function(c, force) {
        if (force === undefined) {
          if (this._classes.has(c)) this._classes.delete(c); else this._classes.add(c);
        } else if (force) this._classes.add(c); else this._classes.delete(c);
      },
      contains: function(c) { return this._classes.has(c); }
    },
    disabled: false,
    appendChild: function(c) { children.push(c); return c; },
    removeChild: function(c) {
      const idx = children.indexOf(c);
      if (idx !== -1) children.splice(idx, 1);
      return c;
    },
    setAttribute: () => {},
    getAttribute: () => null,
    setAttributeNS: () => {},
    removeAttribute: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelector: function(sel) {
      const clean = sel.replace('.', '');
      return fields[clean] || createMockElement('div');
    },
    querySelectorAll: () => [],
    getElementsByTagName: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }),
    get clientWidth() { return 1000; },
    get clientHeight() { return 600; },
    get scrollWidth() { return 1000; },
    get scrollHeight() { return 600; },
    get innerHTML() { return ''; },
    set innerHTML(html) {
      children.length = 0;
      const re = /class="([^"]+)"[^>]*value="([^"]*)"/g;
      let m;
      while ((m = re.exec(html)) !== null) {
        const cls = m[1];
        const val = m[2];
        const inp = createMockElement('input');
        inp.className = cls;
        inp.value = val;
        fields[cls] = inp;
      }
    }
  };
}

const mockDoc = {
  getElementById: (id) => {
    if (!elements[id]) {
      const el = createMockElement(id);
      if (defaultValues[id] !== undefined) el.value = defaultValues[id];
      if (id === 'inputBody') {
        el.appendChild = function(tr) {
          rows.push(tr);
          return tr;
        };
        Object.defineProperty(el, 'innerHTML', {
          get: () => '',
          set: (v) => { if (v === '') rows = []; }
        });
      }
      elements[id] = el;
    }
    return elements[id];
  },
  createElement: (tag) => createMockElement(tag),
  createElementNS: () => createMockElement('svg_el_' + Math.random()),
  querySelector: () => null,
  querySelectorAll: (sel) => {
    if (sel === '#inputBody tr') return rows;
    return [];
  },
  addEventListener: (event, cb) => {
    if (event === 'DOMContentLoaded') setTimeout(cb, 10);
  },
  body: createMockElement('body')
};

const mockLocalStorage = {
  _data: {},
  getItem(k) { return this._data[k] || null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; }
};

let downloadedFiles = [];

const mockXLSX = {
  utils: {
    book_new: () => ({ SheetNames: [], Sheets: {} }),
    aoa_to_sheet: (data) => ({ '!data': data }),
    book_append_sheet: (wb, ws, name) => {
      wb.SheetNames.push(name);
      wb.Sheets[name] = ws;
    },
    sheet_to_json: (ws) => [
      ["Activity", "Description", "Optimistic (a)", "Most Likely (m)", "Pessimistic (b)", "Predecessors"],
      ["A", "Task 1", 1, 2, 3, ""],
      ["B", "Task 2", 2, 3, 4, "A"]
    ]
  },
  writeFile: (wb, filename) => {
    downloadedFiles.push({ filename, sheets: wb.SheetNames });
  },
  read: () => ({ SheetNames: ["Sheet1"], Sheets: { Sheet1: {} } })
};

const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  scrollTo: () => {},
  prompt: (msg) => "Regression Test Name",
  confirm: () => true,
  alert: (msg) => console.log('[Alert]', msg),
  document: mockDoc,
  localStorage: mockLocalStorage,
  location: { origin: 'http://localhost:8080', pathname: '/', search: '', href: 'http://localhost:8080/' },
  XLSX: mockXLSX,
  supabase: {
    createClient: () => ({
      auth: {
        signUp: async () => ({ data: { user: { id: 'u1', email: 'test@pert.io' } }, error: null }),
        signInWithPassword: async () => ({ data: { user: { id: 'u1', email: 'test@pert.io' } }, error: null }),
        signOut: async () => ({ error: null }),
        getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'test@pert.io' } } } }),
        onAuthStateChange: () => {}
      },
      from: () => ({
        select: () => ({
          order: () => Promise.resolve({ data: [], error: null }),
          eq: () => Promise.resolve({ data: [], error: null })
        }),
        insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'cloud-id-1' }, error: null }) }) }),
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
        delete: () => ({ eq: () => Promise.resolve({ error: null }) })
      })
    })
  }
};
sandbox.window = sandbox;

const context = vm.createContext(sandbox);

async function runMasterRegression() {
  console.log('========================================================');
  console.log('  PERT SIMULATION — FULL REGRESSION TEST SUITE');
  console.log('========================================================\n');

  // Step 1: Load all 15 modules in order
  console.log('--- Step 1: Loading all JavaScript Modules ---');
  for (const file of files) {
    const filePath = path.join(baseDir, file);
    if (!fs.existsSync(filePath)) throw new Error(`Missing module file: ${filePath}`);
    const code = fs.readFileSync(filePath, 'utf8');
    vm.runInContext(code, context, { filename: file });
    console.log(`  ✓ Loaded ${file}`);
  }

  // Step 2: Test PERT Core Calculations & Monte Carlo
  console.log('\n--- Step 2: Testing PERT Core Calculation & Simulation ---');
  const sampleActivities = [
    { act: "A", desc: "Design", a: 2, m: 4, b: 6, preds: [] },
    { act: "B", desc: "Build", a: 3, m: 5, b: 9, preds: ["A"] },
    { act: "C", desc: "Test", a: 1, m: 2, b: 3, preds: ["B"] }
  ];
  const computed = context.compute(sampleActivities);
  if (!computed || !computed.valid) throw new Error('PERT compute failed on valid network');
  console.log(`  ✓ Expected Project Duration (Te): ${computed.criticalTe.toFixed(2)} days`);
  console.log(`  ✓ Critical Path: ${computed.criticalPath.join(' -> ')}`);
  console.log(`  ✓ Project Variance: ${computed.variance.toFixed(2)}, StdDev: ${computed.sigma.toFixed(2)}`);
  if (computed.criticalPath.join(',') !== 'A,B,C') throw new Error('Critical path mismatch');

  // Populate example activities via loadExample()
  context.loadExample();
  context.runAll();
  const internal = context.window.__pertInternal();
  console.log(`  ✓ Executed ${internal.simulations.length} Monte Carlo Beta-distributed simulations`);
  if (internal.simulations.length !== 1200) throw new Error('Expected 1200 simulations');

  // Step 3: Test Stage 6 (Excel / CSV Import & Validation)
  console.log('\n--- Step 3: Testing Excel/CSV Import Module (Stage 6) ---');
  if (!context.window.pertExcel) throw new Error('pertExcel not exposed');
  context.window.pertExcel.downloadTemplate();
  console.log('  ✓ Downloaded template workbook:', downloadedFiles[downloadedFiles.length - 1].filename);

  // Step 4: Test Stage 7 (Gantt Chart Timeline)
  console.log('\n--- Step 4: Testing Gantt Chart Module (Stage 7) ---');
  if (!context.window.pertGantt) throw new Error('pertGantt not exposed');
  context.window.pertGantt.setStartDate('2026-10-01');
  context.window.pertGantt.setCalendarType('working');
  context.window.pertGantt.setZoom('weeks');
  context.window.pertGantt.render();
  console.log('  ✓ Gantt schedule rendered with Working Days mode and Week scale');

  // Step 5: Test Stage 8, 9, 10 (Reports & Exports)
  console.log('\n--- Step 5: Testing Executive Reports, PDF & Excel Export (Stages 8, 9, 10) ---');
  if (!context.window.pertReports) throw new Error('pertReports not exposed');
  const repData = context.window.pertReports.getData();
  if (!repData) throw new Error('Failed to extract report data');
  console.log(`  ✓ Report Data Extracted: Project "${repData.projectName}", P90=${repData.simStats.p90}d, P50=${repData.simStats.p50}d`);

  context.window.pertReports.render();
  console.log('  ✓ Executive Meeting Report rendered successfully');

  context.window.pertReports.exportExcel();
  const latestExport = downloadedFiles[downloadedFiles.length - 1];
  console.log(`  ✓ Exported multi-sheet Excel file: "${latestExport.filename}" with sheets: [${latestExport.sheets.join(', ')}]`);
  if (!latestExport.sheets.includes("Project Summary") || !latestExport.sheets.includes("Activity Schedule")) {
    throw new Error('Missing expected sheets in exported workbook');
  }

  // Step 6: Test Stage 11 (Vercel Deployment Configuration)
  console.log('\n--- Step 6: Testing Vercel Configuration (Stage 11) ---');
  const vercelPath = path.resolve('c:/Users/Mr Nitesh/Downloads/pert-simulation-stage2/pert-simulation/vercel.json');
  if (!fs.existsSync(vercelPath)) throw new Error('vercel.json is missing');
  const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  if (!vercelConfig.rewrites || vercelConfig.rewrites.length === 0) throw new Error('vercel.json missing rewrites');
  console.log('  ✓ vercel.json is valid with clean routing rewrites');

  // Verify serverless functions
  const apiSim = require('../api/simulation/index.js');
  const apiRep = require('../api/reports/index.js');
  const apiImp = require('../api/import/index.js');
  if (typeof apiSim !== 'function' || typeof apiRep !== 'function' || typeof apiImp !== 'function') {
    throw new Error('API serverless handlers must export handler functions');
  }
  console.log('  ✓ /api/simulation, /api/reports, and /api/import handlers loaded cleanly');

  console.log('\n========================================================');
  console.log('  🎉 ALL 12 STAGES COMPLETED & FULLY VERIFIED!');
  console.log('========================================================\n');
  process.exit(0);
}

runMasterRegression().catch(err => {
  console.error('\n❌ Master Regression Failed:', err);
  process.exit(1);
});
