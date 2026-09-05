/* =========================================================
   reports.js — EXECUTIVE REPORT, PDF & EXCEL EXPORT (Stages 8, 9, 10)
   =========================================================
   Features:
   - Executive Meeting / Print Report view
   - Project KPIs (Te, Variance, Critical Path, Z-score Probability)
   - Monte Carlo Simulation stats (P10, P50, P90, Mean, Range)
   - Print optimization
   - PDF Export via html2pdf
   - Multi-sheet Excel Export via SheetJS (XLSX)
   ========================================================= */

(function() {
  function getReportData() {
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

    let computed = null;
    if (typeof compute === "function") {
      computed = compute(rows);
    }
    if (!computed || !computed.valid) return null;

    // Simulation metrics from projectState or DOM
    let simulations = (window.projectState && window.projectState.simulations) || [];
    if (simulations.length === 0 && typeof window.__pertInternal === "function") {
      simulations = window.__pertInternal().simulations || [];
    }

    const durations = simulations.map(s => {
      if (typeof s === "number") return s;
      if (s && typeof s === "object") return Number(s.EOP !== undefined ? s.EOP : (s.project_duration || 0));
      return 0;
    }).filter(v => !isNaN(v) && v > 0);

    let p10 = "—", p50 = "—", p90 = "—", meanSim = "—", minSim = "—", maxSim = "—";
    if (durations.length > 0) {
      const sorted = durations.slice().sort((a, b) => a - b);
      minSim = sorted[0].toFixed(2);
      maxSim = sorted[sorted.length - 1].toFixed(2);
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      meanSim = (sum / sorted.length).toFixed(2);
      p10 = sorted[Math.floor(sorted.length * 0.1)].toFixed(2);
      p50 = sorted[Math.floor(sorted.length * 0.5)].toFixed(2);
      p90 = sorted[Math.floor(sorted.length * 0.9)].toFixed(2);
    }

    // Required duration and probability
    const reqInput = document.getElementById("requiredDuration") || document.getElementById("builderRequired");
    const requiredDuration = reqInput ? Number(reqInput.value) || 0 : (window.projectState?.settings?.requiredDuration || 0);

    let probText = "—";
    const probEl = document.getElementById("prob") || document.getElementById("builderProb");
    if (probEl && probEl.textContent) {
      probText = probEl.textContent;
    } else if (computed.sigma > 0 && requiredDuration > 0) {
      const z = (requiredDuration - computed.criticalTe) / computed.sigma;
      // Normal CDF approximation
      const p = normalCdf(z);
      probText = (p * 100).toFixed(1) + "%";
    }

    const projectName = (window.projectState && window.projectState.name) ||
      (document.getElementById("projectNameInput")?.value) || "PERT Project Analysis";

    return {
      projectName,
      date: new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
      computed,
      activities: computed.activities,
      criticalPath: computed.criticalPath || [],
      criticalTe: computed.criticalTe || 0,
      variance: computed.variance || 0,
      sigma: computed.sigma || 0,
      requiredDuration,
      probability: probText,
      simCount: durations.length,
      simStats: { p10, p50, p90, mean: meanSim, min: minSim, max: maxSim, list: durations }
    };
  }

  function normalCdf(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }

  // Render the Executive Report section
  function renderReport() {
    const container = document.getElementById("reportSheetContainer");
    if (!container) return;

    const data = getReportData();
    if (!data) {
      container.innerHTML = `
        <div style="text-align:center; padding: 40px 20px; color: #64748b;">
          <div style="font-size: 32px; margin-bottom: 8px;">📋</div>
          <strong>No project data available</strong>
          <p style="margin: 4px 0 0; font-size: 13px;">Add activities and run simulations to generate the executive report.</p>
        </div>
      `;
      return;
    }

    const pathNodesHtml = data.criticalPath.map((node, i) => `
      <span class="report-node-pill">${node}</span>
      ${i < data.criticalPath.length - 1 ? '<span class="report-node-arrow">➔</span>' : ''}
    `).join("");

    const rowsHtml = data.activities.map(a => `
      <tr class="${a.critical ? 'crit-row' : ''}">
        <td><strong>${a.act}</strong></td>
        <td>${a.desc || '—'}</td>
        <td>${Number(a.a).toFixed(1)}</td>
        <td>${Number(a.m).toFixed(1)}</td>
        <td>${Number(a.b).toFixed(1)}</td>
        <td><strong>${a.te.toFixed(2)}</strong></td>
        <td>${(a.var || Math.pow((a.b - a.a)/6, 2)).toFixed(2)}</td>
        <td>${a.es !== undefined ? a.es.toFixed(1) : '—'}</td>
        <td>${a.ef !== undefined ? a.ef.toFixed(1) : '—'}</td>
        <td>${a.ls !== undefined ? a.ls.toFixed(1) : '—'}</td>
        <td>${a.lf !== undefined ? a.lf.toFixed(1) : '—'}</td>
        <td>${a.slack !== undefined ? a.slack.toFixed(1) : '—'}</td>
        <td>${a.critical ? '<span class="report-badge-crit">YES</span>' : 'No'}</td>
      </tr>
    `).join("");

    container.innerHTML = `
      <div id="executiveReportContent" class="report-sheet">
        <div class="report-header">
          <div class="report-title-area">
            <h2>${data.projectName}</h2>
            <p>PERT Network Schedule & Monte Carlo Risk Assessment Report</p>
          </div>
          <div class="report-meta-area">
            <div><strong>Report Date:</strong> ${data.date}</div>
            <div><strong>Method:</strong> 3-Point PERT & Beta-Distributed Simulation</div>
          </div>
        </div>

        <div class="report-kpi-grid">
          <div class="report-kpi-card highlight">
            <div class="report-kpi-label">Expected Duration (Te)</div>
            <div class="report-kpi-value">${data.criticalTe.toFixed(2)} <span style="font-size:14px;font-weight:600;">days</span></div>
            <div class="report-kpi-sub">Critical Path sum of expected times</div>
          </div>

          <div class="report-kpi-card">
            <div class="report-kpi-label">Project Std Dev (σ)</div>
            <div class="report-kpi-value">${data.sigma.toFixed(2)} <span style="font-size:14px;font-weight:600;">days</span></div>
            <div class="report-kpi-sub">Variance: ${data.variance.toFixed(2)} d²</div>
          </div>

          <div class="report-kpi-card highlight">
            <div class="report-kpi-label">Target Completion</div>
            <div class="report-kpi-value">${data.probability}</div>
            <div class="report-kpi-sub">Target deadline: ${data.requiredDuration} days</div>
          </div>

          <div class="report-kpi-card">
            <div class="report-kpi-label">Monte Carlo P90</div>
            <div class="report-kpi-value">${data.simStats.p90} <span style="font-size:14px;font-weight:600;">days</span></div>
            <div class="report-kpi-sub">90% confidence duration (${data.simCount} runs)</div>
          </div>
        </div>

        <div class="report-critical-path-box">
          <div style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: #991b1b; letter-spacing: 0.5px;">Critical Path Sequence</div>
          <div class="report-critical-path-nodes">
            <span class="report-node-pill" style="background:#475569;">START</span>
            <span class="report-node-arrow">➔</span>
            ${pathNodesHtml}
            <span class="report-node-arrow">➔</span>
            <span class="report-node-pill" style="background:#475569;">END</span>
          </div>
        </div>

        <div class="report-subhead">Activity Schedule & Float Analysis</div>
        <table class="report-table">
          <thead>
            <tr>
              <th>Act</th>
              <th>Description</th>
              <th>a</th>
              <th>m</th>
              <th>b</th>
              <th>Te</th>
              <th>Var</th>
              <th>ES</th>
              <th>EF</th>
              <th>LS</th>
              <th>LF</th>
              <th>Slack</th>
              <th>Critical</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="report-subhead">Monte Carlo Simulation Percentiles (${data.simCount} Runs)</div>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-bottom: 20px;">
          <div class="report-kpi-card" style="padding:10px 14px;">
            <div class="report-kpi-label">Minimum</div>
            <div style="font-size:16px; font-weight:700;">${data.simStats.min} d</div>
          </div>
          <div class="report-kpi-card" style="padding:10px 14px;">
            <div class="report-kpi-label">10th Percentile (P10)</div>
            <div style="font-size:16px; font-weight:700;">${data.simStats.p10} d</div>
          </div>
          <div class="report-kpi-card" style="padding:10px 14px;">
            <div class="report-kpi-label">Median (P50)</div>
            <div style="font-size:16px; font-weight:700;">${data.simStats.p50} d</div>
          </div>
          <div class="report-kpi-card" style="padding:10px 14px;">
            <div class="report-kpi-label">Mean Simulation</div>
            <div style="font-size:16px; font-weight:700;">${data.simStats.mean} d</div>
          </div>
          <div class="report-kpi-card" style="padding:10px 14px;">
            <div class="report-kpi-label">90th Percentile (P90)</div>
            <div style="font-size:16px; font-weight:700;">${data.simStats.p90} d</div>
          </div>
          <div class="report-kpi-card" style="padding:10px 14px;">
            <div class="report-kpi-label">Maximum</div>
            <div style="font-size:16px; font-weight:700;">${data.simStats.max} d</div>
          </div>
        </div>
      </div>
    `;
  }

  // Stage 8: Print Report
  function printReport() {
    renderReport();
    window.print();
  }

  // Stage 9: Export to PDF
  async function exportToPdf() {
    renderReport();
    const element = document.getElementById("executiveReportContent");
    if (!element) {
      alert("No report content available to export.");
      return;
    }

    const data = getReportData();
    const filename = `${(data?.projectName || "PERT_Project").replace(/[^a-z0-9]/gi, "_")}_Executive_Report.pdf`;

    // Load html2pdf from CDN dynamically if needed
    if (typeof html2pdf === "undefined") {
      try {
        await loadScript("https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js");
      } catch (err) {
        // Fallback to window.print()
        console.warn("Could not load html2pdf, falling back to print:", err);
        window.print();
        return;
      }
    }

    const opt = {
      margin: [10, 10, 10, 10],
      filename: filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    try {
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("Generating PDF...", "info");
      }
      await html2pdf().set(opt).from(element).save();
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("PDF downloaded successfully!", "success");
      }
    } catch (e) {
      console.error("PDF export error:", e);
      window.print();
    }
  }

  // Stage 10: Export to Excel (.xlsx)
  function exportToExcel() {
    if (typeof XLSX === "undefined") {
      alert("SheetJS library not loaded. Please ensure an active internet connection.");
      return;
    }

    const data = getReportData();
    if (!data) {
      alert("No project data to export.");
      return;
    }

    const wb = XLSX.utils.book_new();

    // Sheet 1: Project Summary & KPIs
    const summaryData = [
      ["PERT SIMULATION & RISK ANALYSIS REPORT"],
      ["Project Name", data.projectName],
      ["Export Date", data.date],
      [""],
      ["PROJECT KEY PERFORMANCE INDICATORS"],
      ["Expected Project Duration (Te)", Number(data.criticalTe.toFixed(2)), "days"],
      ["Critical Path", data.criticalPath.join(" -> ")],
      ["Project Variance", Number(data.variance.toFixed(2)), "days²"],
      ["Project Std Dev (σ)", Number(data.sigma.toFixed(2)), "days"],
      ["Target Required Duration", data.requiredDuration, "days"],
      ["Probability of On-Time Completion", data.probability],
      [""],
      ["MONTE CARLO SIMULATION METRICS"],
      ["Total Simulation Runs", data.simCount],
      ["Minimum Duration", data.simStats.min],
      ["10th Percentile (P10)", data.simStats.p10],
      ["Median Duration (P50)", data.simStats.p50],
      ["Mean Duration", data.simStats.mean],
      ["90th Percentile (P90)", data.simStats.p90],
      ["Maximum Duration", data.simStats.max]
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
    wsSummary["!cols"] = [{ wch: 30 }, { wch: 28 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, "Project Summary");

    // Sheet 2: Activity Schedule & Float Table
    const scheduleHeaders = [
      "Activity", "Description", "Optimistic (a)", "Most Likely (m)", "Pessimistic (b)",
      "Expected (Te)", "Variance", "Early Start (ES)", "Early Finish (EF)",
      "Late Start (LS)", "Late Finish (LF)", "Slack / Float", "Critical Path?"
    ];
    const scheduleRows = data.activities.map(a => [
      a.act,
      a.desc || "",
      Number(a.a),
      Number(a.m),
      Number(a.b),
      Number(a.te.toFixed(2)),
      Number((a.var || Math.pow((a.b - a.a)/6, 2)).toFixed(2)),
      a.es !== undefined ? Number(a.es.toFixed(2)) : "",
      a.ef !== undefined ? Number(a.ef.toFixed(2)) : "",
      a.ls !== undefined ? Number(a.ls.toFixed(2)) : "",
      a.lf !== undefined ? Number(a.lf.toFixed(2)) : "",
      a.slack !== undefined ? Number(a.slack.toFixed(2)) : "",
      a.critical ? "YES" : "NO"
    ]);
    const wsSchedule = XLSX.utils.aoa_to_sheet([scheduleHeaders, ...scheduleRows]);
    wsSchedule["!cols"] = [
      { wch: 12 }, { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
      { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
      { wch: 14 }, { wch: 14 }, { wch: 14 }
    ];
    XLSX.utils.book_append_sheet(wb, wsSchedule, "Activity Schedule");

    // Sheet 3: Monte Carlo Simulation Runs (if available)
    if (data.simStats.list && data.simStats.list.length > 0) {
      const runsHeaders = ["Simulation Run #", "Project Duration (Days)"];
      const runsRows = data.simStats.list.map((dur, i) => [i + 1, Number(dur.toFixed(3))]);
      const wsRuns = XLSX.utils.aoa_to_sheet([runsHeaders, ...runsRows]);
      wsRuns["!cols"] = [{ wch: 18 }, { wch: 22 }];
      XLSX.utils.book_append_sheet(wb, wsRuns, "Simulation Data");
    }

    const filename = `${(data.projectName || "PERT_Project").replace(/[^a-z0-9]/gi, "_")}_PERT_Analysis.xlsx`;
    XLSX.writeFile(wb, filename);

    if (typeof showProjectsNotice === "function") {
      showProjectsNotice("Excel workbook downloaded successfully!", "success");
    }
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // Hook into recalculations
  function hookRecalculation() {
    const originalRenderTable = window.renderTable;
    if (typeof originalRenderTable === "function") {
      window.renderTable = function() {
        originalRenderTable.apply(this, arguments);
        setTimeout(renderReport, 60);
      };
    }
    const originalRunAll = window.runAll;
    if (typeof originalRunAll === "function") {
      window.runAll = function() {
        const res = originalRunAll.apply(this, arguments);
        setTimeout(renderReport, 60);
        return res;
      };
    }
  }

  window.pertReports = {
    render: renderReport,
    print: printReport,
    exportPdf: exportToPdf,
    exportExcel: exportToExcel,
    getData: getReportData
  };

  document.addEventListener("DOMContentLoaded", () => {
    hookRecalculation();
    setTimeout(renderReport, 300);
  });
})();
