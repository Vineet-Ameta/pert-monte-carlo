/* =========================================================
   supabase-config.js — SUPABASE CREDENTIALS & CONFIG (Stage 3 & 4)
   =========================================================
   IMPORTANT: Only place your PUBLIC Supabase URL and public
   ANON key here. NEVER place the secret service_role key here.
   ========================================================= */

const SUPABASE_CONFIG = {
  // Supabase Project API URL
  url: "https://xlxolsksotyipwxfisur.supabase.co",

  // Supabase Public Anon Key
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhseG9sc2tzb3R5aXB3eGZpc3VyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgyODI1MzMsImV4cCI6MjEwMzg1ODUzM30.VrOKNyodKqQn9iXVc-1CXkNNCvksYnyEOU4CgtTzS-o"
};

function normalizeSupabaseUrl(rawUrl) {
  if (!rawUrl) return "";
  let url = rawUrl.trim();
  // If user pasted dashboard URL like https://supabase.com/dashboard/project/<ref>
  const match = url.match(/dashboard\/project\/([a-z0-9_-]+)/i);
  if (match && match[1]) {
    return `https://${match[1]}.supabase.co`;
  }
  return url;
}

// Normalize on load
SUPABASE_CONFIG.url = normalizeSupabaseUrl(SUPABASE_CONFIG.url);

function isSupabaseConfigured() {
  if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.anonKey) return false;
  if (SUPABASE_CONFIG.url.includes("your-project.supabase.co")) return false;
  if (SUPABASE_CONFIG.anonKey.includes("your-anon-key-here")) return false;
  return true;
}

window.SUPABASE_CONFIG = SUPABASE_CONFIG;
window.isSupabaseConfigured = isSupabaseConfigured;
