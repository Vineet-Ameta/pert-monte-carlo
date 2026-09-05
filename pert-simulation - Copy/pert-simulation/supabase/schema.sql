-- =========================================================
-- PERT Simulation Database Schema (Stage 4)
-- PostgreSQL / Supabase Schema
-- =========================================================

-- 1. Projects Table
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Untitled Project',
  description TEXT DEFAULT '',
  settings JSONB NOT NULL DEFAULT '{
    "simulations": 1200,
    "requiredDuration": 19,
    "probability": null,
    "startDate": null,
    "calendarType": "calendar",
    "activeMethod": 1
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for fast user project lookups
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON public.projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON public.projects(updated_at DESC);

-- 2. Activities Table
CREATE TABLE IF NOT EXISTS public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  activity_name TEXT NOT NULL,
  description TEXT DEFAULT '',
  a NUMERIC NOT NULL CHECK (a >= 0),
  m NUMERIC NOT NULL CHECK (m >= a),
  b NUMERIC NOT NULL CHECK (b >= m),
  predecessors TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_project_activity_name UNIQUE (project_id, activity_name)
);

CREATE INDEX IF NOT EXISTS idx_activities_project_id ON public.activities(project_id);

-- 3. Connections Table (for explicit network builder edges)
CREATE TABLE IF NOT EXISTS public.connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_activity TEXT NOT NULL,
  target_activity TEXT NOT NULL,
  CONSTRAINT uq_project_connection UNIQUE (project_id, source_activity, target_activity)
);

CREATE INDEX IF NOT EXISTS idx_connections_project_id ON public.connections(project_id);

-- 4. Activity Positions Table (layout coordinates for both visual networks)
CREATE TABLE IF NOT EXISTS public.activity_positions (
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL,
  x NUMERIC NOT NULL,
  y NUMERIC NOT NULL,
  method_type TEXT NOT NULL DEFAULT 'method1', -- 'method1' or 'method2'
  PRIMARY KEY (project_id, activity_id, method_type)
);

CREATE INDEX IF NOT EXISTS idx_activity_positions_project ON public.activity_positions(project_id);

-- 5. Simulation Results Table (persisting Monte Carlo runs summary/results)
CREATE TABLE IF NOT EXISTS public.simulation_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  simulation_number INT NOT NULL,
  project_duration NUMERIC NOT NULL,
  critical_path JSONB NOT NULL DEFAULT '[]'::jsonb,
  activity_durations JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_simulation_results_project ON public.simulation_results(project_id);

-- Auto-update updated_at timestamp helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE TRIGGER trg_activities_updated_at
  BEFORE UPDATE ON public.activities
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
