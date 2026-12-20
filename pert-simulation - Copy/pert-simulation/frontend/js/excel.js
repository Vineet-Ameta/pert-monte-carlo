/* =========================================================
   excel.js — EXCEL / CSV IMPORT MODULE (Stage 6)
   =========================================================
   Features:
   - Download .xlsx template
   - Parse .xlsx, .xls, .csv files via SheetJS
   - Auto-detect column variants
   - Full validation (types, ranges, predecessors, cycles)
   - Preview modal with checklist
   - Import into projectState (Method 1)
   ========================================================= */

// ---- Column auto-detection maps ----
const COL_ALIASES = {
  activity: ["activity", "activity id", "activity name", "task", "task id", "task name", "id", "code", "name", "wbs"],
  a:        ["a", "optimistic", "optimistic (a)", "opt", "min", "minimum", "o", "to"],
  m:        ["m", "most likely", "most likely (m)", "ml", "mode", "most_likely", "tm", "modal"],
  b:        ["b", "pessimistic", "pessimistic (b)", "pess", "max", "maximum", "p", "tp"],
  predecessors: ["predecessor", "predecessors", "pred", "preds", "dependencies",
                 "depends on", "dependency", "previous", "after", "requires"],
  description:  ["description", "desc", "details", "activity description", "task description", "comment"],
  cost_a:       ["cost a", "cost_a", "cost opt", "cost optimistic", "optimistic cost", "optimistic cost (a)", "cost (a)", "a_cost", "cost a (opt)", "cost a (optimistic)", "budgeted cost", "planned cost", "budgeted total cost"],
  cost_m:       ["cost m", "cost_m", "cost ml", "cost most likely", "most likely cost", "most likely cost (m)", "cost (m)", "m_cost", "cost m (most likely)"],
  cost_b:       ["cost b", "cost_b", "cost pess", "cost pessimistic", "pessimistic cost", "pessimistic cost (b)", "cost (b)", "b_cost", "cost b (pess)", "cost b (pessimistic)"],
  fixed_cost:   ["fixed cost", "fixed_cost", "fixed", "base cost"],
  daily_rate:   ["daily rate", "daily_rate", "rate", "cost per day", "rate/day"],
  percent_complete: ["% complete", "percent complete", "percent_complete", "progress", "progress %", "pct complete", "complete %", "activity % complete", "physical % complete", "duration % complete"],
  actual_cost:  ["actual cost", "actual_cost", "ac", "actual total cost", "cost to date", "spent", "actual"],
  actual_start: ["actual start", "actual_start", "act start", "actual start date", "actual_start_date"],
  actual_finish:["actual finish", "actual_finish", "act finish", "actual finish date", "actual_finish_date"],
  status_date:  ["status date", "status_date", "data date", "update date", "as of date"],
  notes:        ["notes", "note", "remarks", "comments", "status note"]
};

function detectColumn(headers) {
  // Returns { activity, a, m, b, predecessors, description } → index or -1
  const lower = headers.map(h => String(h || "").trim().toLowerCase());
  const result = {};
  for (const [field, aliases] of Object.entries(COL_ALIASES)) {
    result[field] = -1;
    for (const alias of aliases) {
      const idx = lower.indexOf(alias);
      if (idx !== -1) { result[field] = idx; break; }
    }
  }
  return result;
}

