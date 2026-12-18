/* =========================================================
   gantt.js — GANTT CHART TIMELINE MODULE (Stage 7)
   =========================================================
   Visualizes project activities as an interactive Gantt chart.
   Features:
   - Early Start (ES) to Early Finish (EF) duration bars
   - Total Float / Slack extension indicators (EF to LF)
   - Critical path activities distinctly highlighted in red
   - Project Start Date picker with calendar / working days
   - Day / Week / Month zoom scaling
   - Filter toggle: All Activities vs Critical Path Only
   ========================================================= */

(function() {
  let ganttState = {
    startDate: new Date().toISOString().split("T")[0],
    calendarType: "calendar", // "calendar" | "working"
    zoom: "days",             // "days" | "weeks" | "months"
    filter: "all"             // "all" | "critical"
  };

  // Zoom scale pixels per day (spacious to prevent label collisions)
  const ZOOM_SCALES = {
    days: 56,
    weeks: 24,
    months: 8
  };

  // Helper: add days based on calendar mode (calendar vs working days)
  function addDays(startDateStr, daysCount, calendarType) {
    let current = new Date(startDateStr + "T00:00:00");
    if (isNaN(current.getTime())) current = new Date();
    let added = 0;
    const targetDays = Math.round(Number(daysCount) || 0);

    if (calendarType === "working") {
      while (added < targetDays) {
        current.setDate(current.getDate() + 1);
        const dayOfWeek = current.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) { // Skip Sunday(0) and Saturday(6)
          added++;
        }
      }
    } else {
      current.setDate(current.getDate() + targetDays);
    }
    return current;
  }

  function formatDate(d) {
    if (!d || isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function formatDateShort(d) {
    if (!d || isNaN(d.getTime())) return "";
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  // Extract or calculate PERT schedule from projectState / input table
  function getScheduleData() {
    let rows = [];
    if (typeof read === "function") {
      rows = read();
    } else if (typeof readRows === "function") {
      rows = readRows();
    } else if (window.projectState && window.projectState.activities) {
      rows = window.projectState.activities.map(a => ({
        act: a.id,
        desc: a.description || "",
        a: a.a,
        m: a.m,
        b: a.b,
        preds: a.predecessors || []
      }));
    }

    if (!rows || rows.length === 0) return null;

    // Use PERT compute if available
    let computed = null;
    if (typeof compute === "function") {
      computed = compute(rows);
    }

    if (!computed || !computed.valid) return null;

    // Build enhanced activity list
    const activities = computed.activities.map(act => {
      const es = act.es || 0;
      const ef = act.ef || 0;
      const ls = act.ls !== undefined ? act.ls : es;
      const lf = act.lf !== undefined ? act.lf : ef;
      const slack = act.slack !== undefined ? act.slack : (lf - ef);
      const isCritical = Boolean(act.critical);

      const esDate = addDays(ganttState.startDate, es, ganttState.calendarType);
      const efDate = addDays(ganttState.startDate, ef, ganttState.calendarType);
      const lfDate = addDays(ganttState.startDate, lf, ganttState.calendarType);

      return {
        id: act.act,
        desc: act.desc || "",
        a: act.a,
        m: act.m,
        b: act.b,
        te: act.te,
        es,
        ef,
        ls,
        lf,
        slack,
        critical: isCritical,
        esDate,
        efDate,
        lfDate,
        preds: act.preds || []
      };
    });

    const maxEf = Math.max(...activities.map(a => a.lf || a.ef), 1);

    // Calculate Network CPM durations for Optimistic (a) and Pessimistic (b)
    let optDuration = 0;
    let pessDuration = 0;
    try {
      const optRows = rows.map(r => ({ ...r, a: r.a, m: r.a, b: r.a }));
      const optRes = compute(optRows);
      if (optRes && optRes.valid) {
        optDuration = optRes.criticalTe;
      }
      const pessRows = rows.map(r => ({ ...r, a: r.b, m: r.b, b: r.b }));
      const pessRes = compute(pessRows);
      if (pessRes && pessRes.valid) {
        pessDuration = pessRes.criticalTe;
      }
    } catch (_) {}

    // Fallbacks if CPM computation failed
    if (!optDuration) {
      optDuration = activities.filter(a => a.critical).reduce((acc, a) => acc + (Number(a.a) || 0), 0);
    }
    if (!pessDuration) {
      pessDuration = activities.filter(a => a.critical).reduce((acc, a) => acc + (Number(a.b) || 0), 0);
    }
    const projectBuffer = Math.max(0, pessDuration - optDuration);

    // Sum of all individual activity estimates (workload)
    const sumA = rows.reduce((acc, r) => acc + (Number(r.a) || 0), 0);
    const sumM = rows.reduce((acc, r) => acc + (Number(r.m) || 0), 0);
    const sumB = rows.reduce((acc, r) => acc + (Number(r.b) || 0), 0);
    const sumTe = rows.reduce((acc, r) => acc + (Number(r.te) || ((Number(r.a) || 0) + 4 * (Number(r.m) || 0) + (Number(r.b) || 0)) / 6), 0);
    const sumBuffer = Math.max(0, sumB - sumA);

    return {
      activities,
      projectDuration: maxEf,
      criticalPath: computed.criticalPath || [],
      durations: {
        optDuration,
        pessDuration,
        projectBuffer,
        expectedDuration: maxEf,
        sumA,
        sumM,
        sumB,
        sumTe,
        sumBuffer
      }
    };
  }

  // Render the Gantt Chart component
  function renderGantt() {
    const container = document.getElementById("ganttChartContainer");
    if (!container) return;

    const data = getScheduleData();
    if (!data || data.activities.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px 20px; color: #64748b;">
          <div style="font-size: 32px; margin-bottom: 8px;">📊</div>
          <strong>No schedule available</strong>
          <p style="margin: 4px 0 0; font-size: 13px;">Enter activities with valid duration estimates to display the Gantt timeline.</p>
        </div>
      `;
      return;
    }

    let items = data.activities;
    if (ganttState.filter === "critical") {
      items = items.filter(a => a.critical);
    }

    const totalCount = items.length;
    let limitBanner = "";
    if (totalCount > 150 && !ganttState.showAll) {
      const crit = items.filter(a => a.critical);
      const nonCrit = items.filter(a => !a.critical);
      items = [...crit, ...nonCrit].slice(0, 150);
      limitBanner = `
        <div style="background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af;padding:8px 14px;border-radius:6px;font-size:12px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <span>⚡ <strong>Performance Optimized:</strong> Showing 150 of ${totalCount} activities (Critical Path prioritized).</span>
          <button class="secondary btn-xs" style="padding:4px 10px;" onclick="pertGantt.toggleShowAll()">Show All ${totalCount}</button>
        </div>
      `;
    } else if (totalCount > 150 && ganttState.showAll) {
      limitBanner = `
        <div style="background:#f1f5f9;border:1px solid #cbd5e1;color:#475569;padding:8px 14px;border-radius:6px;font-size:12px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <span>Showing all ${totalCount} activities.</span>
          <button class="secondary btn-xs" style="padding:4px 10px;" onclick="pertGantt.toggleShowAll()">Collapse to 150</button>
        </div>
      `;
    }

    const pxPerDay = ZOOM_SCALES[ganttState.zoom] || 56;
    const totalDays = Math.ceil(data.projectDuration) + 3;
    const timelineWidth = Math.max(totalDays * pxPerDay, 600);

    // Build timeline ticks with collision-free intervals
    let ticksHtml = "";
    let interval = 1;
    if (ganttState.zoom === "months") {
      interval = 30;
    } else if (ganttState.zoom === "weeks") {
      interval = 7;
    } else {
      interval = totalDays > 45 ? (totalDays > 90 ? 5 : 2) : 1;
    }

    for (let day = 0; day <= totalDays; day += interval) {
      const tickDate = addDays(ganttState.startDate, day, ganttState.calendarType);
      const leftPx = day * pxPerDay;
      const isWeekend = (tickDate.getDay() === 0 || tickDate.getDay() === 6) && ganttState.calendarType === "calendar";

      let tickTitle = `Day ${day}`;
      if (ganttState.zoom === "weeks") {
        tickTitle = `Week ${Math.floor(day / 7) + 1} (D${day})`;
      } else if (ganttState.zoom === "months") {
        tickTitle = `Month ${Math.floor(day / 30) + 1} (D${day})`;
      }

      ticksHtml += `
        <div class="gantt-timeline-tick ${isWeekend ? 'weekend' : ''}" style="left: ${leftPx}px; width: ${pxPerDay * interval}px;">
          <span class="gantt-tick-day">${tickTitle}</span>
          <span class="gantt-tick-date">${formatDateShort(tickDate)}</span>
        </div>
      `;
    }

    // Stage 7: Baseline & Progress Lookups
    const baseline = typeof pertEvm !== "undefined" && typeof pertEvm.getMetrics === "function" ? (window.projectState?.baselines?.find(b => b.id === window.projectState?.activeBaselineId) || window.projectState?.baselines?.[0]) : null;
    const baseActMap = {};
    if (baseline && baseline.snapshot && Array.isArray(baseline.snapshot.activities)) {
      baseline.snapshot.activities.forEach(b => { baseActMap[b.id] = b; });
    }

    const activeUpdate = (window.projectState?.statusUpdates || []).find(u => u.id === window.projectState?.activeStatusUpdateId) || (window.projectState?.statusUpdates || [])[0];
    const updateActMap = {};
    if (activeUpdate && Array.isArray(activeUpdate.activities)) {
      activeUpdate.activities.forEach(u => { updateActMap[u.id] = u; });
    }

    let statusLineHtml = "";
    if (activeUpdate && activeUpdate.statusDate) {
      const sDate = new Date(activeUpdate.statusDate + "T00:00:00");
      const pStart = new Date(ganttState.startDate + "T00:00:00");
      if (!isNaN(sDate.getTime()) && !isNaN(pStart.getTime())) {
        const diffDays = Math.max(0, Math.round((sDate - pStart) / (1000 * 60 * 60 * 24)));
        const statusLeft = diffDays * pxPerDay;
        statusLineHtml = `
          <div class="gantt-status-line" style="left: ${statusLeft}px;">
            <span class="gantt-status-line-badge">Status Date: ${activeUpdate.statusDate}</span>
          </div>
        `;
      }
    }

    // Build activity rows
    let rowsHtml = items.map(act => {
      const barLeft = (act.es) * pxPerDay;
      const barWidth = Math.max((act.ef - act.es) * pxPerDay, 8);
      const slackWidth = Math.max((act.slack) * pxPerDay, 0);
      const slackLeft = barLeft + barWidth;

      const badgeClass = act.critical ? "yes" : "no";
      const barClass = act.critical ? "critical" : "normal";

      // Baseline bar (thin, grey, behind)
      const baseAct = baseActMap[act.id];
      let baseBarHtml = "";
      if (baseAct) {
        const baseLeft = (baseAct.es || 0) * pxPerDay;
        const baseWidth = Math.max(((baseAct.ef || 0) - (baseAct.es || 0)) * pxPerDay, 8);
        baseBarHtml = `<div class="gantt-baseline-bar" style="left: ${baseLeft}px; width: ${baseWidth}px;" title="Baseline: ${baseAct.plannedStartStr || ''} → ${baseAct.plannedFinishStr || ''} (${(baseAct.teDuration || baseAct.te || 0).toFixed(1)}d)"></div>`;
      }

      // Progress fill
      const updateAct = updateActMap[act.id];
      const pct = Math.min(100, Math.max(0, updateAct ? (Number(updateAct.percentComplete) || 0) : (Number(act.percent_complete) || 0)));
      const progressHtml = pct > 0 ? `<div class="gantt-progress-fill" style="width: ${pct}%;"></div>` : "";
      const labelText = pct > 0 ? `${act.id} (${act.te.toFixed(1)}d - ${pct.toFixed(0)}%)` : `${act.id} (${act.te.toFixed(1)}d)`;

      return `
        <tr class="gantt-row ${act.critical ? 'critical-row' : ''}">
          <td class="gantt-act-col">${act.id}</td>
          <td class="gantt-desc-col" title="${act.desc}">${act.desc || "—"}</td>
          <td>${act.te.toFixed(2)}d</td>
          <td>${formatDate(act.esDate)}</td>
          <td>${formatDate(act.efDate)}</td>
          <td>${act.slack.toFixed(1)}d</td>
          <td><span class="gantt-crit-badge ${badgeClass}">${act.critical ? "Critical" : "Normal"}</span></td>
          <td class="gantt-chart-cell" style="width: ${timelineWidth}px; min-width: ${timelineWidth}px;">
            <div class="gantt-bar-wrapper">
              ${baseBarHtml}
              <!-- Slack / Float Bar -->
              ${act.slack > 0.05 ? `
                <div class="gantt-slack-bar" style="left: ${slackLeft}px; width: ${slackWidth}px;" title="Slack: ${act.slack.toFixed(2)} days (Late Finish: ${formatDate(act.lfDate)})"></div>
              ` : ''}
              <!-- Early Start to Early Finish Bar -->
              <div class="gantt-bar ${barClass}" style="left: ${barLeft}px; width: ${barWidth}px;"
                   title="${act.id}: ${act.desc || 'Activity'}&#10;Duration: ${act.te.toFixed(2)} days&#10;Start: ${formatDate(act.esDate)}&#10;Finish: ${formatDate(act.efDate)}&#10;Slack: ${act.slack.toFixed(2)} days&#10;Progress: ${pct.toFixed(0)}%">
                ${progressHtml}
                <span style="position:relative;z-index:2;">${labelText}</span>
              </div>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    container.innerHTML = `
      ${limitBanner}
      <div class="gantt-container-wrapper">
        <table class="gantt-table">
          <thead>
            <tr class="gantt-header-row">
              <th>Activity</th>
              <th>Description</th>
              <th>Duration</th>
              <th>Start Date</th>
              <th>Finish Date</th>
              <th>Slack</th>
              <th>Status</th>
              <th style="width: ${timelineWidth}px; min-width: ${timelineWidth}px; padding: 0;">
                <div class="gantt-timeline-header" style="width: ${timelineWidth}px; height: 44px; position:relative;">
                  ${statusLineHtml}
                  ${ticksHtml}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>

      <div class="gantt-legend">
        <div class="gantt-legend-item">
          <span class="gantt-legend-swatch critical"></span>
          <span>Critical Path Activity (Zero Float)</span>
        </div>
        <div class="gantt-legend-item">
          <span class="gantt-legend-swatch normal"></span>
          <span>Non-Critical Activity</span>
        </div>
        <div class="gantt-legend-item">
          <span class="gantt-legend-swatch slack"></span>
          <span>Available Slack / Total Float (LF Extension)</span>
        </div>
        <div class="gantt-legend-item">
          <span class="gantt-legend-swatch" style="background:#e2e8f0;border:1px dashed #94a3b8;"></span>
          <span>Baseline Plan</span>
        </div>
        <div class="gantt-legend-item">
          <span class="gantt-legend-swatch" style="background:rgba(0,0,0,0.35);"></span>
          <span>Progress Fill</span>
        </div>
      </div>

      <!-- Project Duration & Buffer Summary Section -->
      <div class="gantt-buffer-panel" style="margin-top: 18px; padding: 16px 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;">
          <div>
            <h4 style="margin: 0; font-size: 15px; color: #1e293b; display: flex; align-items: center; gap: 8px;">
              ⏱️ <span>Total Activity Duration & Overall Project Buffer</span>
            </h4>
            <p style="margin: 3px 0 0; font-size: 12px; color: #64748b;">
              Optimistic time represents minimum project duration; the difference between pessimistic and optimistic time provides the overall buffer.
            </p>
          </div>
          <div style="font-size: 11px; color: #475569; background: #e0f2fe; border: 1px solid #bae6fd; padding: 4px 10px; border-radius: 6px;">
            Critical Path: <strong>${data.criticalPath.join(" → ") || "—"}</strong>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
          <!-- Optimistic Duration (Project Duration) -->
          <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 8px; padding: 12px 16px; border-left: 4px solid #16a34a;">
            <div style="font-size: 11px; font-weight: 700; color: #15803d; text-transform: uppercase; letter-spacing: 0.5px;">Most Optimistic Time (Min Duration)</div>
            <div style="font-size: 22px; font-weight: 800; color: #166534; margin: 4px 0 2px;">
              ${(data.durations?.optDuration || 0).toFixed(2)} <span style="font-size: 13px; font-weight: 600;">days</span>
            </div>
            <div style="font-size: 11px; color: #64748b;">
              Base Project Duration (Sum of 'a': ${(data.durations?.sumA || 0).toFixed(1)}d)
            </div>
          </div>

          <!-- Expected Duration (Te) -->
          <div style="background: #ffffff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; border-left: 4px solid #2563eb;">
            <div style="font-size: 11px; font-weight: 700; color: #1d4ed8; text-transform: uppercase; letter-spacing: 0.5px;">Expected Duration (PERT Te)</div>
            <div style="font-size: 22px; font-weight: 800; color: #1e40af; margin: 4px 0 2px;">
              ${(data.durations?.expectedDuration || 0).toFixed(2)} <span style="font-size: 13px; font-weight: 600;">days</span>
            </div>
            <div style="font-size: 11px; color: #64748b;">
              Weighted Te schedule duration (Sum: ${(data.durations?.sumTe || 0).toFixed(1)}d)
            </div>
          </div>

          <!-- Pessimistic Duration -->
          <div style="background: #ffffff; border: 1px solid #fecaca; border-radius: 8px; padding: 12px 16px; border-left: 4px solid #dc2626;">
            <div style="font-size: 11px; font-weight: 700; color: #b91c1c; text-transform: uppercase; letter-spacing: 0.5px;">Pessimistic Time (Max Duration)</div>
            <div style="font-size: 22px; font-weight: 800; color: #991b1b; margin: 4px 0 2px;">
              ${(data.durations?.pessDuration || 0).toFixed(2)} <span style="font-size: 13px; font-weight: 600;">days</span>
            </div>
            <div style="font-size: 11px; color: #64748b;">
              Worst-case Path Duration (Sum of 'b': ${(data.durations?.sumB || 0).toFixed(1)}d)
            </div>
          </div>

          <!-- Overall Project Buffer -->
          <div style="background: #fffbeb; border: 1px solid #fef08a; border-radius: 8px; padding: 12px 16px; border-left: 4px solid #ca8a04;">
            <div style="font-size: 11px; font-weight: 700; color: #854d0e; text-transform: uppercase; letter-spacing: 0.5px;">Overall Project Buffer</div>
            <div style="font-size: 22px; font-weight: 800; color: #a16207; margin: 4px 0 2px;">
              +${(data.durations?.projectBuffer || 0).toFixed(2)} <span style="font-size: 13px; font-weight: 600;">days</span>
            </div>
            <div style="font-size: 11px; color: #854d0e;">
              Pessimistic − Optimistic (Total Buffer: ${(data.durations?.sumBuffer || 0).toFixed(1)}d)
            </div>
          </div>
        </div>

        <!-- Buffer visual progress indicator -->
        <div style="margin-top: 14px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 14px;">
          <div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; color: #475569; margin-bottom: 6px;">
            <span>Project Timeline & Buffer Composition:</span>
            <span>
              Opt: <strong>${(data.durations?.optDuration || 0).toFixed(1)}d</strong> | 
              Buffer: <strong style="color: #b45309;">+${(data.durations?.projectBuffer || 0).toFixed(1)}d</strong> | 
              Pess: <strong>${(data.durations?.pessDuration || 0).toFixed(1)}d</strong>
            </span>
          </div>
          <div style="height: 14px; width: 100%; background: #e2e8f0; border-radius: 7px; overflow: hidden; display: flex;">
            <div style="width: ${((data.durations?.optDuration || 0) / Math.max((data.durations?.pessDuration || 1), 0.001) * 100).toFixed(1)}%; background: #22c55e;" title="Optimistic Core Duration (${(data.durations?.optDuration || 0).toFixed(1)}d)"></div>
            <div style="width: ${((data.durations?.projectBuffer || 0) / Math.max((data.durations?.pessDuration || 1), 0.001) * 100).toFixed(1)}%; background: repeating-linear-gradient(45deg, #eab308, #eab308 8px, #fde047 8px, #fde047 16px);" title="Contingency Buffer (${(data.durations?.projectBuffer || 0).toFixed(1)}d)"></div>
          </div>
        </div>
      </div>
    `;
  }

  // Update controls
  function updateControls() {
    const dateInput = document.getElementById("ganttStartDate");
    if (dateInput) dateInput.value = ganttState.startDate;

    const calSelect = document.getElementById("ganttCalendarType");
    if (calSelect) calSelect.value = ganttState.calendarType;

    const filterSelect = document.getElementById("ganttFilter");
    if (filterSelect) filterSelect.value = ganttState.filter;

    document.querySelectorAll(".gantt-zoom-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.zoom === ganttState.zoom);
    });
  }

  function setStartDate(val) {
    if (!val) return;
    ganttState.startDate = val;
    if (window.projectState) {
      if (!window.projectState.settings) window.projectState.settings = {};
      window.projectState.settings.startDate = val;
    }
    renderGantt();
  }

  function setCalendarType(type) {
    ganttState.calendarType = type;
    if (window.projectState) {
      if (!window.projectState.settings) window.projectState.settings = {};
      window.projectState.settings.calendarType = type;
    }
    renderGantt();
  }

  function setZoom(zoomLevel) {
    ganttState.zoom = zoomLevel;
    updateControls();
    renderGantt();
  }

  function setFilter(filterVal) {
    ganttState.filter = filterVal;
    renderGantt();
  }

  // Hook into recalculations
  function hookRecalculation() {
    // If runAll or compute finishes, re-render gantt
    const originalRenderTable = window.renderTable;
    if (typeof originalRenderTable === "function") {
      window.renderTable = function() {
        originalRenderTable.apply(this, arguments);
        setTimeout(renderGantt, 50);
      };
    }
    const originalRunAll = window.runAll;
    if (typeof originalRunAll === "function") {
      window.runAll = function() {
        const res = originalRunAll.apply(this, arguments);
        setTimeout(renderGantt, 50);
        return res;
      };
    }
  }

  function toggleShowAll() {
    ganttState.showAll = !ganttState.showAll;
    renderGantt();
  }

  // Expose global interface
  window.pertGantt = {
    render: renderGantt,
    setStartDate,
    setCalendarType,
    setZoom,
    setFilter,
    toggleShowAll,
    getState: () => ganttState
  };

  document.addEventListener("DOMContentLoaded", () => {
    updateControls();
    hookRecalculation();
    setTimeout(renderGantt, 250);
  });
})();
