/* =========================================================
   auth.js — SUPABASE AUTHENTICATION MODULE (Stage 3)
   =========================================================
   Handles user sign-up, sign-in, sign-out, password reset,
   persistent session management, and auth UI state.
   ========================================================= */

let supabaseClient = null;
let currentUser = null;
let isGuest = false;

// Initialize Supabase client if credentials are configured
function initSupabaseClient() {
  if (supabaseClient) return supabaseClient;

  if (typeof supabase !== "undefined" && typeof isSupabaseConfigured === "function" && isSupabaseConfigured()) {
    try {
      supabaseClient = supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      window.supabaseClient = supabaseClient;
    } catch (err) {
      console.error("Error creating Supabase client:", err);
    }
  }
  return supabaseClient;
}

// ---------------------------------------------------------
// Auth API methods
// ---------------------------------------------------------

async function signUp(email, password) {
  const client = initSupabaseClient();
  if (!client) {
    throw new Error("Supabase is not configured. Please add your credentials to js/supabase-config.js or continue in Guest Mode.");
  }

  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password: password,
    options: {
      emailRedirectTo: window.location.origin
    }
  });

  if (error) throw error;
  if (data?.user && data?.session) {
    currentUser = data.user;
    isGuest = false;
    localStorage.removeItem("pert_guest_mode");
    if (typeof projectState !== "undefined") {
      projectState.userId = currentUser.id;
    }
    updateAuthUI();
  }
  return data;
}

async function signIn(email, password) {
  const client = initSupabaseClient();
  if (!client) {
    throw new Error("Supabase is not configured. Please add your credentials to js/supabase-config.js or continue in Guest Mode.");
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password: password
  });

  if (error) throw error;
  if (data?.user) {
    currentUser = data.user;
    isGuest = false;
    localStorage.removeItem("pert_guest_mode");
    if (typeof projectState !== "undefined") {
      projectState.userId = currentUser.id;
    }
    updateAuthUI();
  }
  return data;
}

async function signOut() {
  const client = initSupabaseClient();
  if (client) {
    try {
      const { error } = await client.auth.signOut();
      if (error) console.warn("Supabase signOut error:", error);
    } catch (_) {}
  }

  currentUser = null;
  isGuest = false;
  localStorage.removeItem("pert_guest_mode");
  if (typeof projectState !== "undefined") {
    projectState.userId = null;
  }
  updateAuthUI();
}

async function resetPassword(email) {
  const client = initSupabaseClient();
  if (!client) {
    throw new Error("Supabase is not configured. Please add your credentials to js/supabase-config.js or continue in Guest Mode.");
  }

  const { data, error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin
  });

  if (error) throw error;
  return data;
}

function continueAsGuest() {
  isGuest = true;
  currentUser = {
    id: "guest-user",
    email: "guest@local.demo",
    isGuest: true
  };
  localStorage.setItem("pert_guest_mode", "true");
  if (typeof projectState !== "undefined") {
    projectState.userId = currentUser.id;
  }
  updateAuthUI();
  closeAuthModal();
  if (typeof pertDashboard !== "undefined" && typeof pertDashboard.refresh === "function") {
    pertDashboard.refresh();
  }
}

// ---------------------------------------------------------
// UI & Modal Handling
// ---------------------------------------------------------

function openAuthModal(tab = "login") {
  const modal = document.getElementById("authModal");
  if (!modal) return;
  modal.style.display = "flex";
  switchAuthTab(tab);
  clearAuthMessages();
}

function closeAuthModal() {
  const modal = document.getElementById("authModal");
  if (!modal) return;
  modal.style.display = "none";
  clearAuthMessages();
}

function switchAuthTab(tab) {
  const loginForm = document.getElementById("authLoginForm");
  const signupForm = document.getElementById("authSignupForm");
  const resetForm = document.getElementById("authResetForm");
  const newPassForm = document.getElementById("authNewPasswordForm");

  const tabLogin = document.getElementById("authTabLogin");
  const tabSignup = document.getElementById("authTabSignup");
  const tabReset = document.getElementById("authTabReset");

  if (loginForm) loginForm.style.display = tab === "login" ? "block" : "none";
  if (signupForm) signupForm.style.display = tab === "signup" ? "block" : "none";
  if (resetForm) resetForm.style.display = tab === "reset" ? "block" : "none";
  if (newPassForm) newPassForm.style.display = tab === "newpassword" ? "block" : "none";

  if (tabLogin) tabLogin.className = tab === "login" ? "auth-tab active" : "auth-tab";
  if (tabSignup) tabSignup.className = tab === "signup" ? "auth-tab active" : "auth-tab";
  if (tabReset) tabReset.className = tab === "reset" ? "auth-tab active" : "auth-tab";

  clearAuthMessages();
}

