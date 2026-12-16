-- Machine breakdown and preventive maintenance register.
BEGIN;

CREATE TABLE IF NOT EXISTS public.machine_maintenance_records (
  id serial PRIMARY KEY,
  machine_id integer NOT NULL REFERENCES public.machines(id),
  record_type text NOT NULL DEFAULT 'breakdown' CHECK (record_type IN ('breakdown','preventive','inspection')),
  category text NOT NULL DEFAULT 'mechanical' CHECK (category IN ('mechanical','electrical','operational','other')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','cancelled')),
  reported_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  technician_employee_id integer REFERENCES public.employees(id),
  description text NOT NULL,
  action_taken text NOT NULL DEFAULT '',
  spare_parts text NOT NULL DEFAULT '',
  downtime_minutes integer NOT NULL DEFAULT 0 CHECK (downtime_minutes >= 0),
  created_by_uid text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT machine_maintenance_completed_after_report CHECK (completed_at IS NULL OR completed_at >= reported_at)
);

CREATE INDEX IF NOT EXISTS machine_maintenance_records_machine_reported_idx
  ON public.machine_maintenance_records(machine_id, reported_at DESC);
CREATE INDEX IF NOT EXISTS machine_maintenance_records_status_idx
  ON public.machine_maintenance_records(status);

ALTER TABLE public.machine_maintenance_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS deny_data_api_roles ON public.machine_maintenance_records;
CREATE POLICY deny_data_api_roles ON public.machine_maintenance_records
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);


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
