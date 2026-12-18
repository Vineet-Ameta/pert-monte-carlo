/* =========================================================
   state.js — CANONICAL SHARED STATE (Stage 2)
   =========================================================
   Part A (verbatim from the original app.js STATE section):
   the core mutable globals every module (method1.js, method2.js,
   simulation.js, charts.js, network.js) reads and writes.
   Loaded FIRST so every other file can use these globals.
   ========================================================= */

/* =========================
   STATE
========================= */
let activities=[],simulations=[],current=-1,positions={};

// Each method keeps its own complete result state. Switching methods only
// changes which state is active; it never deletes the other method's work.
const method1State={activities:[],simulations:[],current:-1,positions:{},simulationCount:1200,requiredDuration:19};
const method2State={activities:[],simulations:[],current:-1,simulationCount:1200,requiredDuration:19};
const NW=170,NH=100,XG=240,YG=70,SIDE=110;

/* =========================================================
   Part B — CANONICAL projectState (required by the architecture)
   =========================================================
   Still a mirror rather than the primary source of truth: none of
   method1.js/method2.js/simulation.js/charts.js were rewritten to
   read/write projectState directly, since that would touch the
   verified PERT/simulation logic itself. This keeps Stage 2 a pure
   structural split with zero behavior risk, while still giving later
   stages (Supabase persistence, dashboard, import, Gantt, reports)
   one canonical object to read from.
   ========================================================= */

const projectState = {
  id: null,
  userId: null,
  name: "Untitled Project",
  description: "",
  activities: [],
  connections: [],
  settings: {
    simulations: 1200,
    requiredDuration: null,
    probability: null,
    startDate: null,
    calendarType: "calendar",
    currency: "₹",
    requiredBudget: null,
    budgetProbability: null,
    eacMethod: "cpi", // "cpi" | "composite" | "typical"
    costIntegratedMode: false
  },
  layout: { positions: {} },
  method2: { activities: [], edges: [], positions: {} },
  results: {
    simulations: [],
    currentSimulation: -1,
    projectDurations: [],
    criticalPaths: []
  },
  // Feature B: Probabilistic Cost State
  cost: {
    simulations: [],
    currentSimulation: -1,
    projectCosts: [],
    requiredBudget: null,
    probability: null,
    costDrivers: [],
    stats: null
  },
  // Feature A: Baselines and Status Updates
  baselines: [],
  activeBaselineId: null,
  statusUpdates: [],
  activeStatusUpdateId: null,
  // Feature C: EVM Metrics Cache
  evm: {
    metrics: null,
    history: []
  },
  activeMethod: 1,
  activeMode: "schedule", // "schedule" | "cost" | "evm"
  meta: { lastSyncedAt: null }
};

function setProjectMode(mode) {
  if (!["schedule", "cost", "evm", "progress"].includes(mode)) return;
  const normalized = mode === "progress" ? "evm" : mode;
  projectState.activeMode = normalized;

  // Update Tab buttons
  const buttons = document.querySelectorAll(".mode-tab-btn");
  if (buttons.length) {
    buttons.forEach(btn => {
      btn.classList.toggle("active", btn.dataset.mode === normalized);
    });
  }

  // Toggle Mode Containers
  const schedEl = document.getElementById("scheduleModeContainer");
  const costEl = document.getElementById("costModeContainer");
  const evmEl = document.getElementById("evmModeContainer");

  if (schedEl) schedEl.style.display = normalized === "schedule" ? "block" : "none";
  if (costEl) costEl.style.display = normalized === "cost" ? "block" : "none";
  if (evmEl) evmEl.style.display = normalized === "evm" ? "block" : "none";

  // Re-render target mode if its module is loaded
  if (normalized === "cost" && window.pertCost && typeof window.pertCost.render === "function") {
    window.pertCost.render();
  } else if (normalized === "evm" && window.pertEvm && typeof window.pertEvm.render === "function") {
    window.pertEvm.render();
  } else if (normalized === "schedule") {
    if (typeof stats === "function") stats();
  }
}
window.setProjectMode = setProjectMode;

function pertConnectionsFromActivities(acts) {
  const conns = [];
  acts.forEach(a => (a.predecessors || []).forEach(p => conns.push({ source: p, target: a.id })));
  return conns;
}