// ---- Parse file → raw rows ----
async function parseFile(file) {
  return new Promise((resolve, reject) => {
    if (typeof XLSX === "undefined") {
      return reject(new Error("SheetJS library not loaded. Please check your internet connection."));
    }
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const wb = XLSX.read(e.target.result, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
        resolve(rows);
      } catch (err) {
        reject(new Error("Failed to parse file: " + err.message));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsArrayBuffer(file);
  });
}

// ---- Validate parsed activities ----
function validateActivities(acts) {
  const checks = [];
  const errors = []; // per-row errors

  // Check 1: At least one row
  checks.push({ label: "File contains at least one activity row", pass: acts.length > 0 });
  if (acts.length === 0) return { checks, errors, valid: false };

  // Check 2: All required fields present
  const missingFields = acts.filter(a => !a.id || a.id.toString().trim() === "");
  checks.push({ label: "All rows have an Activity name", pass: missingFields.length === 0 });
  missingFields.forEach(a => errors.push({ row: a._row, msg: "Missing activity name" }));

  // Check 3: Unique activity names (O(N) with Set)
  const names = acts.map(a => String(a.id || "").trim().toUpperCase());
  const seenNames = new Set();
  const dupes = new Set();
  names.forEach(n => {
    if (seenNames.has(n)) dupes.add(n);
    else seenNames.add(n);
  });
  checks.push({ label: "All activity names are unique", pass: dupes.size === 0 });
  if (dupes.size > 0) errors.push({ row: "—", msg: `Duplicate activities: ${[...dupes].slice(0, 10).join(", ")}${dupes.size > 10 ? ` (+${dupes.size - 10} more)` : ""}` });

  // Check 4: Numeric a, m, b
  const nonNumeric = acts.filter(a => isNaN(Number(a.a)) || isNaN(Number(a.m)) || isNaN(Number(a.b)));
  checks.push({ label: "All a, m, b values are numeric", pass: nonNumeric.length === 0 });
  nonNumeric.slice(0, 20).forEach(a => errors.push({ row: a._row, msg: `Non-numeric duration: a=${a.a}, m=${a.m}, b=${a.b}` }));

  // Check 5: a >= 0
  const negA = acts.filter(a => !isNaN(Number(a.a)) && Number(a.a) < 0);
  checks.push({ label: "All optimistic (a) values are ≥ 0", pass: negA.length === 0 });
  negA.slice(0, 20).forEach(a => errors.push({ row: a._row, msg: `Negative optimistic value: a=${a.a}` }));

  // Check 6: a ≤ m ≤ b
  const orderFail = acts.filter(a => {
    const [av, mv, bv] = [Number(a.a), Number(a.m), Number(a.b)];
    return !isNaN(av) && !isNaN(mv) && !isNaN(bv) && !(av <= mv && mv <= bv);
  });
  checks.push({ label: "Duration order: a ≤ m ≤ b for all rows", pass: orderFail.length === 0 });
  orderFail.slice(0, 20).forEach(a => errors.push({ row: a._row, msg: `Invalid order: a=${a.a}, m=${a.m}, b=${a.b} (need a ≤ m ≤ b)` }));

  // Check 7: Predecessors exist
  const nameSet = seenNames;
  let badPreds = [];
  acts.forEach(a => {
    (a.predecessors || []).forEach(p => {
      if (p && !nameSet.has(p.trim().toUpperCase())) {
        badPreds.push({ row: a._row, pred: p });
      }
    });
  });
  checks.push({ label: "All predecessors refer to existing activities", pass: badPreds.length === 0 });
  badPreds.slice(0, 20).forEach(bp => errors.push({ row: bp.row, msg: `Predecessor "${bp.pred}" not found` }));

  // Check 8: No self-references
  const selfRef = acts.filter(a => (a.predecessors || []).some(p => p.trim().toUpperCase() === String(a.id).trim().toUpperCase()));
  checks.push({ label: "No self-referencing predecessors", pass: selfRef.length === 0 });
  selfRef.slice(0, 20).forEach(a => errors.push({ row: a._row, msg: `Activity "${a.id}" references itself` }));

  // Check 9: No cycles via iterative Kahn's algorithm (O(V+E), zero recursion / zero stack overflow)
  let hasCycle = false;
  try {
    const idNorm = names;
    const idxMap = new Map();
    idNorm.forEach((n, i) => idxMap.set(n, i));
    const inDegree = new Int32Array(acts.length);
    const adj = Array.from({ length: acts.length }, () => []);

    for (let i = 0; i < acts.length; i++) {
      const preds = acts[i].predecessors || [];
      for (let j = 0; j < preds.length; j++) {
        const pi = idxMap.get(preds[j].trim().toUpperCase());
        if (pi !== undefined) {
          adj[pi].push(i);
          inDegree[i]++;
        }
      }
    }

    const queue = [];
    for (let i = 0; i < acts.length; i++) {
      if (inDegree[i] === 0) queue.push(i);
    }

    let visitedCount = 0;
    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      visitedCount++;
      const neighbors = adj[curr];
      for (let k = 0; k < neighbors.length; k++) {
        const nextId = neighbors[k];
        if (--inDegree[nextId] === 0) {
          queue.push(nextId);
        }
      }
    }
    hasCycle = visitedCount !== acts.length;
  } catch (_) { hasCycle = true; }
  checks.push({ label: "No circular dependencies detected", pass: !hasCycle });
  if (hasCycle) errors.push({ row: "—", msg: "Circular dependency found in predecessor chain" });

  const valid = checks.every(c => c.pass);
  return { checks, errors, valid };
}

