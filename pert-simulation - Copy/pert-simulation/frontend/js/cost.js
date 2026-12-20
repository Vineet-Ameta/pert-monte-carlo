/* =========================================================
   cost.js — PROBABILISTIC COST MODELING ENGINE (Stages 3 & 4)
   =========================================================
   Features:
   - Three-point cost estimation (a_cost, m_cost, b_cost)
   - Beta-PERT cost simulation (reuses pert.js alpha/beta/sampling)
   - Method 1 tabular cost editor & Method 2 visual network viewer
   - Cost drivers ranking & Tornado sensitivity chart
   - Statistical KPIs: Mean, SD, Min, Max, P10, P50, P80, P90
   - Interactive Required Budget <-> Probability editing (ENTER commit)
   - 100% Shared projectState with Schedule mode
   ========================================================= */

(function() {
  let costSimulations = [];
  let currentCostSim = -1;
  let activeCostMethod = 1;
  let costZoomLevel = 1.0;

  // Correlation helper: Pearson r(X, Y)
  function pearsonCorrelation(xArr, yArr) {
    const n = xArr.length;
    if (n === 0) return 0;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0, sumY2 = 0;
    for (let i = 0; i < n; i++) {
      const x = xArr[i], y = yArr[i];
      sumX += x; sumY += y;
      sumXY += x * y;
      sumX2 += x * x; sumY2 += y * y;
    }
    const numerator = n * sumXY - sumX * sumY;
    const denominator = Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY));
    return denominator === 0 ? 0 : (numerator / denominator);
  }

  // Get current currency symbol from settings (default ₹)
  function getCurrency() {
    return (window.projectState && window.projectState.settings && window.projectState.settings.currency) || "₹";
  }

  // Format currency value
  function formatMoney(amount, decimals = 2) {
    if (amount === null || amount === undefined || isNaN(amount)) return "—";
    const curr = getCurrency();
    return `${curr} ${Number(amount).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
  }

  function syncCostToAllStates(actId, field, val) {
    const num = Math.max(0, Number(val) || 0);

    // 1. projectState.activities
    if (window.projectState && Array.isArray(window.projectState.activities)) {
      const p = window.projectState.activities.find(x => x.id === actId);
      if (p) p[field] = num;
    }

    // 2. method1State.activities
    if (typeof method1State !== "undefined" && Array.isArray(method1State.activities)) {
      const m = method1State.activities.find(x => x.id === actId);
      if (m) m[field] = num;
    }

    // 3. global activities
    if (typeof activities !== "undefined" && Array.isArray(activities)) {
      const g = activities.find(x => x.id === actId);
      if (g) g[field] = num;
    }

    // 4. builderActivities
    if (typeof builderActivities !== "undefined" && Array.isArray(builderActivities)) {
      const b = builderActivities.find(x => x.id === actId);
      if (b) b[field] = num;
    }
  }

  // ---------------------------------------------------------
  // 1. Data Access & Sync
  // ---------------------------------------------------------
  function getActivities() {
    if (window.projectState && Array.isArray(window.projectState.activities) && window.projectState.activities.length > 0) {
      return window.projectState.activities;
    }
    if (typeof read === "function") {
      try {
        const r = read();
        if (r && r.length) return r;
      } catch (_) {}
    }
    return [];
  }

  // ---------------------------------------------------------
  // 2. Render Method 1: Tabular Cost Input
  // ---------------------------------------------------------
  function renderCostTable() {
    const tbody = document.getElementById("costInputBody");
    if (!tbody) return;
    const acts = getActivities();
    tbody.innerHTML = "";

    const isIntegrated = !!(window.projectState?.settings?.costIntegratedMode);
    const toggleEl = document.getElementById("costIntegratedModeToggle");
    if (toggleEl) toggleEl.checked = isIntegrated;

    // Update table header depending on mode
    const thead = (typeof tbody.closest === "function") ? tbody.closest("table")?.querySelector("thead") : null;
    if (thead) {
      if (isIntegrated) {
        thead.innerHTML = `
          <tr>
            <th>Activity</th>
            <th>Description</th>
            <th>Duration Te</th>
            <th>Fixed Cost</th>
            <th>Daily Rate (/day)</th>
            <th>Calculation</th>
            <th>Expected Cost</th>
            <th>Cost Std Dev</th>
          </tr>
        `;
      } else {
        thead.innerHTML = `
          <tr>
            <th>Activity</th>
            <th>Description</th>
            <th>Duration Te</th>
            <th>Optimistic Cost (a)</th>
            <th>Most Likely Cost (m)</th>
            <th>Pessimistic Cost (b)</th>
            <th>Expected Cost</th>
            <th>Cost Std Dev</th>
          </tr>
        `;
      }
    }

    if (acts.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="padding:24px;color:#94a3b8;text-align:center;">No activities found in project. Add activities in <b>Schedule</b> mode first.</td></tr>`;
      return;
    }

    acts.forEach((a, idx) => {
      const aCost = a.a_cost !== undefined ? a.a_cost : 0;
      const mCost = a.m_cost !== undefined ? a.m_cost : 0;
      const bCost = a.b_cost !== undefined ? a.b_cost : 0;
      const teDur = ((Number(a.a) || 0) + 4 * (Number(a.m) || 0) + (Number(a.b) || 0)) / 6;
      const sdDur = ((Number(a.b) || 0) - (Number(a.a) || 0)) / 6;

      const fixedCost = a.fixed_cost !== undefined ? a.fixed_cost : (mCost || aCost || 0);
      const dailyRate = a.daily_rate !== undefined ? a.daily_rate : 0;

      let teCost, sdCost;
      if (isIntegrated) {
        teCost = fixedCost + (dailyRate * teDur);
        sdCost = Math.abs(dailyRate * sdDur);
      } else {
        teCost = (aCost + 4 * mCost + bCost) / 6;
        sdCost = (bCost - aCost) / 6;
      }

      const tr = document.createElement("tr");
      if (isIntegrated) {
        tr.innerHTML = `
          <td><b>${a.id}</b></td>
          <td style="text-align:left;color:#475569;">${a.description || a.desc || "—"}</td>
          <td><span style="background:#eff6ff;padding:2px 6px;border-radius:4px;font-weight:700;color:#1e40af;">${teDur.toFixed(1)}d</span></td>
          <td><input type="number" min="0" step="any" class="cost-input" data-id="${a.id}" data-field="fixed_cost" value="${fixedCost}"></td>
          <td><input type="number" min="0" step="any" class="cost-input" data-id="${a.id}" data-field="daily_rate" value="${dailyRate}"></td>
          <td style="font-size:12px;color:#64748b;" class="calc-label-cell">${formatMoney(fixedCost, 0)} + (${formatMoney(dailyRate, 0)}/d × ${teDur.toFixed(1)}d)</td>
          <td style="font-weight:700;color:#0f766e;" class="row-te-cost">${formatMoney(teCost)}</td>
          <td style="color:#64748b;" class="row-sd-cost">${formatMoney(sdCost)}</td>
        `;
      } else {
        tr.innerHTML = `
          <td><b>${a.id}</b></td>
          <td style="text-align:left;color:#475569;">${a.description || a.desc || "—"}</td>
          <td><span style="background:#eff6ff;padding:2px 6px;border-radius:4px;font-weight:700;color:#1e40af;">${teDur.toFixed(1)}d</span></td>
          <td><input type="number" min="0" step="any" class="cost-input" data-id="${a.id}" data-field="a_cost" value="${aCost}"></td>
          <td><input type="number" min="0" step="any" class="cost-input" data-id="${a.id}" data-field="m_cost" value="${mCost}"></td>
          <td><input type="number" min="0" step="any" class="cost-input" data-id="${a.id}" data-field="b_cost" value="${bCost}"></td>
          <td style="font-weight:700;color:#0f766e;" class="row-te-cost">${formatMoney(teCost)}</td>
          <td style="color:#64748b;" class="row-sd-cost">${formatMoney(sdCost)}</td>
        `;
      }

      // Live edit handler that updates row calculations in-place without rebuilding DOM
      const updateRowCalc = () => {
        let rowTe = 0, rowSd = 0;
        if (isIntegrated) {
          const curFixed = Number(tr.querySelector('[data-field="fixed_cost"]')?.value) || 0;
          const curRate = Number(tr.querySelector('[data-field="daily_rate"]')?.value) || 0;
          rowTe = curFixed + (curRate * teDur);
          rowSd = Math.abs(curRate * sdDur);
          const calcEl = tr.querySelector(".calc-label-cell");
          if (calcEl) calcEl.textContent = `${formatMoney(curFixed, 0)} + (${formatMoney(curRate, 0)}/d × ${teDur.toFixed(1)}d)`;
        } else {
          const curA = Number(tr.querySelector('[data-field="a_cost"]')?.value) || 0;
          const curM = Number(tr.querySelector('[data-field="m_cost"]')?.value) || 0;
          const curB = Number(tr.querySelector('[data-field="b_cost"]')?.value) || 0;
          rowTe = (curA + 4 * curM + curB) / 6;
          rowSd = (curB - curA) / 6;
        }

        const teEl = tr.querySelector(".row-te-cost");
        if (teEl) teEl.textContent = formatMoney(rowTe);
        const sdEl = tr.querySelector(".row-sd-cost");
        if (sdEl) sdEl.textContent = formatMoney(rowSd);
      };

      const handleInput = (e) => {
        const actId = e.target.dataset.id;
        const field = e.target.dataset.field;
        const val = Math.max(0, Number(e.target.value) || 0);

        // Sync to all state objects immediately
        syncCostToAllStates(actId, field, val);

        const target = acts.find(x => x.id === actId);
        if (target) target[field] = val;

        // Update in-place without destroying DOM elements
        updateRowCalc();

        if (activeCostMethod === 2) {
          renderCostNetwork(window.projectState?.cost?.stats?.drivers || []);
        }
      };

      tr.querySelectorAll(".cost-input").forEach(inp => {
        inp.addEventListener("input", handleInput);
        inp.addEventListener("change", handleInput);
      });

      tbody.appendChild(tr);
    });

    // Sync currency selector
    const currSel = document.getElementById("costCurrencySelect");
    if (currSel) currSel.value = getCurrency();
  }

  // ---------------------------------------------------------
  // 3. Render Method 2: Cost Network Diagram
  // ---------------------------------------------------------
  function renderCostNetwork(highlightDrivers = []) {
    const svg = document.getElementById("costDiagram");
    if (!svg) return;
    const acts = getActivities();
    if (!acts.length) return;

    svg.innerHTML = "";
    // Reuse layout positions from projectState
    const positions = (window.projectState && window.projectState.layout && window.projectState.layout.positions) || {};
    const topDriverIds = new Set(highlightDrivers.slice(0, 3).map(d => d.id));

    // Defs for arrows
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    defs.innerHTML = `
      <marker id="costArrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b"/>
      </marker>
      <marker id="costArrowDriver" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#d97706"/>
      </marker>
    `;
    svg.appendChild(defs);

    const NW = 170, NH = 100;
    const nodeCoords = {};

    // Auto-assign coordinates if missing
    acts.forEach((a, idx) => {
      const pos = positions[a.id] || { x: 80 + (idx % 6) * 230, y: 80 + Math.floor(idx / 6) * 160 };
      nodeCoords[a.id] = pos;
    });

    // Draw connection edges
    acts.forEach(a => {
      (a.predecessors || []).forEach(pId => {
        const from = nodeCoords[pId];
        const to = nodeCoords[a.id];
        if (from && to) {
          const isDriverEdge = topDriverIds.has(pId) && topDriverIds.has(a.id);
          const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
          const startX = from.x + NW, startY = from.y + NH / 2;
          const endX = to.x, endY = to.y + NH / 2;
          const dx = Math.abs(endX - startX) / 2;
          path.setAttribute("d", `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`);
          path.setAttribute("fill", "none");
          path.setAttribute("stroke", isDriverEdge ? "#d97706" : "#94a3b8");
          path.setAttribute("stroke-width", isDriverEdge ? "3" : "2");
          path.setAttribute("marker-end", isDriverEdge ? "url(#costArrowDriver)" : "url(#costArrow)");
          svg.appendChild(path);
        }
      });
    });

    // Draw activity cards
    acts.forEach(a => {
      const pos = nodeCoords[a.id];
      const isTopDriver = topDriverIds.has(a.id);
      const aCost = Number(a.a_cost) || 0;
      const mCost = Number(a.m_cost) || 0;
      const bCost = Number(a.b_cost) || 0;
      const teCost = (aCost + 4 * mCost + bCost) / 6;

      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("transform", `translate(${pos.x}, ${pos.y})`);

      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("width", NW);
      rect.setAttribute("height", NH);
      rect.setAttribute("rx", "10");
      rect.setAttribute("fill", isTopDriver ? "#fffbeb" : "#ffffff");
      rect.setAttribute("stroke", isTopDriver ? "#d97706" : "#334155");
      rect.setAttribute("stroke-width", isTopDriver ? "3" : "2");
      g.appendChild(rect);

      // Title
      const textTitle = document.createElementNS("http://www.w3.org/2000/svg", "text");
      textTitle.setAttribute("x", "14");
      textTitle.setAttribute("y", "28");
      textTitle.setAttribute("font-size", "18");
      textTitle.setAttribute("font-weight", "bold");
      textTitle.setAttribute("fill", "#111827");
      textTitle.textContent = a.id;
      g.appendChild(textTitle);

      // Cost badge
      const textCost = document.createElementNS("http://www.w3.org/2000/svg", "text");
      textCost.setAttribute("x", "14");
      textCost.setAttribute("y", "52");
      textCost.setAttribute("font-size", "13");
      textCost.setAttribute("font-weight", "bold");
      textCost.setAttribute("fill", isTopDriver ? "#b45309" : "#0f766e");
      textCost.textContent = formatMoney(teCost);
      g.appendChild(textCost);

      // Range text
      const textRange = document.createElementNS("http://www.w3.org/2000/svg", "text");
      textRange.setAttribute("x", "14");
      textRange.setAttribute("y", "72");
      textRange.setAttribute("font-size", "11");
      textRange.setAttribute("fill", "#64748b");
      textRange.textContent = `[${aCost} / ${mCost} / ${bCost}]`;
      g.appendChild(textRange);

      if (isTopDriver) {
        const textBadge = document.createElementNS("http://www.w3.org/2000/svg", "text");
        textBadge.setAttribute("x", "14");
        textBadge.setAttribute("y", "90");
        textBadge.setAttribute("font-size", "10");
        textBadge.setAttribute("font-weight", "800");
        textBadge.setAttribute("fill", "#b45309");
        textBadge.textContent = "⚡ TOP COST DRIVER";
        g.appendChild(textBadge);
      }

      svg.appendChild(g);
    });

    applyCostZoom();
  }

  function applyCostZoom() {
    const svg = document.getElementById("costDiagram");
    if (!svg) return;
    const baseW = 3200, baseH = 1300;
    const viewW = baseW / costZoomLevel;
    const viewH = baseH / costZoomLevel;
    svg.setAttribute("viewBox", `0 0 ${viewW} ${viewH}`);
    const badge = document.getElementById("costZoomBadge");
    if (badge) badge.textContent = `${Math.round(costZoomLevel * 100)}%`;
  }

  // ---------------------------------------------------------
  // 4. Monte Carlo Cost Simulation Engine
  // ---------------------------------------------------------
  function runCostSimulation(count = 1200) {
    const acts = getActivities();
    if (!acts.length) return null;

    const isIntegrated = !!(window.projectState?.settings?.costIntegratedMode);

    // Precalculate parameters per activity
    const actParams = acts.map(a => {
      const aCost = Number(a.a_cost) || 0;
      const mCost = Number(a.m_cost) || 0;
      const bCost = Number(a.b_cost) || 0;

      const aDur = Number(a.a) || 0;
      const mDur = Number(a.m) || 0;
      const bDur = Number(a.b) || 0;
      const durTe = (aDur + 4 * mDur + bDur) / 6;
      const durSd = (bDur - aDur) / 6;
      const durAlpha = typeof alpha === "function" ? alpha(aDur, mDur, bDur) : 4;
      const durBeta = typeof beta === "function" ? beta(aDur, mDur, bDur) : 4;

      const fixedCost = a.fixed_cost !== undefined ? Number(a.fixed_cost) : (mCost || aCost || 0);
      const dailyRate = a.daily_rate !== undefined ? Number(a.daily_rate) : 0;

      let teCost, sdCost, varCost;
      let costAlpha = 4, costBeta = 4;

      if (isIntegrated) {
        teCost = fixedCost + (dailyRate * durTe);
        sdCost = Math.abs(dailyRate * durSd);
        varCost = sdCost * sdCost;
      } else {
        costAlpha = typeof alpha === "function" ? alpha(aCost, mCost, bCost) : 4;
        costBeta = typeof beta === "function" ? beta(aCost, mCost, bCost) : 4;
        teCost = (aCost + 4 * mCost + bCost) / 6;
        sdCost = (bCost - aCost) / 6;
        varCost = sdCost * sdCost;
      }

      return {
        id: a.id,
        preds: a.predecessors || [],
        aCost, mCost, bCost,
        fixedCost, dailyRate,
        aDur, mDur, bDur, durTe, durSd, durAlpha, durBeta,
        costAlpha, costBeta,
        teCost, sdCost, varCost,
        samples: [],
        durSamples: []
      };
    });

    const simulations = [];
    const totalCosts = [];

    // Monte Carlo sampling loop
    for (let s = 0; s < count; s++) {
      let simTotal = 0;
      const actSampled = {};
      const actDurs = {};

      for (let i = 0; i < actParams.length; i++) {
        const p = actParams[i];
        let dVal = p.durTe;
        if (typeof randomDurationFast === "function") {
          dVal = randomDurationFast(p.aDur, p.mDur, p.bDur, p.durAlpha, p.durBeta);
        }
        dVal = Math.max(0, dVal);
        p.durSamples.push(dVal);
        actDurs[p.id] = dVal;

        let val;
        if (isIntegrated) {
          val = p.fixedCost + (p.dailyRate * dVal);
        } else {
          if (typeof randomDurationFast === "function") {
            val = randomDurationFast(p.aCost, p.mCost, p.bCost, p.costAlpha, p.costBeta);
          } else {
            val = p.teCost;
          }
        }
        val = Math.max(0, val);
        p.samples.push(val);
        actSampled[p.id] = val;
        simTotal += val;
      }

      totalCosts.push(simTotal);
      simulations.push({
        simNumber: s + 1,
        totalCost: simTotal,
        activityCosts: actSampled,
        activityDurations: actDurs
      });
    }

    // Sort total costs for percentiles
    const sorted = [...totalCosts].sort((a, b) => a - b);
    const sum = totalCosts.reduce((acc, c) => acc + c, 0);
    const mean = sum / count;
    const min = sorted[0];
    const max = sorted[sorted.length - 1];

    // Variance & StdDev of total cost
    const sumSqDiff = totalCosts.reduce((acc, c) => acc + Math.pow(c - mean, 2), 0);
    const stdDev = Math.sqrt(sumSqDiff / count);

    // Percentiles
    const p10 = sorted[Math.floor(count * 0.1)];
    const p50 = sorted[Math.floor(count * 0.5)];
    const p80 = sorted[Math.floor(count * 0.8)];
    const p90 = sorted[Math.floor(count * 0.9)];

    // Cost Drivers Sensitivity Ranking (Share of Total Variance + Correlation)
    const totalVariance = actParams.reduce((acc, p) => acc + p.varCost, 0);
    const drivers = actParams.map(p => {
      const varShare = totalVariance > 0 ? (p.varCost / totalVariance) * 100 : (100 / actParams.length);
      const corr = pearsonCorrelation(p.samples, totalCosts);
      return {
        id: p.id,
        teCost: p.teCost,
        sdCost: p.sdCost,
        varianceShare: varShare,
        correlation: corr
      };
    }).sort((a, b) => b.varianceShare - a.varianceShare);

    const statsResult = {
      count,
      mean,
      stdDev,
      min,
      max,
      p10,
      p50,
      p80,
      p90,
      drivers
    };

    return { simulations, stats: statsResult, totalCosts, actParams };
  }

  // ---------------------------------------------------------
  // 5. Render Results Table & Statistical KPI Cards
  // ---------------------------------------------------------
  function renderCostResults() {
    if (!costSimulations.length || currentCostSim < 0) return;
    const sim = costSimulations[currentCostSim];
    const statsData = window.projectState.cost.stats;
    const tbody = document.getElementById("costResultBody");
    if (!tbody || !statsData) return;

    tbody.innerHTML = "";
    const acts = getActivities();
    const totalSimCost = sim.totalCost;

    acts.forEach(a => {
      const aCost = Number(a.a_cost) || 0;
      const mCost = Number(a.m_cost) || 0;
      const bCost = Number(a.b_cost) || 0;
      const aVal = typeof alpha === "function" ? alpha(aCost, mCost, bCost) : 4;
      const bVal = typeof beta === "function" ? beta(aCost, mCost, bCost) : 4;
      const teCost = (aCost + 4 * mCost + bCost) / 6;
      const sdCost = (bCost - aCost) / 6;
      const currentSampled = sim.activityCosts[a.id] ?? teCost;
      const driver = statsData.drivers.find(d => d.id === a.id);
      const rank = statsData.drivers.findIndex(d => d.id === a.id) + 1;
      const shareOfTotal = totalSimCost > 0 ? (currentSampled / totalSimCost) * 100 : 0;

      const rankBadgeCls = rank === 1 ? "sum-high" : rank <= 3 ? "sum-mid" : "sum-low";

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><b>${a.id}</b></td>
        <td>${formatMoney(aCost, 0)}</td>
        <td>${formatMoney(mCost, 0)}</td>
        <td>${formatMoney(bCost, 0)}</td>
        <td>${aVal.toFixed(1)}</td>
        <td>${bVal.toFixed(1)}</td>
        <td style="font-weight:700;color:#2563eb;">${formatMoney(currentSampled)}</td>
        <td style="font-weight:700;color:#0f766e;">${formatMoney(teCost)}</td>
        <td>${formatMoney(sdCost)}</td>
        <td><span class="${rankBadgeCls}" style="padding:3px 8px;border-radius:4px;font-size:12px;">#${rank} (${(driver?.varianceShare || 0).toFixed(1)}% var)</span></td>
        <td style="font-weight:600;">${shareOfTotal.toFixed(1)}%</td>
      `;
      tbody.appendChild(tr);
    });

    // Update Navigation
    const navBox = document.getElementById("costSimControls");
    if (navBox) {
      navBox.style.display = "flex";
      document.getElementById("costSimDisplay").textContent = `${currentCostSim + 1} / ${costSimulations.length}`;
      document.getElementById("costPrevBtn").disabled = currentCostSim <= 0;
      document.getElementById("costNextBtn").disabled = currentCostSim >= costSimulations.length - 1;
    }

    // Update KPI cards
    document.getElementById("costStatCompleted").textContent = statsData.count;
    document.getElementById("costStatCurrent").textContent = formatMoney(sim.totalCost);
    document.getElementById("costStatAverage").textContent = formatMoney(statsData.mean);
    document.getElementById("costStatMax").textContent = formatMoney(statsData.max);
    document.getElementById("costStatMin").textContent = formatMoney(statsData.min);
    document.getElementById("costStatTopDriver").textContent = statsData.drivers[0] ? `${statsData.drivers[0].id} (${statsData.drivers[0].varianceShare.toFixed(0)}% var)` : "—";

    updateBudgetDisplay();
  }

  // ---------------------------------------------------------
  // 6. Required Budget <-> Probability
  // ---------------------------------------------------------
  function updateBudgetDisplay() {
    const reqBudget = window.projectState.settings.requiredBudget;
    const reqEl = document.getElementById("costStatRequiredDisplay");
    const probEl = document.getElementById("costStatProbability");
    const totalCosts = window.projectState.cost.projectCosts || [];

    if (reqEl && !reqEl.querySelector("input")) {
      reqEl.textContent = reqBudget !== null && reqBudget !== undefined ? formatMoney(reqBudget) : "—";
    }

    if (probEl && !probEl.querySelector("input")) {
      if (reqBudget !== null && reqBudget !== undefined && totalCosts.length > 0) {
        const countUnder = totalCosts.filter(c => c <= reqBudget).length;
        const prob = (countUnder / totalCosts.length) * 100;
        probEl.textContent = `${prob.toFixed(1)}%`;
        window.projectState.settings.budgetProbability = prob;
      } else {
        probEl.textContent = "—";
      }
    }
  }

  function commitRequiredBudget(val) {
    const num = Number(val);
    if (!isNaN(num) && num >= 0) {
      window.projectState.settings.requiredBudget = num;
      const inp = document.getElementById("costReqBudget");
      if (inp) inp.value = num;
      updateBudgetDisplay();
      renderCostHistogram();
    }
  }

  function commitBudgetProbability(probVal) {
    const p = Number(probVal);
    const totalCosts = window.projectState.cost.projectCosts || [];
    if (!isNaN(p) && p >= 0 && p <= 100 && totalCosts.length > 0) {
      const sorted = [...totalCosts].sort((a, b) => a - b);
      const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
      const targetBudget = sorted[idx];
      commitRequiredBudget(targetBudget);
    }
  }

  function makeBudgetEditable(elementId, type) {
    const el = document.getElementById(elementId);
    if (!el || el.querySelector("input") || !costSimulations.length) return;

    const oldText = el.textContent;
    let oldVal = "";
    if (type === "budget") {
      oldVal = window.projectState.settings.requiredBudget ?? "";
    } else {
      oldVal = window.projectState.settings.budgetProbability !== null ? window.projectState.settings.budgetProbability.toFixed(1) : "";
    }

    const input = document.createElement("input");
    input.className = "stat-edit-input";
    input.type = "number";
    input.min = "0";
    input.step = "any";
    if (type === "probability") input.max = "100";
    input.value = oldVal;

    el.textContent = "";
    el.appendChild(input);
    input.focus();
    input.select();

    const restore = () => { el.textContent = oldText; };

    input.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        const v = Number(input.value);
        if (type === "budget") {
          commitRequiredBudget(v);
        } else {
          commitBudgetProbability(v);
        }
      } else if (e.key === "Escape") {
        restore();
      }
    });

    input.addEventListener("blur", () => {
      if (document.activeElement !== input) restore();
    });
  }

  // ---------------------------------------------------------
  // 7. Cost Distribution Histogram & Tornado Chart
  // ---------------------------------------------------------
  function renderCostHistogram() {
    const chart = document.getElementById("costChart");
    const totalCosts = window.projectState.cost.projectCosts || [];
    if (!chart || !totalCosts.length) return;

    chart.innerHTML = "";
    const count = totalCosts.length;
    document.getElementById("costChartCount").textContent = count;

    // Reference Costs (Σ a, Σ m, Σ b)
    const acts = getActivities();
    const sumA = acts.reduce((acc, a) => acc + (Number(a.a_cost) || 0), 0);
    const sumM = acts.reduce((acc, a) => acc + (Number(a.m_cost) || 0), 0);
    const sumB = acts.reduce((acc, a) => acc + (Number(a.b_cost) || 0), 0);

    document.getElementById("refCostA").textContent = formatMoney(sumA);
    document.getElementById("refCostM").textContent = formatMoney(sumM);
    document.getElementById("refCostB").textContent = formatMoney(sumB);

    const min = Math.min(...totalCosts);
    const max = Math.max(...totalCosts);
    const NUM_BUCKETS = 12;
    const bucketSize = (max - min) / NUM_BUCKETS || 1;
    const buckets = Array.from({ length: NUM_BUCKETS }, () => 0);

    totalCosts.forEach(c => {
      const bIdx = Math.min(NUM_BUCKETS - 1, Math.floor((c - min) / bucketSize));
      buckets[bIdx]++;
    });

    const maxBucketCount = Math.max(...buckets, 1);

    buckets.forEach((bCount, i) => {
      const bStart = min + i * bucketSize;
      const bEnd = bStart + bucketSize;
      const heightPercent = Math.max(3, (bCount / maxBucketCount) * 85);

      // Color coding relative to most likely (sumM)
      let colorClass = "blue";
      if (bEnd < sumM) colorClass = "green";
      else if (bStart > sumM) colorClass = "red";

      const barwrap = document.createElement("div");
      barwrap.className = "barwrap";
      barwrap.title = `${formatMoney(bStart, 0)} – ${formatMoney(bEnd, 0)}: ${bCount} runs (${((bCount / count) * 100).toFixed(1)}%)`;

      barwrap.innerHTML = `
        <div class="bar ${colorClass}" style="height:${heightPercent}%">
          <div class="count">${bCount}</div>
          <div class="range">${formatMoney(bStart, 0)}</div>
        </div>
      `;
      chart.appendChild(barwrap);
    });
  }

  function renderTornadoChart() {
    const container = document.getElementById("costDriversChart");
    const statsData = window.projectState.cost.stats;
    if (!container || !statsData || !statsData.drivers) return;

    container.innerHTML = "";
    const drivers = statsData.drivers.slice(0, 8); // Top 8 drivers

    drivers.forEach((d, idx) => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;align-items:center;gap:12px;font-size:13px;margin-bottom:6px;";

      const label = document.createElement("div");
      label.style.cssText = "width:110px;font-weight:700;text-align:right;color:#1e293b;flex-shrink:0;";
      label.textContent = `#${idx + 1} ${d.id}`;

      const barBg = document.createElement("div");
      barBg.style.cssText = "flex:1;background:#f1f5f9;height:24px;border-radius:6px;overflow:hidden;position:relative;";

      const barFill = document.createElement("div");
      const fillPercent = Math.min(100, Math.max(4, d.varianceShare));
      const isTop = idx === 0;
      barFill.style.cssText = `width:${fillPercent}%;height:100%;background:${isTop ? "linear-gradient(90deg, #f59e0b, #d97706)" : "linear-gradient(90deg, #60a5fa, #2563eb)"};border-radius:6px;transition:width 0.3s;`;

      const text = document.createElement("div");
      text.style.cssText = "position:absolute;left:10px;top:4px;font-size:11px;font-weight:800;color:#0f172a;";
      text.textContent = `${d.varianceShare.toFixed(1)}% of variance (SD: ${formatMoney(d.sdCost)})`;

      barBg.appendChild(barFill);
      barBg.appendChild(text);

      row.appendChild(label);
      row.appendChild(barBg);
      container.appendChild(row);
    });
  }

  // ---------------------------------------------------------
  // 7. Cumulative Cost S-Curve (Stage 9)
  // ---------------------------------------------------------
  function renderCostSCurve() {
    const container = document.getElementById("costSCurveChart");
    if (!container) return;
    const acts = getActivities();
    if (!acts.length || !costSimulations.length) {
      container.innerHTML = `<div class="empty" style="position:static;transform:none;"><strong>No S-Curve data yet</strong>Run cost simulations to generate cumulative cash flow curves.</div>`;
      return;
    }

    const isIntegrated = !!(window.projectState?.settings?.costIntegratedMode);

    // 1. Calculate Early Dates for Baseline / Planned Schedule
    const earlyDates = {};
    acts.forEach(a => {
      const aDur = Number(a.a) || 0, mDur = Number(a.m) || 0, bDur = Number(a.b) || 0;
      const teDur = (aDur + 4 * mDur + bDur) / 6;
      const fixedCost = a.fixed_cost !== undefined ? Number(a.fixed_cost) : (Number(a.m_cost) || Number(a.a_cost) || 0);
      const dailyRate = a.daily_rate !== undefined ? Number(a.daily_rate) : 0;
      const aCost = Number(a.a_cost) || 0, mCost = Number(a.m_cost) || 0, bCost = Number(a.b_cost) || 0;
      const teCost = isIntegrated ? (fixedCost + dailyRate * teDur) : ((aCost + 4 * mCost + bCost) / 6);

      earlyDates[a.id] = { es: 0, ef: 0, dur: Math.max(0.001, teDur), cost: teCost };
    });

    for (let iter = 0; iter < acts.length; iter++) {
      acts.forEach(a => {
        let maxPredEf = 0;
        (a.predecessors || []).forEach(pId => {
          if (earlyDates[pId]) maxPredEf = Math.max(maxPredEf, earlyDates[pId].ef);
        });
        earlyDates[a.id].es = maxPredEf;
        earlyDates[a.id].ef = maxPredEf + earlyDates[a.id].dur;
      });
    }

    const plannedProjectDur = Math.max(...acts.map(a => earlyDates[a.id].ef), 1);
    const plannedTotalCost = acts.reduce((acc, a) => acc + earlyDates[a.id].cost, 0);

    // 2. Sample Runs for Forward Passes
    const sampleRuns = costSimulations.slice(0, 300);
    const simSchedules = sampleRuns.map(sim => {
      const dates = {};
      acts.forEach(a => {
        const d = (sim.activityDurations && sim.activityDurations[a.id]) !== undefined
          ? Math.max(0.001, sim.activityDurations[a.id])
          : earlyDates[a.id].dur;
        const c = (sim.activityCosts && sim.activityCosts[a.id]) !== undefined
          ? sim.activityCosts[a.id]
          : earlyDates[a.id].cost;
        dates[a.id] = { es: 0, ef: 0, dur: d, cost: c };
      });

      for (let iter = 0; iter < acts.length; iter++) {
        acts.forEach(a => {
          let maxEf = 0;
          (a.predecessors || []).forEach(pId => {
            if (dates[pId]) maxEf = Math.max(maxEf, dates[pId].ef);
          });
          dates[a.id].es = maxEf;
          dates[a.id].ef = maxEf + dates[a.id].dur;
        });
      }

      const finishTime = Math.max(...acts.map(a => dates[a.id].ef), 1);
      return { dates, finishTime };
    });

    const maxSimFinish = Math.max(...simSchedules.map(s => s.finishTime), plannedProjectDur);
    const timeHorizon = Math.ceil(maxSimFinish * 1.05);
    const numPoints = 50;
    const timeStep = timeHorizon / (numPoints - 1);

    const sCurvePoints = [];
    let maxOverallCost = Math.max(plannedTotalCost, 1);

    for (let i = 0; i < numPoints; i++) {
      const t = i * timeStep;

      // Planned cumulative cost at time t
      let plannedCum = 0;
      acts.forEach(a => {
        const ed = earlyDates[a.id];
        if (t <= ed.es) {
          // not started
        } else if (t >= ed.ef) {
          plannedCum += ed.cost;
        } else {
          plannedCum += ed.cost * ((t - ed.es) / ed.dur);
        }
      });

      // Simulated cumulative costs at time t across sample runs
      const simCostsAtT = simSchedules.map(s => {
        let cum = 0;
        acts.forEach(a => {
          const sd = s.dates[a.id];
          if (t <= sd.es) {
            // not started
          } else if (t >= sd.ef) {
            cum += sd.cost;
          } else {
            cum += sd.cost * ((t - sd.es) / sd.dur);
          }
        });
        return cum;
      }).sort((a, b) => a - b);

      const p10 = simCostsAtT[Math.floor(simCostsAtT.length * 0.1)] || 0;
      const p50 = simCostsAtT[Math.floor(simCostsAtT.length * 0.5)] || 0;
      const p90 = simCostsAtT[Math.floor(simCostsAtT.length * 0.9)] || 0;

      if (p90 > maxOverallCost) maxOverallCost = p90;
      if (plannedCum > maxOverallCost) maxOverallCost = plannedCum;

      sCurvePoints.push({ t, planned: plannedCum, p10, p50, p90 });
    }

    maxOverallCost *= 1.08; // headroom

    // 3. Render SVG
    const svgW = 840, svgH = 340;
    const padL = 75, padR = 30, padT = 25, padB = 40;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;

    const toX = (t) => padL + (t / timeHorizon) * plotW;
    const toY = (val) => padT + plotH - (val / maxOverallCost) * plotH;

    // Build P10-P90 polygon points
    const upperPoints = sCurvePoints.map(p => `${toX(p.t).toFixed(1)},${toY(p.p90).toFixed(1)}`).join(" ");
    const lowerPoints = sCurvePoints.slice().reverse().map(p => `${toX(p.t).toFixed(1)},${toY(p.p10).toFixed(1)}`).join(" ");
    const bandPolygon = `${upperPoints} ${lowerPoints}`;

    // Build P50 line
    const p50Points = sCurvePoints.map(p => `${toX(p.t).toFixed(1)},${toY(p.p50).toFixed(1)}`).join(" ");

    // Build Planned line
    const plannedPoints = sCurvePoints.map(p => `${toX(p.t).toFixed(1)},${toY(p.planned).toFixed(1)}`).join(" ");

    // Y Axis Grid lines
    let yGridHtml = "";
    const ySteps = 4;
    for (let k = 0; k <= ySteps; k++) {
      const yVal = (maxOverallCost / ySteps) * k;
      const yPos = toY(yVal);
      yGridHtml += `
        <line x1="${padL}" y1="${yPos.toFixed(1)}" x2="${padL + plotW}" y2="${yPos.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="2,2"/>
        <text x="${padL - 10}" y="${(yPos + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#64748b" font-weight="600">${formatMoney(yVal, 0)}</text>
      `;
    }

    // X Axis Grid lines
    let xGridHtml = "";
    const xSteps = 6;
    for (let j = 0; j <= xSteps; j++) {
      const tVal = Math.round((timeHorizon / xSteps) * j);
      const xPos = toX(tVal);
      xGridHtml += `
        <line x1="${xPos.toFixed(1)}" y1="${padT}" x2="${xPos.toFixed(1)}" y2="${padT + plotH}" stroke="#f1f5f9" stroke-width="1"/>
        <text x="${xPos.toFixed(1)}" y="${padT + plotH + 20}" text-anchor="middle" font-size="11" fill="#64748b" font-weight="600">Day ${tVal}</text>
      `;
    }

    container.innerHTML = `
      <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%;height:auto;max-height:360px;display:block;">
        <!-- Grid -->
        ${yGridHtml}
        ${xGridHtml}

        <!-- P10-P90 Confidence Envelope -->
        <polygon points="${bandPolygon}" fill="#38bdf8" fill-opacity="0.22" stroke="#0284c7" stroke-width="1" stroke-opacity="0.4"/>

        <!-- Planned CPM S-Curve -->
        <polyline points="${plannedPoints}" fill="none" stroke="#059669" stroke-width="2.5" stroke-dasharray="6,4" stroke-linecap="round"/>

        <!-- Median P50 S-Curve -->
        <polyline points="${p50Points}" fill="none" stroke="#0284c7" stroke-width="2.5" stroke-linecap="round"/>

        <!-- Endpoints / Callout dots -->
        <circle cx="${toX(plannedProjectDur).toFixed(1)}" cy="${toY(plannedTotalCost).toFixed(1)}" r="4.5" fill="#059669" stroke="#fff" stroke-width="2"/>
        <text x="${(toX(plannedProjectDur) + 6).toFixed(1)}" y="${(toY(plannedTotalCost) - 8).toFixed(1)}" font-size="11" font-weight="700" fill="#065f46">Planned: ${formatMoney(plannedTotalCost, 0)} (Day ${plannedProjectDur.toFixed(0)})</text>
      </svg>
    `;
  }

  // ---------------------------------------------------------
  // 8. Public Interface
  // ---------------------------------------------------------
  const pertCost = {
    init: function() {
      // Connect click handlers for editable stats
      const reqEl = document.getElementById("costStatRequiredDisplay");
      if (reqEl) reqEl.addEventListener("click", () => makeBudgetEditable("costStatRequiredDisplay", "budget"));
      const probEl = document.getElementById("costStatProbability");
      if (probEl) probEl.addEventListener("click", () => makeBudgetEditable("costStatProbability", "probability"));

      const topBudgetInp = document.getElementById("costReqBudget");
      if (topBudgetInp) {
        topBudgetInp.addEventListener("keydown", e => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitRequiredBudget(Number(e.target.value));
          }
        });
      }
    },

    setMethod: function(methodNum) {
      activeCostMethod = methodNum;
      const btn1 = document.getElementById("costMethod1Btn");
      const btn2 = document.getElementById("costMethod2Btn");
      const sec1 = document.getElementById("costInputSection");
      const sec2 = document.getElementById("costNetworkSection");

      if (btn1) btn1.classList.toggle("active", methodNum === 1);
      if (btn2) btn2.classList.toggle("active", methodNum === 2);
      if (sec1) sec1.style.display = methodNum === 1 ? "block" : "none";
      if (sec2) sec2.style.display = methodNum === 2 ? "block" : "none";

      if (methodNum === 2) {
        renderCostNetwork(window.projectState.cost.stats?.drivers || []);
      }
    },

    setCurrency: function(curr) {
      if (window.projectState) {
        if (!window.projectState.settings) window.projectState.settings = {};
        window.projectState.settings.currency = curr;
      }
      renderCostTable();
      if (costSimulations.length > 0) {
        renderCostResults();
        renderCostHistogram();
        renderTornadoChart();
        renderCostSCurve();
      }
    },

    setIntegratedMode: function(enabled) {
      if (window.projectState) {
        if (!window.projectState.settings) window.projectState.settings = {};
        window.projectState.settings.costIntegratedMode = !!enabled;
      }
      renderCostTable();
      if (costSimulations.length > 0) {
        renderCostResults();
        renderCostHistogram();
        renderTornadoChart();
        renderCostSCurve();
      }
    },

    runAll: function() {
      try {
        const errEl = document.getElementById("costError");
        if (errEl) errEl.style.display = "none";

        const countInp = document.getElementById("costSimCount");
        const count = countInp ? Math.max(1, Number(countInp.value) || 1200) : 1200;

        const reqInp = document.getElementById("costReqBudget");
        if (reqInp && reqInp.value !== "") {
          window.projectState.settings.requiredBudget = Number(reqInp.value);
        }

        const res = runCostSimulation(count);
        if (!res) throw new Error("No activities available for cost simulation.");

        costSimulations = res.simulations;
        currentCostSim = 0;

        window.projectState.cost.simulations = res.simulations;
        window.projectState.cost.currentSimulation = currentCostSim;
        window.projectState.cost.projectCosts = res.totalCosts;
        window.projectState.cost.stats = res.stats;
        window.projectState.cost.costDrivers = res.stats.drivers;

        // Show Results & Chart Sections
        const resSec = document.getElementById("costResultsSection");
        if (resSec) resSec.style.display = "block";
        const chartSec = document.getElementById("costChartSection");
        if (chartSec) chartSec.style.display = "block";

        renderCostResults();
        renderCostHistogram();
        renderTornadoChart();
        renderCostSCurve();

        if (activeCostMethod === 2) {
          renderCostNetwork(res.stats.drivers);
        }
      } catch (e) {
        const errEl = document.getElementById("costError");
        if (errEl) {
          errEl.textContent = e.message;
          errEl.style.display = "block";
        }
      }
    },

    runOne: function() {
      try {
        const res = runCostSimulation(1);
        if (!res) throw new Error("No activities found.");
        costSimulations = [res.simulations[0]];
        currentCostSim = 0;
        window.projectState.cost.simulations = costSimulations;
        window.projectState.cost.currentSimulation = 0;
        window.projectState.cost.projectCosts = res.totalCosts;
        window.projectState.cost.stats = res.stats;

        const resSec = document.getElementById("costResultsSection");
        if (resSec) resSec.style.display = "block";
        const chartSec = document.getElementById("costChartSection");
        if (chartSec) chartSec.style.display = "block";

        renderCostResults();
        renderCostHistogram();
        renderTornadoChart();
        renderCostSCurve();
      } catch (e) {
        console.error(e);
      }
    },

    prevSim: function() {
      if (currentCostSim > 0) {
        currentCostSim--;
        window.projectState.cost.currentSimulation = currentCostSim;
        renderCostResults();
      }
    },

    nextSim: function() {
      if (currentCostSim < costSimulations.length - 1) {
        currentCostSim++;
        window.projectState.cost.currentSimulation = currentCostSim;
        renderCostResults();
      }
    },

    render: function() {
      renderCostTable();
      if (activeCostMethod === 2) {
        renderCostNetwork(window.projectState.cost.stats?.drivers || []);
      }
      if (costSimulations.length > 0) {
        renderCostResults();
        renderCostHistogram();
        renderTornadoChart();
        renderCostSCurve();
      }
    },

    renderSCurve: renderCostSCurve,

    loadSample: function() {
      const SAMPLE_COSTS = {
        A: { description: "Site Preparation",        a_cost: 8000,  m_cost: 10000, b_cost: 14000, fixed_cost: 4000,  daily_rate: 3000 },
        B: { description: "Foundation & Excavation", a_cost: 18000, m_cost: 24000, b_cost: 34000, fixed_cost: 8000,  daily_rate: 4000 },
        C: { description: "Structural Framing",      a_cost: 14000, m_cost: 18000, b_cost: 25000, fixed_cost: 6000,  daily_rate: 4000 },
        D: { description: "Mechanical & Piping",     a_cost: 22000, m_cost: 30000, b_cost: 45000, fixed_cost: 10000, daily_rate: 4000 },
        E: { description: "Electrical & Controls",   a_cost: 12000, m_cost: 16000, b_cost: 22000, fixed_cost: 5500,  daily_rate: 3500 },
        F: { description: "Exterior & Roofing",      a_cost: 10000, m_cost: 14000, b_cost: 21000, fixed_cost: 5000,  daily_rate: 3000 },
        G: { description: "Interior Fit-Out",        a_cost: 16000, m_cost: 22000, b_cost: 32000, fixed_cost: 6000,  daily_rate: 4000 },
        H: { description: "Testing & Commissioning", a_cost: 15000, m_cost: 20000, b_cost: 28000, fixed_cost: 5000,  daily_rate: 2500 }
      };

      let acts = getActivities();
      if (!acts || acts.length === 0) {
        if (typeof loadExample === "function") loadExample();
        if (typeof exportProjectState === "function") exportProjectState();
        acts = getActivities();
      }

      let expectedTotal = 0;
      acts.forEach((act, idx) => {
        const key = String(act.id || "").trim().toUpperCase();
        const preset = SAMPLE_COSTS[key] || {
          description: act.description || `Work Package ${act.id}`,
          a_cost: 10000 + (idx % 4) * 3000,
          m_cost: 15000 + (idx % 4) * 4000,
          b_cost: 22000 + (idx % 4) * 6000,
          fixed_cost: 5000,
          daily_rate: 2500
        };
        if (!act.description) syncCostToAllStates(act.id, "description", preset.description);
        ["a_cost", "m_cost", "b_cost", "fixed_cost", "daily_rate"].forEach(f => {
          syncCostToAllStates(act.id, f, preset[f]);
        });
        if (!act.description && window.projectState?.activities) {
          const p = window.projectState.activities.find(x => x.id === act.id);
          if (p) p.description = preset.description;
        }
        expectedTotal += (preset.a_cost + 4 * preset.m_cost + preset.b_cost) / 6;
      });

      const reqEl = document.getElementById("costReqBudget");
      if (reqEl) reqEl.value = Math.round(expectedTotal * 1.05);

      renderCostTable();
      this.runAll();
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("Loaded sample cost estimates and ran simulation.", "success");
      }
    },

    exportAnalysis: function() {
      if (typeof XLSX === "undefined") {
        alert("SheetJS library not loaded. Please check your internet connection.");
        return;
      }
      const acts = getActivities();
      if (!acts || !acts.length) {
        alert("No cost activities to export.");
        return;
      }
      const statsData = window.projectState?.cost?.stats || null;
      const isIntegrated = !!(window.projectState?.settings?.costIntegratedMode);
      const curr = getCurrency();

      const wb = XLSX.utils.book_new();

      // Sheet 1: Summary & KPIs
      const reqBudget = Number(document.getElementById("costReqBudget")?.value || 0);
      const summaryRows = [
        ["PERT Cost Analysis Report", ""],
        ["Project Name", window.projectState?.name || "Untitled Project"],
        ["Currency", curr],
        ["Cost Mode", isIntegrated ? "Integrated (Fixed + Daily Rate × Duration)" : "Direct 3-Point Cost"],
        ["Completed Simulations", costSimulations.length || 0],
        ["", ""],
        ["Metric", "Value"]
      ];
      if (statsData) {
        const sorted = [...(window.projectState?.cost?.projectCosts || [])].sort((a, b) => a - b);
        const pct = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0;
        const withinCount = reqBudget > 0 ? sorted.filter(c => c <= reqBudget).length : 0;
        const probPct = sorted.length && reqBudget > 0 ? ((withinCount / sorted.length) * 100).toFixed(1) + "%" : "—";
        summaryRows.push(
          ["Average Project Cost", Number((statsData.mean || 0).toFixed(2))],
          ["Minimum Project Cost", Number((statsData.min || 0).toFixed(2))],
          ["Maximum Project Cost", Number((statsData.max || 0).toFixed(2))],
          ["Standard Deviation", Number((statsData.sd || 0).toFixed(2))],
          ["P10 Cost", Number(pct(0.10).toFixed(2))],
          ["P50 (Median) Cost", Number(pct(0.50).toFixed(2))],
          ["P80 Cost", Number(pct(0.80).toFixed(2))],
          ["P90 Cost", Number(pct(0.90).toFixed(2))],
          ["Required Budget", reqBudget || "—"],
          ["Probability Within Budget", probPct],
          ["Primary Cost Driver", statsData.drivers?.[0]?.id || "—"]
        );
      }
      const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
      wsSummary["!cols"] = [{ wch: 28 }, { wch: 26 }];
      XLSX.utils.book_append_sheet(wb, wsSummary, "Cost Summary");

      // Sheet 2: Activity Cost Estimates
      const actHeader = ["Activity", "Description", "Duration Te", "Optimistic Cost (a)", "Most Likely Cost (m)", "Pessimistic Cost (b)", "Fixed Cost", "Daily Rate", "Expected Cost", "Cost Std Dev"];
      const actRows = [actHeader];
      acts.forEach(a => {
        const teDur = (((Number(a.a) || 0) + 4 * (Number(a.m) || 0) + (Number(a.b) || 0)) / 6);
        const ac = Number(a.a_cost) || 0, mc = Number(a.m_cost) || 0, bc = Number(a.b_cost) || 0;
        const fc = Number(a.fixed_cost) || 0, dr = Number(a.daily_rate) || 0;
        const expCost = isIntegrated ? (fc + dr * teDur) : ((ac + 4 * mc + bc) / 6);
        const sdCost = isIntegrated ? (dr * (((Number(a.b) || 0) - (Number(a.a) || 0)) / 6)) : ((bc - ac) / 6);
        actRows.push([a.id, a.description || "", Number(teDur.toFixed(2)), ac, mc, bc, fc, dr, Number(expCost.toFixed(2)), Number(sdCost.toFixed(2))]);
      });
      const wsActs = XLSX.utils.aoa_to_sheet(actRows);
      wsActs["!cols"] = [{ wch: 12 }, { wch: 24 }, { wch: 12 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 14 }];
      XLSX.utils.book_append_sheet(wb, wsActs, "Activity Costs");

      // Sheet 3: Cost Drivers
      if (statsData?.drivers?.length) {
        const drvRows = [["Rank", "Activity", "Description", "Variance Share (%)", "Pearson Correlation (r)", "Cost Std Dev"]];
        statsData.drivers.forEach((d, idx) => {
          drvRows.push([idx + 1, d.id, d.description || "", Number((d.varianceShare || 0).toFixed(2)), Number((d.correlation || 0).toFixed(4)), Number((d.sdCost || 0).toFixed(2))]);
        });
        const wsDrv = XLSX.utils.aoa_to_sheet(drvRows);
        wsDrv["!cols"] = [{ wch: 8 }, { wch: 12 }, { wch: 24 }, { wch: 18 }, { wch: 22 }, { wch: 16 }];
        XLSX.utils.book_append_sheet(wb, wsDrv, "Cost Drivers");
      }

      const safeName = (window.projectState?.name || "pert_cost_analysis").replace(/[^a-z0-9_-]+/gi, "_").toLowerCase();
      XLSX.writeFile(wb, `${safeName}_cost_analysis.xlsx`);
      if (typeof showProjectsNotice === "function") {
        showProjectsNotice("Cost analysis exported to Excel.", "success");
      }
    },

    getStats: function() {
      return window.projectState?.cost?.stats || null;
    }
  };

  // Zoom Controller for Cost Network
  window.pertCostZoom = {
    zoomIn: () => { costZoomLevel = Math.min(3.0, costZoomLevel + 0.15); applyCostZoom(); },
    zoomOut: () => { costZoomLevel = Math.max(0.2, costZoomLevel - 0.15); applyCostZoom(); },
    resetZoom: () => { costZoomLevel = 1.0; applyCostZoom(); },
    fitToView: () => { costZoomLevel = 0.55; applyCostZoom(); }
  };

  window.pertCost = pertCost;
  document.addEventListener("DOMContentLoaded", pertCost.init);
})();