function showAuthMessage(msg, type = "error") {
  const errBox = document.getElementById("authMessage");
  if (!errBox) return;
  errBox.textContent = msg;
  errBox.className = type === "success" ? "auth-msg-success" : "auth-msg-error";
  errBox.style.display = "block";
}

function clearAuthMessages() {
  const errBox = document.getElementById("authMessage");
  if (!errBox) return;
  errBox.textContent = "";
  errBox.style.display = "none";
}

function updateAuthUI() {
  const authWidget = document.getElementById("authHeaderWidget");
  if (!authWidget) return;

  if (currentUser) {
    const isGuestBadge = currentUser.isGuest ? ' <span class="guest-pill">Guest Mode</span>' : '';
    authWidget.innerHTML = `
      <div class="user-badge" title="${currentUser.email}">
        <span class="user-avatar">${(currentUser.email || "U")[0].toUpperCase()}</span>
        <span class="user-email">${currentUser.email}${isGuestBadge}</span>
      </div>
      <button class="secondary auth-btn-sm" onclick="pertAuth.signOut()">Sign Out</button>
    `;
  } else {
    authWidget.innerHTML = `
      <button class="primary auth-btn-sm" onclick="pertAuth.openModal('login')">Sign In</button>
      <button class="secondary auth-btn-sm" onclick="pertAuth.openModal('signup')">Sign Up</button>
    `;
  }

  // Check config warning banner
  const configNotice = document.getElementById("supabaseConfigNotice");
  if (configNotice) {
    if (typeof isSupabaseConfigured === "function" && !isSupabaseConfigured()) {
      configNotice.style.display = "flex";
    } else {
      configNotice.style.display = "none";
    }
  }
}

// ---------------------------------------------------------
// Form Event Handlers
// ---------------------------------------------------------

async function handleLoginSubmit(e) {
  if (e) e.preventDefault();
  const email = document.getElementById("loginEmail")?.value || "";
  const password = document.getElementById("loginPassword")?.value || "";

  if (!email || !password) {
    showAuthMessage("Please provide both email and password.");
    return;
  }

  try {
    const btn = document.getElementById("loginSubmitBtn");
    if (btn) btn.disabled = true;
    clearAuthMessages();

    await signIn(email, password);
    closeAuthModal();
  } catch (err) {
    showAuthMessage(err.message || "Failed to sign in. Please check credentials.");
  } finally {
    const btn = document.getElementById("loginSubmitBtn");
    if (btn) btn.disabled = false;
  }
}

async function handleSignupSubmit(e) {
  if (e) e.preventDefault();
  const email = document.getElementById("signupEmail")?.value || "";
  const password = document.getElementById("signupPassword")?.value || "";
  const confirm = document.getElementById("signupConfirmPassword")?.value || "";

  if (!email || !password) {
    showAuthMessage("Please provide email and password.");
    return;
  }

  if (password.length < 6) {
    showAuthMessage("Password must be at least 6 characters long.");
    return;
  }

  if (password !== confirm) {
    showAuthMessage("Passwords do not match.");
    return;
  }

  try {
    const btn = document.getElementById("signupSubmitBtn");
    if (btn) btn.disabled = true;
    clearAuthMessages();

    const data = await signUp(email, password);
    if (data?.user && !data?.session) {
      showAuthMessage("Sign up successful! Please check your email to confirm your account.", "success");
    } else {
      showAuthMessage("Account created successfully!", "success");
      setTimeout(() => closeAuthModal(), 1200);
    }
  } catch (err) {
    showAuthMessage(err.message || "Failed to sign up.");
  } finally {
    const btn = document.getElementById("signupSubmitBtn");
    if (btn) btn.disabled = false;
  }
}

async function handleResetSubmit(e) {
  if (e) e.preventDefault();
  const email = document.getElementById("resetEmail")?.value || "";

  if (!email) {
    showAuthMessage("Please enter your registered email.");
    return;
  }

  try {
    const btn = document.getElementById("resetSubmitBtn");
    if (btn) btn.disabled = true;
    clearAuthMessages();

    await resetPassword(email);
    showAuthMessage("Password reset email sent! Please check your inbox.", "success");
  } catch (err) {
    showAuthMessage(err.message || "Failed to send password reset email.");
  } finally {
    const btn = document.getElementById("resetSubmitBtn");
    if (btn) btn.disabled = false;
  }
}

