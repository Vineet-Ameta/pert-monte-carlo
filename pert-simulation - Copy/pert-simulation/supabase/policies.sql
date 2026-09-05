-- =========================================================
-- PERT Simulation Row Level Security (RLS) Policies (Stage 4)
-- =========================================================
-- Users may only read, insert, update, or delete their own data.
-- =========================================================

-- Enable RLS on all tables
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_results ENABLE ROW LEVEL SECURITY;

-- 1. Projects Policies
CREATE POLICY "Users can select own projects"
  ON public.projects FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own projects"
  ON public.projects FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own projects"
  ON public.projects FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own projects"
  ON public.projects FOR DELETE
  USING (auth.uid() = user_id);

-- 2. Activities Policies (via project ownership)
CREATE POLICY "Users can select activities of own projects"
  ON public.activities FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activities.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert activities to own projects"
  ON public.activities FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activities.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update activities of own projects"
  ON public.activities FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activities.project_id
        AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activities.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete activities of own projects"
  ON public.activities FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activities.project_id
        AND projects.user_id = auth.uid()
    )
  );

-- 3. Connections Policies (via project ownership)
CREATE POLICY "Users can select connections of own projects"
  ON public.connections FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = connections.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert connections to own projects"
  ON public.connections FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = connections.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update connections of own projects"
  ON public.connections FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = connections.project_id
        AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = connections.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete connections of own projects"
  ON public.connections FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = connections.project_id
        AND projects.user_id = auth.uid()
    )
  );

-- 4. Activity Positions Policies (via project ownership)
CREATE POLICY "Users can select positions of own projects"
  ON public.activity_positions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activity_positions.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert positions to own projects"
  ON public.activity_positions FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activity_positions.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update positions of own projects"
  ON public.activity_positions FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activity_positions.project_id
        AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activity_positions.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete positions of own projects"
  ON public.activity_positions FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = activity_positions.project_id
        AND projects.user_id = auth.uid()
    )
  );

-- 5. Simulation Results Policies (via project ownership)
CREATE POLICY "Users can select simulation results of own projects"
  ON public.simulation_results FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = simulation_results.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert simulation results to own projects"
  ON public.simulation_results FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = simulation_results.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete simulation results of own projects"
  ON public.simulation_results FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = simulation_results.project_id
        AND projects.user_id = auth.uid()
    )
  );