function syncProjectStateFromApp() {
  if (typeof window.__pertInternal !== "function") return;
  const internal = window.__pertInternal();

  projectState.activeMethod = internal.activeMethod;

  const m1 = internal.method1State || {};
  const prevMap = {};
  (projectState.activities || []).forEach(a => { if (a && a.id) prevMap[a.id] = a; });

  projectState.activities = (m1.activities || []).map(a => {
    const existing = prevMap[a.id] || {};
    // Always prefer existing projectState cost/progress fields because
    // method1State only tracks schedule data (a, m, b) — not cost or progress.
    return {
      ...existing,          // base: carry ALL existing fields (cost, progress, etc.)
      ...a,                 // overlay: schedule fields from method1State
      predecessors: [...(a.predecessors || [])],
      // Cost fields: existing projectState wins (set by cost.js syncCostToAllStates)
      a_cost: (existing.a_cost !== undefined && existing.a_cost !== null) ? existing.a_cost : (a.a_cost !== undefined ? a.a_cost : 0),
      m_cost: (existing.m_cost !== undefined && existing.m_cost !== null) ? existing.m_cost : (a.m_cost !== undefined ? a.m_cost : 0),
      b_cost: (existing.b_cost !== undefined && existing.b_cost !== null) ? existing.b_cost : (a.b_cost !== undefined ? a.b_cost : 0),
      fixed_cost: (existing.fixed_cost !== undefined && existing.fixed_cost !== null) ? existing.fixed_cost : (a.fixed_cost !== undefined ? a.fixed_cost : 0),
      daily_rate: (existing.daily_rate !== undefined && existing.daily_rate !== null) ? existing.daily_rate : (a.daily_rate !== undefined ? a.daily_rate : 0),
      // Progress fields: existing projectState wins (set by evm.js)
      percent_complete: (existing.percent_complete !== undefined) ? existing.percent_complete : (a.percent_complete !== undefined ? a.percent_complete : 0),
      actual_cost: (existing.actual_cost !== undefined) ? existing.actual_cost : (a.actual_cost !== undefined ? a.actual_cost : 0),
      actual_start: existing.actual_start || a.actual_start || null,
      actual_finish: existing.actual_finish || a.actual_finish || null
    };
  });
  projectState.connections = pertConnectionsFromActivities(projectState.activities);
  projectState.layout.positions = { ...(m1.positions || {}) };
  projectState.settings.simulations = m1.simulationCount || projectState.settings.simulations;
  projectState.settings.requiredDuration = m1.requiredDuration ?? projectState.settings.requiredDuration;

  projectState.method2.activities = (internal.builderActivities || []).map(a => {
    const existing = prevMap[a.id] || {};
    return {
      ...a,
      a_cost: a.a_cost !== undefined ? a.a_cost : (existing.a_cost !== undefined ? existing.a_cost : 0),
      m_cost: a.m_cost !== undefined ? a.m_cost : (existing.m_cost !== undefined ? existing.m_cost : 0),
      b_cost: a.b_cost !== undefined ? a.b_cost : (existing.b_cost !== undefined ? existing.b_cost : 0)
    };
  });
  projectState.method2.edges = (internal.builderEdges || []).map(e => ({ ...e }));
  projectState.method2.positions = { ...(internal.builderPositions || {}) };

  projectState.results.simulations = internal.simulations || [];
  projectState.results.currentSimulation = internal.current ?? -1;
  projectState.results.projectDurations = (internal.simulations || []).map(s => s.EOP);
  projectState.results.criticalPaths = (internal.simulations || []).map(s => s.criticalPaths);

  projectState.meta.lastSyncedAt = Date.now();
}

setInterval(syncProjectStateFromApp, 400);
document.addEventListener("DOMContentLoaded", syncProjectStateFromApp);

function exportProjectState() {
  syncProjectStateFromApp();
  return JSON.parse(JSON.stringify(projectState));
}

