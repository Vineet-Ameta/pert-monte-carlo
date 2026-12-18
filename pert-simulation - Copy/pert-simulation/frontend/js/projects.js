/* =========================================================
   projects.js — PROJECT PERSISTENCE MODULE (Stage 4)
   =========================================================
   Handles project saving, loading, listing, and deletion
   via Supabase Postgres tables or local storage fallback.
   ========================================================= */

const LOCAL_STORAGE_PROJECTS_KEY = "pert_local_projects";

// ---------------------------------------------------------
// Core Database Persistence Logic
// ---------------------------------------------------------

async function saveCurrentProject(customName = null) {
  if (typeof exportProjectState !== "function") return null;

  const currentExport = exportProjectState();
  if (customName) currentExport.name = customName.trim();
  const nameInput = document.getElementById("projectNameInput");
  if (nameInput && customName) nameInput.value = currentExport.name;

  const client = typeof pertAuth !== "undefined" ? pertAuth.getClient() : null;

  // Use live session check so save works even if onAuthStateChange hasn't fired yet
  let user = null;
  if (client) {
    try {
      const { data: { session } } = await client.auth.getSession();
      user = session?.user || null;
    } catch (_) {}
  }
  const isSupabaseReady = client && user;

  if (isSupabaseReady) {
    try {
      showProjectsNotice("Saving to cloud...", "info");
      let projectId = currentExport.id;

      // 1. Upsert project header (include JSONB backup of costs, baselines & statusUpdates)
      const activityCostsBackup = {};
      (currentExport.activities || []).forEach(a => {
        activityCostsBackup[a.id] = {
          a_cost: Number(a.a_cost) || 0,
          m_cost: Number(a.m_cost) || 0,
          b_cost: Number(a.b_cost) || 0,
          fixed_cost: Number(a.fixed_cost) || 0,
          daily_rate: Number(a.daily_rate) || 0
        };
      });

      const projectPayload = {
        user_id: user.id,
        name: currentExport.name || "Untitled Project",
        description: currentExport.description || "",
        settings: {
          ...currentExport.settings,
          activeMethod: currentExport.activeMethod || currentExport.settings?.activeMethod || 1,
          activeMode: currentExport.activeMode || currentExport.settings?.activeMode || "schedule",
          costIntegratedMode: !!(currentExport.settings?.costIntegratedMode),
          activityCosts: activityCostsBackup,
          baselines: currentExport.baselines || [],
          activeBaselineId: currentExport.activeBaselineId || null,
          statusUpdates: currentExport.statusUpdates || [],
          activeStatusUpdateId: currentExport.activeStatusUpdateId || null
        },
        updated_at: new Date().toISOString()
      };

      const isLocalId = projectId && String(projectId).startsWith("local_");
      if (projectId && !isLocalId) {
        const { error: updErr } = await client
          .from("projects")
          .update(projectPayload)
          .eq("id", projectId);
        if (updErr) throw updErr;
      } else {
        const { data: inserted, error: insErr } = await client
          .from("projects")
          .insert([projectPayload])
          .select("id")
          .single();
        if (insErr) throw insErr;
        projectId = inserted.id;
        currentExport.id = projectId;
        projectState.id = projectId;
      }

      // 2. Persist Activities (including cost estimates)
      await client.from("activities").delete().eq("project_id", projectId);
      if (currentExport.activities && currentExport.activities.length > 0) {
        const actsToInsert = currentExport.activities.map(a => ({
          project_id: projectId,
          activity_name: a.id,
          description: a.description || "",
          a: a.a,
          m: a.m,
          b: a.b,
          predecessors: a.predecessors || [],
          cost_a: (a.a_cost !== undefined && a.a_cost !== null) ? Number(a.a_cost) : null,
          cost_m: (a.m_cost !== undefined && a.m_cost !== null) ? Number(a.m_cost) : null,
          cost_b: (a.b_cost !== undefined && a.b_cost !== null) ? Number(a.b_cost) : null,
          fixed_cost: (a.fixed_cost !== undefined && a.fixed_cost !== null) ? Number(a.fixed_cost) : null,
          daily_rate: (a.daily_rate !== undefined && a.daily_rate !== null) ? Number(a.daily_rate) : null,
          percent_complete: Number(a.percent_complete) || 0,
          actual_cost: Number(a.actual_cost) || 0,
          actual_start: a.actual_start || null,
          actual_finish: a.actual_finish || null
        }));
        const { error: actErr } = await client.from("activities").insert(actsToInsert);
        if (actErr) {
          // Fallback: insert without extended columns if schema doesn't have them yet
          console.warn("Retrying activities insert without extended columns:", actErr.message);
          const basicActs = currentExport.activities.map(a => ({
            project_id: projectId,
            activity_name: a.id,
            description: a.description || "",
            a: a.a,
            m: a.m,
            b: a.b,
            predecessors: a.predecessors || []
          }));
          const { error: basicErr } = await client.from("activities").insert(basicActs);
          if (basicErr) throw basicErr;
        }
      }

      // 2b. Persist Dedicated Activity Costs (if table exists)
      try {
        const costItems = (currentExport.activities || [])
          .filter(a => a.a_cost !== undefined || a.m_cost !== undefined || a.b_cost !== undefined
                    || a.fixed_cost !== undefined || a.daily_rate !== undefined)
          .map(a => ({
            project_id: projectId,
            activity_id: a.id,
            cost_a: Number(a.a_cost) || 0,
            cost_m: Number(a.m_cost) || 0,
            cost_b: Number(a.b_cost) || 0,
            fixed_cost: Number(a.fixed_cost) || 0,
            daily_rate: Number(a.daily_rate) || 0
          }));
        if (costItems.length > 0) {
          await client.from("activity_costs").delete().eq("project_id", projectId);
          const { error: costInsErr } = await client.from("activity_costs").insert(costItems);
          if (costInsErr) {
            console.warn("Retrying activity_costs insert without fixed_cost/daily_rate:", costInsErr.message);
            const basicCostItems = costItems.map(({ project_id, activity_id, cost_a, cost_m, cost_b }) => ({
              project_id, activity_id, cost_a, cost_m, cost_b
            }));
            await client.from("activity_costs").insert(basicCostItems);
          }
        }
      } catch (costErr) {
        console.warn("Activity costs table save skipped:", costErr.message);
      }

      // 2c. Persist Baselines (if any exist)
      const isUuid = (val) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""));
      try {
        if (currentExport.baselines && currentExport.baselines.length > 0) {
          await client.from("project_baselines").delete().eq("project_id", projectId);
          const baseToInsert = currentExport.baselines.map((b, idx) => ({
            id: isUuid(b.id) ? b.id : undefined,
            project_id: projectId,
            version: b.version || (idx + 1),
            name: b.name || `Baseline v${idx + 1}`,
            snapshot: b.snapshot || b,
            created_at: b.createdAt || new Date().toISOString()
          }));
          await client.from("project_baselines").insert(baseToInsert);
        }
      } catch (baseErr) {
        console.warn("Baselines table save skipped:", baseErr.message);
      }

      // 2d. Persist Status Updates & Progress
      try {
        if (currentExport.statusUpdates && currentExport.statusUpdates.length > 0) {
          await client.from("status_updates").delete().eq("project_id", projectId);
          for (const su of currentExport.statusUpdates) {
            const { data: suInserted, error: suErr } = await client
              .from("status_updates")
              .insert([{
                project_id: projectId,
                baseline_id: isUuid(su.baselineId) ? su.baselineId : null,
                status_date: su.statusDate,
                notes: su.notes || "",
                summary: su.summary || {}
              }])
              .select("id")
              .single();

            if (!suErr && suInserted && Array.isArray(su.activities)) {
              const progItems = su.activities.map(act => ({
                status_update_id: suInserted.id,
                activity_id: act.id,
                percent_complete: Number(act.percentComplete ?? act.percent_complete) || 0,
                actual_start: act.actualStart || act.actual_start || null,
                actual_finish: act.actualFinish || act.actual_finish || null,
                actual_cost: Number(act.actualCost ?? act.actual_cost) || 0,
                remaining_duration_override: act.remainingDurationOverride !== undefined ? Number(act.remainingDurationOverride) : null,
                note: act.note || ""
              }));
              if (progItems.length > 0) {
                await client.from("activity_progress").insert(progItems);
              }
            }
          }
        }
      } catch (progErr) {
        console.warn("Status updates table save skipped:", progErr.message);
      }

      // 3. Persist Connections (Method 2)
      await client.from("connections").delete().eq("project_id", projectId);
      const edges = currentExport.method2?.edges || [];
      if (edges.length > 0) {
        const connsToInsert = edges.map(e => ({
          project_id: projectId,
          source_activity: e.from,
          target_activity: e.to
        }));
        const { error: connErr } = await client.from("connections").insert(connsToInsert);
        if (connErr) throw connErr;
      }

      // 4. Persist Activity Positions
      await client.from("activity_positions").delete().eq("project_id", projectId);
      const posInserts = [];
      const m1Pos = currentExport.layout?.positions || {};
      Object.keys(m1Pos).forEach(k => {
        posInserts.push({ project_id: projectId, activity_id: k, x: m1Pos[k].x, y: m1Pos[k].y, method_type: "method1" });
      });
      const m2Pos = currentExport.method2?.positions || {};
      Object.keys(m2Pos).forEach(k => {
        posInserts.push({ project_id: projectId, activity_id: k, x: m2Pos[k].x, y: m2Pos[k].y, method_type: "method2" });
      });
      if (posInserts.length > 0) {
        const { error: posErr } = await client.from("activity_positions").insert(posInserts);
        if (posErr) throw posErr;
      }

      showProjectsNotice("Project saved successfully to cloud!", "success");
      return projectId;
    } catch (err) {
      console.error("Cloud save failed:", err);
      showProjectsNotice(`Cloud save failed: ${err.message}. Saved locally instead.`, "error");
      return saveToLocalStorage(currentExport);
    }
  } else {
    // Guest or Offline fallback
    const id = saveToLocalStorage(currentExport);
    showProjectsNotice("Project saved locally!", "success");
    return id;
  }
}

