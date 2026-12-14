-- ERP integrity indexes and explicit deny-by-default policies.
-- Safe to re-run; matching indexes are created only when absent.
BEGIN;

ALTER TABLE public.employee_name_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lookup_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_stories ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS designs_linked_customer_id_idx
  ON public.designs (linked_customer_id);

CREATE INDEX IF NOT EXISTS employee_name_aliases_employee_id_idx
  ON public.employee_name_aliases (employee_id);

CREATE UNIQUE INDEX IF NOT EXISTS attendance_employee_date_shift_uidx
  ON public.attendance_records (employee_id, work_date, shift_id);

CREATE UNIQUE INDEX IF NOT EXISTS production_entries_single_reversal_uidx
  ON public.production_entries (reversal_of_id);

CREATE UNIQUE INDEX IF NOT EXISTS bunt_calculations_single_per_entry_uidx
  ON public.bunt_calculations (production_entry_id);

DROP POLICY IF EXISTS deny_data_api_roles ON public.employee_name_aliases;
CREATE POLICY deny_data_api_roles
  ON public.employee_name_aliases
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS deny_data_api_roles ON public.lookup_definitions;
CREATE POLICY deny_data_api_roles
  ON public.lookup_definitions
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS deny_data_api_roles ON public.order_stories;
CREATE POLICY deny_data_api_roles
  ON public.order_stories
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

COMMIT;