function loadProjectIntoState(projectData) {
  if (!projectData) return false;

  projectState.id = projectData.id || null;
  projectState.name = projectData.name || "Untitled Project";
  projectState.description = projectData.description || "";
  projectState.settings = {
    simulations: 1200,
    requiredDuration: 19,
    probability: null,
    startDate: null,
    calendarType: "calendar",
    activeMethod: 1,
    currency: "₹",
    requiredBudget: null,
    budgetProbability: null,
    eacMethod: "cpi",
    costIntegratedMode: false,
    ...(projectData.settings || {})
  };

  // Restore Baselines, Status Updates, Cost & EVM
  projectState.baselines = Array.isArray(projectData.baselines) ? projectData.baselines : [];
  projectState.activeBaselineId = projectData.activeBaselineId || (projectState.baselines[0]?.id || null);
  projectState.statusUpdates = Array.isArray(projectData.statusUpdates) ? projectData.statusUpdates : [];
  projectState.activeStatusUpdateId = projectData.activeStatusUpdateId || (projectState.statusUpdates[0]?.id || null);
  if (projectData.cost) {
    projectState.cost = { ...projectState.cost, ...projectData.cost };
  }
  if (projectData.evm) {
    projectState.evm = { ...projectState.evm, ...projectData.evm };
  }

  // Update Project Name UI
  const nameInput = document.getElementById("projectNameInput");
  if (nameInput) nameInput.value = projectState.name;

  // Restore Method 1 Activities & Settings (attaching cost estimates if present)
  const acts = (projectData.activities || []).map(a => ({
    ...a,
    a_cost: Number(a.a_cost ?? a.cost_a) || 0,
    m_cost: Number(a.m_cost ?? a.cost_m) || 0,
    b_cost: Number(a.b_cost ?? a.cost_b) || 0,
    fixed_cost: Number(a.fixed_cost) || 0,
    daily_rate: Number(a.daily_rate) || 0,
    percent_complete: Number(a.percent_complete ?? a.percentComplete) || 0,
    actual_cost: Number(a.actual_cost ?? a.actualCost) || 0,
    actual_start: a.actual_start || a.actualStart || null,
    actual_finish: a.actual_finish || a.actualFinish || null
  }));

  projectState.activities = [...acts];

  const inputBody = document.getElementById("inputBody");
  if (inputBody) {
    if (typeof batchAddRows === "function") {
      batchAddRows(acts);
    } else if (typeof addRow === "function") {
      inputBody.innerHTML = "";
      acts.forEach(a => {
        const pred = Array.isArray(a.predecessors) ? a.predecessors.join(",") : (a.predecessors || "");
        addRow(a.id || a.activity_name, pred, a.a, a.m, a.b);
      });
    }
    if (typeof read === "function") {
      const parsed = read();
      if (parsed && parsed.length > 0) {
        activities = parsed;
        activities.forEach(act => {
          const src = acts.find(x => x.id === act.id);
          if (src) {
            // Restore ALL cost and progress fields into the global activities array
            act.a_cost = src.a_cost;
            act.m_cost = src.m_cost;
            act.b_cost = src.b_cost;
            act.fixed_cost = src.fixed_cost;
            act.daily_rate = src.daily_rate;
            act.percent_complete = src.percent_complete;
            act.actual_cost = src.actual_cost;
            act.actual_start = src.actual_start;
            act.actual_finish = src.actual_finish;
          }
        });
      } else {
        activities = [...acts];
      }
      method1State.activities = [...activities];
    } else {
      activities = [...acts];
      method1State.activities = [...activities];
    }
    projectState.activities = [...activities];
  }

  // Restore Method 1 Controls
  const simCountEl = document.getElementById("simulationCount");
  if (simCountEl) simCountEl.value = projectState.settings.simulations || 1200;
  const reqDurEl = document.getElementById("requiredDuration");
  if (reqDurEl) reqDurEl.value = projectState.settings.requiredDuration ?? 19;
  method1State.simulationCount = projectState.settings.simulations || 1200;
  method1State.requiredDuration = projectState.settings.requiredDuration ?? 19;

  // Restore Positions
  if (projectData.layout?.positions) {
    positions = { ...projectData.layout.positions };
    method1State.positions = { ...positions };
  }

  // Restore Method 2 Builder State
  if (projectData.method2) {
    if (typeof builderActivities !== "undefined" && Array.isArray(projectData.method2.activities)) {
      builderActivities = projectData.method2.activities.map(a => {
        const src = acts.find(x => x.id === a.id);
        return {
          ...a,
          a_cost: src ? src.a_cost : (a.a_cost || 0),
          m_cost: src ? src.m_cost : (a.m_cost || 0),
          b_cost: src ? src.b_cost : (a.b_cost || 0),
          fixed_cost: src ? src.fixed_cost : (a.fixed_cost || 0),
          daily_rate: src ? src.daily_rate : (a.daily_rate || 0)
        };
      });
    }
    if (typeof builderEdges !== "undefined" && Array.isArray(projectData.method2.edges)) {
      builderEdges = projectData.method2.edges.map(e => ({ ...e }));
    }
    if (typeof builderPositions !== "undefined" && projectData.method2.positions) {
      builderPositions = { ...projectData.method2.positions };
    }
  }

  // Switch to project's active method
  const targetMethod = projectState.settings.activeMethod || projectData.activeMethod || 1;
  if (typeof setMethod === "function") {
    setMethod(targetMethod);
  }

  // Switch to project's active mode if saved
  if (projectData.activeMode && typeof setProjectMode === "function") {
    setProjectMode(projectData.activeMode);
  }

  syncProjectStateFromApp();
  return true;
}

window.projectState = projectState;
window.syncProjectStateFromApp = syncProjectStateFromApp;
window.exportProjectState = exportProjectState;
window.loadProjectIntoState = loadProjectIntoState;