async function loadProjectById(projectId) {
  const client = typeof pertAuth !== "undefined" ? pertAuth.getClient() : null;

  let user = null;
  if (client) {
    try {
      const { data: { session } } = await client.auth.getSession();
      user = session?.user || null;
    } catch (_) {}
  }
  const isSupabaseReady = client && user && !String(projectId).startsWith("local_");

  if (isSupabaseReady) {
    try {
      showProjectsNotice("Loading project from cloud...", "info");

      // 1. Fetch Project
      const { data: proj, error: projErr } = await client
        .from("projects")
        .select("*")
        .eq("id", projectId)
        .single();
      if (projErr) throw projErr;

      // 2. Fetch Activities
      const { data: acts, error: actErr } = await client
        .from("activities")
        .select("*")
        .eq("project_id", projectId);
      if (actErr) throw actErr;

      // 3. Fetch Connections
      const { data: conns, error: connErr } = await client
        .from("connections")
        .select("*")
        .eq("project_id", projectId);
      if (connErr) throw connErr;

      // 4. Fetch Positions
      const { data: positionsList, error: posErr } = await client
        .from("activity_positions")
        .select("*")
        .eq("project_id", projectId);
      if (posErr) throw posErr;

      const m1Positions = {};
      const m2Positions = {};
      (positionsList || []).forEach(p => {
        if (p.method_type === "method2") {
          m2Positions[p.activity_id] = { x: Number(p.x), y: Number(p.y) };
        } else {
          m1Positions[p.activity_id] = { x: Number(p.x), y: Number(p.y) };
        }
      });

      // 4b. Fetch Optional Activity Costs
      let actCostMap = {};
      try {
        const { data: cData } = await client.from("activity_costs").select("*").eq("project_id", projectId);
        if (cData) {
          cData.forEach(c => { actCostMap[c.activity_id] = c; });
        }
      } catch (_) {}

      // 4c. Fetch Optional Baselines
      let loadedBaselines = [];
      try {
        const { data: bData } = await client
          .from("project_baselines")
          .select("*")
          .eq("project_id", projectId)
          .order("version", { ascending: true });
        if (bData && bData.length) {
          loadedBaselines = bData.map(b => ({
            id: b.id,
            version: b.version,
            name: b.name,
            createdAt: b.created_at,
            snapshot: b.snapshot
          }));
        }
      } catch (_) {}

      // 4d. Fetch Optional Status Updates & Progress
      let loadedStatusUpdates = [];
      try {
        const { data: suData } = await client
          .from("status_updates")
          .select("*")
          .eq("project_id", projectId)
          .order("status_date", { ascending: true });

        if (suData && suData.length) {
          for (const su of suData) {
            let actsProgress = [];
            try {
              const { data: pData } = await client
                .from("activity_progress")
                .select("*")
                .eq("status_update_id", su.id);
              if (pData) {
                actsProgress = pData.map(p => ({
                  id: p.activity_id,
                  percentComplete: Number(p.percent_complete) || 0,
                  actualStart: p.actual_start || null,
                  actualFinish: p.actual_finish || null,
                  actualCost: Number(p.actual_cost) || 0,
                  remainingDurationOverride: p.remaining_duration_override !== null ? Number(p.remaining_duration_override) : null,
                  note: p.note || ""
                }));
              }
            } catch (_) {}

            loadedStatusUpdates.push({
              id: su.id,
              baselineId: su.baseline_id,
              statusDate: su.status_date,
              createdAt: su.created_at,
              notes: su.notes || "",
              summary: su.summary || {},
              activities: actsProgress
            });
          }
        }
      } catch (_) {}

      // Fallback to JSONB backup in proj.settings if optional tables returned empty
      const backupCosts = proj.settings?.activityCosts || {};
      if (loadedBaselines.length === 0 && Array.isArray(proj.settings?.baselines) && proj.settings.baselines.length > 0) {
        loadedBaselines = proj.settings.baselines;
      }
      if (loadedStatusUpdates.length === 0 && Array.isArray(proj.settings?.statusUpdates) && proj.settings.statusUpdates.length > 0) {
        loadedStatusUpdates = proj.settings.statusUpdates;
      }

      const structuredProject = {
        id: proj.id,
        name: proj.name,
        description: proj.description || "",
        settings: proj.settings || {},
        activeMethod: proj.settings?.activeMethod || 1,
        activeMode: proj.settings?.activeMode || "schedule",
        baselines: loadedBaselines,
        activeBaselineId: proj.settings?.activeBaselineId || (loadedBaselines[0]?.id || null),
        statusUpdates: loadedStatusUpdates,
        activeStatusUpdateId: proj.settings?.activeStatusUpdateId || (loadedStatusUpdates[0]?.id || null),
        activities: (acts || []).map(a => {
          const costRow = actCostMap[a.activity_name] || {};
          const bCost = backupCosts[a.activity_name] || {};
          const cA = a.cost_a ?? costRow.cost_a ?? bCost.a_cost;
          const cM = a.cost_m ?? costRow.cost_m ?? bCost.m_cost;
          const cB = a.cost_b ?? costRow.cost_b ?? bCost.b_cost;
          const fC = a.fixed_cost ?? costRow.fixed_cost ?? bCost.fixed_cost;
          const dR = a.daily_rate ?? costRow.daily_rate ?? bCost.daily_rate;
          return {
            id: a.activity_name,
            description: a.description || "",
            a: Number(a.a),
            m: Number(a.m),
            b: Number(a.b),
            predecessors: a.predecessors || [],
            a_cost: cA !== undefined && cA !== null ? Number(cA) : 0,
            m_cost: cM !== undefined && cM !== null ? Number(cM) : 0,
            b_cost: cB !== undefined && cB !== null ? Number(cB) : 0,
            fixed_cost: fC !== undefined && fC !== null ? Number(fC) : 0,
            daily_rate: dR !== undefined && dR !== null ? Number(dR) : 0,
            percent_complete: Number(a.percent_complete) || 0,
            actual_cost: Number(a.actual_cost) || 0,
            actual_start: a.actual_start || null,
            actual_finish: a.actual_finish || null
          };
        }),
        layout: { positions: m1Positions },
        method2: {
          activities: (acts || []).map(a => {
            const costRow = actCostMap[a.activity_name] || {};
            const cA = a.cost_a !== null && a.cost_a !== undefined ? a.cost_a : costRow.cost_a;
            const cM = a.cost_m !== null && a.cost_m !== undefined ? a.cost_m : costRow.cost_m;
            const cB = a.cost_b !== null && a.cost_b !== undefined ? a.cost_b : costRow.cost_b;
            const fC = a.fixed_cost !== null && a.fixed_cost !== undefined ? a.fixed_cost : costRow.fixed_cost;
            const dR = a.daily_rate !== null && a.daily_rate !== undefined ? a.daily_rate : costRow.daily_rate;
            return {
              id: a.activity_name,
              a: Number(a.a),
              m: Number(a.m),
              b: Number(a.b),
              a_cost: cA !== undefined && cA !== null ? Number(cA) : 0,
              m_cost: cM !== undefined && cM !== null ? Number(cM) : 0,
              b_cost: cB !== undefined && cB !== null ? Number(cB) : 0,
              fixed_cost: fC !== undefined && fC !== null ? Number(fC) : 0,
              daily_rate: dR !== undefined && dR !== null ? Number(dR) : 0
            };
          }),
          edges: (conns || []).map(c => ({
            from: c.source_activity,
            to: c.target_activity
          })),
          positions: m2Positions
        }
      };

      loadProjectIntoState(structuredProject);
      closeProjectsModal();
      showProjectsNotice(`Opened "${proj.name}"`, "success");
      return true;
    } catch (err) {
      console.error("Cloud load failed:", err);
      showProjectsNotice(`Failed to load project: ${err.message}`, "error");
      return false;
    }
  } else {
    // Local storage lookup
    const localProj = getLocalProjectById(projectId);
    if (localProj) {
      loadProjectIntoState(localProj);
      closeProjectsModal();
      showProjectsNotice(`Opened "${localProj.name}"`, "success");
      return true;
    }
    showProjectsNotice("Project not found locally.", "error");
    return false;
  }
}

