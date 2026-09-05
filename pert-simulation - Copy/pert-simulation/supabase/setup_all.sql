-- =========================================================
-- COMPLETE SUPABASE SETUP SCRIPT FOR PERT SIMULATION
-- Copy and paste this ENTIRE file into Supabase SQL Editor & Run
-- =========================================================

-- 1. Enable UUID Extension if not enabled
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Projects Table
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

-- 3. Activities Table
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

-- 4. Connections Table (Method 2 Network Edges)
CREATE TABLE IF NOT EXISTS public.connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_activity TEXT NOT NULL,
  target_activity TEXT NOT NULL,
  CONSTRAINT uq_project_connection UNIQUE (project_id, source_activity, target_activity)
);

-- 5. Activity Positions Table (Node Coordinates)
CREATE TABLE IF NOT EXISTS public.activity_positions (
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL,
  x NUMERIC NOT NULL,
  y NUMERIC NOT NULL,
  method_type TEXT NOT NULL DEFAULT 'method1',
  PRIMARY KEY (project_id, activity_id, method_type)
);

-- 6. Simulation Results Table
CREATE TABLE IF NOT EXISTS public.simulation_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  simulation_number INT NOT NULL,
  project_duration NUMERIC NOT NULL,
  critical_path JSONB NOT NULL DEFAULT '[]'::jsonb,
  activity_durations JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Grant Schema & Table Permissions to Authenticated & Anon Roles
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role;

-- 8. Enable Row Level Security (RLS)
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_results ENABLE ROW LEVEL SECURITY;

-- 9. Drop existing policies to allow clean re-runs
DROP POLICY IF EXISTS "Users can select own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can insert own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can delete own projects" ON public.projects;

DROP POLICY IF EXISTS "Users can select activities of own projects" ON public.activities;
DROP POLICY IF EXISTS "Users can insert activities to own projects" ON public.activities;
DROP POLICY IF EXISTS "Users can update activities of own projects" ON public.activities;
DROP POLICY IF EXISTS "Users can delete activities of own projects" ON public.activities;

DROP POLICY IF EXISTS "Users can select connections of own projects" ON public.connections;
DROP POLICY IF EXISTS "Users can insert connections to own projects" ON public.connections;
DROP POLICY IF EXISTS "Users can update connections of own projects" ON public.connections;
DROP POLICY IF EXISTS "Users can delete connections of own projects" ON public.connections;

DROP POLICY IF EXISTS "Users can select positions of own projects" ON public.activity_positions;
DROP POLICY IF EXISTS "Users can insert positions to own projects" ON public.activity_positions;
DROP POLICY IF EXISTS "Users can update positions of own projects" ON public.activity_positions;
DROP POLICY IF EXISTS "Users can delete positions of own projects" ON public.activity_positions;

DROP POLICY IF EXISTS "Users can select simulation results of own projects" ON public.simulation_results;
DROP POLICY IF EXISTS "Users can insert simulation results to own projects" ON public.simulation_results;
DROP POLICY IF EXISTS "Users can delete simulation results of own projects" ON public.simulation_results;

-- 10. Re-create RLS Policies
-- Projects
CREATE POLICY "Users can select own projects" ON public.projects FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own projects" ON public.projects FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own projects" ON public.projects FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own projects" ON public.projects FOR DELETE USING (auth.uid() = user_id);

-- Activities
CREATE POLICY "Users can select activities of own projects" ON public.activities FOR SELECT USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activities.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can insert activities to own projects" ON public.activities FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activities.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can update activities of own projects" ON public.activities FOR UPDATE USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activities.project_id AND projects.user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activities.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can delete activities of own projects" ON public.activities FOR DELETE USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activities.project_id AND projects.user_id = auth.uid()));

-- Connections
CREATE POLICY "Users can select connections of own projects" ON public.connections FOR SELECT USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = connections.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can insert connections to own projects" ON public.connections FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = connections.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can update connections of own projects" ON public.connections FOR UPDATE USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = connections.project_id AND projects.user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = connections.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can delete connections of own projects" ON public.connections FOR DELETE USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = connections.project_id AND projects.user_id = auth.uid()));

-- Positions
CREATE POLICY "Users can select positions of own projects" ON public.activity_positions FOR SELECT USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_positions.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can insert positions to own projects" ON public.activity_positions FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_positions.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can update positions of own projects" ON public.activity_positions FOR UPDATE USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_positions.project_id AND projects.user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_positions.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can delete positions of own projects" ON public.activity_positions FOR DELETE USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_positions.project_id AND projects.user_id = auth.uid()));

-- Simulation Results
CREATE POLICY "Users can select simulation results of own projects" ON public.simulation_results FOR SELECT USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = simulation_results.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can insert simulation results to own projects" ON public.simulation_results FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = simulation_results.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can delete simulation results of own projects" ON public.simulation_results FOR DELETE USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = simulation_results.project_id AND projects.user_id = auth.uid()));
