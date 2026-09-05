/* =========================================================
   app.js — BOOTSTRAP (Stage 2)
   =========================================================
   Loaded LAST, after state.js, pert.js, method1.js, simulation.js,
   method2.js, charts.js, network.js. Verbatim tail of the original
   file: kicks off the initial sample data + builder reset, and
   exposes window.__pertInternal() so state.js can mirror the live
   internals into projectState.
   ========================================================= */

/* =========================
   START
========================= */
loadExample();
resetBuilder();

/* =========================
   STATE EXPOSURE HOOK
   (additive only — does not alter any existing behavior)
   Exposes live references to the internal state so state.js
   can mirror them into the canonical projectState object.
========================= */
window.__pertInternal=function(){
  return {activities,simulations,current,positions,method1State,method2State,activeMethod,
    builderActivities,builderEdges,builderPositions};
};
