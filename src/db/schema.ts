import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  doublePrecision,
  integer,
  index,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. المستخدمون والصلاحيات (Users & RBAC)
export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone').default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const appRoles = pgTable('app_roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  description: text('description').default(''),
  isSystem: boolean('is_system').notNull().default(true),
});

export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  moduleAr: text('module_ar').notNull(),
  nameAr: text('name_ar').notNull(),
});

export const rolePermissions = pgTable('role_permissions', {
  id: serial('id').primaryKey(),
  roleId: integer('role_id')
    .references(() => appRoles.id)
    .notNull(),
  permissionId: integer('permission_id')
    .references(() => permissions.id)
    .notNull(),
});

export const userPermissionOverrides = pgTable('user_permission_overrides', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  profileId: integer('profile_id').references(() => profiles.id).notNull(),
  permissionId: integer('permission_id').references(() => permissions.id).notNull(),
  effect: text('effect').notNull(), // allow | deny
  reason: text('reason').notNull().default(''),
  assignedByUid: text('assigned_by_uid'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const userRoles = pgTable('user_roles', {
  id: serial('id').primaryKey(),
  profileId: integer('profile_id')
    .references(() => profiles.id)
    .notNull(),
  roleId: integer('role_id')
    .references(() => appRoles.id)
    .notNull(),
  assignedByUid: text('assigned_by_uid').default('system'),
  assignedAt: timestamp('assigned_at').defaultNow().notNull(),
});

// 2. الموظفون والتشغيل (Employees, Machines, Shifts, Downtime & Attendance)
export const employeeRoles = pgTable('employee_roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
});

export const shifts = pgTable('shifts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  durationHours: doublePrecision('duration_hours').notNull(),
  targetBunt: doublePrecision('target_bunt').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

export const machines = pgTable('machines', {
  id: serial('id').primaryKey(),
  machineNumber: text('machine_number').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  model: text('model').default('نول سجاد صناعي'),
  status: text('status').notNull().default('active'), // active | inactive | maintenance
  maxWidthCm: doublePrecision('max_width_cm').default(400),
  speed: numeric('speed', { mode: 'number' }),
  speedUnit: text('speed_unit').notNull().default(''),
  reedSpec: text('reed_spec').notNull().default(''),
  pickRatio: numeric('pick_ratio', { mode: 'number' }),
  targetBuntPerHour: numeric('target_bunt_per_hour', { mode: 'number' }),
  gearSpec: text('gear_spec').notNull().default(''),
  colorNames: jsonb('color_names').$type<string[]>().notNull().default(['', '', '', '', '', '', '', '']),
  notes: text('notes').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const downtimeReasons = pgTable('downtime_reasons', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  category: text('category').notNull().default('mechanical'),
  isActive: boolean('is_active').notNull().default(true),
});

export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  fullName: text('full_name').notNull().unique(), // الأسماء مطابقة حرفيًا لملف Excel بدون دمج
  roleId: integer('role_id').references(() => employeeRoles.id),
  roleType: text('role_type').notNull().default('weaver'), // weaver | assistant | supervisor | cutter | technician
  phone: text('phone').default(''),
  defaultShiftId: integer('default_shift_id').references(() => shifts.id),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const machineMaintenanceRecords = pgTable('machine_maintenance_records', {
  id: serial('id').primaryKey(),
  machineId: integer('machine_id').references(() => machines.id).notNull(),
  recordType: text('record_type').notNull().default('breakdown'), // breakdown | preventive | inspection
  category: text('category').notNull().default('mechanical'), // mechanical | electrical | operational | other
  status: text('status').notNull().default('open'), // open | in_progress | resolved | cancelled
  reportedAt: timestamp('reported_at').notNull().defaultNow(),
  startedAt: timestamp('started_at'),
  completedAt: timestamp('completed_at'),
  technicianEmployeeId: integer('technician_employee_id').references(() => employees.id),
  description: text('description').notNull(),
  actionTaken: text('action_taken').notNull().default(''),
  spareParts: text('spare_parts').notNull().default(''),
  downtimeMinutes: integer('downtime_minutes').notNull().default(0),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  machineReportedIdx: index('machine_maintenance_records_machine_reported_idx').on(table.machineId, table.reportedAt),
  statusIdx: index('machine_maintenance_records_status_idx').on(table.status),
}));

export const machineMaintenanceSchedules = pgTable('machine_maintenance_schedules', {
  id: serial('id').primaryKey(),
  machineId: integer('machine_id').references(() => machines.id).notNull(),
  title: text('title').notNull(),
  category: text('category').notNull().default('mechanical'),
  intervalDays: integer('interval_days').notNull(),
  lastCompletedAt: timestamp('last_completed_at'),
  nextDueAt: timestamp('next_due_at').notNull(),
  technicianEmployeeId: integer('technician_employee_id').references(() => employees.id),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  machineDueIdx: index('machine_maintenance_schedules_machine_due_idx').on(table.machineId, table.nextDueAt),
  activeDueIdx: index('machine_maintenance_schedules_active_due_idx').on(table.isActive, table.nextDueAt),
}));

export const holidays = pgTable('holidays', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  holidayDate: date('holiday_date', { mode: 'string' }).notNull(),
  nameAr: text('name_ar').notNull(),
  substituteDate: date('substitute_date', { mode: 'string' }),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const attendanceRecords = pgTable('attendance_records', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  workDate: text('work_date').notNull(), // YYYY-MM-DD
  shiftId: integer('shift_id')
    .references(() => shifts.id)
    .notNull(),
  machineId: integer('machine_id').references(() => machines.id),
  transferredFromMachineId: integer('transferred_from_machine_id').references(() => machines.id),
  status: text('status').notNull().default('present'), // present | absent | late | leave | off (auto attendance reversed)
  sourceType: text('source_type').notNull().default('manual'), // manual | production
  clockInTime: text('clock_in_time').notNull().default(''),
  clockOutTime: text('clock_out_time').notNull().default(''),
  regularHours: doublePrecision('regular_hours').notNull().default(8),
  overtimeHours: doublePrecision('overtime_hours').notNull().default(0),
  downtimeMinutes: integer('downtime_minutes').notNull().default(0),
  notes: text('notes').default(''),
  createdByUid: text('created_by_uid').default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  employeeDateShiftUnique: uniqueIndex('attendance_employee_date_shift_uidx').on(table.employeeId, table.workDate, table.shiftId),
}));

