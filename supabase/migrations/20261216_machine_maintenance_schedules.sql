-- Preventive maintenance plans and recurring due dates.
BEGIN;

CREATE TABLE IF NOT EXISTS public.machine_maintenance_schedules (
  id serial PRIMARY KEY,
  machine_id integer NOT NULL REFERENCES public.machines(id),
  title text NOT NULL,
  category text NOT NULL DEFAULT 'mechanical' CHECK (category IN ('mechanical','electrical','operational','other')),
  interval_days integer NOT NULL CHECK (interval_days >= 1),
  last_completed_at timestamptz,
  next_due_at timestamptz NOT NULL,
  technician_employee_id integer REFERENCES public.employees(id),
  notes text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_by_uid text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS machine_maintenance_schedules_machine_due_idx
  ON public.machine_maintenance_schedules(machine_id, next_due_at);
CREATE INDEX IF NOT EXISTS machine_maintenance_schedules_active_due_idx
  ON public.machine_maintenance_schedules(is_active, next_due_at);
ALTER TABLE public.machine_maintenance_schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS deny_data_api_roles ON public.machine_maintenance_schedules;
CREATE POLICY deny_data_api_roles ON public.machine_maintenance_schedules
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

COMMIT;
