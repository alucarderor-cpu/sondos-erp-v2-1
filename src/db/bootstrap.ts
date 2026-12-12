import { pool } from './index.ts';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS profiles (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_roles (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_system BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS permissions (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  module_ar TEXT NOT NULL,
  name_ar TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id SERIAL PRIMARY KEY,
  role_id INTEGER NOT NULL REFERENCES app_roles(id),
  permission_id INTEGER NOT NULL REFERENCES permissions(id)
);

CREATE TABLE IF NOT EXISTS user_roles (
  id SERIAL PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id),
  role_id INTEGER NOT NULL REFERENCES app_roles(id),
  assigned_by_uid TEXT DEFAULT 'system',
  assigned_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_roles (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shifts (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  duration_hours DOUBLE PRECISION NOT NULL,
  target_bunt DOUBLE PRECISION NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS machines (
  id SERIAL PRIMARY KEY,
  machine_number TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  model TEXT DEFAULT 'نول سجاد صناعي',
  status TEXT NOT NULL DEFAULT 'active',
  max_width_cm DOUBLE PRECISION DEFAULT 400,
  speed NUMERIC,
  speed_unit TEXT NOT NULL DEFAULT '',
  reed_spec TEXT NOT NULL DEFAULT '',
  gear_spec TEXT NOT NULL DEFAULT '',
  color_names JSONB NOT NULL DEFAULT '["","","","","","","",""]'::jsonb,
  notes TEXT DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS downtime_reasons (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'mechanical',
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL UNIQUE,
  role_id INTEGER REFERENCES employee_roles(id),
  role_type TEXT NOT NULL DEFAULT 'weaver',
  phone TEXT DEFAULT '',
  default_shift_id INTEGER REFERENCES shifts(id),
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  work_date TEXT NOT NULL,
  shift_id INTEGER NOT NULL REFERENCES shifts(id),
  machine_id INTEGER REFERENCES machines(id),
  transferred_from_machine_id INTEGER REFERENCES machines(id),
  status TEXT NOT NULL DEFAULT 'present',
  regular_hours DOUBLE PRECISION NOT NULL DEFAULT 8,
  overtime_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
  downtime_minutes INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_by_uid TEXT DEFAULT 'system',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  order_date TEXT NOT NULL,
  due_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'confirmed',
  notes TEXT DEFAULT '',
  created_by_uid TEXT DEFAULT 'system',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  item_code TEXT NOT NULL,
  product_name TEXT NOT NULL,
  carpet_type TEXT NOT NULL DEFAULT 'سجاد',
  width_cm DOUBLE PRECISION NOT NULL,
  length_cm DOUBLE PRECISION NOT NULL,
  density_picks DOUBLE PRECISION NOT NULL,
  custom_formula_factor DOUBLE PRECISION NOT NULL DEFAULT 1,
  custom_formula_label TEXT DEFAULT 'العرض × الطول × الكثافة × المعامل ÷ 10000',
  ordered_qty DOUBLE PRECISION NOT NULL,
  unit TEXT NOT NULL DEFAULT 'قطعة',
  bunt_per_unit DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS production_entries (
  id SERIAL PRIMARY KEY,
  entry_number TEXT NOT NULL UNIQUE,
  production_date TEXT NOT NULL,
  machine_id INTEGER NOT NULL REFERENCES machines(id),
  shift_id INTEGER NOT NULL REFERENCES shifts(id),
  order_id INTEGER REFERENCES orders(id),
  order_item_id INTEGER REFERENCES order_items(id),
  quantity_produced DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'قطعة',
  story_file_name TEXT NOT NULL DEFAULT '',
  operating_gear NUMERIC,
  drawing_gear NUMERIC,
  pick_ratio NUMERIC,
  square_meters_per_bunt NUMERIC,
  reed_spec TEXT NOT NULL DEFAULT '',
  operating_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
  downtime_minutes INTEGER NOT NULL DEFAULT 0,
  downtime_reason_id INTEGER REFERENCES downtime_reasons(id),
  status TEXT NOT NULL DEFAULT 'draft',
  is_duplicate_candidate BOOLEAN NOT NULL DEFAULT false,
  duplicate_group_key TEXT DEFAULT '',
  reversal_of_id INTEGER,
  correction_reason TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_by_uid TEXT DEFAULT 'system',
  approved_by_uid TEXT,
  approved_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS production_participants (
  id SERIAL PRIMARY KEY,
  production_entry_id INTEGER NOT NULL REFERENCES production_entries(id),
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  participant_role TEXT NOT NULL DEFAULT 'weaver',
  hours_worked DOUBLE PRECISION NOT NULL DEFAULT 8,
  overtime_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
  share_ratio DOUBLE PRECISION NOT NULL DEFAULT 1,
  attributed_quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
  attributed_bunt DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS designs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  design_code TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  colors TEXT NOT NULL DEFAULT '',
  drawing_gear TEXT NOT NULL DEFAULT '',
  linked_customer_id INTEGER REFERENCES public.customers(id),
  size_options TEXT NOT NULL DEFAULT '',
  storage_path TEXT NOT NULL DEFAULT '',
  preview_path TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT NOT NULL DEFAULT '',
  created_by_uid TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_designs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  order_item_id INTEGER REFERENCES order_items(id),
  design_id BIGINT NOT NULL REFERENCES designs(id),
  notes TEXT NOT NULL DEFAULT '',
  linked_by_uid TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bunt_calculations (
  id SERIAL PRIMARY KEY,
  calculation_number TEXT NOT NULL UNIQUE,
  production_entry_id INTEGER NOT NULL REFERENCES production_entries(id),
  order_item_id INTEGER NOT NULL REFERENCES order_items(id),
  width_cm DOUBLE PRECISION NOT NULL,
  length_cm DOUBLE PRECISION NOT NULL,
  density_picks DOUBLE PRECISION NOT NULL,
  formula_factor DOUBLE PRECISION NOT NULL DEFAULT 1,
  quantity_produced DOUBLE PRECISION NOT NULL,
  calculated_bunt DOUBLE PRECISION NOT NULL,
  calculated_square_meters DOUBLE PRECISION NOT NULL DEFAULT 0,
  square_meters_per_bunt NUMERIC,
  story_file_name TEXT NOT NULL DEFAULT '',
  operating_gear NUMERIC,
  drawing_gear NUMERIC,
  pick_ratio NUMERIC,
  reed_spec TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  review_notes TEXT DEFAULT '',
  reversal_of_id INTEGER,
  created_by_uid TEXT DEFAULT 'system',
  reviewed_by_uid TEXT,
  reviewed_at TIMESTAMP,
  approved_by_uid TEXT,
  approved_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cutting_entries (
  id SERIAL PRIMARY KEY,
  cutting_number TEXT NOT NULL UNIQUE,
  cutting_date TEXT NOT NULL,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  order_item_id INTEGER NOT NULL REFERENCES order_items(id),
  operator_employee_id INTEGER REFERENCES employees(id),
  cut_quantity DOUBLE PRECISION NOT NULL,
  waste_quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'قطعة',
  status TEXT NOT NULL DEFAULT 'recorded',
  reversal_of_id INTEGER,
  notes TEXT DEFAULT '',
  created_by_uid TEXT DEFAULT 'system',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouses (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  location TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS raw_materials (
  id SERIAL PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'خيوط',
  unit TEXT NOT NULL DEFAULT 'كجم',
  min_stock_level DOUBLE PRECISION NOT NULL DEFAULT 50,
  current_stock DOUBLE PRECISION NOT NULL DEFAULT 0,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id SERIAL PRIMARY KEY,
  tx_number TEXT NOT NULL UNIQUE,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  material_id INTEGER NOT NULL REFERENCES raw_materials(id),
  tx_type TEXT NOT NULL,
  quantity DOUBLE PRECISION NOT NULL,
  reference_type TEXT DEFAULT 'manual',
  reference_id TEXT DEFAULT '',
  reversal_of_id INTEGER,
  reason TEXT DEFAULT '',
  performed_by_uid TEXT DEFAULT 'system',
  tx_date TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  contact_person TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id SERIAL PRIMARY KEY,
  po_number TEXT NOT NULL UNIQUE,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  order_date TEXT NOT NULL,
  expected_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ordered',
  total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_by_uid TEXT DEFAULT 'system',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id SERIAL PRIMARY KEY,
  purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id),
  material_id INTEGER NOT NULL REFERENCES raw_materials(id),
  quantity_ordered DOUBLE PRECISION NOT NULL,
  quantity_received DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  line_total DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS import_batches (
  id SERIAL PRIMARY KEY,
  batch_number TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  sheet_name TEXT NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_groups_count INTEGER NOT NULL DEFAULT 0,
  total_imported_quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'imported',
  imported_by_uid TEXT DEFAULT 'system',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS import_rows (
  id SERIAL PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES import_batches(id),
  row_index INTEGER NOT NULL,
  raw_date TEXT NOT NULL,
  machine_number TEXT NOT NULL,
  shift_name TEXT NOT NULL,
  weaver_names TEXT DEFAULT '',
  assistant_names TEXT DEFAULT '',
  quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
  duplicate_group_key TEXT NOT NULL,
  is_duplicate BOOLEAN NOT NULL DEFAULT false,
  review_status TEXT NOT NULL DEFAULT 'accepted',
  raw_payload TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  summary_ar TEXT NOT NULL,
  before_data TEXT DEFAULT '',
  after_data TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
`;

const COMPATIBILITY_SQL = `
UPDATE public.production_entries SET unit = 'بنط' WHERE unit IS NULL OR unit = '' OR unit = 'قطعة';
ALTER TABLE public.production_entries ADD COLUMN IF NOT EXISTS story_file_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.production_entries ADD COLUMN IF NOT EXISTS operating_gear NUMERIC;
ALTER TABLE public.production_entries ADD COLUMN IF NOT EXISTS drawing_gear NUMERIC;
ALTER TABLE public.production_entries ADD COLUMN IF NOT EXISTS pick_ratio NUMERIC;
ALTER TABLE public.production_entries ADD COLUMN IF NOT EXISTS square_meters_per_bunt NUMERIC;
ALTER TABLE public.production_entries ADD COLUMN IF NOT EXISTS reed_spec TEXT NOT NULL DEFAULT '';
ALTER TABLE public.production_participants ADD COLUMN IF NOT EXISTS attributed_square_meters DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE public.bunt_calculations ADD COLUMN IF NOT EXISTS calculated_square_meters DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE public.bunt_calculations ADD COLUMN IF NOT EXISTS square_meters_per_bunt NUMERIC;
ALTER TABLE public.bunt_calculations ADD COLUMN IF NOT EXISTS story_file_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.bunt_calculations ADD COLUMN IF NOT EXISTS operating_gear NUMERIC;
ALTER TABLE public.bunt_calculations ADD COLUMN IF NOT EXISTS drawing_gear NUMERIC;
ALTER TABLE public.bunt_calculations ADD COLUMN IF NOT EXISTS pick_ratio NUMERIC;
ALTER TABLE public.bunt_calculations ADD COLUMN IF NOT EXISTS reed_spec TEXT NOT NULL DEFAULT '';
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS speed NUMERIC;
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS speed_unit TEXT NOT NULL DEFAULT '';
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS reed_spec TEXT NOT NULL DEFAULT '';
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS pick_ratio NUMERIC;
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS target_bunt_per_hour NUMERIC;
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS gear_spec TEXT NOT NULL DEFAULT '';
UPDATE public.machines SET pick_ratio = CASE machine_number WHEN '101' THEN 3.5 WHEN '102' THEN 3.5 WHEN '103' THEN 4 WHEN '104' THEN 3.5 WHEN '105' THEN 4 ELSE pick_ratio END WHERE machine_number IN ('101','102','103','104','105') AND pick_ratio IS NULL;
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS color_names JSONB NOT NULL DEFAULT '["","","","","","","",""]'::jsonb;
CREATE TABLE IF NOT EXISTS public.designs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  design_code TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  colors TEXT NOT NULL DEFAULT '',
  drawing_gear TEXT NOT NULL DEFAULT '',
  linked_customer_id INTEGER REFERENCES public.customers(id),
  size_options TEXT NOT NULL DEFAULT '',
  storage_path TEXT NOT NULL DEFAULT '',
  preview_path TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT NOT NULL DEFAULT '',
  created_by_uid TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE public.designs ADD COLUMN IF NOT EXISTS drawing_gear TEXT NOT NULL DEFAULT '';
ALTER TABLE public.designs ADD COLUMN IF NOT EXISTS linked_customer_id INTEGER REFERENCES public.customers(id);
ALTER TABLE public.designs ADD COLUMN IF NOT EXISTS size_options TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS public.order_stories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  story_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  sheet_name TEXT NOT NULL DEFAULT '',
  story_name TEXT NOT NULL DEFAULT '',
  machine_id INTEGER NOT NULL REFERENCES public.machines(id),
  order_id INTEGER REFERENCES public.orders(id),
  order_item_id INTEGER REFERENCES public.order_items(id),
  design_id BIGINT REFERENCES public.designs(id),
  drawing_code TEXT NOT NULL DEFAULT '',
  design_code TEXT NOT NULL DEFAULT '',
  color_code TEXT NOT NULL DEFAULT '',
  color_name TEXT NOT NULL DEFAULT '',
  operating_gear NUMERIC,
  drawing_gear NUMERIC,
  pick_ratio NUMERIC,
  source_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  adjusted_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  cm_value DOUBLE PRECISION NOT NULL DEFAULT 0,
  picks_value DOUBLE PRECISION NOT NULL DEFAULT 0,
  cutbar_1 DOUBLE PRECISION NOT NULL DEFAULT 0,
  cutbar_2 DOUBLE PRECISION NOT NULL DEFAULT 0,
  source_row INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'unlinked',
  raw_payload JSONB,
  created_by_uid TEXT DEFAULT 'system',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS public.lookup_definitions (
  id SERIAL PRIMARY KEY,
  category TEXT NOT NULL,
  code TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE(category, code)
);
INSERT INTO public.lookup_definitions (category, code, name_ar) VALUES
('color_code', 'ggr', 'رصاصي * رصاصي'),
('color', 'بيج * بيج', 'بيج * بيج'),
('color', 'بيج * رصاصي', 'بيج * رصاصي'),
('color', 'بيج * تركواز', 'بيج * تركواز'),
('color', 'بيج * كحلي', 'بيج * كحلي'),
('color', 'بيج * احمر', 'بيج * احمر'),
('color', 'بيج * بني', 'بيج * بني'),
('color', 'رصاصي * رصاصي', 'رصاصي * رصاصي'),
('color', 'رصاصي * كحلي', 'رصاصي * كحلي'),
('color', 'رصاصي * تركواز', 'رصاصي * تركواز'),
('color', 'ذهبي * بني', 'ذهبي * بني'),
('color', 'ذهبي * رصاصي', 'ذهبي * رصاصي'),
('color', 'رصاصي * مكس', 'رصاصي * مكس'),
('color', 'بيج * ميكس', 'بيج * ميكس'),
('roll_size', '60', 'رول 60'),
('roll_size', '80', 'رول 80'),
('roll_size', '100', 'رول 100'),
('roll_size', '120', 'رول 120'),
('roll_size', '150', 'رول 150'),
('roll_size', '40', 'رول 40'),
('roll_size', '50', 'رول 50'),
('roll_size', '70', 'رول 70'),
('roll_size', '90', 'رول 90'),
('roll_size', '110', 'رول 110'),
('roll_size', '130', 'رول 130'),
('roll_size', '140', 'رول 140'),
('roll_size', '160', 'رول 160'),
('roll_size', '180', 'رول 180'),
('roll_size', '200', 'رول 200'),
('roll_size', '240', 'رول 240'),
('roll_size', '300', 'رول 300'),
('roll_size', '320', 'رول 320'),
('roll_size', '350', 'رول 350'),
('roll_size', '400', 'رول 400'),
('carpet_size', '140x200', '140 × 200 سم'),
('carpet_size', '160x220', '160 × 220 سم'),
('carpet_size', '200x280', '200 × 280 سم'),
('carpet_size', '240x325', '240 × 325 سم'),
('carpet_size', '260x360', '260 × 360 سم'),
('carpet_size', '133x190', '133 × 190 سم'),
('carpet_size', '80x160', '80 × 160 سم'),
('carpet_size', '80x240', '80 × 240 سم'),
('carpet_size', '100x190', '100 × 190 سم'),
('carpet_size', '100x290', '100 × 290 سم'),
('carpet_size', '40x60', '40 × 60 سم'),
('carpet_size', '50x80', '50 × 80 سم'),
('carpet_size', '60x90', '60 × 90 سم'),
('carpet_size', '60x120', '60 × 120 سم'),
('carpet_size', '70x140', '70 × 140 سم'),
('carpet_size', '80x120', '80 × 120 سم'),
('carpet_size', '80x150', '80 × 150 سم'),
('carpet_size', '80x200', '80 × 200 سم'),
('carpet_size', '90x150', '90 × 150 سم'),
('carpet_size', '100x150', '100 × 150 سم'),
('carpet_size', '100x200', '100 × 200 سم'),
('carpet_size', '120x170', '120 × 170 سم'),
('carpet_size', '120x180', '120 × 180 سم'),
('carpet_size', '120x200', '120 × 200 سم'),
('carpet_size', '140x220', '140 × 220 سم'),
('carpet_size', '150x200', '150 × 200 سم'),
('carpet_size', '160x230', '160 × 230 سم'),
('carpet_size', '170x240', '170 × 240 سم'),
('carpet_size', '180x250', '180 × 250 سم'),
('carpet_size', '200x300', '200 × 300 سم'),
('carpet_size', '200x400', '200 × 400 سم'),
('carpet_size', '240x340', '240 × 340 سم'),
('carpet_size', '250x350', '250 × 350 سم'),
('carpet_size', '300x400', '300 × 400 سم'),
('carpet_size', '300x500', '300 × 500 سم'),
('carpet_size', '400x600', '400 × 600 سم')
ON CONFLICT (category, code) DO NOTHING;
ALTER TABLE public.order_stories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_stories FROM anon, authenticated;
ALTER TABLE public.lookup_definitions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lookup_definitions FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_order_stories_machine_id ON public.order_stories(machine_id);
CREATE INDEX IF NOT EXISTS idx_order_stories_order_id ON public.order_stories(order_id);
CREATE INDEX IF NOT EXISTS idx_order_stories_order_item_id ON public.order_stories(order_item_id);
CREATE INDEX IF NOT EXISTS idx_order_stories_design_id ON public.order_stories(design_id);
CREATE TABLE IF NOT EXISTS public.order_designs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES public.orders(id),
  order_item_id INTEGER REFERENCES public.order_items(id),
  design_id BIGINT NOT NULL REFERENCES public.designs(id),
  notes TEXT NOT NULL DEFAULT '',
  linked_by_uid TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
`;

export async function ensureSchemaReady(): Promise<void> {
  await pool.query(SCHEMA_SQL);
  await pool.query(COMPATIBILITY_SQL);
}