// 3. العملاء والطلبيات (Customers & Orders)
export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  phone: text('phone').default(''),
  email: text('email').default(''),
  address: text('address').default(''),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  customerId: integer('customer_id')
    .references(() => customers.id)
    .notNull(),
  orderDate: text('order_date').notNull(),
  dueDate: text('due_date').default(''),
  status: text('status').notNull().default('confirmed'), // draft | confirmed | in_production | cutting | ready | delivered | cancelled
  notes: text('notes').default(''),
  createdByUid: text('created_by_uid').default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  itemCode: text('item_code').notNull(),
  productName: text('product_name').notNull(),
  carpetType: text('carpet_type').notNull().default('سجاد'),
  widthCm: doublePrecision('width_cm').notNull(),
  lengthCm: doublePrecision('length_cm').notNull(),
  densityPicks: doublePrecision('density_picks').notNull(),
  customFormulaFactor: doublePrecision('custom_formula_factor').notNull().default(1),
  customFormulaLabel: text('custom_formula_label').default('العرض × الطول × الكثافة × المعامل ÷ 10000'),
  orderedQty: doublePrecision('ordered_qty').notNull(),
  unit: text('unit').notNull().default('قطعة'),
  buntPerUnit: doublePrecision('bunt_per_unit').notNull().default(0),
  notes: text('notes').default(''),
  colors: text('colors').notNull().default(''),
});

