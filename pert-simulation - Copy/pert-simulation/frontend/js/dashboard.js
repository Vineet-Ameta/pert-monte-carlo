/* =========================================================
   dashboard.js — PROJECT DASHBOARD MODULE (Stage 5)
   =========================================================
   Full dashboard screen for managing saved projects:
   listing, searching, creating, opening, renaming,
   duplicating, and deleting projects via Supabase/RLS.
   ========================================================= */

let allDashboardProjects = [];

// HTML-escape helper to prevent XSS in card templates
function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showDashboard() {
  const workspace = document.getElementById("workspaceView");
  const dashboard = document.getElementById("dashboardView");
  if (workspace) workspace.style.display = "none";
  if (dashboard) dashboard.style.display = "block";

  // Hide the quick modal if open
  if (typeof pertProjects !== "undefined" && pertProjects.closeModal) {
    pertProjects.closeModal();
  }

  loadAndRenderDashboard();
}

function hideDashboard() {
  const workspace = document.getElementById("workspaceView");
  const dashboard = document.getElementById("dashboardView");
  if (dashboard) dashboard.style.display = "none";
  if (workspace) workspace.style.display = "block";
}

async function loadAndRenderDashboard() {
  const grid = document.getElementById("dashboardGrid");
  if (!grid) return;

  grid.innerHTML = `<div class="dashboard-loading">Loading your projects...</div>`;

  try {
    const list = await pertProjects.list();
    allDashboardProjects = list || [];
    renderDashboardCards(allDashboardProjects);
    updateDashboardStats(allDashboardProjects);
  } catch (err) {
    console.error("Dashboard load failed:", err);
    grid.innerHTML = `<div class="dashboard-empty"><p>Failed to load projects: ${err.message}</p></div>`;
  }
}

function renderDashboardCards(projects) {
  const grid = document.getElementById("dashboardGrid");
  if (!grid) return;

  if (!projects || projects.length === 0) {
    grid.innerHTML = `
      <div class="dashboard-empty-card">
        <div class="empty-icon">📁</div>
        <h3>No projects found</h3>
        <p>Create a new project or start by analyzing sample PERT networks.</p>
        <button class="primary" onclick="pertDashboard.createNew()">+ Create New Project</button>
      </div>
    `;
    return;
  }

  grid.innerHTML = projects.map(p => {
    const isCurrent = projectState.id === p.id;
    const dateStr = p.updated_at ? new Date(p.updated_at).toLocaleDateString(undefined, {
      month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit"
    }) : "Recently";

    const simCount = p.settings?.simulations || 1200;
    const activeMethod = p.settings?.activeMethod === 2 ? "Method 2 (Visual)" : "Method 1 (Tabular)";

    return `
      <div class="dashboard-card ${isCurrent ? 'active-project-card' : ''}">
        <div class="card-top">
          <div class="card-badge-row">
            <span class="method-tag">${activeMethod}</span>
            ${isCurrent ? '<span class="current-tag">Active in Workspace</span>' : ''}
          </div>
          <h3 class="card-title" title="${esc(p.name || 'Untitled Project')}">${esc(p.name || 'Untitled Project')}</h3>
          <p class="card-desc">${esc(p.description || 'No description provided.')}</p>
        </div>

        <div class="card-stats-row">
          <div class="card-stat-item">
            <span class="stat-num">${simCount}</span>
            <span class="stat-lbl">Simulations</span>
          </div>
          <div class="card-stat-item">
            <span class="stat-num">${dateStr}</span>
            <span class="stat-lbl">Last Modified</span>
          </div>
        </div>

        <div class="card-actions">
          <button class="primary btn-sm" onclick="pertDashboard.openProject('${p.id}')">Open</button>
          <button class="secondary btn-sm" onclick="pertDashboard.renameProject('${p.id}', '${esc(p.name || '')}')">Rename</button>
          <button class="secondary btn-sm" onclick="pertDashboard.duplicateProject('${p.id}')">Clone</button>
          <button class="danger btn-sm" onclick="pertDashboard.deleteProject('${p.id}', '${esc(p.name || '')}')">Delete</button>
        </div>
      </div>
    `;
  }).join("");
}

function updateDashboardStats(projects) {
  const totalEl = document.getElementById("dashTotalProjects");
  if (totalEl) totalEl.textContent = projects.length;

  const userEmailEl = document.getElementById("dashUserEmail");
  if (userEmailEl) {
    // Try cached user first, fall back to live session
    const cached = typeof pertAuth !== "undefined" ? pertAuth.getUser() : null;
    if (cached?.email) {
      userEmailEl.textContent = cached.email;
    } else if (typeof pertAuth !== "undefined") {
      const client = pertAuth.getClient();
      if (client) {
        client.auth.getSession().then(({ data: { session } }) => {
          userEmailEl.textContent = session?.user?.email || "Guest User";
        });
      } else {
        userEmailEl.textContent = "Guest User";
      }
    }
  }
}

function filterDashboard(query) {
  const q = (query || "").trim().toLowerCase();
  if (!q) {
    renderDashboardCards(allDashboardProjects);
    return;
  }
  const filtered = allDashboardProjects.filter(p =>
    (p.name || "").toLowerCase().includes(q) ||
    (p.description || "").toLowerCase().includes(q)
  );
  renderDashboardCards(filtered);
}