async function handleNewPasswordSubmit(e) {
  if (e) e.preventDefault();
  const newPass = document.getElementById("newPasswordInput")?.value || "";
  const confirm = document.getElementById("newPasswordConfirmInput")?.value || "";

  if (!newPass || newPass.length < 6) {
    showAuthMessage("New password must be at least 6 characters long.");
    return;
  }
  if (newPass !== confirm) {
    showAuthMessage("Passwords do not match.");
    return;
  }

  const client = initSupabaseClient();
  if (!client) {
    showAuthMessage("Supabase is not configured.");
    return;
  }

  try {
    const btn = document.getElementById("newPasswordSubmitBtn");
    if (btn) btn.disabled = true;
    clearAuthMessages();

    const { error } = await client.auth.updateUser({ password: newPass });
    if (error) throw error;

    showAuthMessage("Password updated successfully! You are now signed in.", "success");
    setTimeout(() => closeAuthModal(), 1200);
  } catch (err) {
    showAuthMessage(err.message || "Failed to update password.");
  } finally {
    const btn = document.getElementById("newPasswordSubmitBtn");
    if (btn) btn.disabled = false;
  }
}

// ---------------------------------------------------------
// Initialization & Listeners
// ---------------------------------------------------------

async function initAuth() {
  const client = initSupabaseClient();

  if (client) {
    try {
      const { data: { session } } = await client.auth.getSession();
      if (session?.user) {
        currentUser = session.user;
        isGuest = false;
        if (typeof projectState !== "undefined") {
          projectState.userId = currentUser.id;
        }
      } else if (localStorage.getItem("pert_guest_mode") === "true") {
        isGuest = true;
        currentUser = {
          id: "guest-user",
          email: "guest@local.demo",
          isGuest: true
        };
        if (typeof projectState !== "undefined") {
          projectState.userId = currentUser.id;
        }
      }

      client.auth.onAuthStateChange((event, session) => {
        if (session?.user) {
          currentUser = session.user;
          isGuest = false;
          if (typeof projectState !== "undefined") {
            projectState.userId = currentUser.id;
          }
        } else if (!isGuest) {
          if (localStorage.getItem("pert_guest_mode") === "true") {
            isGuest = true;
            currentUser = {
              id: "guest-user",
              email: "guest@local.demo",
              isGuest: true
            };
            if (typeof projectState !== "undefined") {
              projectState.userId = currentUser.id;
            }
          } else {
            currentUser = null;
            if (typeof projectState !== "undefined") {
              projectState.userId = null;
            }
          }
        }
        updateAuthUI();
        if (event === "PASSWORD_RECOVERY") {
          openAuthModal("newpassword");
          showAuthMessage("Enter your new password below.", "success");
        }
        if ((event === "SIGNED_IN" || event === "SIGNED_OUT") && typeof pertDashboard !== "undefined" && typeof pertDashboard.refresh === "function") {
          pertDashboard.refresh();
        }
      });
    } catch (e) {
      console.warn("Session check error (offline or unreachable):", e.message || e);
      if (localStorage.getItem("pert_guest_mode") === "true") {
        isGuest = true;
        currentUser = {
          id: "guest-user",
          email: "guest@local.demo",
          isGuest: true
        };
        if (typeof projectState !== "undefined") {
          projectState.userId = currentUser.id;
        }
      }
    }
  } else {
    // Check if guest mode was previously stored
    if (localStorage.getItem("pert_guest_mode") === "true") {
      isGuest = true;
      currentUser = {
        id: "guest-user",
        email: "guest@local.demo",
        isGuest: true
      };
      if (typeof projectState !== "undefined") {
        projectState.userId = currentUser.id;
      }
    }
  }

  updateAuthUI();
}

// Global interface
window.pertAuth = {
  getClient: initSupabaseClient,
  getUser: () => currentUser,
  isGuest: () => isGuest,
  signUp,
  signIn,
  signOut,
  resetPassword,
  continueAsGuest,
  openModal: openAuthModal,
  closeModal: closeAuthModal,
  switchTab: switchAuthTab,
  handleLoginSubmit,
  handleSignupSubmit,
  handleResetSubmit,
  handleNewPasswordSubmit
};

document.addEventListener("DOMContentLoaded", initAuth);
