-- Production-derived attendance. Existing attendance rows remain manual and untouched.
ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS clock_in_time text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS clock_out_time text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.attendance_production_links (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attendance_id integer NOT NULL REFERENCES public.attendance_records(id),
  production_entry_id integer NOT NULL REFERENCES public.production_entries(id),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz,
  CONSTRAINT attendance_production_links_pair_uidx UNIQUE (attendance_id, production_entry_id)
);

CREATE INDEX IF NOT EXISTS attendance_production_links_production_entry_idx
  ON public.attendance_production_links (production_entry_id);

ALTER TABLE public.attendance_production_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.attendance_production_links FROM anon, authenticated;

DROP POLICY IF EXISTS deny_data_api_roles ON public.attendance_production_links;
CREATE POLICY deny_data_api_roles
  ON public.attendance_production_links
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);
