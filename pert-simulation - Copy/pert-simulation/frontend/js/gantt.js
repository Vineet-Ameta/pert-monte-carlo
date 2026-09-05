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

  // Zoom scale pixels per day
  const ZOOM_SCALES = {
    days: 34,
    weeks: 14,
    months: 5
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
    return {
      activities,
      projectDuration: maxEf,
      criticalPath: computed.criticalPath || []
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

    const pxPerDay = ZOOM_SCALES[ganttState.zoom] || 34;
    const totalDays = Math.ceil(data.projectDuration) + 3;
    const timelineWidth = Math.max(totalDays * pxPerDay, 600);

    // Build timeline ticks
    let ticksHtml = "";
    const startDateObj = new Date(ganttState.startDate + "T00:00:00");
    const interval = ganttState.zoom === "months" ? 7 : (ganttState.zoom === "weeks" ? 3 : 1);

    for (let day = 0; day <= totalDays; day += interval) {
      const tickDate = addDays(ganttState.startDate, day, ganttState.calendarType);
      const leftPx = day * pxPerDay;
      const isWeekend = (tickDate.getDay() === 0 || tickDate.getDay() === 6) && ganttState.calendarType === "calendar";

      ticksHtml += `
        <div class="gantt-timeline-tick ${isWeekend ? 'weekend' : ''}" style="left: ${leftPx}px; width: ${pxPerDay * interval}px;">
          <strong>Day ${day}</strong><br>
          <span style="font-size: 10px; color: #94a3b8;">${formatDateShort(tickDate)}</span>
        </div>
      `;
    }

    // Build activity rows
    let rowsHtml = items.map(act => {
      const barLeft = (act.es) * pxPerDay;
      const barWidth = Math.max((act.ef - act.es) * pxPerDay, 8);
      const slackWidth = Math.max((act.slack) * pxPerDay, 0);
      const slackLeft = barLeft + barWidth;

      const badgeClass = act.critical ? "yes" : "no";
      const barClass = act.critical ? "critical" : "normal";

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
              <!-- Slack / Float Bar -->
              ${act.slack > 0.05 ? `
                <div class="gantt-slack-bar" style="left: ${slackLeft}px; width: ${slackWidth}px;" title="Slack: ${act.slack.toFixed(2)} days (Late Finish: ${formatDate(act.lfDate)})"></div>
              ` : ''}
              <!-- Early Start to Early Finish Bar -->
              <div class="gantt-bar ${barClass}" style="left: ${barLeft}px; width: ${barWidth}px;"
                   title="${act.id}: ${act.desc || 'Activity'}&#10;Duration: ${act.te.toFixed(2)} days&#10;Start: ${formatDate(act.esDate)}&#10;Finish: ${formatDate(act.efDate)}&#10;Slack: ${act.slack.toFixed(2)} days">
                ${act.id} (${act.te.toFixed(1)}d)
              </div>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    container.innerHTML = `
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
                <div class="gantt-timeline-header" style="width: ${timelineWidth}px; height: 44px;">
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

  // Expose global interface
  window.pertGantt = {
    render: renderGantt,
    setStartDate,
    setCalendarType,
    setZoom,
    setFilter,
    getState: () => ganttState
  };

  document.addEventListener("DOMContentLoaded", () => {
    updateControls();
    hookRecalculation();
    setTimeout(renderGantt, 250);
  });
})();
