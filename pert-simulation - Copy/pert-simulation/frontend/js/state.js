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
    calendarType: "calendar"
  },
  layout: { positions: {} },
  method2: { activities: [], edges: [], positions: {} },
  results: {
    simulations: [],
    currentSimulation: -1,
    projectDurations: [],
    criticalPaths: []
  },
  activeMethod: 1,
  meta: { lastSyncedAt: null }
};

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
  projectState.activities = (m1.activities || []).map(a => ({ ...a, predecessors: [...(a.predecessors || [])] }));
  projectState.connections = pertConnectionsFromActivities(projectState.activities);
  projectState.layout.positions = { ...(m1.positions || {}) };
  projectState.settings.simulations = m1.simulationCount || projectState.settings.simulations;
  projectState.settings.requiredDuration = m1.requiredDuration ?? projectState.settings.requiredDuration;

  projectState.method2.activities = (internal.builderActivities || []).map(a => ({ ...a }));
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
    ...(projectData.settings || {})
  };

  // Update Project Name UI
  const nameInput = document.getElementById("projectNameInput");
  if (nameInput) nameInput.value = projectState.name;

  // Restore Method 1 Activities & Settings
  const acts = projectData.activities || [];
  const inputBody = document.getElementById("inputBody");
  if (inputBody && typeof addRow === "function") {
    inputBody.innerHTML = "";
    acts.forEach(a => {
      const pred = Array.isArray(a.predecessors) ? a.predecessors.join(",") : (a.predecessors || "");
      addRow(a.id || a.activity_name, pred, a.a, a.m, a.b);
    });
    if (typeof read === "function") {
      activities = read();
      method1State.activities = [...activities];
    }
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
      builderActivities = projectData.method2.activities.map(a => ({ ...a }));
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

  syncProjectStateFromApp();
  return true;
}

window.projectState = projectState;
window.syncProjectStateFromApp = syncProjectStateFromApp;
window.exportProjectState = exportProjectState;
window.loadProjectIntoState = loadProjectIntoState;