async function listUserProjects() {
  const client = typeof pertAuth !== "undefined" ? pertAuth.getClient() : null;

  let cloudProjects = null;
  let cloudError = null;

  if (client) {
    try {
      const { data: { session } } = await client.auth.getSession();
      const user = session?.user;
      if (user) {
        const { data, error } = await client
          .from("projects")
          .select("id, name, description, updated_at, created_at, settings")
          .order("updated_at", { ascending: false });
        if (error) {
          cloudError = error;
          console.error("Cloud list error:", error.message);
          showProjectsNotice(`Cloud error: ${error.message}`, "error");
        } else {
          cloudProjects = data || [];
        }
      }
    } catch (err) {
      cloudError = err;
      console.warn("Cloud list failed:", err);
      showProjectsNotice(`Cloud error: ${err.message}`, "error");
    }
  }

  // Always also get local projects
  const localProjects = listLocalProjects();

  // If cloud succeeded, merge: cloud projects + any local-only projects (not in cloud)
  if (cloudProjects !== null) {
    const cloudIds = new Set(cloudProjects.map(p => p.id));
    const localOnly = localProjects.filter(p => !cloudIds.has(p.id));
    return [...cloudProjects, ...localOnly];
  }

  // Cloud failed or user not logged in — return local only
  return localProjects;
}