// التصميمات وربط كل تصميم ببند طلبية محدد
export const designs = pgTable('designs', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  designCode: text('design_code').notNull(),
  nameAr: text('name_ar').notNull(),
  description: text('description').notNull().default(''),
  colors: text('colors').notNull().default(''),
  drawingGear: text('drawing_gear').notNull().default(''),
  linkedCustomerId: integer('linked_customer_id').references(() => customers.id),
  sizeOptions: text('size_options').notNull().default(''),
  storagePath: text('storage_path').notNull().default(''),
  previewPath: text('preview_path').notNull().default(''),
  fileName: text('file_name').notNull().default(''),
  mimeType: text('mime_type').notNull().default(''),
  status: text('status').notNull().default('active'),
  notes: text('notes').notNull().default(''),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  linkedCustomerIdIdx: index('designs_linked_customer_id_idx').on(table.linkedCustomerId),
}));

export const orderStories = pgTable('order_stories', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  storyKey: text('story_key').notNull().unique(),
  fileName: text('file_name').notNull(),
  storagePath: text('storage_path').notNull(),
  sheetName: text('sheet_name').notNull().default(''),
  storyName: text('story_name').notNull().default(''),
  machineId: integer('machine_id').references(() => machines.id).notNull(),
  orderId: integer('order_id').references(() => orders.id),
  orderItemId: integer('order_item_id').references(() => orderItems.id),
  designId: bigint('design_id', { mode: 'number' }).references(() => designs.id),
  drawingCode: text('drawing_code').notNull().default(''),
  designCode: text('design_code').notNull().default(''),
  colorCode: text('color_code').notNull().default(''),
  colorName: text('color_name').notNull().default(''),
  operatingGear: numeric('operating_gear', { mode: 'number' }),
  drawingGear: numeric('drawing_gear', { mode: 'number' }),
  pickRatio: numeric('pick_ratio', { mode: 'number' }),
  sourceCount: doublePrecision('source_count').notNull().default(0),
  adjustedCount: doublePrecision('adjusted_count').notNull().default(0),
  cmValue: doublePrecision('cm_value').notNull().default(0),
  picksValue: doublePrecision('picks_value').notNull().default(0),
  cutbar1: doublePrecision('cutbar_1').notNull().default(0),
  cutbar2: doublePrecision('cutbar_2').notNull().default(0),
  sourceRow: integer('source_row').notNull(),
  status: text('status').notNull().default('unlinked'),
  rawPayload: jsonb('raw_payload'),
  createdByUid: text('created_by_uid').default('system'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const lookupDefinitions = pgTable('lookup_definitions', {
  id: serial('id').primaryKey(),
  category: text('category').notNull(),
  code: text('code').notNull(),
  nameAr: text('name_ar').notNull(),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const orderDesigns = pgTable('order_designs', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  orderId: integer('order_id').notNull().references(() => orders.id),
  orderItemId: integer('order_item_id').references(() => orderItems.id),
  designId: bigint('design_id', { mode: 'number' }).notNull().references(() => designs.id),
  notes: text('notes').notNull().default(''),
  linkedByUid: text('linked_by_uid'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 4. الإنتاج والنسج والبنط والقص (Production, Bunt, Cutting)
export const productionEntries = pgTable('production_entries', {
  id: serial('id').primaryKey(),
  entryNumber: text('entry_number').notNull().unique(),
  productionDate: text('production_date').notNull(),
  machineId: integer('machine_id')
    .references(() => machines.id)
    .notNull(),
  shiftId: integer('shift_id')
    .references(() => shifts.id)
    .notNull(),
  orderId: integer('order_id').references(() => orders.id),
  orderItemId: integer('order_item_id').references(() => orderItems.id),
  quantityProduced: doublePrecision('quantity_produced').notNull().default(0),
  unit: text('unit').notNull().default('قطعة'),
  storyFileName: text('story_file_name').notNull().default(''),
  operatingGear: numeric('operating_gear', { mode: 'number' }),
  drawingGear: numeric('drawing_gear', { mode: 'number' }),
  pickRatio: numeric('pick_ratio', { mode: 'number' }),
  squareMetersPerBunt: numeric('square_meters_per_bunt', { mode: 'number' }),
  reedSpec: text('reed_spec').notNull().default(''),
  operatingHours: doublePrecision('operating_hours').notNull().default(0),
  downtimeMinutes: integer('downtime_minutes').notNull().default(0),
  downtimeReasonId: integer('downtime_reason_id').references(() => downtimeReasons.id),
  status: text('status').notNull().default('draft'), // draft | ready_for_approval | approved | reversed
  isDuplicateCandidate: boolean('is_duplicate_candidate').notNull().default(false),
  duplicateGroupKey: text('duplicate_group_key').default(''),
  reversalOfId: integer('reversal_of_id'),
  correctionReason: text('correction_reason').default(''),
  notes: text('notes').default(''),
  createdByUid: text('created_by_uid').default('system'),
  approvedByUid: text('approved_by_uid'),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  sourceImportRowId: bigint('source_import_row_id', { mode: 'number' }),
  sourceImportPayload: jsonb('source_import_payload'),
}, (table) => ({
  reversalOfUnique: uniqueIndex('production_entries_single_reversal_uidx').on(table.reversalOfId),
}));

export const productionParticipants = pgTable('production_participants', {
  id: serial('id').primaryKey(),
  productionEntryId: integer('production_entry_id')
    .references(() => productionEntries.id)
    .notNull(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  participantRole: text('participant_role').notNull().default('weaver'), // weaver | assistant
  hoursWorked: doublePrecision('hours_worked').notNull().default(8),
  overtimeHours: doublePrecision('overtime_hours').notNull().default(0),
  shareRatio: doublePrecision('share_ratio').notNull().default(1),
  attributedQuantity: doublePrecision('attributed_quantity').notNull().default(0),
  attributedBunt: doublePrecision('attributed_bunt').notNull().default(0),
  attributedSquareMeters: doublePrecision('attributed_square_meters').notNull().default(0),
  notes: text('notes').default(''),
});

export const attendanceProductionLinks = pgTable('attendance_production_links', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  attendanceId: integer('attendance_id').references(() => attendanceRecords.id).notNull(),
  productionEntryId: integer('production_entry_id').references(() => productionEntries.id).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  reversedAt: timestamp('reversed_at'),
}, (table) => ({
  attendanceProductionUnique: uniqueIndex('attendance_production_links_pair_uidx').on(table.attendanceId, table.productionEntryId),
  productionEntryIdx: index('attendance_production_links_production_entry_idx').on(table.productionEntryId),
}));

export const buntCalculations = pgTable('bunt_calculations', {
  id: serial('id').primaryKey(),
  calculationNumber: text('calculation_number').notNull().unique(),
  productionEntryId: integer('production_entry_id')
    .references(() => productionEntries.id)
    .notNull(),
  orderItemId: integer('order_item_id')
    .references(() => orderItems.id)
    .notNull(),
  widthCm: doublePrecision('width_cm').notNull(),
  lengthCm: doublePrecision('length_cm').notNull(),
  densityPicks: doublePrecision('density_picks').notNull(),
  formulaFactor: doublePrecision('formula_factor').notNull().default(1),
  quantityProduced: doublePrecision('quantity_produced').notNull(),
  calculatedBunt: doublePrecision('calculated_bunt').notNull(),
  calculatedSquareMeters: doublePrecision('calculated_square_meters').notNull().default(0),
  squareMetersPerBunt: numeric('square_meters_per_bunt', { mode: 'number' }),
  storyFileName: text('story_file_name').notNull().default(''),
  operatingGear: numeric('operating_gear', { mode: 'number' }),
  drawingGear: numeric('drawing_gear', { mode: 'number' }),
  pickRatio: numeric('pick_ratio', { mode: 'number' }),
  reedSpec: text('reed_spec').notNull().default(''),
  status: text('status').notNull().default('draft'), // draft | reviewed | approved | reversed
  reviewNotes: text('review_notes').default(''),
  reversalOfId: integer('reversal_of_id'),
  createdByUid: text('created_by_uid').default('system'),
  reviewedByUid: text('reviewed_by_uid'),
  reviewedAt: timestamp('reviewed_at'),
  approvedByUid: text('approved_by_uid'),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  productionEntryUnique: uniqueIndex('bunt_calculations_single_per_entry_uidx').on(table.productionEntryId),
}));

export const cuttingEntries = pgTable('cutting_entries', {
  id: serial('id').primaryKey(),
  cuttingNumber: text('cutting_number').notNull().unique(),
  cuttingDate: text('cutting_date').notNull(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  orderItemId: integer('order_item_id')
    .references(() => orderItems.id)
    .notNull(),
  operatorEmployeeId: integer('operator_employee_id').references(() => employees.id),
  cutQuantity: doublePrecision('cut_quantity').notNull(),
  wasteQuantity: doublePrecision('waste_quantity').notNull().default(0),
  unit: text('unit').notNull().default('قطعة'),
  status: text('status').notNull().default('recorded'), // recorded | completed | reversed
  reversalOfId: integer('reversal_of_id'),
  notes: text('notes').default(''),
  createdByUid: text('created_by_uid').default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. الخامات والمخزون (Warehouses, Raw Materials, Inventory Ledger)
export const warehouses = pgTable('warehouses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  location: text('location').default(''),
  isActive: boolean('is_active').notNull().default(true),
});

export const rawMaterials = pgTable('raw_materials', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  category: text('category').notNull().default('خيوط'),
  unit: text('unit').notNull().default('كجم'),
  minStockLevel: doublePrecision('min_stock_level').notNull().default(50),
  currentStock: doublePrecision('current_stock').notNull().default(0),
  warehouseId: integer('warehouse_id')
    .references(() => warehouses.id)
    .notNull(),
  unitCost: doublePrecision('unit_cost').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const inventoryTransactions = pgTable('inventory_transactions', {
  id: serial('id').primaryKey(),
  txNumber: text('tx_number').notNull().unique(),
  warehouseId: integer('warehouse_id')
    .references(() => warehouses.id)
    .notNull(),
  materialId: integer('material_id')
    .references(() => rawMaterials.id)
    .notNull(),
  txType: text('tx_type').notNull(), // in | out | return | reversal
  quantity: doublePrecision('quantity').notNull(),
  referenceType: text('reference_type').default('manual'),
  referenceId: text('reference_id').default(''),
  reversalOfId: integer('reversal_of_id'),
  reason: text('reason').default(''),
  performedByUid: text('performed_by_uid').default('system'),
  txDate: text('tx_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. المشتريات والموردون (Suppliers & Purchase Orders)
export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  contactPerson: text('contact_person').default(''),
  phone: text('phone').default(''),
  email: text('email').default(''),
  address: text('address').default(''),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseOrders = pgTable('purchase_orders', {
  id: serial('id').primaryKey(),
  poNumber: text('po_number').notNull().unique(),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id)
    .notNull(),
  warehouseId: integer('warehouse_id')
    .references(() => warehouses.id)
    .notNull(),
  orderDate: text('order_date').notNull(),
  expectedDate: text('expected_date').default(''),
  status: text('status').notNull().default('ordered'), // draft | ordered | received | cancelled
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  notes: text('notes').default(''),
  createdByUid: text('created_by_uid').default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseOrderItems = pgTable('purchase_order_items', {
  id: serial('id').primaryKey(),
  purchaseOrderId: integer('purchase_order_id')
    .references(() => purchaseOrders.id)
    .notNull(),
  materialId: integer('material_id')
    .references(() => rawMaterials.id)
    .notNull(),
  quantityOrdered: doublePrecision('quantity_ordered').notNull(),
  quantityReceived: doublePrecision('quantity_received').notNull().default(0),
  unitCost: doublePrecision('unit_cost').notNull().default(0),
  lineTotal: doublePrecision('line_total').notNull().default(0),
});

// 7. الاستيراد والتدقيق (Excel Import Batches & Immutable Audit Logs)
export const importBatches = pgTable('import_batches', {
  id: serial('id').primaryKey(),
  batchNumber: text('batch_number').notNull().unique(),
  fileName: text('file_name').notNull(),
  sheetName: text('sheet_name').notNull(),
  totalRows: integer('total_rows').notNull().default(0),
  validRows: integer('valid_rows').notNull().default(0),
  duplicateGroupsCount: integer('duplicate_groups_count').notNull().default(0),
  totalImportedQuantity: doublePrecision('total_imported_quantity').notNull().default(0),
  status: text('status').notNull().default('imported'), // preview | imported | reconciled
  importedByUid: text('imported_by_uid').default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const importRows = pgTable('import_rows', {
  id: serial('id').primaryKey(),
  batchId: integer('batch_id')
    .references(() => importBatches.id)
    .notNull(),
  rowIndex: integer('row_index').notNull(),
  rawDate: text('raw_date').notNull(),
  machineNumber: text('machine_number').notNull(),
  shiftName: text('shift_name').notNull(),
  weaverNames: text('weaver_names').default(''),
  assistantNames: text('assistant_names').default(''),
  quantity: doublePrecision('quantity').notNull().default(0),
  duplicateGroupKey: text('duplicate_group_key').notNull(),
  isDuplicate: boolean('is_duplicate').notNull().default(false),
  reviewStatus: text('review_status').notNull().default('accepted'), // pending_review | accepted | flagged
  rawPayload: text('raw_payload').default('{}'),
});

export const employeeNameAliases = pgTable('employee_name_aliases', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  sourceName: text('source_name').notNull(),
  normalizedName: text('normalized_name').notNull(),
  roleType: text('role_type').notNull(), // weaver | assistant
  employeeId: integer('employee_id').references(() => employees.id).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  createdBy: text('created_by').notNull().default(''),
}, (table) => ({
  employeeIdIdx: index('employee_name_aliases_employee_id_idx').on(table.employeeId),
}));


export const finishedGoodsLots = pgTable('finished_goods_lots', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  lotNumber: text('lot_number').notNull().unique(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  orderId: integer('order_id').references(() => orders.id),
  orderItemId: integer('order_item_id').references(() => orderItems.id),
  designId: bigint('design_id', { mode: 'number' }).references(() => designs.id),
  customerId: integer('customer_id').references(() => customers.id),
  productType: text('product_type').notNull(),
  color: text('color').notNull().default(''),
  widthCm: numeric('width_cm', { mode: 'number' }).notNull(),
  lengthCm: numeric('length_cm', { mode: 'number' }),
  rollLengthM: numeric('roll_length_m', { mode: 'number' }),
  squareMeters: numeric('square_meters', { mode: 'number' }).notNull().default(0),
  weightKg: numeric('weight_kg', { mode: 'number' }).notNull().default(0),
  sourceStoryFileName: text('source_story_file_name').notNull().default(''),
  quantity: integer('quantity').notNull().default(0),
  unit: text('unit').notNull(),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});
export const finishedGoodsTransactions = pgTable('finished_goods_transactions', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  txNumber: text('tx_number').notNull().unique(),
  lotId: bigint('lot_id', { mode: 'number' }).references(() => finishedGoodsLots.id).notNull(),
  txType: text('tx_type').notNull(),
  quantity: integer('quantity').notNull(),
  relatedTxNumber: text('related_tx_number'),
  reason: text('reason').notNull().default(''),
  txDate: date('tx_date', { mode: 'string' }).notNull(),
  performedByUid: text('performed_by_uid'),
  sourceCuttingEntryId: integer('source_cutting_entry_id').references(() => cuttingEntries.id),
  sourceStoryRowId: bigint('source_story_row_id', { mode: 'number' }).references(() => orderStories.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  sourceStoryRowUnique: uniqueIndex('finished_goods_transactions_source_story_row_uidx')
    .on(table.sourceStoryRowId)
    .where(sql`${table.sourceStoryRowId} is not null`),
}));

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  tableName: text('table_name').notNull(),
  recordId: text('record_id').notNull(),
  summaryAr: text('summary_ar').notNull(),
  beforeData: text('before_data').default(''),
  afterData: text('after_data').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