// ---- Build activity objects from raw rows ----
function buildActivities(rows) {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0];
  const colMap = detectColumn(headers);

  const acts = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    // Skip completely empty rows
    if (row.every(c => c === "" || c === null || c === undefined)) continue;

    const actName = colMap.activity >= 0 ? String(row[colMap.activity] || "").trim() : "";
    if (!actName) continue;

    const rawPred = colMap.predecessors >= 0 ? String(row[colMap.predecessors] || "") : "";
    const predecessors = rawPred
      ? rawPred.split(/[,;|]+/).map(p => p.trim()).filter(Boolean)
      : [];

    acts.push({
      _row: i + 1,
      id: actName,
      description: colMap.description >= 0 ? String(row[colMap.description] || "").trim() : "",
      a: colMap.a >= 0 ? row[colMap.a] : "",
      m: colMap.m >= 0 ? row[colMap.m] : "",
      b: colMap.b >= 0 ? row[colMap.b] : "",
      predecessors,
      cost_a: (colMap.cost_a >= 0 && row[colMap.cost_a] !== "" && row[colMap.cost_a] !== undefined) ? Number(row[colMap.cost_a]) : null,
      cost_m: (colMap.cost_m >= 0 && row[colMap.cost_m] !== "" && row[colMap.cost_m] !== undefined) ? Number(row[colMap.cost_m]) : null,
      cost_b: (colMap.cost_b >= 0 && row[colMap.cost_b] !== "" && row[colMap.cost_b] !== undefined) ? Number(row[colMap.cost_b]) : null
    });
  }
  return acts;
}