async function deleteProjectById(projectId) {
  const client = typeof pertAuth !== "undefined" ? pertAuth.getClient() : null;
  let user = null;
  if (client) {
    try {
      const { data: { session } } = await client.auth.getSession();
      user = session?.user || null;
    } catch (_) {}
  }
  const isSupabaseReady = client && user && !String(projectId).startsWith("local_");

  if (isSupabaseReady) {
    try {
      const { error } = await client.from("projects").delete().eq("id", projectId);
      if (error) throw error;
    } catch (err) {
      console.error("Cloud delete failed:", err);
    }
  }
  deleteLocalProject(projectId);
  if (projectState.id === projectId) {
    projectState.id = null;
  }
  renderProjectsList();
}

// ---------------------------------------------------------
// Local Storage Persistence Helpers
// ---------------------------------------------------------

function listLocalProjects() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_PROJECTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function getLocalProjectById(id) {
  const list = listLocalProjects();
  return list.find(p => p.id === id) || null;
}

function saveToLocalStorage(projectData) {
  const list = listLocalProjects();
  if (!projectData.id) {
    projectData.id = "local_" + Date.now();
    projectState.id = projectData.id;
  }
  projectData.updated_at = new Date().toISOString();

  const idx = list.findIndex(p => p.id === projectData.id);
  if (idx >= 0) {
    list[idx] = projectData;
  } else {
    list.unshift(projectData);
  }

  localStorage.setItem(LOCAL_STORAGE_PROJECTS_KEY, JSON.stringify(list));
  return projectData.id;
}

