# PERT Simulation, Probabilistic Cost & EVM Analysis Platform

A full-stack, enterprise-grade project risk management platform combining **Beta-PERT schedule simulation**, **Probabilistic Cost Modeling (Beta Monte Carlo)**, and **Earned Value Management (EVM)** with **conditional probabilistic re-forecasting** on top of a single, unified project model.

Deployed on **Vercel** with **Supabase (PostgreSQL + Auth + Row Level Security)**.

---

## 🚀 Key Features & Workspace Modes

The application features three tightly-coupled workspaces accessible via the top navigation bar:

```
[ 📅 Schedule ]   [ 💰 Cost ]   [ 📈 Progress & EVM ]
```

All three modes operate on **ONE single shared project** (`projectState.activities` is the canonical source of truth).

---

### 1. 📅 Schedule Workspace
- **Beta-PERT 3-Point Durations**: Optimistic ($a$), Most Likely ($m$), Pessimistic ($b$) with $\alpha, \beta$ shape parameter calculations.
- **CPM Network Calculations**: Forward and backward passes computing Early Start (ES), Early Finish (EF), Late Start (LS), Late Finish (LF), and Total Float (Slack).
- **Critical Path Identification**: Multiple critical paths detected and highlighted in crimson.
- **Monte Carlo Schedule Simulation**: 1,200 to 10,000 runs sampling Beta-distributed durations to produce completion percentiles (P10, P50, P80, P90).
- **Interactive Dual Methods**:
  - *Method 1 — Tabular Input*: Keyboard-friendly data entry with live recalculation.
  - *Method 2 — Network Diagram*: Drag-and-drop node graph canvas with pan and zoom.
- **Interactive Gantt Chart**:
  - Baseline comparison bars (`.gantt-baseline-bar`).
  - Actual progress fill indicator (`.gantt-progress-fill`).
  - Vertical status date line (`.gantt-status-line`).
  - Working days (Mon–Fri) vs Calendar days (7-day) modes.

---

### 2. 💰 Cost Workspace (Probabilistic Cost Modeling)
- **Three-Point Cost Modeling**: Optimistic ($a_{cost}$), Most Likely ($m_{cost}$), and Pessimistic ($b_{cost}$) per activity.
- **Beta Monte Carlo Cost Simulation**: Samples activity costs from Beta-PERT distributions and computes total project cost distribution.
- **Cost Sensitivity Drivers (Tornado Chart)**:
  - Variance contribution share: $\text{Share}_i = \frac{\sigma_i^2}{\sum \sigma_j^2} \times 100\%$
  - Pearson correlation coefficient $r(C_i, C_{total})$ measuring activity sensitivity.
- **Required Budget $\leftrightarrow$ Probability Editing**: Two-way interactive editing (commits on `ENTER` key only).
- **Integrated Cost-Duration Mode (Toggle)**:
  $$\text{Cost}_i = \text{Fixed Cost}_i + (\text{Daily Rate}_i \times \text{Simulated Duration}_i)$$
  Directly ties project cost uncertainty to schedule delay risk.
- **Cumulative Cost S-Curve**:
  - Cash flow over project timeline.
  - Shaded **P10 – P90 Monte Carlo confidence envelope**.
  - Solid **Median (P50)** cumulative spend curve.
  - Dashed emerald **Planned CPM baseline** curve.

> **Mathematical Principle: Why Cost Has No Critical Path**  
> Project duration depends on dependency graph topology where only bottleneck activities determine completion ($T_{proj} = \max(\text{paths})$).  
> Project cost, by contrast, is **purely additive** ($C_{total} = \sum_{i=1}^N C_i$) regardless of precedence sequence.  
> Hence, cost has no ES, EF, LS, LF, or float. Its risk equivalent is **Cost Drivers Sensitivity Ranking**.

---

### 3. 📈 Progress Tracking & Earned Value Management (EVM)
- **Baseline Versioning & Freezing**:
  - Immutable baseline snapshots (`v1, v2, ...`) storing frozen durations, costs, start dates, finish dates, and planned BAC.