// ---- Template download ----
function downloadExcelTemplate() {
  if (typeof XLSX === "undefined") {
    alert("SheetJS library not loaded. Please check your internet connection.");
    return;
  }

  const templateData = [
    ["Activity", "Description", "Optimistic (a)", "Most Likely (m)", "Pessimistic (b)", "Predecessors", "Cost A (Opt)", "Cost M (Most Likely)", "Cost B (Pess)"],
    ["A", "Site Preparation",   2, 4, 6,  "",         1000, 2000, 3500],
    ["B", "Foundation Work",    3, 5, 9,  "A",        3000, 5000, 8000],
    ["C", "Structural Framing", 4, 7, 12, "B",        6000, 10000, 15000],
    ["D", "Roofing",            2, 4, 8,  "C",        2500, 4000, 7000],
    ["E", "Electrical",         3, 5, 7,  "C",        4000, 6000, 9000],
    ["F", "Plumbing",           2, 4, 6,  "C",        3500, 5000, 7500],
    ["G", "Interior Finishing", 5, 8, 13, "D,E,F",    8000, 12000, 18000],
    ["H", "Inspection",         1, 2, 3,  "G",        1000, 1500, 2500]
  ];

  const ws = XLSX.utils.aoa_to_sheet(templateData);

  // Style header row width
  ws["!cols"] = [
    { wch: 12 }, { wch: 22 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 20 }, { wch: 16 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "PERT Activities");
  XLSX.writeFile(wb, "pert_template.xlsx");
}

function downloadCostTemplate() {
  if (typeof XLSX === "undefined") {
    alert("SheetJS library not loaded. Please check your internet connection.");
    return;
  }
  const templateData = [
    ["Activity", "Description", "Cost A (Opt)", "Cost M (Most Likely)", "Cost B (Pess)", "Fixed Cost", "Daily Rate"],
    ["A", "Site Preparation",        8000,  10000, 14000, 4000,  3000],
    ["B", "Foundation & Excavation", 18000, 24000, 34000, 8000,  4000],
    ["C", "Structural Framing",      14000, 18000, 25000, 6000,  4000],
    ["D", "Mechanical & Piping",     22000, 30000, 45000, 10000, 4000],
    ["E", "Electrical & Controls",   12000, 16000, 22000, 5500,  3500],
    ["F", "Exterior & Roofing",      10000, 14000, 21000, 5000,  3000],
    ["G", "Interior Fit-Out",        16000, 22000, 32000, 6000,  4000],
    ["H", "Testing & Commissioning", 15000, 20000, 28000, 5000,  2500]
  ];
  const ws = XLSX.utils.aoa_to_sheet(templateData);
  ws["!cols"] = [{ wch: 12 }, { wch: 24 }, { wch: 16 }, { wch: 20 }, { wch: 16 }, { wch: 14 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cost Estimates");
  XLSX.writeFile(wb, "pert_cost_template.xlsx");
}

function downloadUpdatesTemplate() {
  if (typeof XLSX === "undefined") {
    alert("SheetJS library not loaded. Please check your internet connection.");
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const templateData = [
    ["Activity", "% Complete", "Actual Cost", "Actual Start", "Actual Finish", "Status Date", "Notes"],
    ["A", 100, 10500, today, today, today, "Completed on site"],
    ["B", 75,  19000, today, "",    today, "Excavation 75% done"],
    ["C", 25,  4500,  today, "",    today, "Framing started"],
    ["D", 0,   0,     "",    "",    today, "Pending"]
  ];
  const ws = XLSX.utils.aoa_to_sheet(templateData);
  ws["!cols"] = [{ wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 26 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Status Updates");
  XLSX.writeFile(wb, "pert_updates_template.xlsx");
}

function downloadActiveTemplate() {
  if (_importMode === "cost") return downloadCostTemplate();
  if (_importMode === "updates") return downloadUpdatesTemplate();
  return downloadExcelTemplate();
}

// ---- Helpers for Cost & Updates parsing ----
function normalizeExcelDate(val) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number" && val > 20000 && val < 90000) {
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s) return null;
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return s;
}

function parsePercentValue(val) {
  if (val === null || val === undefined || val === "") return 0;
  const s = String(val).trim();
  const hasPct = s.includes("%");
  const num = Number(s.replace(/%/g, "").trim());
  if (isNaN(num)) return NaN;
  if (!hasPct && num > 0 && num < 1) return Math.round(num * 10000) / 100;
  return num;
}

function parseNumberSafe(val, fallback = 0) {
  if (val === null || val === undefined || val === "") return fallback;
  const cleaned = String(val).replace(/[₹$€£,\s]/g, "").trim();
  if (cleaned === "") return fallback;
  const n = Number(cleaned);
  return isNaN(n) ? NaN : n;
}

function buildCostRows(rows) {
  if (!rows || rows.length < 2) return [];
  const colMap = detectColumn(rows[0]);
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.every(c => c === "" || c === null || c === undefined)) continue;
    const id = colMap.activity >= 0 ? String(row[colMap.activity] || "").trim() : "";
    if (!id) continue;
    const aVal = colMap.cost_a >= 0 ? parseNumberSafe(row[colMap.cost_a], 0) : 0;
    const mVal = colMap.cost_m >= 0 && row[colMap.cost_m] !== "" ? parseNumberSafe(row[colMap.cost_m], aVal) : aVal;
    const bVal = colMap.cost_b >= 0 && row[colMap.cost_b] !== "" ? parseNumberSafe(row[colMap.cost_b], mVal) : mVal;
    const fixedVal = colMap.fixed_cost >= 0 ? parseNumberSafe(row[colMap.fixed_cost], 0) : 0;
    const rateVal = colMap.daily_rate >= 0 ? parseNumberSafe(row[colMap.daily_rate], 0) : 0;
    out.push({
      _row: i + 1,
      id,
      description: colMap.description >= 0 ? String(row[colMap.description] || "").trim() : "",
      a_cost: aVal,
      m_cost: mVal,
      b_cost: bVal,
      fixed_cost: fixedVal,
      daily_rate: rateVal
    });
  }
  return out;
}

function validateCostRows(items) {
  const checks = [];
  const errors = [];
  checks.push({ label: "File contains at least one cost row", pass: items.length > 0 });
  if (!items.length) return { checks, errors, valid: false };

  const nonNumeric = items.filter(x => [x.a_cost, x.m_cost, x.b_cost, x.fixed_cost, x.daily_rate].some(v => isNaN(v)));
  checks.push({ label: "All cost values are numeric", pass: nonNumeric.length === 0 });
  nonNumeric.slice(0, 20).forEach(x => errors.push({ row: x._row, msg: `Non-numeric cost for "${x.id}"` }));

  const negVals = items.filter(x => x.a_cost < 0 || x.m_cost < 0 || x.b_cost < 0 || x.fixed_cost < 0 || x.daily_rate < 0);
  checks.push({ label: "All cost values are ≥ 0", pass: negVals.length === 0 });
  negVals.slice(0, 20).forEach(x => errors.push({ row: x._row, msg: `Negative cost for "${x.id}"` }));

  const orderFail = items.filter(x => !isNaN(x.a_cost) && !isNaN(x.m_cost) && !isNaN(x.b_cost) && !(x.a_cost <= x.m_cost && x.m_cost <= x.b_cost));
  checks.push({ label: "Cost order: a_cost ≤ m_cost ≤ b_cost", pass: orderFail.length === 0 });
  orderFail.slice(0, 20).forEach(x => errors.push({ row: x._row, msg: `Invalid cost order for "${x.id}": ${x.a_cost}, ${x.m_cost}, ${x.b_cost}` }));

  return { checks, errors, valid: checks.every(c => c.pass) };
}

function buildUpdateRows(rows) {
  if (!rows || rows.length < 2) return [];
  const colMap = detectColumn(rows[0]);
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.every(c => c === "" || c === null || c === undefined)) continue;
    const id = colMap.activity >= 0 ? String(row[colMap.activity] || "").trim() : "";
    if (!id) continue;
    out.push({
      _row: i + 1,
      id,
      percentComplete: colMap.percent_complete >= 0 ? parsePercentValue(row[colMap.percent_complete]) : 0,
      actualCost: colMap.actual_cost >= 0 ? parseNumberSafe(row[colMap.actual_cost], 0) : 0,
      actualStart: colMap.actual_start >= 0 ? normalizeExcelDate(row[colMap.actual_start]) : null,
      actualFinish: colMap.actual_finish >= 0 ? normalizeExcelDate(row[colMap.actual_finish]) : null,
      statusDate: colMap.status_date >= 0 ? normalizeExcelDate(row[colMap.status_date]) : null,
      note: colMap.notes >= 0 ? String(row[colMap.notes] || "").trim() : ""
    });
  }
  return out;
}