async function openProject(id) {
  const isDedicatedPage = (window.location?.pathname || "").includes("projects.html") || !document.getElementById("workspaceView");
  if (isDedicatedPage) {
    window.location.href = `index.html?project=${encodeURIComponent(id)}`;
    return;
  }
  const success = await pertProjects.load(id);
  if (success) {
    hideDashboard();
  }
}

async function createNewProject() {
  const name = prompt("Enter new project name:", "New PERT Project");
  if (name === null) return;
  const trimmed = name.trim() || "Untitled Project";

  const isDedicatedPage = (window.location?.pathname || "").includes("projects.html") || !document.getElementById("workspaceView");
  if (isDedicatedPage) {
    const dummyProj = {
      name: trimmed,
      settings: { simulations: 1200, requiredDuration: 19, activeMethod: 1 },
      activities: []
    };
    const savedId = await pertProjects.saveCustom(dummyProj);
    window.location.href = `index.html?project=${encodeURIComponent(savedId || '')}`;
    return;
  }

  // Reset workspace
  projectState.id = null;
  projectState.name = trimmed;
  if (typeof loadExample === "function") loadExample();
  if (typeof resetBuilder === "function") resetBuilder();

  // Save to persistence
  await pertProjects.saveCurrent(trimmed);
  hideDashboard();
}

async function renameProject(id, currentName) {
  const newName = prompt("Enter new project name:", currentName);
  if (!newName || newName.trim() === currentName) return;

  const trimmed = newName.trim();
  const client = typeof pertAuth !== "undefined" ? pertAuth.getClient() : null;
  const user = typeof pertAuth !== "undefined" ? pertAuth.getUser() : null;

  if (client && user && !user.isGuest && !String(id).startsWith("local_")) {
    try {
      const { error } = await client
        .from("projects")
        .update({ name: trimmed, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    } catch (err) {
      alert("Failed to rename project on cloud: " + err.message);
      return;
    }
  } else {
    // Update local storage
    const list = typeof listLocalProjects === "function" ? listLocalProjects() : [];
    const proj = list.find(p => p.id === id);
    if (proj) {
      proj.name = trimmed;
      proj.updated_at = new Date().toISOString();
      localStorage.setItem("pert_local_projects", JSON.stringify(list));
    }
  }

  if (projectState.id === id) {
    projectState.name = trimmed;
    const nameInput = document.getElementById("projectNameInput");
    if (nameInput) nameInput.value = trimmed;
  }

  loadAndRenderDashboard();
}

async function duplicateProject(id) {
  const client = typeof pertAuth !== "undefined" ? pertAuth.getClient() : null;
  const user = typeof pertAuth !== "undefined" ? pertAuth.getUser() : null;

  try {
    // Load project state temporarily
    let targetProject = null;
    if (client && user && !user.isGuest && !String(id).startsWith("local_")) {
      const { data: proj } = await client.from("projects").select("*").eq("id", id).single();
      const { data: acts } = await client.from("activities").select("*").eq("project_id", id);
      const { data: conns } = await client.from("connections").select("*").eq("project_id", id);
      const { data: positionsList } = await client.from("activity_positions").select("*").eq("project_id", id);

      if (proj) {
        const m1Pos = {};
        const m2Pos = {};
        (positionsList || []).forEach(p => {
          if (p.method_type === "method2") m2Pos[p.activity_id] = { x: Number(p.x), y: Number(p.y) };
          else m1Pos[p.activity_id] = { x: Number(p.x), y: Number(p.y) };
        });

        targetProject = {
          name: `${proj.name} (Copy)`,
          description: proj.description || "",
          settings: proj.settings || {},
          activeMethod: proj.settings?.activeMethod || 1,
          activities: (acts || []).map(a => ({
            id: a.activity_name,
            description: a.description || "",
            a: Number(a.a),
            m: Number(a.m),
            b: Number(a.b),
            predecessors: a.predecessors || []
          })),
          layout: { positions: m1Pos },
          method2: {
            activities: (acts || []).map(a => ({ id: a.activity_name, a: Number(a.a), m: Number(a.m), b: Number(a.b) })),
            edges: (conns || []).map(c => ({ from: c.source_activity, to: c.target_activity })),
            positions: m2Pos
          }
        };
      }
    } else {
      const local = typeof getLocalProjectById === "function" ? getLocalProjectById(id) : null;
      if (local) {
        targetProject = JSON.parse(JSON.stringify(local));
        delete targetProject.id;
        targetProject.name = `${local.name} (Copy)`;
      }
    }

    if (targetProject) {
      loadProjectIntoState(targetProject);
      await pertProjects.saveCurrent(targetProject.name);
      loadAndRenderDashboard();
    }
  } catch (err) {
    console.error("Duplicate failed:", err);
    alert("Failed to duplicate project: " + err.message);
  }
}

async function deleteProject(id, projectName) {
  if (confirm(`Are you sure you want to delete "${projectName || 'this project'}"? This cannot be undone.`)) {
    await pertProjects.remove(id);
    loadAndRenderDashboard();
  }
}

// Global interface
window.pertDashboard = {
  show: showDashboard,
  hide: hideDashboard,
  refresh: loadAndRenderDashboard,
  filter: filterDashboard,
  openProject,
  createNew: createNewProject,
  renameProject,
  duplicateProject,
  deleteProject
};