- **Periodic Status Updates**:
  - Records `% Complete`, `Actual Cost (AC)`, `Actual Start`, `Actual Finish`, and progress notes at chosen status dates.
- **Deterministic EVM Engine**:
  - Computes all 10 standard ANSI/EIA-748 EVM metrics:
    - **BAC** (Budget at Completion): $\sum \text{Baseline Cost}$
    - **PV** (Planned Value): Planned spend based on status date and baseline schedule.
    - **EV** (Earned Value): $\sum (\text{BAC}_i \times \%_i)$
    - **AC** (Actual Cost): $\sum \text{Actual Cost to Date}$
    - **SV** (Schedule Variance): $EV - PV$
    - **CV** (Cost Variance): $EV - AC$
    - **SPI** (Schedule Performance Index): $EV / PV$ (with divide-by-zero guards)
    - **CPI** (Cost Performance Index): $EV / AC$ (with divide-by-zero guards)
    - **EAC** (Estimate at Completion): Standard ($BAC / CPI$), Additive ($AC + BAC - EV$), or Composite ($AC + \frac{BAC - EV}{0.8 \cdot CPI + 0.2 \cdot SPI}$).
    - **ETC** (Estimate to Complete): $EAC - AC$
    - **VAC** (Variance at Completion): $BAC - EAC$
    - **TCPI** (To-Complete Performance Index): $\frac{BAC - EV}{BAC - AC}$
- **Performance Color Thresholds**:
  - $\ge 0.95$: 🟢 **Green** (On track / Under budget)
  - $0.85 - 0.95$: 🟡 **Amber** (Warning / Moderate variance)
  - $< 0.85$: 🔴 **Red** (Critical delay / Severe cost overrun)
- **Probabilistic Conditional Re-Forecast (Monte Carlo)**:
  - Simulates remaining project duration and cost conditioned on actual progress.
  - For completed activities ($100\%$): duration is fixed to actual elapsed time.
  - For in-progress activities: remaining duration is scaled by $(1 - \%) \times \text{BetaSample}$.
  - Outputs P50 projected finish date, expected schedule slippage (days), probability of on-time completion ($\%$) and probability of staying within baseline budget ($\%$).

---

## 📊 EVM Worked Verification Example

The test suite in `scratch/test_stage5_6_7_evm.js` validates these exact hand-calculated figures:

- **Baseline**:
  - Activity A: Planned Days = 4, BAC = ₹2,000 (Days 0 to 4)
  - Activity B: Planned Days = 6, BAC = ₹3,000 (Days 4 to 10), Preds = [A]
  - Total Baseline Budget (BAC) = ₹5,000; Total Planned Duration = 10 days.
- **Status at Day 5**:
  - Planned Value (PV): Activity A is 100% (₹2,000) + Activity B has 1 of 6 days elapsed (16.67% = ₹500) $\implies \mathbf{PV = ₹2,500.00}$.
  - Actuals: Activity A is 100% complete, AC = ₹2,200; Activity B is 50% complete, AC = ₹1,200.
  - Earned Value (EV): $2000 \times 1.0 + 3000 \times 0.5 \implies \mathbf{EV = ₹3,500.00}$.
  - Actual Cost (AC): $2200 + 1200 \implies \mathbf{AC = ₹3,400.00}$.
- **Metrics Calculated**:
  - $\mathbf{SV} = EV - PV = 3500 - 2500 = \mathbf{+₹1,000.00}$ (Ahead of schedule)
  - $\mathbf{CV} = EV - AC = 3500 - 3400 = \mathbf{+₹100.00}$ (Under budget)
  - $\mathbf{SPI} = EV / PV = 3500 / 2500 = \mathbf{1.40}$ (🟢 Good)
  - $\mathbf{CPI} = EV / AC = 3500 / 3400 = \mathbf{1.029}$ (🟢 Good)
  - $\mathbf{EAC} = BAC / CPI = 5000 / (3500/3400) = \mathbf{₹4,857.14}$
  - $\mathbf{ETC} = EAC - AC = 4857.14 - 3400 = \mathbf{₹1,457.14}$
  - $\mathbf{VAC} = BAC - EAC = 5000 - 4857.14 = \mathbf{+₹142.86}$
  - $\mathbf{TCPI} = (BAC - EV) / (BAC - AC) = (5000 - 3500) / (5000 - 3400) = 1500 / 1600 = \mathbf{0.938}$