function validateUpdateRows(items) {
  const checks = [];
  const errors = [];
  checks.push({ label: "File contains at least one status row", pass: items.length > 0 });
  if (!items.length) return { checks, errors, valid: false };

  const badPct = items.filter(x => isNaN(x.percentComplete) || x.percentComplete < 0 || x.percentComplete > 100);
  checks.push({ label: "% Complete values are between 0 and 100", pass: badPct.length === 0 });
  badPct.slice(0, 20).forEach(x => errors.push({ row: x._row, msg: `Invalid % Complete for "${x.id}": ${x.percentComplete}` }));

  const badAc = items.filter(x => isNaN(x.actualCost) || x.actualCost < 0);
  checks.push({ label: "Actual Cost values are numeric and ≥ 0", pass: badAc.length === 0 });
  badAc.slice(0, 20).forEach(x => errors.push({ row: x._row, msg: `Invalid Actual Cost for "${x.id}": ${x.actualCost}` }));

  return { checks, errors, valid: checks.every(c => c.pass) };
}

// ---- Main import flow ----
let _importMode = "schedule";
let _parsedRows = null;
let _parsedActs = null;

async function handleImportFile(file) {
  const modal = document.getElementById("importModal");
  const previewSection = document.getElementById("importPreviewSection");
  const previewBody = document.getElementById("importPreviewBody");
  const checklistEl = document.getElementById("importChecklist");
  const errListEl = document.getElementById("importErrors");
  const commitBtn = document.getElementById("importCommitBtn");
  const statusEl = document.getElementById("importStatus");

  const previewHead = document.getElementById("importPreviewHead");
  if (statusEl) statusEl.textContent = `Parsing "${file.name}"...`;
  if (previewSection) previewSection.style.display = "none";

  try {
    const rows = await parseFile(file);
    _parsedRows = rows;

    if (_importMode === "cost") {
      _parsedActs = buildCostRows(rows);
      if (_parsedActs.length === 0) {
        if (statusEl) statusEl.textContent = "⚠️ No cost rows found. Check your file has a header row and Activity IDs.";
        return;
      }
      const { checks, errors, valid } = validateCostRows(_parsedActs);
      if (checklistEl) {
        checklistEl.innerHTML = checks.map(c => `<li class="import-check-item ${c.pass ? 'check-pass' : 'check-fail'}"><span class="check-icon">${c.pass ? "✅" : "❌"}</span><span>${c.label}</span></li>`).join("");
      }
      if (errListEl) {
        errListEl.innerHTML = errors.length === 0 ? "" : `<div class="import-error-list"><strong>Issues to fix:</strong><ul>${errors.map(e => `<li>Row ${e.row}: ${e.msg}</li>`).join("")}</ul></div>`;
      }
      if (previewHead) previewHead.innerHTML = "<tr><th>Activity</th><th>Description</th><th>Cost A</th><th>Cost M</th><th>Cost B</th><th>Fixed</th><th>Daily Rate</th></tr>";
      if (previewBody) {
        previewBody.innerHTML = _parsedActs.slice(0, 20).map(c => `<tr><td>${escImp(c.id)}</td><td>${escImp(c.description)}</td><td>${c.a_cost}</td><td>${c.m_cost}</td><td>${c.b_cost}</td><td>${c.fixed_cost}</td><td>${c.daily_rate}</td></tr>`).join("");
      }
      if (previewSection) previewSection.style.display = "block";
      if (statusEl) statusEl.textContent = `✅ Parsed ${_parsedActs.length} cost rows from "${file.name}". ${valid ? "Ready to import." : "Fix errors before importing."}`;
      if (commitBtn) commitBtn.disabled = !valid;
      return;
    }

    if (_importMode === "updates") {
      _parsedActs = buildUpdateRows(rows);
      if (_parsedActs.length === 0) {
        if (statusEl) statusEl.textContent = "⚠️ No status update rows found. Check your file has a header row and Activity IDs.";
        return;
      }
      const { checks, errors, valid } = validateUpdateRows(_parsedActs);
      if (checklistEl) {
        checklistEl.innerHTML = checks.map(c => `<li class="import-check-item ${c.pass ? 'check-pass' : 'check-fail'}"><span class="check-icon">${c.pass ? "✅" : "❌"}</span><span>${c.label}</span></li>`).join("");
      }
      if (errListEl) {
        errListEl.innerHTML = errors.length === 0 ? "" : `<div class="import-error-list"><strong>Issues to fix:</strong><ul>${errors.map(e => `<li>Row ${e.row}: ${e.msg}</li>`).join("")}</ul></div>`;
      }
      if (previewHead) previewHead.innerHTML = "<tr><th>Activity</th><th>% Complete</th><th>Actual Cost</th><th>Actual Start</th><th>Actual Finish</th><th>Notes</th></tr>";
      if (previewBody) {
        previewBody.innerHTML = _parsedActs.slice(0, 20).map(u => `<tr><td>${escImp(u.id)}</td><td>${u.percentComplete}%</td><td>${u.actualCost}</td><td>${escImp(u.actualStart || "—")}</td><td>${escImp(u.actualFinish || "—")}</td><td>${escImp(u.note)}</td></tr>`).join("");
      }
      if (previewSection) previewSection.style.display = "block";
      if (statusEl) statusEl.textContent = `✅ Parsed ${_parsedActs.length} status rows from "${file.name}". ${valid ? "Ready to import." : "Fix errors before importing."}`;
      if (commitBtn) commitBtn.disabled = !valid;
      return;
    }

    if (previewHead) previewHead.innerHTML = "<tr><th>Activity</th><th>Description</th><th>a</th><th>m</th><th>b</th><th>Predecessors</th></tr>";
    _parsedActs = buildActivities(rows);

    if (_parsedActs.length === 0) {
      if (statusEl) statusEl.textContent = "⚠️ No activity rows found. Check your file has a header row and data.";
      return;
    }

    const { checks, errors, valid } = validateActivities(_parsedActs);

    // Render checklist
    if (checklistEl) {
      checklistEl.innerHTML = checks.map(c => `
        <li class="import-check-item ${c.pass ? 'check-pass' : 'check-fail'}">
          <span class="check-icon">${c.pass ? "✅" : "❌"}</span>
          <span>${c.label}</span>
        </li>
      `).join("");
    }

    // Render errors
    if (errListEl) {
      errListEl.innerHTML = errors.length === 0
        ? ""
        : `<div class="import-error-list"><strong>Issues to fix:</strong><ul>${errors.map(e =>
            `<li>Row ${e.row}: ${e.msg}</li>`).join("")}</ul></div>`;
    }

    // Render preview table
    if (previewBody) {
      previewBody.innerHTML = _parsedActs.slice(0, 20).map(a => `
        <tr>
          <td>${escImp(a.id)}</td>
          <td>${escImp(a.description)}</td>
          <td>${escImp(a.a)}</td>
          <td>${escImp(a.m)}</td>
          <td>${escImp(a.b)}</td>
          <td>${escImp((a.predecessors || []).join(", "))}</td>
        </tr>
      `).join("");
    }

    if (previewSection) previewSection.style.display = "block";
    if (statusEl) statusEl.textContent = `✅ Parsed ${_parsedActs.length} activities from "${file.name}". ${valid ? "Ready to import." : "Fix errors before importing."}`;
    if (commitBtn) commitBtn.disabled = !valid;

  } catch (err) {
    if (statusEl) statusEl.textContent = "❌ " + err.message;
    console.error("Import parse error:", err);
  }
}