function deleteLocalProject(id) {
  const list = listLocalProjects().filter(p => p.id !== id);
  localStorage.setItem(LOCAL_STORAGE_PROJECTS_KEY, JSON.stringify(list));
}

// ---------------------------------------------------------
// UI Dialog & Modal Handlers
// ---------------------------------------------------------

function openProjectsModal() {
  const modal = document.getElementById("projectsModal");
  if (!modal) return;
  modal.style.display = "flex";
  renderProjectsList();
}

function closeProjectsModal() {
  const modal = document.getElementById("projectsModal");
  if (!modal) return;
  modal.style.display = "none";
}

async function renderProjectsList() {
  const container = document.getElementById("projectsListContainer");
  if (!container) return;

  container.innerHTML = `<div class="projects-loading">Loading projects...</div>`;
  const projects = await listUserProjects();

  if (!projects || projects.length === 0) {
    container.innerHTML = `
      <div class="projects-empty">
        <p>No saved projects yet.</p>
        <button class="primary btn-sm" onclick="pertProjects.saveCurrent()">Save Current Project</button>
      </div>
    `;
    return;
  }

  container.innerHTML = projects.map(p => {
    const isCurrent = projectState.id === p.id;
    const dateStr = p.updated_at ? new Date(p.updated_at).toLocaleDateString(undefined, {
      month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit"
    }) : "";
    return `
      <div class="project-row ${isCurrent ? 'current-project' : ''}">
        <div class="project-info">
          <div class="project-name">${p.name || 'Untitled Project'}${isCurrent ? ' <span class="badge-active">Active</span>' : ''}</div>
          <div class="project-meta">Last saved: ${dateStr}</div>
        </div>
        <div class="project-actions">
          <button class="secondary btn-xs" onclick="pertProjects.load('${p.id}')">Open</button>
          <button class="danger btn-xs" onclick="pertProjects.remove('${p.id}')">Delete</button>
        </div>
      </div>
    `;
  }).join("");
}

