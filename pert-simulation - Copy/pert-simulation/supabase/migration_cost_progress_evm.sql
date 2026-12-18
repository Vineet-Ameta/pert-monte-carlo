-- =========================================================
-- PERT SIMULATION PLATFORM — MIGRATION: COST, PROGRESS & EVM
-- Stage 2: Non-Destructive Extension
-- =========================================================

-- 1. Extend activities table with nullable cost estimate fields (a_cost, m_cost, b_cost)
ALTER TABLE public.activities 
  ADD COLUMN IF NOT EXISTS cost_a NUMERIC DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS cost_m NUMERIC DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS cost_b NUMERIC DEFAULT NULL;

-- 2. Dedicated activity_costs table (supporting alternate relational design)
CREATE TABLE IF NOT EXISTS public.activity_costs (
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL,
  cost_a NUMERIC DEFAULT 0 CHECK (cost_a >= 0),
  cost_m NUMERIC DEFAULT 0 CHECK (cost_m >= cost_a),
  cost_b NUMERIC DEFAULT 0 CHECK (cost_b >= cost_m),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, activity_id)
);
CREATE INDEX IF NOT EXISTS idx_activity_costs_project ON public.activity_costs(project_id);

-- 3. Project Baselines Table (immutable snapshot versioning)
CREATE TABLE IF NOT EXISTS public.project_baselines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  version INT NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT uq_project_baseline_version UNIQUE (project_id, version)
);
CREATE INDEX IF NOT EXISTS idx_baselines_project ON public.project_baselines(project_id);
CREATE INDEX IF NOT EXISTS idx_baselines_created ON public.project_baselines(created_at DESC);

-- 4. Status Updates Table (project progress snapshots at a given status date)
CREATE TABLE IF NOT EXISTS public.status_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  baseline_id UUID REFERENCES public.project_baselines(id) ON DELETE SET NULL,
  status_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT DEFAULT '',
  summary JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_status_updates_project ON public.status_updates(project_id);
CREATE INDEX IF NOT EXISTS idx_status_updates_date ON public.status_updates(status_date DESC);

-- 5. Activity Progress Table (progress per activity in each status update)
CREATE TABLE IF NOT EXISTS public.activity_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status_update_id UUID NOT NULL REFERENCES public.status_updates(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL,
  percent_complete NUMERIC NOT NULL DEFAULT 0 CHECK (percent_complete >= 0 AND percent_complete <= 100),
  actual_start DATE DEFAULT NULL,
  actual_finish DATE DEFAULT NULL,
  actual_cost NUMERIC DEFAULT 0 CHECK (actual_cost >= 0),
  remaining_duration_override NUMERIC DEFAULT NULL,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_activity_progress_update ON public.activity_progress(status_update_id);
CREATE INDEX IF NOT EXISTS idx_activity_progress_act ON public.activity_progress(activity_id);

-- =========================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Strict user isolation via projects.user_id = auth.uid()
-- =========================================================

ALTER TABLE public.activity_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_baselines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.status_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_progress ENABLE ROW LEVEL SECURITY;

-- Activity Costs RLS
CREATE POLICY "Users can select own activity costs"
  ON public.activity_costs FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_costs.project_id AND projects.user_id = auth.uid()));

CREATE POLICY "Users can insert own activity costs"
  ON public.activity_costs FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_costs.project_id AND projects.user_id = auth.uid()));

CREATE POLICY "Users can update own activity costs"
  ON public.activity_costs FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_costs.project_id AND projects.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_costs.project_id AND projects.user_id = auth.uid()));

CREATE POLICY "Users can delete own activity costs"
  ON public.activity_costs FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = activity_costs.project_id AND projects.user_id = auth.uid()));

-- Project Baselines RLS
CREATE POLICY "Users can select own baselines"
  ON public.project_baselines FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = project_baselines.project_id AND projects.user_id = auth.uid()));

CREATE POLICY "Users can insert own baselines"
  ON public.project_baselines FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = project_baselines.project_id AND projects.user_id = auth.uid()));

CREATE POLICY "Users can delete own baselines"
  ON public.project_baselines FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = project_baselines.project_id AND projects.user_id = auth.uid()));

-- Status Updates RLS
CREATE POLICY "Users can select own status updates"
  ON public.status_updates FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = status_updates.project_id AND projects.user_id = auth.uid()));

CREATE POLICY "Users can insert own status updates"
  ON public.status_updates FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = status_updates.project_id AND projects.user_id = auth.uid()));

CREATE POLICY "Users can update own status updates"
  ON public.status_updates FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = status_updates.project_id AND projects.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = status_updates.project_id AND projects.user_id = auth.uid()));

CREATE POLICY "Users can delete own status updates"
  ON public.status_updates FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = status_updates.project_id AND projects.user_id = auth.uid()));

-- Activity Progress RLS (via status_updates -> projects)
CREATE POLICY "Users can select own activity progress"
  ON public.activity_progress FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.status_updates
    JOIN public.projects ON projects.id = status_updates.project_id
    WHERE status_updates.id = activity_progress.status_update_id
      AND projects.user_id = auth.uid()
  ));

CREATE POLICY "Users can insert own activity progress"
  ON public.activity_progress FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.status_updates
    JOIN public.projects ON projects.id = status_updates.project_id
    WHERE status_updates.id = activity_progress.status_update_id
      AND projects.user_id = auth.uid()
  ));

CREATE POLICY "Users can update own activity progress"
  ON public.activity_progress FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM public.status_updates
    JOIN public.projects ON projects.id = status_updates.project_id
    WHERE status_updates.id = activity_progress.status_update_id
      AND projects.user_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.status_updates
    JOIN public.projects ON projects.id = status_updates.project_id
    WHERE status_updates.id = activity_progress.status_update_id
      AND projects.user_id = auth.uid()
  ));

CREATE POLICY "Users can delete own activity progress"
  ON public.activity_progress FOR DELETE
  USING (EXISTS (
    SELECT 1 FROM public.status_updates
    JOIN public.projects ON projects.id = status_updates.project_id
    WHERE status_updates.id = activity_progress.status_update_id
      AND projects.user_id = auth.uid()
  ));