function escImp(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function commitImport() {
  const actsToCommit = _parsedActs || (typeof window !== "undefined" && window._parsedActs);
  if (!actsToCommit || actsToCommit.length === 0) return;

  if (_importMode === "cost") {
    const { valid } = validateCostRows(actsToCommit);
    if (!valid) { alert("Please fix validation errors before importing."); return; }

    if (!window.projectState.activities || window.projectState.activities.length === 0) {
      const newActs = actsToCommit.map(c => ({
        id: c.id, description: c.description || "", a: 1, m: 2, b: 3, predecessors: [],
        a_cost: c.a_cost, m_cost: c.m_cost, b_cost: c.b_cost, fixed_cost: c.fixed_cost, daily_rate: c.daily_rate
      }));
      if (typeof loadProjectIntoState === "function") {
        loadProjectIntoState({ name: projectState.name || "Imported Cost Project", activities: newActs, settings: { ...projectState.settings }, activeMethod: 1 });
      } else {
        window.projectState.activities = newActs;
      }
    } else {
      const byId = new Map();
      window.projectState.activities.forEach(a => byId.set(String(a.id).trim().toUpperCase(), a));
      actsToCommit.forEach(c => {
        const key = String(c.id).trim().toUpperCase();
        const existing = byId.get(key);
        if (existing) {
          existing.a_cost = c.a_cost;
          existing.m_cost = c.m_cost;
          existing.b_cost = c.b_cost;
          existing.fixed_cost = c.fixed_cost;
          existing.daily_rate = c.daily_rate;
          if (c.description) existing.description = c.description;
        } else {
          window.projectState.activities.push({
            id: c.id, description: c.description || "", a: 1, m: 2, b: 3, predecessors: [],
            a_cost: c.a_cost, m_cost: c.m_cost, b_cost: c.b_cost, fixed_cost: c.fixed_cost, daily_rate: c.daily_rate
          });
        }
      });
      if (typeof importProjectState === "function") importProjectState(window.projectState);
    }

    if (typeof pertCost !== "undefined") {
      pertCost.render();
      pertCost.runAll();
    }
    if (typeof closeImportModal === "function") closeImportModal();
    if (typeof showProjectsNotice === "function") showProjectsNotice(`Imported cost data for ${actsToCommit.length} activities!`, "success");
    return;
  }

  if (_importMode === "updates") {
    const { valid } = validateUpdateRows(actsToCommit);
    if (!valid) { alert("Please fix validation errors before importing."); return; }
    if (typeof pertEvm === "undefined") { alert("EVM module is not loaded."); return; }

    const hasBaselines = Array.isArray(window.projectState?.baselines) && window.projectState.baselines.length > 0;
    if (!hasBaselines) {
      pertEvm.setBaseline("Baseline v1 (Auto)");
    }
    if (!Array.isArray(window.projectState?.baselines) || window.projectState.baselines.length === 0) {
      alert("Please add activities in Schedule/Cost before importing status updates.");
      return;
    }

    const detectedDate = actsToCommit.find(u => u.statusDate)?.statusDate || new Date().toISOString().slice(0, 10);
    const updateObj = pertEvm.createStatusUpdate(detectedDate, "Imported from Excel/CSV");
    if (!updateObj) return;

    const byId = new Map();
    actsToCommit.forEach(u => byId.set(String(u.id).trim().toUpperCase(), u));
    let matchedCount = 0;
    (updateObj.activities || []).forEach(rec => {
      const imp = byId.get(String(rec.id).trim().toUpperCase());
      if (imp) {
        rec.percentComplete = Math.max(0, Math.min(100, Number(imp.percentComplete) || 0));
        rec.actualCost = Math.max(0, Number(imp.actualCost) || 0);
        if (imp.actualStart) rec.actualStart = imp.actualStart;
        if (imp.actualFinish) rec.actualFinish = imp.actualFinish;
        if (imp.note) rec.note = imp.note;
        matchedCount++;
      }
    });

    pertEvm.getMetrics();
    pertEvm.render();
    if (typeof closeImportModal === "function") closeImportModal();
    if (typeof showProjectsNotice === "function") showProjectsNotice(`Imported status update (${matchedCount} activities matched) for ${detectedDate}!`, "success");
    return;
  }

  const { valid } = validateActivities(actsToCommit);
  if (!valid) {
    alert("Please fix validation errors before importing.");
    return;
  }

  // Convert to projectState format
  const activities = actsToCommit.map(a => ({
    id: String(a.id).trim(),
    description: a.description || "",
    a: Number(a.a),
    m: Number(a.m),
    b: Number(a.b),
    predecessors: (a.predecessors || []).map(p => p.trim()),
    a_cost: a.cost_a !== null && a.cost_a !== undefined ? Number(a.cost_a) : 0,
    m_cost: a.cost_m !== null && a.cost_m !== undefined ? Number(a.cost_m) : 0,
    b_cost: a.cost_b !== null && a.cost_b !== undefined ? Number(a.cost_b) : 0
  }));

  // Load into state
  if (typeof loadProjectIntoState === "function") {
    loadProjectIntoState({
      name: projectState.name || "Imported Project",
      activities,
      settings: { ...projectState.settings },
      activeMethod: 1
    });
  } else if (typeof projectState !== "undefined") {
    projectState.activities = activities;
    projectState.activeMethod = 1;
  }

  // Switch to Method 1 and re-render
  if (typeof setMethod === "function") setMethod(1);
  if (typeof renderTable === "function") renderTable();
  if (typeof runAll === "function") runAll();

  if (typeof closeImportModal === "function") closeImportModal();
  if (typeof showProjectsNotice === "function") {
    showProjectsNotice(`Imported ${activities.length} activities successfully!`, "success");
  }
}

// ---- Modal open/close ----
function openImportModal(mode = "schedule") {
  _importMode = (mode === "cost" || mode === "updates") ? mode : "schedule";
  const modal = document.getElementById("importModal");
  if (!modal) return;
  modal.style.display = "flex";
  // Reset state
  _parsedRows = null;
  _parsedActs = null;
  const titleEl = document.getElementById("importModalTitle");
  const statusEl = document.getElementById("importStatus");
  const previewSection = document.getElementById("importPreviewSection");
  const fileInput = document.getElementById("importFileInput");
  const commitBtn = document.getElementById("importCommitBtn");
  const checklistEl = document.getElementById("importChecklist");
  const errListEl = document.getElementById("importErrors");
  if (titleEl) {
    titleEl.textContent = _importMode === "cost"
      ? "📂 Import Cost Estimates from CSV / Excel"
      : _importMode === "updates"
      ? "📂 Import Progress / Status Updates from CSV / Excel"
      : "📂 Import Activities from CSV / Excel";
  }
  if (commitBtn) {
    commitBtn.textContent = _importMode === "cost"
      ? "Import Cost Estimates"
      : _importMode === "updates"
      ? "Import Status Update"
      : "Import Activities";
    commitBtn.disabled = true;
  }
  if (statusEl) statusEl.textContent = "Drop a CSV or Excel file above, or click to browse.";
  if (previewSection) previewSection.style.display = "none";
  if (fileInput) fileInput.value = "";
  if (checklistEl) checklistEl.innerHTML = "";
  if (errListEl) errListEl.innerHTML = "";
}

function closeImportModal() {
  const modal = document.getElementById("importModal");
  if (modal) modal.style.display = "none";
}

// ---- Drag and drop ----
function initImportDropzone() {
  const zone = document.getElementById("importDropzone");
  const fileInput = document.getElementById("importFileInput");
  if (!zone || !fileInput) return;

  zone.addEventListener("dragover", e => {
    e.preventDefault();
    zone.classList.add("dropzone-active");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("dropzone-active"));
  zone.addEventListener("drop", e => {
    e.preventDefault();
    zone.classList.remove("dropzone-active");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleImportFile(file);
  });
  zone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", e => {
    const file = e.target.files?.[0];
    if (file) handleImportFile(file);
  });
}

document.addEventListener("DOMContentLoaded", initImportDropzone);

// ---- Global interface ----
window.pertExcel = {
  openImport: openImportModal,
  closeImport: closeImportModal,
  downloadTemplate: downloadExcelTemplate,
  downloadCostTemplate,
  downloadUpdatesTemplate,
  downloadActiveTemplate,
  commitImport
};