function showProjectsNotice(msg, type = "info") {
  const notice = document.getElementById("projectsNotice");
  if (!notice) return;
  notice.textContent = msg;
  notice.className = `projects-notice notice-${type}`;
  notice.style.display = "block";
  setTimeout(() => {
    if (notice) notice.style.display = "none";
  }, 4000);
}

function createNewProject() {
  if (confirm("Start a new project? Any unsaved changes on the current project will be lost.")) {
    projectState.id = null;
    projectState.name = "Untitled Project";
    const nameInput = document.getElementById("projectNameInput");
    if (nameInput) nameInput.value = "Untitled Project";

    if (typeof loadExample === "function") {
      loadExample();
    }
    if (typeof resetBuilder === "function") {
      resetBuilder();
    }
    closeProjectsModal();
    showProjectsNotice("Started new project.", "info");
  }
}

async function saveCustomProject(projectData) {
  const client = typeof pertAuth !== "undefined" ? pertAuth.getClient() : null;
  const user = typeof pertAuth !== "undefined" ? pertAuth.getUser() : null;
  const isSupabaseReady = client && user && !user.isGuest;

  if (isSupabaseReady) {
    try {
      const projectPayload = {
        user_id: user.id,
        name: projectData.name || "Untitled Project",
        description: projectData.description || "",
        settings: {
          simulations: 1200,
          requiredDuration: 19,
          activeMethod: 1,
          ...(projectData.settings || {})
        },
        updated_at: new Date().toISOString()
      };
      const { data: inserted, error } = await client
        .from("projects")
        .insert([projectPayload])
        .select("id")
        .single();
      if (error) throw error;
      return inserted.id;
    } catch (err) {
      console.warn("Cloud custom save failed, saving locally:", err);
      return saveToLocalStorage(projectData);
    }
  } else {
    return saveToLocalStorage(projectData);
  }
}

// Global Controller
window.pertProjects = {
  saveCurrent: saveCurrentProject,
  saveCustom: saveCustomProject,
  load: loadProjectById,
  list: listUserProjects,
  remove: deleteProjectById,
  openModal: openProjectsModal,
  closeModal: closeProjectsModal,
  create: createNewProject
};

document.addEventListener("DOMContentLoaded", () => {
  // Check if a project was passed in URL query param e.g. index.html?project=xxx
  const urlParams = new URLSearchParams(window.location.search);
  const projectId = urlParams.get("project");
  if (projectId) {
    setTimeout(async () => {
      await loadProjectById(projectId);
    }, 200);
  }
});

