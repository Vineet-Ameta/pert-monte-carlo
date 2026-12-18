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

    // Feature B: Cost Data
    const costActs = (window.projectState?.activities || []).map(a => {
      const aCost = Number(a.a_cost) || 0;
      const mCost = Number(a.m_cost) || 0;
      const bCost = Number(a.b_cost) || 0;
      const teCost = (aCost + 4 * mCost + bCost) / 6;
      const sdCost = (bCost - aCost) / 6;
      return { id: a.id, aCost, mCost, bCost, teCost, sdCost };
    });
    const hasCostData = costActs.some(a => a.aCost > 0 || a.mCost > 0 || a.bCost > 0);
    const costStats = window.projectState?.cost?.stats || null;
    const currency = window.projectState?.settings?.currency || "₹";

    // Feature A & C: EVM & Baselines
    const baselineList = window.projectState?.baselines || [];
    const baseline = baselineList.find(b => b.id === window.projectState?.activeBaselineId) || baselineList[baselineList.length - 1] || null;
    const updateList = window.projectState?.statusUpdates || [];
    const statusUpdate = updateList.find(u => u.id === window.projectState?.activeStatusUpdateId) || updateList[updateList.length - 1] || null;
    const evmMetrics = typeof pertEvm !== "undefined" && typeof pertEvm.getMetrics === "function" ? pertEvm.getMetrics() : null;
    const reforecast = typeof pertEvm !== "undefined" && typeof pertEvm.getReforecast === "function" ? pertEvm.getReforecast() : null;

    return {
      projectName,
      date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      activities: computed.activities,
      criticalPath: computed.criticalPath,
      criticalTe: computed.criticalTe,
      variance: computed.variance,
      sigma: computed.sigma,
      requiredDuration,
      probability: probText,
      simCount: durations.length,
      simStats: { p10, p50, p90, mean: meanSim, min: minSim, max: maxSim, list: durations },
      cost: {
        hasCostData,
        currency,
        activities: costActs,
        stats: costStats,
        requiredBudget: window.projectState?.settings?.requiredBudget,
        budgetProbability: window.projectState?.settings?.budgetProbability
      },
      evm: {
        baseline,
        statusUpdate,
        metrics: evmMetrics,
        reforecast
      }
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

    const curr = data.cost.currency || "₹";

    // Build Cost Section HTML (if cost data present)
    let costSectionHtml = "";
    if (data.cost.hasCostData) {
      const totalBAC = data.cost.activities.reduce((acc, a) => acc + a.teCost, 0);
      const totalVar = data.cost.activities.reduce((acc, a) => acc + (a.sdCost * a.sdCost), 0);
      const totalSD = Math.sqrt(totalVar);
      const stats = data.cost.stats;

      costSectionHtml = `
        <div style="margin-top:28px;padding-top:20px;border-top:2px solid #e2e8f0;">
          <div class="report-subhead">Probabilistic Project Cost Analysis</div>
          <div class="report-kpi-grid">
            <div class="report-kpi-card highlight">
              <div class="report-kpi-label">Expected Total Budget (BAC)</div>
              <div class="report-kpi-value">${curr} ${totalBAC.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              <div class="report-kpi-sub">Sum of PERT expected costs</div>
            </div>
            <div class="report-kpi-card">
              <div class="report-kpi-label">Cost Std Dev (σ)</div>
              <div class="report-kpi-value">${curr} ${totalSD.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              <div class="report-kpi-sub">Aggregated cost variance</div>
            </div>
            ${stats ? `
              <div class="report-kpi-card highlight">
                <div class="report-kpi-label">Cost Monte Carlo (P90)</div>
                <div class="report-kpi-value">${curr} ${Number(stats.p90).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</div>
                <div class="report-kpi-sub">90% confidence budget (${stats.count} runs)</div>
              </div>
              <div class="report-kpi-card">
                <div class="report-kpi-label">Primary Cost Driver</div>
                <div class="report-kpi-value" style="font-size:16px;">${stats.drivers[0]?.id || "—"}</div>
                <div class="report-kpi-sub">${stats.drivers[0]?.varianceShare.toFixed(1)}% of total cost variance</div>
              </div>
            ` : ""}
          </div>

          <table class="report-table" style="margin-top:14px;">
            <thead>
              <tr>
                <th>Act</th>
                <th>Cost a (Opt)</th>
                <th>Cost m (Likely)</th>
                <th>Cost b (Pess)</th>
                <th>Expected Cost</th>
                <th>Std Dev</th>
                <th>Cost Driver Rank</th>
              </tr>
            </thead>
            <tbody>
              ${data.cost.activities.map(a => {
                const driver = stats?.drivers?.find(d => d.id === a.id);
                const rank = stats?.drivers ? (stats.drivers.findIndex(d => d.id === a.id) + 1) : "—";
                return `
                  <tr>
                    <td><strong>${a.id}</strong></td>
                    <td>${curr} ${a.aCost.toLocaleString()}</td>
                    <td>${curr} ${a.mCost.toLocaleString()}</td>
                    <td>${curr} ${a.bCost.toLocaleString()}</td>
                    <td><strong>${curr} ${a.teCost.toFixed(2)}</strong></td>
                    <td>${curr} ${a.sdCost.toFixed(2)}</td>
                    <td>${rank !== "—" ? `#${rank} (${(driver?.varianceShare || 0).toFixed(1)}% var)` : "—"}</td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    // Build EVM & Progress Section HTML (if status update present)
    let evmSectionHtml = "";
    if (data.evm.metrics) {
      const m = data.evm.metrics;
      const f = data.evm.reforecast;

      evmSectionHtml = `
        <div style="margin-top:28px;padding-top:20px;border-top:2px solid #e2e8f0;">
          <div class="report-subhead">Earned Value (EVM) & Progress Tracking (Status Date: ${data.evm.statusUpdate?.statusDate || "Current"})</div>
          <div class="report-kpi-grid">
            <div class="report-kpi-card highlight">
              <div class="report-kpi-label">Overall Progress</div>
              <div class="report-kpi-value">${m.overallProgress.toFixed(1)}%</div>
              <div class="report-kpi-sub">EV / BAC completed</div>
            </div>
            <div class="report-kpi-card">
              <div class="report-kpi-label">SPI (Schedule Efficiency)</div>
              <div class="report-kpi-value" style="color:${m.spi >= 0.95 ? "#15803d" : "#b91c1c"};">${m.spi !== null ? m.spi.toFixed(2) : "n/a"}</div>
              <div class="report-kpi-sub">${m.scheduleStatus}</div>
            </div>
            <div class="report-kpi-card">
              <div class="report-kpi-label">CPI (Cost Efficiency)</div>
              <div class="report-kpi-value" style="color:${m.cpi >= 0.95 ? "#15803d" : "#b91c1c"};">${m.cpi !== null ? m.cpi.toFixed(2) : "n/a"}</div>
              <div class="report-kpi-sub">${m.costStatus}</div>
            </div>
            <div class="report-kpi-card highlight">
              <div class="report-kpi-label">EAC (Forecast at Completion)</div>
              <div class="report-kpi-value">${curr} ${m.eac.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</div>
              <div class="report-kpi-sub">VAC: ${curr} ${m.vac.toFixed(0)}</div>
            </div>
          </div>

          ${f ? `
            <div style="background:#f8fafc;padding:12px 16px;border-radius:8px;border:1px solid #e2e8f0;margin-top:14px;font-size:13px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;">
              <div><strong>Probabilistic Finish Forecast (P50):</strong> ${f.forecastFinishDateStr} (${f.slipDays > 0 ? `+${f.slipDays.toFixed(1)}d slip` : "On schedule"})</div>
              <div><strong>Confidence Meeting Baseline Date:</strong> ${f.probFinishOnTime.toFixed(1)}%</div>
              <div><strong>Confidence Staying Within Budget:</strong> ${f.probWithinBudget.toFixed(1)}%</div>
            </div>
          ` : ""}
        </div>
      `;
    }

    container.innerHTML = `
      <div id="executiveReportContent" class="report-sheet">
        <div class="report-header">
          <div class="report-title-area">
            <h2>${data.projectName}</h2>
            <p>PERT Network Schedule, Probabilistic Cost & EVM Assessment Report</p>
          </div>
          <div class="report-meta-area">
            <div><strong>Report Date:</strong> ${data.date}</div>
            <div><strong>Method:</strong> 3-Point PERT, Beta Monte Carlo & Earned Value Analysis</div>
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

        ${costSectionHtml}
        ${evmSectionHtml}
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
      alert("No report content available to export. Please add activities first.");
      return;
    }

    const data = getReportData();
    const filename = `${(data?.projectName || "PERT_Project").replace(/[^a-z0-9]/gi, "_")}_Executive_Report.pdf`;

    // Load html2pdf from CDN dynamically if needed
    if (typeof html2pdf === "undefined") {
      try {
        await loadScript("https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js");
      } catch (err) {
        console.warn("Could not load html2pdf, falling back to print:", err);
        window.print();
        return;
      }
    }

    // Create a pristine fixed container visible on top (NOT negative z-index)
    // with a loading backdrop so the user sees progress while html2canvas renders
    const backdrop = document.createElement("div");
    backdrop.id = "pdfRenderBackdrop";
    backdrop.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.85);z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;overflow-y:auto;padding:30px 10px;";
    
    const banner = document.createElement("div");
    banner.style.cssText = "background:#2563eb;color:#ffffff;padding:10px 24px;border-radius:8px;font-weight:700;font-size:14px;margin-bottom:16px;box-shadow:0 4px 12px rgba(0,0,0,0.2);";
    banner.textContent = "⏳ Generating High-Resolution PDF... Please wait a moment.";
    backdrop.appendChild(banner);

    const clone = element.cloneNode(true);
    clone.style.cssText = "width:820px;max-width:820px;background:#ffffff;color:#0f172a;box-sizing:border-box;box-shadow:0 10px 30px rgba(0,0,0,0.3);border-radius:8px;";
    backdrop.appendChild(clone);
    document.body.appendChild(backdrop);

    const opt = {
      margin: [8, 8, 8, 8],
      filename: filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        scrollX: 0,
        scrollY: 0,
        windowWidth: 850,
        backgroundColor: '#ffffff'
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    try {
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("Generating PDF...", "info");
      }
      // Use official html2pdf API: html2pdf().set(opt).from(source).save()
      await html2pdf().set(opt).from(clone).save();
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("PDF downloaded successfully!", "success");
      }
    } catch (e) {
      console.error("PDF export error:", e);
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("PDF generator notice: Opening print dialog as fallback...", "info");
      }
      window.print();
    } finally {
      if (backdrop && backdrop.parentNode) {
        backdrop.parentNode.removeChild(backdrop);
      }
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

    // Sheet: Cost Results (if cost data present)
    if (data.cost && data.cost.hasCostData) {
      const costHeaders = [
        "Activity", "Cost Optimistic (a)", "Cost Most Likely (m)", "Cost Pessimistic (b)",
        "Expected Cost (Te)", "Cost Std Dev (σ)", "Variance (σ²)"
      ];
      const costRows = data.cost.activities.map(a => [
        a.id,
        a.aCost,
        a.mCost,
        a.bCost,
        Number(a.teCost.toFixed(2)),
        Number(a.sdCost.toFixed(2)),
        Number((a.sdCost * a.sdCost).toFixed(2))
      ]);
      const wsCost = XLSX.utils.aoa_to_sheet([costHeaders, ...costRows]);
      wsCost["!cols"] = [{ wch: 14 }, { wch: 20 }, { wch: 22 }, { wch: 20 }, { wch: 18 }, { wch: 16 }, { wch: 16 }];
      XLSX.utils.book_append_sheet(wb, wsCost, "Cost Results");

      // Sheet: Cost Simulation Summary & Cost Drivers
      if (data.cost.stats) {
        const cs = data.cost.stats;
        const csHeaders = ["Metric", "Value", "Unit"];
        const csRows = [
          ["Cost Simulation Count", cs.count, "runs"],
          ["Mean Project Cost", Number(cs.mean.toFixed(2)), data.cost.currency],
          ["Cost Std Dev", Number(cs.stdDev.toFixed(2)), data.cost.currency],
          ["Minimum Simulated Cost", Number(cs.min.toFixed(2)), data.cost.currency],
          ["10th Percentile (P10)", Number(cs.p10.toFixed(2)), data.cost.currency],
          ["Median Cost (P50)", Number(cs.p50.toFixed(2)), data.cost.currency],
          ["80th Percentile (P80)", Number(cs.p80.toFixed(2)), data.cost.currency],
          ["90th Percentile (P90)", Number(cs.p90.toFixed(2)), data.cost.currency],
          ["Maximum Simulated Cost", Number(cs.max.toFixed(2)), data.cost.currency],
          ["Target Budget", data.cost.requiredBudget ?? "—", data.cost.currency],
          ["Probability Within Budget", data.cost.budgetProbability !== null && data.cost.budgetProbability !== undefined ? `${data.cost.budgetProbability.toFixed(1)}%` : "—", ""]
        ];
        const wsCostSim = XLSX.utils.aoa_to_sheet([csHeaders, ...csRows]);
        wsCostSim["!cols"] = [{ wch: 26 }, { wch: 18 }, { wch: 12 }];
        XLSX.utils.book_append_sheet(wb, wsCostSim, "Cost Simulation Summary");

        if (cs.drivers && cs.drivers.length > 0) {
          const cdHeaders = ["Rank", "Activity", "Expected Cost", "Cost Std Dev", "Variance Share (%)", "Correlation with Total Cost"];
          const cdRows = cs.drivers.map((d, i) => [
            i + 1,
            d.id,
            Number(d.teCost.toFixed(2)),
            Number(d.sdCost.toFixed(2)),
            Number(d.varianceShare.toFixed(2)),
            Number(d.correlation.toFixed(3))
          ]);
          const wsDrivers = XLSX.utils.aoa_to_sheet([cdHeaders, ...cdRows]);
          wsDrivers["!cols"] = [{ wch: 8 }, { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 26 }];
          XLSX.utils.book_append_sheet(wb, wsDrivers, "Cost Drivers");
        }
      }
    }

    // Sheet: Baselines (if any baselines exist)
    const baselines = window.projectState?.baselines || [];
    if (baselines.length > 0) {
      const bHeaders = ["Version", "Baseline Name", "Created Date", "Planned Duration (Days)", "BAC (Budget)", "Start Date", "Finish Date"];
      const bRows = baselines.map(b => [
        b.version,
        b.name,
        b.createdAt,
        b.snapshot?.totalTe ?? "—",
        b.snapshot?.bac ?? "—",
        b.snapshot?.startDate ?? "—",
        b.snapshot?.finishDate ?? "—"
      ]);
      const wsB = XLSX.utils.aoa_to_sheet([bHeaders, ...bRows]);
      wsB["!cols"] = [{ wch: 10 }, { wch: 26 }, { wch: 22 }, { wch: 22 }, { wch: 16 }, { wch: 14 }, { wch: 14 }];
      XLSX.utils.book_append_sheet(wb, wsB, "Baselines");
    }

    // Sheet: Status Updates (if any updates exist)
    const statusUpdates = window.projectState?.statusUpdates || [];
    if (statusUpdates.length > 0) {
      const suHeaders = ["Update ID", "Status Date", "Overall Progress (%)", "SPI", "CPI", "EAC", "Notes"];
      const suRows = statusUpdates.map(u => [
        u.id,
        u.statusDate,
        u.summary?.overallProgress ? Number(u.summary.overallProgress.toFixed(1)) : "—",
        u.summary?.spi ? Number(u.summary.spi.toFixed(2)) : "—",
        u.summary?.cpi ? Number(u.summary.cpi.toFixed(2)) : "—",
        u.summary?.eac ? Number(u.summary.eac.toFixed(2)) : "—",
        u.notes || ""
      ]);
      const wsSU = XLSX.utils.aoa_to_sheet([suHeaders, ...suRows]);
      wsSU["!cols"] = [{ wch: 18 }, { wch: 14 }, { wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 30 }];
      XLSX.utils.book_append_sheet(wb, wsSU, "Status Updates");
    }

    // Sheet: EVM Metrics & Activity Progress (if active update & metrics exist)
    if (data.evm && data.evm.metrics) {
      const em = data.evm.metrics;
      const evmHeaders = ["EVM Metric", "Symbol", "Value", "Interpretation"];
      const evmRows = [
        ["Budget at Completion", "BAC", Number(em.bac.toFixed(2)), "Total planned baseline budget"],
        ["Planned Value", "PV", Number(em.pv.toFixed(2)), "Budgeted cost of work scheduled"],
        ["Earned Value", "EV", Number(em.ev.toFixed(2)), "Budgeted cost of work performed"],
        ["Actual Cost", "AC", Number(em.ac.toFixed(2)), "Actual cost incurred to date"],
        ["Schedule Variance", "SV", Number(em.sv.toFixed(2)), em.sv >= 0 ? "Ahead of schedule" : "Behind schedule"],
        ["Cost Variance", "CV", Number(em.cv.toFixed(2)), em.cv >= 0 ? "Under budget" : "Over budget"],
        ["Schedule Performance Index", "SPI", em.spi !== null ? Number(em.spi.toFixed(3)) : "n/a", em.scheduleStatus],
        ["Cost Performance Index", "CPI", em.cpi !== null ? Number(em.cpi.toFixed(3)) : "n/a", em.costStatus],
        ["Estimate at Completion", "EAC", Number(em.eac.toFixed(2)), "Projected final cost"],
        ["Estimate to Complete", "ETC", Number(em.etc.toFixed(2)), "Expected cost to finish remaining work"],
        ["Variance at Completion", "VAC", Number(em.vac.toFixed(2)), em.vac >= 0 ? "Projected budget surplus" : "Projected overrun"],
        ["To-Complete Performance Index", "TCPI", em.tcpi !== null ? Number(em.tcpi.toFixed(3)) : "n/a", "Efficiency needed to finish within BAC"]
      ];
      const wsEVM = XLSX.utils.aoa_to_sheet([evmHeaders, ...evmRows]);
      wsEVM["!cols"] = [{ wch: 28 }, { wch: 10 }, { wch: 18 }, { wch: 35 }];
      XLSX.utils.book_append_sheet(wb, wsEVM, "EVM Metrics");

      if (em.activities && em.activities.length > 0) {
        const apHeaders = ["Activity", "BAC", "% Complete", "PV", "EV", "AC", "SV", "CV", "SPI", "CPI", "Status"];
        const apRows = em.activities.map(a => [
          a.id,
          Number(a.bac.toFixed(2)),
          Number(a.actualPct.toFixed(1)),
          Number(a.pv.toFixed(2)),
          Number(a.ev.toFixed(2)),
          Number(a.ac.toFixed(2)),
          Number(a.sv.toFixed(2)),
          Number(a.cv.toFixed(2)),
          a.spi !== null ? Number(a.spi.toFixed(2)) : "n/a",
          a.cpi !== null ? Number(a.cpi.toFixed(2)) : "n/a",
          a.statusBadge
        ]);
        const wsAP = XLSX.utils.aoa_to_sheet([apHeaders, ...apRows]);
        wsAP["!cols"] = [{ wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 16 }];
        XLSX.utils.book_append_sheet(wb, wsAP, "Activity Progress");
      }
    }

    // Sheet: Forecast Summary (if reforecast available)
    if (data.evm && data.evm.reforecast) {
      const rf = data.evm.reforecast;
      const fHeaders = ["Forecast Metric", "Value"];
      const fRows = [
        ["Median Completion Duration (P50)", `${rf.medianDur.toFixed(1)} days`],
        ["90th Percentile Duration (P90)", `${rf.p90Dur.toFixed(1)} days`],
        ["Projected Finish Date (P50)", rf.forecastFinishDateStr],
        ["Projected Schedule Slippage", `${rf.slipDays > 0 ? "+" : ""}${rf.slipDays.toFixed(1)} days`],
        ["Probability of On-Time Finish", `${rf.probFinishOnTime.toFixed(1)}%`],
        ["Projected Cost at Completion (P50)", Number(rf.p50Cost.toFixed(2))],
        ["Projected Cost at Completion (P90)", Number(rf.p90Cost.toFixed(2))],
        ["Probability Within Baseline Budget", `${rf.probWithinBudget.toFixed(1)}%`]
      ];
      const wsF = XLSX.utils.aoa_to_sheet([fHeaders, ...fRows]);
      wsF["!cols"] = [{ wch: 34 }, { wch: 24 }];
      XLSX.utils.book_append_sheet(wb, wsF, "Forecast Summary");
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