---

## 🗄️ Database Architecture & Migrations

Database tables in Supabase PostgreSQL:
- `projects`: Primary project record (`id`, `name`, `settings`, `user_id`, `created_at`, `updated_at`).
- `activities`: Schedule parameters (`a, m, b, te, var`) and cost estimates (`a_cost, m_cost, b_cost, fixed_cost, daily_rate`).
- `activity_costs`: Dedicated cost records per activity.
- `project_baselines`: Immutable snapshots with version numbers and serialized project state.
- `status_updates`: Timestamped checkpoints recording overall progress, EVM summaries, and notes.
- `activity_progress`: Detailed actuals per activity per status update.

### Applying Migrations
Run the SQL file in the Supabase SQL editor:
```sql
-- Located at: supabase/migration_cost_progress_evm.sql
-- Combined setup: supabase/setup_all.sql
```
All tables feature **Row Level Security (RLS)** ensuring users only access their own data via `auth.uid() = user_id`.

---

## 📑 Reporting & Exports

1. **Executive Meeting Report**:
   - In-app printable executive dashboard with KPI cards, critical path sequence, schedule float table, probabilistic cost analysis, cost drivers, EVM performance summary, and probabilistic re-forecast.
2. **One-Click PDF Export**:
   - `html2pdf.js` generates a clean, executive-ready PDF report (`*_Executive_Report.pdf`).
3. **Multi-Sheet Excel Workbook Export**:
   - Uses SheetJS to generate a comprehensive 10-sheet workbook:
     - `Project Summary`: Core project KPIs and simulation summaries.
     - `Activity Schedule`: Schedule table with ES, EF, LS, LF, Slack, and Critical Path flags.
     - `Simulation Data`: Individual Monte Carlo duration runs.
     - `Cost Results`: Optimistic, Most Likely, Pessimistic, and Expected costs.
     - `Cost Simulation Summary`: P10, P50, P80, P90 percentiles and target budget probability.
     - `Cost Drivers`: Ranked list of top variance contributors.
     - `Baselines`: History of all frozen baselines.
     - `Status Updates`: Audit log of progress checkpoints including SPI and CPI.
     - `EVM Metrics`: Complete EVM scorecard with interpretations.
     - `Activity Progress`: Per-activity progress, PV, EV, AC, and status badges.
     - `Forecast Summary`: Probabilistic completion date and budget probabilities.

---

## 🧪 Automated Test Suite

Run the master test suite validating all 10 stages:
```bash
node scratch/test_master_suite.js
```

### Test Suite Output
```
========================================================
   PERT SIMULATION: MASTER VALIDATION SUITE (STAGES 1-10)
========================================================

[1/7] Running Stage 1: Top-Level Modes Navigation... PASSED ✅
[2/7] Running Stage 2: Schema & Persistence... PASSED ✅
[3/7] Running Stage 3 & 4: Cost Modeling & Tornado Drivers... PASSED ✅
[4/7] Running Stage 5, 6 & 7: Progress Tracking, EVM & Re-Forecast... PASSED ✅
[5/7] Running Stage 8: Reports, PDF & Multi-Sheet Excel... PASSED ✅
[6/7] Running Stage 9: Integrated Cost-Duration & S-Curve... PASSED ✅
[7/7] Running Master Full Regression (12 Stages)... PASSED ✅

========================================================
SUMMARY: 7 Passed, 0 Failed
========================================================
```

---

## 💻 Running Locally

```bash
cd frontend
python -m http.server 8080
# Open in browser: http://localhost:8080
# Projects Dashboard: http://localhost:8080/projects.html
```
