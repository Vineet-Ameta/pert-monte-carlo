/* =========================================================
   evm.js — PROGRESS TRACKING & EARNED VALUE MANAGEMENT (Stages 5, 6 & 7)
   =========================================================
   Features:
   - Baseline Freezing & Versioning (immutable historical snapshots)
   - Status Updates (snapshots at status date with % complete, actual dates & costs)
   - Deterministic EVM Core: BAC, PV, EV, AC, SV, CV, SPI, CPI, EAC, ETC, VAC, TCPI
   - EVM Performance Dashboard: KPI cards, Status Interpretation, Badges
   - Configurable EAC Methods: CPI (Standard), Additive, Composite
   - Validation & Inline Errors:
       * 0 <= % <= 100
       * actual start <= actual finish
       * 100% requires actual finish
       * actual finish cannot precede actual start
       * status date cannot precede project start
       * successor completed before predecessors started (warn)
       * actual cost >= 0
   - Quick Actions: Mark 100%, Mark 0%, Copy from Previous Update
   - Probabilistic Conditional Monte Carlo Re-forecast (Finish Date & Cost at Completion)
   - Per-Activity Earned Value Breakdown & Status Updates History Table
   ========================================================= */

(function() {
  const EVM_THRESHOLDS = {
    GOOD: 0.95,    // >= 0.95 Green (On track / Ahead / Under Budget)
    WARNING: 0.85  // 0.85 - 0.95 Amber (Minor risk), < 0.85 Red (Critical variance)
  };

  // Helper: Working day calendar date calculations
  function parseDate(dStr) {
    if (!dStr) return null;
    const d = new Date(dStr + "T00:00:00");
    return isNaN(d.getTime()) ? null : d;
  }

  function formatDateIso(d) {
    if (!d || isNaN(d.getTime())) return "";
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function addProjectDays(startDate, days, calendarType = "calendar") {
    let curr = new Date(startDate.getTime());
    let added = 0;
    const target = Math.round(days);
    if (calendarType === "working") {
      while (added < target) {
        curr.setDate(curr.getDate() + 1);
        const day = curr.getDay();
        if (day !== 0 && day !== 6) added++;
      }
    } else {
      curr.setDate(curr.getDate() + target);
    }
    return curr;
  }

  function getDaysBetween(d1, d2, calendarType = "calendar") {
    if (!d1 || !d2) return 0;
    const start = new Date(Math.min(d1.getTime(), d2.getTime()));
    const end = new Date(Math.max(d1.getTime(), d2.getTime()));
    const sign = d2 >= d1 ? 1 : -1;

    if (calendarType === "working") {
      let count = 0;
      let cur = new Date(start.getTime());
      while (cur < end) {
        cur.setDate(cur.getDate() + 1);
        const day = cur.getDay();
        if (day !== 0 && day !== 6) count++;
      }
      return sign * count;
    } else {
      const diffMs = end.getTime() - start.getTime();
      return sign * Math.round(diffMs / (1000 * 60 * 60 * 24));
    }
  }

  function getCurrency() {
    return (window.projectState && window.projectState.settings && window.projectState.settings.currency) || "₹";
  }

  function formatMoney(amount) {
    if (amount === null || amount === undefined || isNaN(amount)) return "—";
    const curr = getCurrency();
    return `${curr} ${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  // ---------------------------------------------------------
  // 1. Baseline Management (Stage 5)
  // ---------------------------------------------------------
  function setBaseline(name = null, customStartDate = null) {
    if (!window.projectState) return null;
    const acts = (window.projectState.activities || []).map(a => ({
      ...a,
      predecessors: [...(a.predecessors || [])]
    }));

    if (!acts.length) {
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("Cannot create baseline: Project has no activities.", "error");
      } else if (typeof alert === "function") {
        try { alert("Cannot create baseline: Project has no activities."); } catch (_) {}
      }
      return null;
    }

    // Run PERT CPM calculation on current activities to get planned schedule
    let computed = null;
    if (typeof compute === "function") {
      computed = compute(acts);
    }
    const cpmActs = (computed && computed.valid) ? computed.activities : acts;

    if (customStartDate) {
      if (!window.projectState.settings) window.projectState.settings = {};
      window.projectState.settings.startDate = customStartDate;
      const startInput = document.getElementById("projectStartDate");
      if (startInput) startInput.value = customStartDate;
    }

    const projStart = parseDate(customStartDate || window.projectState.settings?.startDate) || new Date();
    const calType = window.projectState.settings?.calendarType || "calendar";

    const snapshotActivities = cpmActs.map(a => {
      const src = acts.find(x => x.id === (a.id || a.act)) || a;
      const aCost = Number(src.a_cost ?? a.a_cost) || 0;
      const mCost = Number(src.m_cost ?? a.m_cost) || 0;
      const bCost = Number(src.b_cost ?? a.b_cost) || 0;
      const teCost = (aCost + 4 * mCost + bCost) / 6;
      const teDur = a.te !== undefined ? a.te : (((Number(a.a) || 0) + 4 * (Number(a.m) || 0) + (Number(a.b) || 0)) / 6);
      const es = a.es !== undefined ? a.es : 0;
      const ef = a.ef !== undefined ? a.ef : (es + teDur);

      const plannedStart = addProjectDays(projStart, es, calType);
      const plannedFinish = addProjectDays(projStart, ef, calType);

      return {
        id: a.id || a.act,
        description: a.description || a.desc || "",
        teDuration: teDur,
        teCost: teCost,
        a_cost: aCost, m_cost: mCost, b_cost: bCost,
        a: a.a, m: a.m, b: a.b,
        predecessors: a.predecessors || a.preds || [],
        es: es,
        ef: ef,
        plannedStartStr: formatDateIso(plannedStart),
        plannedFinishStr: formatDateIso(plannedFinish),
        isCritical: !!a.critical
      };
    });

    const totalExpectedCost = snapshotActivities.reduce((acc, a) => acc + a.teCost, 0);
    const projectFinishDay = Math.max(...snapshotActivities.map(a => a.ef), 0);
    const plannedProjectFinish = addProjectDays(projStart, projectFinishDay, calType);

    const versionNum = (window.projectState.baselines || []).length + 1;
    const baselineObj = {
      id: "base_" + Date.now(),
      version: versionNum,
      name: name || `Baseline v${versionNum} (${formatDateIso(new Date())})`,
      createdAt: new Date().toISOString(),
      snapshot: {
        totalTe: projectFinishDay,
        bac: totalExpectedCost,
        startDate: formatDateIso(projStart),
        finishDate: formatDateIso(plannedProjectFinish),
        calendarType: calType,
        activities: snapshotActivities,
        criticalPath: computed?.criticalPath || []
      }
    };

    if (!Array.isArray(window.projectState.baselines)) {
      window.projectState.baselines = [];
    }
    window.projectState.baselines.push(baselineObj);
    window.projectState.activeBaselineId = baselineObj.id;

    renderEvmWorkspace();
    return baselineObj;
  }

  function getActiveBaseline() {
    const list = window.projectState?.baselines || [];
    if (!list.length) return null;
    const activeId = window.projectState?.activeBaselineId;
    return list.find(b => b.id === activeId) || list[list.length - 1];
  }

  // ---------------------------------------------------------
  // 2. Status Updates Management (Stage 5)
  // ---------------------------------------------------------
  function createStatusUpdate(statusDateStr, notes = "") {
    const baseline = getActiveBaseline();
    if (!baseline) {
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("Please set a Project Baseline first before recording a Status Update.", "error");
      } else if (typeof alert === "function") {
        try { alert("Please set a Project Baseline first before recording a Status Update."); } catch (_) {}
      }
      return null;
    }

    const statusDate = parseDate(statusDateStr) || new Date();
    const acts = baseline.snapshot.activities || [];

    // Copy previous update's progress if available, else 0%
    const prevUpdate = getLatestStatusUpdate();
    const prevMap = {};
    if (prevUpdate && prevUpdate.activities) {
      prevUpdate.activities.forEach(a => { prevMap[a.id] = a; });
    }

    const activityRecords = acts.map(a => {
      const p = prevMap[a.id] || {};
      return {
        id: a.id,
        percentComplete: p.percentComplete || 0,
        actualStart: p.actualStart || null,
        actualFinish: p.actualFinish || null,
        actualCost: p.actualCost || 0,
        remainingDurationOverride: p.remainingDurationOverride ?? null,
        note: p.note || ""
      };
    });

    const updateObj = {
      id: "update_" + Date.now(),
      baselineId: baseline.id,
      statusDate: formatDateIso(statusDate),
      createdAt: new Date().toISOString(),
      notes: notes,
      activities: activityRecords,
      summary: {}
    };

    if (!Array.isArray(window.projectState.statusUpdates)) {
      window.projectState.statusUpdates = [];
    }
    window.projectState.statusUpdates.push(updateObj);
    window.projectState.activeStatusUpdateId = updateObj.id;

    // Recalculate EVM
    calculateEvmMetrics(baseline, updateObj);
    renderEvmWorkspace();
    return updateObj;
  }

  function getActiveStatusUpdate() {
    const list = window.projectState?.statusUpdates || [];
    if (!list.length) return null;
    const activeId = window.projectState?.activeStatusUpdateId;
    return list.find(u => u.id === activeId) || list[list.length - 1];
  }

  function getLatestStatusUpdate() {
    const list = window.projectState?.statusUpdates || [];
    if (!list.length) return null;
    return [...list].sort((a, b) => new Date(a.statusDate) - new Date(b.statusDate))[list.length - 1];
  }

  function deleteStatusUpdate(id) {
    if (!window.projectState || !Array.isArray(window.projectState.statusUpdates)) return;
    window.projectState.statusUpdates = window.projectState.statusUpdates.filter(u => u.id !== id);
    if (window.projectState.activeStatusUpdateId === id) {
      window.projectState.activeStatusUpdateId = window.projectState.statusUpdates[window.projectState.statusUpdates.length - 1]?.id || null;
    }
    const b = getActiveBaseline();
    const u = getActiveStatusUpdate();
    if (b && u) calculateEvmMetrics(b, u);
    renderEvmWorkspace();
  }

  // ---------------------------------------------------------
  // 3. Validation Logic (Section 2.2)
  // ---------------------------------------------------------
  function validateStatusUpdate(update, baseline, projectStartDate) {
    const errors = [];
    const warnings = [];
    const actErrors = {};

    const projStart = parseDate(projectStartDate) || (baseline ? parseDate(baseline.snapshot?.startDate) : null);
    const statusDate = parseDate(update.statusDate);

    if (projStart && statusDate && statusDate < projStart) {
      errors.push(`Status date (${update.statusDate}) cannot precede project start date (${formatDateIso(projStart)}).`);
    }

    const completedActIds = new Set();
    const startedActIds = new Set();

    (update.activities || []).forEach(act => {
      const errs = [];
      const pct = Number(act.percentComplete);

      if (isNaN(pct) || pct < 0 || pct > 100) {
        errs.push("% Complete must be between 0 and 100.");
      }

      const cost = Number(act.actualCost);
      if (isNaN(cost) || cost < 0) {
        errs.push("Actual Cost cannot be negative.");
      }

      const sDate = act.actualStart ? parseDate(act.actualStart) : null;
      const fDate = act.actualFinish ? parseDate(act.actualFinish) : null;

      if (sDate && fDate && fDate < sDate) {
        errs.push(`Actual Finish (${act.actualFinish}) cannot be before Actual Start (${act.actualStart}).`);
      }

      if (pct >= 100) {
        if (!act.actualFinish) {
          errs.push("100% complete requires an Actual Finish date.");
        }
        completedActIds.add(act.id);
        startedActIds.add(act.id);
      } else if (pct > 0 || act.actualStart) {
        startedActIds.add(act.id);
      }

      if (errs.length) {
        actErrors[act.id] = errs;
        errors.push(...errs.map(e => `${act.id}: ${e}`));
      }
    });

    // Successor dependency check: successor complete before predecessors started
    const baseActs = baseline?.snapshot?.activities || [];
    baseActs.forEach(bAct => {
      const isComplete = completedActIds.has(bAct.id);
      if (isComplete && bAct.predecessors && bAct.predecessors.length > 0) {
        bAct.predecessors.forEach(pId => {
          if (!startedActIds.has(pId)) {
            warnings.push(`Successor "${bAct.id}" is marked Complete, but predecessor "${pId}" has not started yet.`);
          }
        });
      }
    });

    return { isValid: errors.length === 0, errors, warnings, actErrors };
  }

  // ---------------------------------------------------------
  // 4. Deterministic Earned Value Management (EVM) Core (Stage 6)
  // ---------------------------------------------------------
  function calculateEvmMetrics(baseline, statusUpdate) {
    if (!baseline || !statusUpdate) return null;

    const baseSnapshot = baseline.snapshot;
    const baseActs = baseSnapshot.activities || [];
    const updateActs = statusUpdate.activities || [];
    const calType = baseSnapshot.calendarType || "calendar";
    const statusDate = parseDate(statusUpdate.statusDate) || new Date();
    const updateMap = {};
    updateActs.forEach(u => { updateMap[u.id] = u; });

    let totalBAC = 0;
    let totalPV = 0;
    let totalEV = 0;
    let totalAC = 0;

    const activityEvm = baseActs.map(a => {
      const u = updateMap[a.id] || { percentComplete: 0, actualCost: 0 };
      const bac = a.teCost;
      totalBAC += bac;

      // Planned % complete at status date (linear between plannedStart and plannedFinish)
      const pStart = parseDate(a.plannedStartStr);
      const pFinish = parseDate(a.plannedFinishStr);
      let plannedPct = 0;

      if (pStart && pFinish) {
        if (statusDate <= pStart) {
          plannedPct = 0;
        } else if (statusDate >= pFinish) {
          plannedPct = 100;
        } else {
          const totalDur = Math.max(1, getDaysBetween(pStart, pFinish, calType));
          const elapsed = Math.max(0, getDaysBetween(pStart, statusDate, calType));
          plannedPct = Math.min(100, Math.max(0, (elapsed / totalDur) * 100));
        }
      }

      const actualPct = Math.min(100, Math.max(0, Number(u.percentComplete) || 0));
      const pv = bac * (plannedPct / 100);
      const ev = bac * (actualPct / 100);
      const ac = Number(u.actualCost) || 0;

      totalPV += pv;
      totalEV += ev;
      totalAC += ac;

      const actSV = ev - pv;
      const actCV = ev - ac;
      const actSPI = pv > 0 ? (ev / pv) : (actualPct === plannedPct ? 1.0 : null);
      const actCPI = ac > 0 ? (ev / ac) : (ev === 0 ? 1.0 : null);

      // Remaining duration calculation
      const teDur = Number(a.teDuration) || 0;
      const remainingDur = u.remainingDurationOverride !== null && u.remainingDurationOverride !== undefined && u.remainingDurationOverride !== ""
        ? Number(u.remainingDurationOverride)
        : (actualPct >= 100 ? 0 : Math.max(0, Math.round(teDur * (1 - actualPct / 100) * 10) / 10));

      // Determine activity status badge
      let statusBadge = "Not Started";
      let statusCls = "sum-low";

      const actStart = u.actualStart ? parseDate(u.actualStart) : null;
      const actFinish = u.actualFinish ? parseDate(u.actualFinish) : null;

      const isLateStart = !!(actStart && pStart && actStart > pStart);
      const isLateFinish = !!(actFinish && pFinish && actFinish > pFinish);
      const isPastPlannedFinish = !!(pFinish && statusDate > pFinish);

      if (actualPct >= 100) {
        if (isLateFinish || (actFinish && pFinish && actFinish > pFinish)) {
          statusBadge = "Completed Late";
          statusCls = "critical-yes";
        } else {
          statusBadge = "Complete";
          statusCls = "critical-no";
        }
      } else if (actualPct > 0 || actStart) {
        // Activity has started or has progress
        if (isLateStart || isLateFinish || isPastPlannedFinish || actualPct < (plannedPct - 5)) {
          statusBadge = "Late";
          statusCls = "critical-yes";
        } else if (actualPct > (plannedPct + 5) && !isLateStart) {
          statusBadge = "Ahead";
          statusCls = "sum-high";
        } else {
          statusBadge = "In Progress";
          statusCls = "sum-mid";
        }
      } else {
        // 0% complete and not started
        if ((pStart && statusDate > pStart) || isLateStart) {
          statusBadge = "Late";
          statusCls = "critical-yes";
        } else {
          statusBadge = "Not Started";
          statusCls = "sum-low";
        }
      }

      return {
        id: a.id,
        description: a.description,
        teDuration: teDur,
        bac,
        plannedPct,
        actualPct,
        remainingDuration: remainingDur,
        remainingDurationOverride: u.remainingDurationOverride ?? null,
        pv,
        ev,
        ac,
        sv: actSV,
        cv: actCV,
        spi: actSPI,
        cpi: actCPI,
        plannedStartStr: a.plannedStartStr,
        plannedFinishStr: a.plannedFinishStr,
        actualStart: u.actualStart,
        actualFinish: u.actualFinish,
        statusBadge,
        statusCls
      };
    });

    const sv = totalEV - totalPV;
    const cv = totalEV - totalAC;

    // Guard divide-by-zero
    const spi = totalPV > 0 ? (totalEV / totalPV) : (totalEV === 0 ? 1.0 : null);
    const cpi = totalAC > 0 ? (totalEV / totalAC) : (totalEV === 0 ? 1.0 : null);

    // EAC calculation methods
    // 1. Standard: BAC / CPI
    // 2. Additive: AC + (BAC - EV)
    // 3. Composite: AC + (BAC - EV) / (0.8 * CPI + 0.2 * SPI)
    const eacMethod = window.projectState?.settings?.eacMethod || "cpi";
    let eac = totalBAC;
    if (eacMethod === "additive") {
      eac = totalAC + (totalBAC - totalEV);
    } else if (eacMethod === "composite") {
      const eff = (cpi !== null && spi !== null) ? (0.8 * cpi + 0.2 * spi) : (cpi || spi || 1);
      eac = eff > 0 ? totalAC + ((totalBAC - totalEV) / eff) : totalBAC;
    } else {
      // Default: BAC / CPI
      eac = (cpi !== null && cpi > 0) ? (totalBAC / cpi) : (totalAC + Math.max(0, totalBAC - totalEV));
    }

    const etc = Math.max(0, eac - totalAC);
    const vac = totalBAC - eac;

    // TCPI = (BAC - EV) / (BAC - AC)
    const tcpiDenom = totalBAC - totalAC;
    const tcpi = tcpiDenom > 0 ? Math.max(0, (totalBAC - totalEV) / tcpiDenom) : null;

    // Overall project % complete
    const overallProgress = totalBAC > 0 ? (totalEV / totalBAC) * 100 : 0;

    // Status interpretation text & badge class
    let scheduleStatus = "On Plan";
    let scheduleCls = "status-good";
    if (spi !== null) {
      if (spi >= EVM_THRESHOLDS.GOOD) { scheduleStatus = "Ahead / On Plan"; scheduleCls = "status-good"; }
      else if (spi >= EVM_THRESHOLDS.WARNING) { scheduleStatus = "Minor Schedule Slip"; scheduleCls = "status-warning"; }
      else { scheduleStatus = "Behind Schedule"; scheduleCls = "status-danger"; }
    }

    let costStatus = "On Plan";
    let costCls = "status-good";
    if (cpi !== null) {
      if (cpi >= EVM_THRESHOLDS.GOOD) { costStatus = "Under / On Budget"; costCls = "status-good"; }
      else if (cpi >= EVM_THRESHOLDS.WARNING) { costStatus = "Minor Budget Overrun"; costCls = "status-warning"; }
      else { costStatus = "Over Budget"; costCls = "status-danger"; }
    }

    const metrics = {
      bac: totalBAC,
      pv: totalPV,
      ev: totalEV,
      ac: totalAC,
      sv,
      cv,
      spi,
      cpi,
      eac,
      etc,
      vac,
      tcpi,
      overallProgress,
      scheduleStatus,
      scheduleCls,
      costStatus,
      costCls,
      activities: activityEvm
    };

    statusUpdate.summary = {
      overallProgress,
      spi,
      cpi,
      eac,
      cv,
      sv
    };

    window.projectState.evm = {
      latest: metrics,
      history: window.projectState.statusUpdates.map(u => ({
        id: u.id,
        date: u.statusDate,
        summary: u.summary || {},
        notes: u.notes || ""
      }))
    };

    return metrics;
  }

  // ---------------------------------------------------------
  // 5. Probabilistic Conditional Monte Carlo Re-forecast (Stage 7)
  // ---------------------------------------------------------
  function runProbabilisticReforecast(baseline, statusUpdate, simCount = 1000) {
    if (!baseline || !statusUpdate) return null;

    const baseSnapshot = baseline.snapshot;
    const calType = baseSnapshot.calendarType || "calendar";
    const statusDate = parseDate(statusUpdate.statusDate) || new Date();
    const projStart = parseDate(baseSnapshot.startDate) || new Date();
    const statusDay = Math.max(0, getDaysBetween(projStart, statusDate, calType));

    const updateMap = {};
    (statusUpdate.activities || []).forEach(u => { updateMap[u.id] = u; });

    // Build network with remaining durations and conditional constraints
    const acts = baseSnapshot.activities.map(a => {
      const u = updateMap[a.id] || { percentComplete: 0, actualCost: 0 };
      const pct = Math.min(100, Math.max(0, Number(u.percentComplete) || 0));
      const aCost = Number(a.a_cost) || 0;
      const mCost = Number(a.m_cost) || 0;
      const bCost = Number(a.b_cost) || 0;

      const actA = Number(a.a) || 0;
      const actM = Number(a.m) || 0;
      const actB = Number(a.b) || 0;

      let isComplete = pct >= 100;
      let actualDuration = null;

      if (isComplete && u.actualStart && u.actualFinish) {
        const sD = parseDate(u.actualStart);
        const fD = parseDate(u.actualFinish);
        actualDuration = Math.max(0, getDaysBetween(sD, fD, calType));
      }

      return {
        id: a.id,
        predecessors: a.predecessors || [],
        isComplete,
        actualDuration,
        pct,
        a: actA, m: actM, b: actB,
        a_cost: aCost, m_cost: mCost, b_cost: bCost,
        remainingOverride: u.remainingDurationOverride,
        actualCost: Number(u.actualCost) || 0
      };
    });

    const forecastDurations = [];
    const forecastCosts = [];

    // Topological order
    let order = [];
    try {
      if (typeof topo === "function") {
        order = topo(acts);
      } else {
        order = acts.map(a => a.id);
      }
    } catch (_) {
      order = acts.map(a => a.id);
    }

    const actMap = {};
    acts.forEach(a => { actMap[a.id] = a; });

    for (let s = 0; s < simCount; s++) {
      let simTotalCost = 0;
      const efMap = {};

      order.forEach(id => {
        const a = actMap[id];
        let dur = 0;
        let costVal = 0;

        if (a.isComplete) {
          // Completed: fixed duration and actual cost
          dur = a.actualDuration !== null ? a.actualDuration : ((a.a + 4 * a.m + a.b) / 6);
          costVal = a.actualCost;
        } else if (a.pct > 0) {
          // In progress: remaining fraction of duration and cost
          if (a.remainingOverride !== null && a.remainingOverride !== undefined && a.remainingOverride !== "") {
            dur = Number(a.remainingOverride);
          } else {
            const rawDur = typeof randomDurationFast === "function" ? randomDurationFast(a.a, a.m, a.b) : ((a.a + 4 * a.m + a.b) / 6);
            dur = rawDur * (1 - a.pct / 100);
          }
          const rawCost = typeof randomDurationFast === "function" ? randomDurationFast(a.a_cost, a.m_cost, a.b_cost) : ((a.a_cost + 4 * a.m_cost + a.b_cost) / 6);
          costVal = a.actualCost + rawCost * (1 - a.pct / 100);
        } else {
          // Not started: sampled normally
          dur = typeof randomDurationFast === "function" ? randomDurationFast(a.a, a.m, a.b) : ((a.a + 4 * a.m + a.b) / 6);
          costVal = typeof randomDurationFast === "function" ? randomDurationFast(a.a_cost, a.m_cost, a.b_cost) : ((a.a_cost + 4 * a.m_cost + a.b_cost) / 6);
        }

        const maxPredEf = a.predecessors.length ? Math.max(...a.predecessors.map(p => efMap[p] || 0)) : 0;
        // Non-completed activities cannot start before status date
        const es = a.isComplete ? Math.max(0, maxPredEf) : Math.max(statusDay, maxPredEf);
        const ef = es + Math.max(0, dur);
        efMap[id] = ef;
        simTotalCost += costVal;
      });

      const totalProjectDur = Math.max(...Object.values(efMap), 0);
      forecastDurations.push(totalProjectDur);
      forecastCosts.push(simTotalCost);
    }

    forecastDurations.sort((a, b) => a - b);
    forecastCosts.sort((a, b) => a - b);

    const medianDur = forecastDurations[Math.floor(simCount * 0.5)];
    const p90Dur = forecastDurations[Math.floor(simCount * 0.9)];
    const p50Cost = forecastCosts[Math.floor(simCount * 0.5)];
    const p90Cost = forecastCosts[Math.floor(simCount * 0.9)];

    const baselineFinishDays = baseSnapshot.totalTe || 0;
    const probFinishOnTime = (forecastDurations.filter(d => d <= baselineFinishDays).length / simCount) * 100;
    const probWithinBudget = (forecastCosts.filter(c => c <= baseSnapshot.bac).length / simCount) * 100;

    const forecastFinishDate = addProjectDays(projStart, medianDur, calType);
    const slipDays = medianDur - baselineFinishDays;

    return {
      medianDur,
      p90Dur,
      forecastFinishDateStr: formatDateIso(forecastFinishDate),
      slipDays,
      probFinishOnTime,
      p50Cost,
      p90Cost,
      probWithinBudget,
      forecastDurations,
      forecastCosts
    };
  }

  // ---------------------------------------------------------
  // 6. Quick Actions
  // ---------------------------------------------------------
  function markActivity(id, pct) {
    const update = getActiveStatusUpdate();
    if (!update) return;
    const target = (update.activities || []).find(a => a.id === id);
    if (!target) return;

    target.percentComplete = pct;
    if (pct >= 100) {
      if (!target.actualFinish) target.actualFinish = update.statusDate || formatDateIso(new Date());
      if (!target.actualStart) {
        const baseline = getActiveBaseline();
        const baseAct = baseline?.snapshot?.activities?.find(b => b.id === id);
        target.actualStart = baseAct?.plannedStartStr || update.statusDate || formatDateIso(new Date());
      }
    } else if (pct === 0) {
      target.actualFinish = null;
    }

    const baseline = getActiveBaseline();
    if (baseline) calculateEvmMetrics(baseline, update);
    renderEvmWorkspace();
  }

  function copyFromPreviousUpdate() {
    const currentUpdate = getActiveStatusUpdate();
    if (!currentUpdate) return;
    const updates = window.projectState?.statusUpdates || [];
    const sorted = [...updates].sort((a, b) => new Date(a.statusDate) - new Date(b.statusDate));
    const curIdx = sorted.findIndex(u => u.id === currentUpdate.id);
    const prev = curIdx > 0 ? sorted[curIdx - 1] : (sorted.length > 1 ? sorted[0] : null);

    if (!prev || !prev.activities) {
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("No previous status update available to copy from.", "info");
      }
      return;
    }

    const prevMap = {};
    prev.activities.forEach(a => { prevMap[a.id] = a; });
    currentUpdate.activities.forEach(a => {
      const p = prevMap[a.id];
      if (p) {
        a.percentComplete = p.percentComplete;
        a.actualStart = p.actualStart;
        a.actualFinish = p.actualFinish;
        a.actualCost = p.actualCost;
        a.remainingDurationOverride = p.remainingDurationOverride;
      }
    });

    const baseline = getActiveBaseline();
    if (baseline) calculateEvmMetrics(baseline, currentUpdate);
    renderEvmWorkspace();
    if (typeof showProjectsNotice === "function") {
      showProjectsNotice(`Copied progress from previous update (${prev.statusDate}).`, "success");
    }
  }

  function setEacMethod(method) {
    if (window.projectState) {
      if (!window.projectState.settings) window.projectState.settings = {};
      window.projectState.settings.eacMethod = method;
    }
    const baseline = getActiveBaseline();
    const update = getActiveStatusUpdate();
    if (baseline && update) {
      calculateEvmMetrics(baseline, update);
      renderEvmWorkspace();
    }
  }

  // ---------------------------------------------------------
  // 7. Render Progress & EVM Workspace (UI)
  // ---------------------------------------------------------
  function renderEvmWorkspace() {
    const container = document.getElementById("evmModeContainer");
    if (!container) return;

    const baseline = getActiveBaseline();
    const update = getActiveStatusUpdate();
    const baselines = window.projectState?.baselines || [];
    const updates = window.projectState?.statusUpdates || [];
    const eacMethod = window.projectState?.settings?.eacMethod || "cpi";

    // Calculate metrics & validations
    let metrics = null;
    let forecast = null;
    let validation = { isValid: true, errors: [], warnings: [], actErrors: {} };

    if (baseline && update) {
      metrics = calculateEvmMetrics(baseline, update);
      forecast = runProbabilisticReforecast(baseline, update, 500);
      validation = validateStatusUpdate(update, baseline, window.projectState?.settings?.startDate);
    }

    container.innerHTML = `
      <!-- Baseline & Update Toolbar -->
      <div class="card">
        <div class="cardhead" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div>
            <h2>1. Project Baselines & Status Updates</h2>
            <p>Freeze project plan snapshots and record actual progress snapshots over time.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="primary" onclick="pertEvm.openNewBaselineModal()">📌 Set New Baseline</button>
            <button class="secondary" onclick="pertEvm.openNewUpdateModal()">📝 Record Status Update</button>
            <button class="secondary" onclick="pertExcel.openImport('updates')">📂 Import Updates CSV / Excel</button>
            <button class="secondary" onclick="pertExcel.downloadUpdatesTemplate()">⬇ Updates Template</button>
            ${update && updates.length > 1 ? `<button class="secondary" onclick="pertEvm.copyFromPreviousUpdate()" title="Copy progress from the immediately preceding update">📋 Copy from Previous</button>` : ""}
          </div>
        </div>
        <div class="content">
          <div style="display:flex;gap:20px;flex-wrap:wrap;align-items:center;background:#f8fafc;padding:12px 16px;border-radius:10px;border:1px solid #e2e8f0;">
            <div>
              <label style="font-size:12px;font-weight:700;color:#64748b;display:block;margin-bottom:4px;">Active Baseline:</label>
              <select id="activeBaselineSelect" onchange="pertEvm.selectBaseline(this.value)" style="padding:6px 12px;border-radius:6px;border:1px solid #cbd5e1;font-weight:700;">
                ${baselines.length ? baselines.map(b => `<option value="${b.id}" ${b.id === baseline?.id ? "selected" : ""}>${b.name}</option>`).join("") : `<option value="">No Baselines Created Yet</option>`}
              </select>
            </div>
            <div>
              <label style="font-size:12px;font-weight:700;color:#64748b;display:block;margin-bottom:4px;">Current Status Update Date:</label>
              <select id="activeUpdateSelect" onchange="pertEvm.selectUpdate(this.value)" style="padding:6px 12px;border-radius:6px;border:1px solid #cbd5e1;font-weight:700;">
                ${updates.length ? updates.map(u => `<option value="${u.id}" ${u.id === update?.id ? "selected" : ""}>Status Date: ${u.statusDate} (Progress: ${(u.summary?.overallProgress || 0).toFixed(0)}%)</option>`).join("") : `<option value="">No Status Updates Yet</option>`}
              </select>
            </div>
            <div>
              <label style="font-size:12px;font-weight:700;color:#64748b;display:block;margin-bottom:4px;">EAC Calculation Method:</label>
              <select id="evmEacMethodSelect" onchange="pertEvm.setEacMethod(this.value)" style="padding:6px 12px;border-radius:6px;border:1px solid #cbd5e1;font-weight:600;">
                <option value="cpi" ${eacMethod === "cpi" ? "selected" : ""}>Standard (BAC / CPI)</option>
                <option value="additive" ${eacMethod === "additive" ? "selected" : ""}>Additive (AC + BAC - EV)</option>
                <option value="composite" ${eacMethod === "composite" ? "selected" : ""}>Composite (0.8·CPI + 0.2·SPI)</option>
              </select>
            </div>
            ${baseline ? `<div style="margin-left:auto;font-size:13px;color:#475569;">Baseline Budget (BAC): <b style="color:#0f766e;">${formatMoney(baseline.snapshot.bac)}</b> | Planned Finish: <b>${baseline.snapshot.finishDate}</b></div>` : ""}
          </div>
        </div>
      </div>

      <!-- Validation Error/Warning Banner -->
      ${validation.errors.length > 0 ? `
        <div style="background:#fef2f2;border:1px solid #fecaca;color:#991b1b;padding:12px 18px;border-radius:8px;margin-bottom:18px;">
          <strong>⚠️ Validation Errors in Status Update:</strong>
          <ul style="margin:6px 0 0 20px;padding:0;font-size:13px;">
            ${validation.errors.map(e => `<li>${e}</li>`).join("")}
          </ul>
        </div>
      ` : ""}
      ${validation.warnings.length > 0 ? `
        <div style="background:#fffbeb;border:1px solid #fde68a;color:#92400e;padding:10px 16px;border-radius:8px;margin-bottom:18px;font-size:13px;">
          <strong>ℹ️ Predecessor Dependency Warnings:</strong>
          <ul style="margin:4px 0 0 20px;padding:0;">
            ${validation.warnings.map(w => `<li>${w}</li>`).join("")}
          </ul>
        </div>
      ` : ""}

      ${!baseline ? `
        <div class="card" style="text-align:center;padding:50px 20px;">
          <div style="font-size:48px;margin-bottom:12px;">📌</div>
          <h3>No Project Baseline Set</h3>
          <p style="color:#64748b;max-width:500px;margin:auto;margin-bottom:20px;">A baseline freezes your activity network, durations, and costs as the reference standard to measure progress against.</p>
          <button class="primary" onclick="pertEvm.openNewBaselineModal()">Set Baseline Now</button>
        </div>
      ` : !update ? `
        <div class="card" style="text-align:center;padding:50px 20px;">
          <div style="font-size:48px;margin-bottom:12px;">📝</div>
          <h3>Baseline Set: "${baseline.name}"</h3>
          <p style="color:#64748b;max-width:500px;margin:auto;margin-bottom:20px;">Record your first Status Update with current activity progress (% complete, actual dates & costs) to generate EVM metrics.</p>
          <button class="primary" onclick="pertEvm.openNewUpdateModal()">Record First Status Update</button>
        </div>
      ` : `
        <!-- EVM KPI CARDS -->
        <div class="card">
          <div class="cardhead" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;">
            <div>
              <h2>2. Earned Value Performance Dashboard</h2>
              <p>Standard ANSI/EIA-748 Earned Value Management metrics measuring schedule & cost efficiency as of <b>${update.statusDate}</b>.</p>
            </div>
            <div style="display:flex;gap:8px;">
              <span class="${metrics.scheduleCls}" style="padding:6px 12px;border-radius:20px;font-weight:700;font-size:12px;">Schedule: ${metrics.scheduleStatus}</span>
              <span class="${metrics.costCls}" style="padding:6px 12px;border-radius:20px;font-weight:700;font-size:12px;">Cost: ${metrics.costStatus}</span>
            </div>
          </div>
          <div class="content">
            <div class="stats" style="grid-template-columns:repeat(6, 1fr);">
              <div class="stat"><div class="label">BAC (Budget at Completion)</div><div class="value" style="font-size:18px;">${formatMoney(metrics.bac)}</div></div>
              <div class="stat"><div class="label">PV (Planned Value)</div><div class="value" style="font-size:18px;color:#2563eb;">${formatMoney(metrics.pv)}</div></div>
              <div class="stat"><div class="label">EV (Earned Value)</div><div class="value" style="font-size:18px;color:#0f766e;">${formatMoney(metrics.ev)}</div></div>
              <div class="stat"><div class="label">AC (Actual Cost)</div><div class="value" style="font-size:18px;color:#b91c1c;">${formatMoney(metrics.ac)}</div></div>
              <div class="stat"><div class="label">SV (Schedule Variance)</div><div class="value" style="font-size:18px;color:${metrics.sv >= 0 ? "#15803d" : "#b91c1c"};">${formatMoney(metrics.sv)}</div></div>
              <div class="stat"><div class="label">CV (Cost Variance)</div><div class="value" style="font-size:18px;color:${metrics.cv >= 0 ? "#15803d" : "#b91c1c"};">${formatMoney(metrics.cv)}</div></div>
              <div class="stat"><div class="label">SPI (Schedule Perf. Index)</div><div class="value" style="font-size:22px;color:${metrics.spi !== null ? (metrics.spi >= 0.95 ? "#15803d" : metrics.spi >= 0.85 ? "#b45309" : "#b91c1c") : "#64748b"};" title="${metrics.spi !== null ? `SPI = EV / PV = ${formatMoney(metrics.ev)} / ${formatMoney(metrics.pv)}` : 'SPI is n/a: Planned Value (PV) is ₹0.00 because the status date is on project Day 0 (before or at planned start). Create a new status update with a later date to calculate SPI.'}">${metrics.spi !== null ? metrics.spi.toFixed(2) : "n/a"}</div>${metrics.spi === null ? `<div style="font-size:10px;color:#94a3b8;margin-top:3px;">PV = ₹0 on Day 0</div>` : ""}</div>
              <div class="stat"><div class="label">CPI (Cost Perf. Index)</div><div class="value" style="font-size:22px;color:${metrics.cpi !== null ? (metrics.cpi >= 0.95 ? "#15803d" : metrics.cpi >= 0.85 ? "#b45309" : "#b91c1c") : "#64748b"};" title="${metrics.cpi !== null ? `CPI = EV / AC = ${formatMoney(metrics.ev)} / ${formatMoney(metrics.ac)}` : 'CPI is n/a: Actual Cost (AC) is ₹0.00. Enter actual money spent in the Actual Cost column in the Activity Progress table below, then click Save Progress Changes.'}">${metrics.cpi !== null ? metrics.cpi.toFixed(2) : "n/a"}</div>${metrics.cpi === null ? `<div style="font-size:10px;color:#94a3b8;margin-top:3px;">AC = ₹0 → enter cost below</div>` : ""}</div>
              <div class="stat"><div class="label">EAC (Estimate at Completion)</div><div class="value" style="font-size:18px;">${formatMoney(metrics.eac)}</div></div>
              <div class="stat"><div class="label">ETC (Estimate to Complete)</div><div class="value" style="font-size:18px;">${formatMoney(metrics.etc)}</div></div>
              <div class="stat"><div class="label">VAC (Variance at Completion)</div><div class="value" style="font-size:18px;color:${metrics.vac >= 0 ? "#15803d" : "#b91c1c"};">${formatMoney(metrics.vac)}</div></div>
              <div class="stat"><div class="label">TCPI (To-Complete Perf.)</div><div class="value" style="font-size:22px;">${metrics.tcpi !== null ? metrics.tcpi.toFixed(2) : "n/a"}</div></div>
            </div>
            ${(metrics.spi === null || metrics.cpi === null) ? `
              <div style="margin-top:12px;background:#fef9c3;border:1px solid #fde68a;border-radius:8px;padding:12px 16px;font-size:13px;color:#78350f;">
                <strong>ℹ️ Why are SPI / CPI showing n/a?</strong>
                <ul style="margin:6px 0 0 20px;padding:0;">
                  ${metrics.spi === null ? `<li><b>SPI n/a:</b> Planned Value (PV) = ₹0.00. The status date (<b>${update.statusDate}</b>) is on or before the project's planned start. PV = 0 when no work was scheduled yet, making SPI (= EV ÷ PV) mathematically undefined. <b>Fix: Create a new status update with a later date</b>, e.g. a date mid-way or at the planned finish.</li>` : ""}
                  ${metrics.cpi === null ? `<li><b>CPI n/a:</b> Actual Cost (AC) = ₹0.00. No actual spending has been recorded. <b>Fix: Enter actual costs in the Actual Cost column</b> in the Activity Progress table (Section 4) below, then click 💾 Save Progress Changes.</li>` : ""}
                </ul>
              </div>
            ` : ""}
          </div>
        </div>

        <!-- PROBABILISTIC FORECAST (Stage 7) -->
        ${forecast ? `
          <div class="card">
            <div class="cardhead">
              <h2>3. Probabilistic Re-Forecast & Slippage Risk</h2>
              <p>Conditional Monte Carlo simulation projecting project completion date and final cost based on actual progress (from status date forward).</p>
            </div>
            <div class="content">
              <div class="refs">
                <div class="ref ${forecast.slipDays <= 0 ? "green" : "red"}">
                  <b>Forecast Finish Date (P50)</b>
                  <strong>${forecast.forecastFinishDateStr}</strong>
                  <small>${forecast.slipDays > 0 ? `+${forecast.slipDays.toFixed(1)} days slip vs baseline` : "On schedule or ahead of baseline"}</small>
                </div>
                <div class="ref blue">
                  <b>Probability of Meeting Baseline Date</b>
                  <strong>${forecast.probFinishOnTime.toFixed(1)}%</strong>
                  <small>Confidence of completing by ${baseline.snapshot.finishDate}</small>
                </div>
                <div class="ref ${forecast.p50Cost <= baseline.snapshot.bac ? "green" : "red"}">
                  <b>Forecast Cost at Completion (P50)</b>
                  <strong>${formatMoney(forecast.p50Cost)}</strong>
                  <small>Probability of staying in budget: <b>${forecast.probWithinBudget.toFixed(1)}%</b></small>
                </div>
              </div>
            </div>
          </div>
        ` : ""}

        <!-- ACTIVITY PROGRESS TABLE (Editable) -->
        <div class="card">
          <div class="cardhead" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
            <div>
              <h2>4. Activity Progress & Actuals Table</h2>
              <p>Update % Complete, Actual Dates, Actual Costs, and Remaining Duration overrides for status snapshot <b>${update.statusDate}</b>.</p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <button class="secondary btn-xs" onclick="pertExcel.openImport('updates')">📂 Upload Updates CSV / Excel</button>
              <button class="secondary btn-xs" onclick="pertEvm.exportCurrentUpdate()">⬇ Download Update (.xlsx)</button>
              <button class="secondary btn-xs" onclick="pertExcel.downloadUpdatesTemplate()">⬇ Template</button>
              <span style="font-size:12px;color:#64748b;">💡 <em>Remaining duration = Beta sample scaled by remaining fraction, unless overridden.</em></span>
            </div>
          </div>
          <div class="content">
            <div class="wrap">
              <table>
                <thead>
                  <tr>
                    <th>Activity</th>
                    <th>Baseline Dates</th>
                    <th>% Complete</th>
                    <th>Quick Actions</th>
                    <th>Actual Start</th>
                    <th>Actual Finish</th>
                    <th>Actual Cost</th>
                    <th>Remaining Dur.</th>
                    <th>PV</th>
                    <th>EV</th>
                    <th>SPI</th>
                    <th>CPI</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${metrics.activities.map(a => {
                    const rowErrors = validation.actErrors[a.id] || [];
                    const hasError = rowErrors.length > 0;
                    return `
                      <tr style="${hasError ? 'background:#fff1f2;' : ''}">
                        <td>
                          <b>${a.id}</b>
                          ${hasError ? `<div style="color:#b91c1c;font-size:10px;font-weight:700;">${rowErrors[0]}</div>` : ''}
                        </td>
                        <td style="font-size:12px;color:#64748b;">${a.plannedStartStr} → ${a.plannedFinishStr}</td>
                        <td style="width:105px;">
                          <input type="number" min="0" max="100" step="any" class="progress-pct-input" data-id="${a.id}" value="${a.actualPct}">
                        </td>
                        <td style="white-space:nowrap;">
                          <button class="secondary btn-xs" style="padding:2px 6px;font-size:11px;" onclick="pertEvm.markActivity('${a.id}', 100)">100%</button>
                          <button class="secondary btn-xs" style="padding:2px 6px;font-size:11px;" onclick="pertEvm.markActivity('${a.id}', 0)">0%</button>
                        </td>
                        <td style="width:130px;">
                          <input type="date" class="actual-start-input" data-id="${a.id}" value="${a.actualStart || ""}">
                        </td>
                        <td style="width:130px;">
                          <input type="date" class="actual-finish-input" data-id="${a.id}" value="${a.actualFinish || ""}">
                        </td>
                        <td style="width:120px;">
                          <input type="number" min="0" step="any" class="actual-cost-input" data-id="${a.id}" value="${a.ac}">
                        </td>
                        <td style="width:110px;">
                          <input type="number" min="0" step="any" class="remaining-dur-input" data-id="${a.id}" placeholder="${a.remainingDuration.toFixed(1)}" value="${a.remainingDurationOverride !== null ? a.remainingDurationOverride : ""}">
                        </td>
                        <td>${formatMoney(a.pv)}</td>
                        <td style="font-weight:700;color:#0f766e;">${formatMoney(a.ev)}</td>
                        <td title="${a.spi !== null ? `SPI = EV (${formatMoney(a.ev)}) / PV (${formatMoney(a.pv)})` : 'Planned Value (PV) is ₹0.00 on this status date (Day 0). SPI is calculated once status date advances into the planned window.'}" style="font-weight:700;color:${a.spi !== null ? (a.spi >= 0.95 ? "#15803d" : a.spi >= 0.85 ? "#b45309" : "#b91c1c") : "#64748b"};">${a.spi !== null ? a.spi.toFixed(2) : "n/a"}</td>
                        <td title="${a.cpi !== null ? `CPI = EV (${formatMoney(a.ev)}) / AC (${formatMoney(a.ac)})` : 'Actual Cost (AC) is ₹0. Enter actual money spent in the Actual Cost input to calculate CPI.'}" style="font-weight:700;color:${a.cpi !== null ? (a.cpi >= 0.95 ? "#15803d" : a.cpi >= 0.85 ? "#b45309" : "#b91c1c") : "#64748b"};">${a.cpi !== null ? a.cpi.toFixed(2) : "n/a"}</td>
                        <td><span class="${a.statusCls}" style="padding:3px 8px;border-radius:4px;font-size:11px;">${a.statusBadge}</span></td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
            <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="secondary" onclick="pertExcel.openImport('updates')">📂 Import Updates CSV / Excel</button>
                <button class="secondary" onclick="pertEvm.exportCurrentUpdate()">⬇ Download Update (.xlsx)</button>
                <button class="secondary" onclick="pertExcel.downloadUpdatesTemplate()">⬇ Updates Template</button>
              </div>
              <button class="primary" onclick="pertEvm.saveActiveUpdate()">💾 Save Progress Changes</button>
            </div>
            ${(metrics.spi === null || metrics.cpi === null) ? `
              <div style="margin-top:12px;background:#fef9c3;border:1px solid #fde68a;border-radius:8px;padding:12px 16px;font-size:13px;color:#78350f;">
                <strong>ℹ️ Why are SPI / CPI showing n/a?</strong>
                <ul style="margin:6px 0 0 20px;padding:0;">
                  ${metrics.spi === null ? `<li><b>SPI n/a:</b> Planned Value (PV) = ₹0.00. The status date (<b>${update.statusDate}</b>) is on or before the project's planned start. PV = 0 when no work was scheduled yet, making SPI (= EV ÷ PV) mathematically undefined. <b>Fix: Create a new status update with a later date</b>, e.g. a date mid-way or at the planned finish.</li>` : ""}
                  ${metrics.cpi === null ? `<li><b>CPI n/a:</b> Actual Cost (AC) = ₹0.00. No actual spending has been recorded. <b>Fix: Enter actual costs in the Actual Cost column</b> in the Activity Progress table (Section 4) below, then click 💾 Save Progress Changes.</li>` : ""}
                </ul>
              </div>
            ` : ""}
          </div>
        </div>

        <!-- STATUS UPDATE HISTORY (Section 2.2) -->
        <div class="card">
          <div class="cardhead">
            <h2>5. Status Update History & Trend</h2>
            <p>Chronological record of status updates for this project.</p>
          </div>
          <div class="content">
            <div class="wrap">
              <table>
                <thead>
                  <tr>
                    <th>Status Date</th>
                    <th>Overall % Complete</th>
                    <th>SPI</th>
                    <th>CPI</th>
                    <th>EAC</th>
                    <th>Cost Variance</th>
                    <th>Notes</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${updates.map(u => {
                    const isSelected = u.id === update.id;
                    const s = u.summary || {};
                    return `
                      <tr style="${isSelected ? 'background:#eff6ff;font-weight:600;' : ''}">
                        <td><b>${u.statusDate}</b> ${isSelected ? ' <span style="color:#2563eb;font-size:11px;">(Current)</span>' : ''}</td>
                        <td>${(s.overallProgress || 0).toFixed(1)}%</td>
                        <td style="color:${s.spi >= 0.95 ? "#15803d" : s.spi >= 0.85 ? "#b45309" : "#b91c1c"};">${s.spi !== null && s.spi !== undefined ? Number(s.spi).toFixed(2) : "n/a"}</td>
                        <td style="color:${s.cpi >= 0.95 ? "#15803d" : s.cpi >= 0.85 ? "#b45309" : "#b91c1c"};">${s.cpi !== null && s.cpi !== undefined ? Number(s.cpi).toFixed(2) : "n/a"}</td>
                        <td>${formatMoney(s.eac)}</td>
                        <td style="color:${(s.cv || 0) >= 0 ? "#15803d" : "#b91c1c"};">${formatMoney(s.cv)}</td>
                        <td style="color:#64748b;font-size:12px;">${u.notes || "—"}</td>
                        <td>
                          ${!isSelected ? `<button class="secondary btn-xs" onclick="pertEvm.selectUpdate('${u.id}')">Select</button>` : ''}
                          ${updates.length > 1 ? `<button class="danger btn-xs" onclick="pertEvm.deleteStatusUpdate('${u.id}')">Delete</button>` : ''}
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
            ${(metrics.spi === null || metrics.cpi === null) ? `
              <div style="margin-top:12px;background:#fef9c3;border:1px solid #fde68a;border-radius:8px;padding:12px 16px;font-size:13px;color:#78350f;">
                <strong>ℹ️ Why are SPI / CPI showing n/a?</strong>
                <ul style="margin:6px 0 0 20px;padding:0;">
                  ${metrics.spi === null ? `<li><b>SPI n/a:</b> Planned Value (PV) = ₹0.00. The status date (<b>${update.statusDate}</b>) is on or before the project's planned start. PV = 0 when no work was scheduled yet, making SPI (= EV ÷ PV) mathematically undefined. <b>Fix: Create a new status update with a later date</b>, e.g. a date mid-way or at the planned finish.</li>` : ""}
                  ${metrics.cpi === null ? `<li><b>CPI n/a:</b> Actual Cost (AC) = ₹0.00. No actual spending has been recorded. <b>Fix: Enter actual costs in the Actual Cost column</b> in the Activity Progress table (Section 4) below, then click 💾 Save Progress Changes.</li>` : ""}
                </ul>
              </div>
            ` : ""}
          </div>
        </div>
      `}
    `;

    // Attach change listeners for progress inputs
    if (metrics && update) {
      const refreshRowEVM = (actId) => {
        const m = calculateEvmMetrics(baseline, update);
        if (!m) return;
        const aEvm = m.activities.find(x => x.id === actId);
        if (!aEvm) return;
        const allTrs = Array.from(container.querySelectorAll("tbody tr"));
        const tr = allTrs.find(r => r.querySelector(`[data-id="${actId}"]`));
        if (tr) {
          const cells = tr.querySelectorAll("td");
          if (cells[8]) cells[8].textContent = formatMoney(aEvm.pv);
          if (cells[9]) cells[9].textContent = formatMoney(aEvm.ev);
          if (cells[10]) {
            cells[10].textContent = aEvm.spi !== null ? aEvm.spi.toFixed(2) : "n/a";
            cells[10].title = aEvm.spi !== null ? `SPI = EV (${formatMoney(aEvm.ev)}) / PV (${formatMoney(aEvm.pv)})` : "Planned Value (PV) is ₹0.00 on this status date (Day 0). SPI is calculated once the status date advances into the planned window.";
            cells[10].style.color = aEvm.spi !== null ? (aEvm.spi >= 0.95 ? "#15803d" : aEvm.spi >= 0.85 ? "#b45309" : "#b91c1c") : "#64748b";
          }
          if (cells[11]) {
            cells[11].textContent = aEvm.cpi !== null ? aEvm.cpi.toFixed(2) : "n/a";
            cells[11].title = aEvm.cpi !== null ? `CPI = EV (${formatMoney(aEvm.ev)}) / AC (${formatMoney(aEvm.ac)})` : "Actual Cost is ₹0. Enter actual money spent in the Actual Cost column to calculate CPI.";
            cells[11].style.color = aEvm.cpi !== null ? (aEvm.cpi >= 0.95 ? "#15803d" : aEvm.cpi >= 0.85 ? "#b45309" : "#b91c1c") : "#64748b";
          }
          if (cells[12]) {
            cells[12].innerHTML = `<span class="${aEvm.statusCls}" style="padding:3px 8px;border-radius:4px;font-size:11px;">${aEvm.statusBadge}</span>`;
          }
        }
      };

      container.querySelectorAll(".progress-pct-input").forEach(inp => {
        const handler = e => {
          const actId = e.target.dataset.id;
          const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
          const target = update.activities.find(x => x.id === actId);
          if (target) {
            target.percentComplete = val;
            if (val >= 100 && !target.actualFinish) {
              target.actualFinish = update.statusDate || formatDateIso(new Date());
              const finishInp = container.querySelector(`.actual-finish-input[data-id="${actId}"]`);
              if (finishInp) finishInp.value = target.actualFinish;
            }
            refreshRowEVM(actId);
          }
        };
        inp.addEventListener("change", handler);
        inp.addEventListener("input", handler);
      });

      container.querySelectorAll(".actual-start-input").forEach(inp => {
        inp.addEventListener("change", e => {
          const actId = e.target.dataset.id;
          const target = update.activities.find(x => x.id === actId);
          if (target) {
            target.actualStart = e.target.value || null;
            refreshRowEVM(actId);
          }
        });
      });

      container.querySelectorAll(".actual-finish-input").forEach(inp => {
        inp.addEventListener("change", e => {
          const actId = e.target.dataset.id;
          const target = update.activities.find(x => x.id === actId);
          if (target) {
            target.actualFinish = e.target.value || null;
            refreshRowEVM(actId);
          }
        });
      });

      container.querySelectorAll(".actual-cost-input").forEach(inp => {
        const handler = e => {
          const actId = e.target.dataset.id;
          const target = update.activities.find(x => x.id === actId);
          if (target) {
            target.actualCost = Math.max(0, Number(e.target.value) || 0);
            refreshRowEVM(actId);
          }
        };
        inp.addEventListener("change", handler);
        inp.addEventListener("input", handler);
      });

      container.querySelectorAll(".remaining-dur-input").forEach(inp => {
        const handler = e => {
          const actId = e.target.dataset.id;
          const target = update.activities.find(x => x.id === actId);
          if (target) {
            const raw = e.target.value.trim();
            target.remainingDurationOverride = raw !== "" ? Math.max(0, Number(raw) || 0) : null;
            refreshRowEVM(actId);
          }
        };
        inp.addEventListener("change", handler);
        inp.addEventListener("input", handler);
      });
    }
  }

  // ---------------------------------------------------------
  // 8. Public Interface
  // ---------------------------------------------------------
  const pertEvm = {
    setBaseline: function(name) {
      return setBaseline(name);
    },

    createStatusUpdate: function(statusDateStr, notes) {
      return createStatusUpdate(statusDateStr, notes);
    },

    deleteStatusUpdate: function(id) {
      deleteStatusUpdate(id);
    },

    openNewBaselineModal: function() {
      const existing = document.getElementById("evmNewBaselineModal");
      if (existing) existing.remove();

      const v = (window.projectState?.baselines || []).length + 1;
      const defaultDate = window.projectState?.settings?.startDate || formatDateIso(new Date());
      const defaultName = `Baseline v${v} (${defaultDate})`;

      const overlay = document.createElement("div");
      overlay.id = "evmNewBaselineModal";
      overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9999;display:flex;align-items:center;justify-content:center;";
      overlay.innerHTML = `
        <div style="background:#fff;border-radius:12px;padding:24px 28px;max-width:440px;width:92%;box-shadow:0 20px 50px rgba(0,0,0,0.22);font-family:inherit;">
          <h3 style="margin:0 0 6px;font-size:18px;color:#0f172a;">📌 Set New Project Baseline</h3>
          <p style="margin:0 0 18px;font-size:13px;color:#64748b;">Choose any baseline start date (past, present, or future) to freeze planned dates and compute CPI, SPI, and PV accurately.</p>
          <div style="margin-bottom:14px;">
            <label style="display:block;font-size:12px;font-weight:700;color:#334155;margin-bottom:5px;">Baseline Name</label>
            <input id="evmBaselineNameInput" type="text" value="${defaultName}" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:14px;font-weight:600;">
          </div>
          <div style="margin-bottom:20px;">
            <label style="display:block;font-size:12px;font-weight:700;color:#334155;margin-bottom:5px;">Baseline Start Date</label>
            <input id="evmBaselineDateInput" type="date" value="${defaultDate}" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:14px;font-weight:600;">
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="secondary" onclick="document.getElementById('evmNewBaselineModal').remove()">Cancel</button>
            <button type="button" id="evmConfirmBaselineBtn" class="primary">Set Baseline</button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);
      overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
      document.getElementById("evmConfirmBaselineBtn").addEventListener("click", () => {
        const chosenDate = document.getElementById("evmBaselineDateInput")?.value || defaultDate;
        const chosenName = (document.getElementById("evmBaselineNameInput")?.value || "").trim() || `Baseline v${v} (${chosenDate})`;
        overlay.remove();
        setBaseline(chosenName, chosenDate);
      });
    },

    exportCurrentUpdate: function() {
      if (typeof XLSX === "undefined") {
        alert("SheetJS library not loaded. Please check your internet connection.");
        return;
      }
      const baseline = getActiveBaseline();
      const update = getActiveStatusUpdate();
      if (!baseline || !update) {
        alert("Please set a Baseline and Status Update first.");
        return;
      }
      const metrics = calculateEvmMetrics(baseline, update);
      const actMetricMap = {};
      (metrics.activityMetrics || []).forEach(am => { actMetricMap[am.id] = am; });
      const baseActMap = {};
      (baseline.snapshot?.activities || []).forEach(ba => { baseActMap[ba.id] = ba; });

      const rows = [
        ["Activity", "Baseline Start", "Baseline Finish", "% Complete", "Actual Cost", "Actual Start", "Actual Finish", "Status Date", "PV", "EV", "SPI", "CPI", "Notes"]
      ];
      (update.activities || []).forEach(rec => {
        const ba = baseActMap[rec.id] || {};
        const am = actMetricMap[rec.id] || {};
        rows.push([
          rec.id,
          ba.plannedStartStr || "",
          ba.plannedFinishStr || "",
          rec.percentComplete ?? 0,
          rec.actualCost ?? 0,
          rec.actualStart || "",
          rec.actualFinish || "",
          update.statusDate || "",
          Number((am.pv || 0).toFixed(2)),
          Number((am.ev || 0).toFixed(2)),
          am.spi !== null && am.spi !== undefined ? Number(am.spi.toFixed(3)) : "n/a",
          am.cpi !== null && am.cpi !== undefined ? Number(am.cpi.toFixed(3)) : "n/a",
          rec.note || ""
        ]);
      });

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = [{ wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 24 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Activity Updates");
      XLSX.writeFile(wb, `status_update_${update.statusDate || "export"}.xlsx`);
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("Activity status update exported to Excel.", "success");
      }
    },

    openNewUpdateModal: function() {
      // Remove any existing modal
      const existingModal = document.getElementById("evmNewUpdateModal");
      if (existingModal) existingModal.remove();

      const baseline = getActiveBaseline();
      const today = formatDateIso(new Date());
      const projectStart = window.projectState?.settings?.startDate || today;
      const projectFinish = baseline?.snapshot?.finishDate || "";

      const overlay = document.createElement("div");
      overlay.id = "evmNewUpdateModal";
      overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9999;display:flex;align-items:center;justify-content:center;";
      overlay.innerHTML = `
        <div style="background:#fff;border-radius:14px;padding:32px;width:420px;max-width:95vw;box-shadow:0 20px 60px rgba(0,0,0,0.3);">
          <h3 style="margin:0 0 6px;font-size:18px;color:#1e293b;">📝 Record New Status Update</h3>
          <p style="margin:0 0 20px;font-size:13px;color:#64748b;">Capture a progress snapshot at a specific point in time.<br>
            <span style="color:#0f766e;font-weight:600;">💡 Tip:</span> Choose a date <em>after</em> the project planned start (<b>${projectStart}</b>) so PV &gt; 0 and SPI can be calculated.
          </p>
          <label style="font-size:12px;font-weight:700;color:#374151;display:block;margin-bottom:4px;">Status Date <span style="color:#ef4444;">*</span></label>
          <input type="date" id="evmNewUpdateDateInput" value="${today}" min="${projectStart}" style="width:100%;padding:8px 12px;border:1.5px solid #cbd5e1;border-radius:8px;font-size:14px;margin-bottom:16px;box-sizing:border-box;">
          <div id="evmNewUpdateDateHint" style="font-size:12px;color:#0369a1;background:#e0f2fe;padding:7px 12px;border-radius:6px;margin-bottom:16px;display:none;"></div>
          <label style="font-size:12px;font-weight:700;color:#374151;display:block;margin-bottom:4px;">Notes (optional)</label>
          <textarea id="evmNewUpdateNotesInput" placeholder="e.g. Week 2 review — foundations complete" rows="3" style="width:100%;padding:8px 12px;border:1.5px solid #cbd5e1;border-radius:8px;font-size:13px;resize:vertical;box-sizing:border-box;"></textarea>
          <div style="display:flex;gap:10px;margin-top:20px;justify-content:flex-end;">
            <button id="evmNewUpdateCancelBtn" style="padding:9px 20px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;cursor:pointer;font-weight:600;">Cancel</button>
            <button id="evmNewUpdateConfirmBtn" class="primary" style="padding:9px 20px;border-radius:8px;cursor:pointer;font-weight:700;">✓ Create Update</button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);

      const dateInput = document.getElementById("evmNewUpdateDateInput");
      const dateHint = document.getElementById("evmNewUpdateDateHint");

      function checkDateHint() {
        const val = dateInput.value;
        if (!val) return;
        if (val <= projectStart) {
          dateHint.style.display = "block";
          dateHint.style.background = "#fef9c3";
          dateHint.style.color = "#854d0e";
          dateHint.innerHTML = `⚠️ Status date is on or before project start (<b>${projectStart}</b>). PV will be ₹0.00 and <b>SPI will show n/a</b>. Choose a later date for meaningful SPI.`;
        } else if (projectFinish && val >= projectFinish) {
          dateHint.style.display = "block";
          dateHint.style.background = "#dcfce7";
          dateHint.style.color = "#166534";
          dateHint.innerHTML = `✅ Status date is at or after planned finish (<b>${projectFinish}</b>). PV = 100% of BAC — SPI will show if EV > 0.`;
        } else {
          dateHint.style.display = "block";
          dateHint.style.background = "#e0f2fe";
          dateHint.style.color = "#0369a1";
          dateHint.innerHTML = `✅ Good date range: PV will interpolate proportionally between ${projectStart} and ${projectFinish || "planned finish"}.`;
        }
      }
      checkDateHint();
      dateInput.addEventListener("input", checkDateHint);
      dateInput.addEventListener("change", checkDateHint);

      document.getElementById("evmNewUpdateCancelBtn").onclick = () => overlay.remove();
      overlay.addEventListener("click", e => { if (e.target === overlay) overlay.remove(); });
      document.getElementById("evmNewUpdateConfirmBtn").onclick = () => {
        const dateStr = dateInput.value.trim() || today;
        const notes = document.getElementById("evmNewUpdateNotesInput").value.trim();
        overlay.remove();
        createStatusUpdate(dateStr, notes);
      };
    },

    newStatusUpdatePrompt: function() {
      this.openNewUpdateModal();
    },

    selectBaseline: function(id) {
      if (window.projectState) {
        window.projectState.activeBaselineId = id;
        const b = getActiveBaseline();
        const u = getActiveStatusUpdate();
        if (b && u) calculateEvmMetrics(b, u);
        renderEvmWorkspace();
      }
    },

    selectUpdate: function(id) {
      if (window.projectState) {
        window.projectState.activeStatusUpdateId = id;
        const b = getActiveBaseline();
        const u = getActiveStatusUpdate();
        if (b && u) calculateEvmMetrics(b, u);
        renderEvmWorkspace();
      }
    },

    saveActiveUpdate: function() {
      const baseline = getActiveBaseline();
      const update = getActiveStatusUpdate();
      if (baseline && update) {
        const validation = validateStatusUpdate(update, baseline, window.projectState?.settings?.startDate);
        if (!validation.isValid) {
          const errMsg = "Validation Error: " + validation.errors.slice(0, 3).join("; ");
          if (typeof showProjectsNotice === "function") {
            showProjectsNotice(errMsg, "error");
          } else if (typeof alert === "function") {
            try { alert(errMsg); } catch (_) {}
          }
          renderEvmWorkspace();
          return false;
        }

        calculateEvmMetrics(baseline, update);

        // Sync progress back to projectState.activities
        if (Array.isArray(window.projectState.activities) && Array.isArray(update.activities)) {
          update.activities.forEach(u => {
            const act = window.projectState.activities.find(x => x.id === u.id);
            if (act) {
              act.percent_complete = u.percentComplete;
              act.actual_cost = u.actualCost;
              act.actual_start = u.actualStart;
              act.actual_finish = u.actualFinish;
              act.remaining_duration_override = u.remainingDurationOverride;
            }
          });
        }

        renderEvmWorkspace();
        if (typeof showProjectsNotice === "function") {
          showProjectsNotice("Progress update saved successfully!", "success");
        } else if (typeof alert === "function") {
          try { alert("Progress update saved successfully!"); } catch (_) {}
        }
        return true;
      }
    },

    markActivity: function(id, pct) {
      markActivity(id, pct);
    },

    copyFromPreviousUpdate: function() {
      copyFromPreviousUpdate();
    },

    setEacMethod: function(method) {
      setEacMethod(method);
    },

    validate: function() {
      const b = getActiveBaseline();
      const u = getActiveStatusUpdate();
      return (b && u) ? validateStatusUpdate(u, b, window.projectState?.settings?.startDate) : null;
    },

    render: function() {
      renderEvmWorkspace();
    },

    getMetrics: function() {
      const b = getActiveBaseline();
      const u = getActiveStatusUpdate();
      return (b && u) ? calculateEvmMetrics(b, u) : null;
    },

    getReforecast: function() {
      const b = getActiveBaseline();
      const u = getActiveStatusUpdate();
      return (b && u) ? runProbabilisticReforecast(b, u, 500) : null;
    }
  };

  window.pertEvm = pertEvm;
  window.EVM_THRESHOLDS = EVM_THRESHOLDS;
})();
