var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/server/app.ts
import express from "express";

// src/server/routes.ts
import { Router } from "express";
import { desc, eq as eq2, inArray, sql } from "drizzle-orm";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  appRoles: () => appRoles,
  attendanceRecords: () => attendanceRecords,
  auditLogs: () => auditLogs,
  buntCalculations: () => buntCalculations,
  customers: () => customers,
  cuttingEntries: () => cuttingEntries,
  downtimeReasons: () => downtimeReasons,
  employeeRoles: () => employeeRoles,
  employees: () => employees,
  importBatches: () => importBatches,
  importRows: () => importRows,
  inventoryTransactions: () => inventoryTransactions,
  machines: () => machines,
  orderItems: () => orderItems,
  orders: () => orders,
  permissions: () => permissions,
  productionEntries: () => productionEntries,
  productionParticipants: () => productionParticipants,
  profiles: () => profiles,
  purchaseOrderItems: () => purchaseOrderItems,
  purchaseOrders: () => purchaseOrders,
  rawMaterials: () => rawMaterials,
  rolePermissions: () => rolePermissions,
  shifts: () => shifts,
  suppliers: () => suppliers,
  userRoles: () => userRoles,
  warehouses: () => warehouses
});
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp
} from "drizzle-orm/pg-core";
var profiles = pgTable("profiles", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  fullName: text("full_name").notNull(),
  phone: text("phone").default(""),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var appRoles = pgTable("app_roles", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  description: text("description").default(""),
  isSystem: boolean("is_system").notNull().default(true)
});
var permissions = pgTable("permissions", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  moduleAr: text("module_ar").notNull(),
  nameAr: text("name_ar").notNull()
});
var rolePermissions = pgTable("role_permissions", {
  id: serial("id").primaryKey(),
  roleId: integer("role_id").references(() => appRoles.id).notNull(),
  permissionId: integer("permission_id").references(() => permissions.id).notNull()
});
var userRoles = pgTable("user_roles", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id").references(() => profiles.id).notNull(),
  roleId: integer("role_id").references(() => appRoles.id).notNull(),
  assignedByUid: text("assigned_by_uid").default("system"),
  assignedAt: timestamp("assigned_at").defaultNow().notNull()
});
var employeeRoles = pgTable("employee_roles", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameAr: text("name_ar").notNull()
});
var shifts = pgTable("shifts", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  durationHours: doublePrecision("duration_hours").notNull(),
  targetBunt: doublePrecision("target_bunt").notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  isActive: boolean("is_active").notNull().default(true)
});
var machines = pgTable("machines", {
  id: serial("id").primaryKey(),
  machineNumber: text("machine_number").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  model: text("model").default("\u0646\u0648\u0644 \u0633\u062C\u0627\u062F \u0635\u0646\u0627\u0639\u064A"),
  status: text("status").notNull().default("active"),
  // active | inactive | maintenance
  maxWidthCm: doublePrecision("max_width_cm").default(400),
  notes: text("notes").default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var downtimeReasons = pgTable("downtime_reasons", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  category: text("category").notNull().default("mechanical"),
  isActive: boolean("is_active").notNull().default(true)
});
var employees = pgTable("employees", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  fullName: text("full_name").notNull().unique(),
  // الأسماء مطابقة حرفيًا لملف Excel بدون دمج
  roleId: integer("role_id").references(() => employeeRoles.id),
  roleType: text("role_type").notNull().default("weaver"),
  // weaver | assistant | supervisor | cutter | technician
  phone: text("phone").default(""),
  defaultShiftId: integer("default_shift_id").references(() => shifts.id),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes").default(""),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var attendanceRecords = pgTable("attendance_records", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").references(() => employees.id).notNull(),
  workDate: text("work_date").notNull(),
  // YYYY-MM-DD
  shiftId: integer("shift_id").references(() => shifts.id).notNull(),
  machineId: integer("machine_id").references(() => machines.id),
  transferredFromMachineId: integer("transferred_from_machine_id").references(() => machines.id),
  status: text("status").notNull().default("present"),
  // present | absent | late | leave
  regularHours: doublePrecision("regular_hours").notNull().default(8),
  overtimeHours: doublePrecision("overtime_hours").notNull().default(0),
  downtimeMinutes: integer("downtime_minutes").notNull().default(0),
  notes: text("notes").default(""),
  createdByUid: text("created_by_uid").default("system"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  phone: text("phone").default(""),
  email: text("email").default(""),
  address: text("address").default(""),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes").default(""),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  customerId: integer("customer_id").references(() => customers.id).notNull(),
  orderDate: text("order_date").notNull(),
  dueDate: text("due_date").default(""),
  status: text("status").notNull().default("confirmed"),
  // draft | confirmed | in_production | cutting | ready | delivered | cancelled
  notes: text("notes").default(""),
  createdByUid: text("created_by_uid").default("system"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").references(() => orders.id).notNull(),
  itemCode: text("item_code").notNull(),
  productName: text("product_name").notNull(),
  carpetType: text("carpet_type").notNull().default("\u0633\u062C\u0627\u062F"),
  widthCm: doublePrecision("width_cm").notNull(),
  lengthCm: doublePrecision("length_cm").notNull(),
  densityPicks: doublePrecision("density_picks").notNull(),
  customFormulaFactor: doublePrecision("custom_formula_factor").notNull().default(1),
  customFormulaLabel: text("custom_formula_label").default("\u0627\u0644\u0639\u0631\u0636 \xD7 \u0627\u0644\u0637\u0648\u0644 \xD7 \u0627\u0644\u0643\u062B\u0627\u0641\u0629 \xD7 \u0627\u0644\u0645\u0639\u0627\u0645\u0644 \xF7 10000"),
  orderedQty: doublePrecision("ordered_qty").notNull(),
  unit: text("unit").notNull().default("\u0642\u0637\u0639\u0629"),
  buntPerUnit: doublePrecision("bunt_per_unit").notNull().default(0),
  notes: text("notes").default("")
});
var productionEntries = pgTable("production_entries", {
  id: serial("id").primaryKey(),
  entryNumber: text("entry_number").notNull().unique(),
  productionDate: text("production_date").notNull(),
  machineId: integer("machine_id").references(() => machines.id).notNull(),
  shiftId: integer("shift_id").references(() => shifts.id).notNull(),
  orderId: integer("order_id").references(() => orders.id),
  orderItemId: integer("order_item_id").references(() => orderItems.id),
  quantityProduced: doublePrecision("quantity_produced").notNull().default(0),
  unit: text("unit").notNull().default("\u0642\u0637\u0639\u0629"),
  operatingHours: doublePrecision("operating_hours").notNull().default(0),
  downtimeMinutes: integer("downtime_minutes").notNull().default(0),
  downtimeReasonId: integer("downtime_reason_id").references(() => downtimeReasons.id),
  status: text("status").notNull().default("draft"),
  // draft | ready_for_approval | approved | reversed
  isDuplicateCandidate: boolean("is_duplicate_candidate").notNull().default(false),
  duplicateGroupKey: text("duplicate_group_key").default(""),
  reversalOfId: integer("reversal_of_id"),
  correctionReason: text("correction_reason").default(""),
  notes: text("notes").default(""),
  createdByUid: text("created_by_uid").default("system"),
  approvedByUid: text("approved_by_uid"),
  approvedAt: timestamp("approved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var productionParticipants = pgTable("production_participants", {
  id: serial("id").primaryKey(),
  productionEntryId: integer("production_entry_id").references(() => productionEntries.id).notNull(),
  employeeId: integer("employee_id").references(() => employees.id).notNull(),
  participantRole: text("participant_role").notNull().default("weaver"),
  // weaver | assistant
  hoursWorked: doublePrecision("hours_worked").notNull().default(8),
  overtimeHours: doublePrecision("overtime_hours").notNull().default(0),
  shareRatio: doublePrecision("share_ratio").notNull().default(1),
  attributedQuantity: doublePrecision("attributed_quantity").notNull().default(0),
  attributedBunt: doublePrecision("attributed_bunt").notNull().default(0),
  notes: text("notes").default("")
});
var buntCalculations = pgTable("bunt_calculations", {
  id: serial("id").primaryKey(),
  calculationNumber: text("calculation_number").notNull().unique(),
  productionEntryId: integer("production_entry_id").references(() => productionEntries.id).notNull(),
  orderItemId: integer("order_item_id").references(() => orderItems.id).notNull(),
  widthCm: doublePrecision("width_cm").notNull(),
  lengthCm: doublePrecision("length_cm").notNull(),
  densityPicks: doublePrecision("density_picks").notNull(),
  formulaFactor: doublePrecision("formula_factor").notNull().default(1),
  quantityProduced: doublePrecision("quantity_produced").notNull(),
  calculatedBunt: doublePrecision("calculated_bunt").notNull(),
  status: text("status").notNull().default("draft"),
  // draft | reviewed | approved | reversed
  reviewNotes: text("review_notes").default(""),
  reversalOfId: integer("reversal_of_id"),
  createdByUid: text("created_by_uid").default("system"),
  reviewedByUid: text("reviewed_by_uid"),
  reviewedAt: timestamp("reviewed_at"),
  approvedByUid: text("approved_by_uid"),
  approvedAt: timestamp("approved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var cuttingEntries = pgTable("cutting_entries", {
  id: serial("id").primaryKey(),
  cuttingNumber: text("cutting_number").notNull().unique(),
  cuttingDate: text("cutting_date").notNull(),
  orderId: integer("order_id").references(() => orders.id).notNull(),
  orderItemId: integer("order_item_id").references(() => orderItems.id).notNull(),
  operatorEmployeeId: integer("operator_employee_id").references(() => employees.id),
  cutQuantity: doublePrecision("cut_quantity").notNull(),
  wasteQuantity: doublePrecision("waste_quantity").notNull().default(0),
  unit: text("unit").notNull().default("\u0642\u0637\u0639\u0629"),
  status: text("status").notNull().default("recorded"),
  // recorded | completed | reversed
  reversalOfId: integer("reversal_of_id"),
  notes: text("notes").default(""),
  createdByUid: text("created_by_uid").default("system"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var warehouses = pgTable("warehouses", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  location: text("location").default(""),
  isActive: boolean("is_active").notNull().default(true)
});
var rawMaterials = pgTable("raw_materials", {
  id: serial("id").primaryKey(),
  sku: text("sku").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  category: text("category").notNull().default("\u062E\u064A\u0648\u0637"),
  unit: text("unit").notNull().default("\u0643\u062C\u0645"),
  minStockLevel: doublePrecision("min_stock_level").notNull().default(50),
  currentStock: doublePrecision("current_stock").notNull().default(0),
  warehouseId: integer("warehouse_id").references(() => warehouses.id).notNull(),
  unitCost: doublePrecision("unit_cost").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var inventoryTransactions = pgTable("inventory_transactions", {
  id: serial("id").primaryKey(),
  txNumber: text("tx_number").notNull().unique(),
  warehouseId: integer("warehouse_id").references(() => warehouses.id).notNull(),
  materialId: integer("material_id").references(() => rawMaterials.id).notNull(),
  txType: text("tx_type").notNull(),
  // in | out | return | reversal
  quantity: doublePrecision("quantity").notNull(),
  referenceType: text("reference_type").default("manual"),
  referenceId: text("reference_id").default(""),
  reversalOfId: integer("reversal_of_id"),
  reason: text("reason").default(""),
  performedByUid: text("performed_by_uid").default("system"),
  txDate: text("tx_date").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var suppliers = pgTable("suppliers", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameAr: text("name_ar").notNull(),
  contactPerson: text("contact_person").default(""),
  phone: text("phone").default(""),
  email: text("email").default(""),
  address: text("address").default(""),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes").default(""),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var purchaseOrders = pgTable("purchase_orders", {
  id: serial("id").primaryKey(),
  poNumber: text("po_number").notNull().unique(),
  supplierId: integer("supplier_id").references(() => suppliers.id).notNull(),
  warehouseId: integer("warehouse_id").references(() => warehouses.id).notNull(),
  orderDate: text("order_date").notNull(),
  expectedDate: text("expected_date").default(""),
  status: text("status").notNull().default("ordered"),
  // draft | ordered | received | cancelled
  totalAmount: doublePrecision("total_amount").notNull().default(0),
  notes: text("notes").default(""),
  createdByUid: text("created_by_uid").default("system"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var purchaseOrderItems = pgTable("purchase_order_items", {
  id: serial("id").primaryKey(),
  purchaseOrderId: integer("purchase_order_id").references(() => purchaseOrders.id).notNull(),
  materialId: integer("material_id").references(() => rawMaterials.id).notNull(),
  quantityOrdered: doublePrecision("quantity_ordered").notNull(),
  quantityReceived: doublePrecision("quantity_received").notNull().default(0),
  unitCost: doublePrecision("unit_cost").notNull().default(0),
  lineTotal: doublePrecision("line_total").notNull().default(0)
});
var importBatches = pgTable("import_batches", {
  id: serial("id").primaryKey(),
  batchNumber: text("batch_number").notNull().unique(),
  fileName: text("file_name").notNull(),
  sheetName: text("sheet_name").notNull(),
  totalRows: integer("total_rows").notNull().default(0),
  validRows: integer("valid_rows").notNull().default(0),
  duplicateGroupsCount: integer("duplicate_groups_count").notNull().default(0),
  totalImportedQuantity: doublePrecision("total_imported_quantity").notNull().default(0),
  status: text("status").notNull().default("imported"),
  // preview | imported | reconciled
  importedByUid: text("imported_by_uid").default("system"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var importRows = pgTable("import_rows", {
  id: serial("id").primaryKey(),
  batchId: integer("batch_id").references(() => importBatches.id).notNull(),
  rowIndex: integer("row_index").notNull(),
  rawDate: text("raw_date").notNull(),
  machineNumber: text("machine_number").notNull(),
  shiftName: text("shift_name").notNull(),
  weaverNames: text("weaver_names").default(""),
  assistantNames: text("assistant_names").default(""),
  quantity: doublePrecision("quantity").notNull().default(0),
  duplicateGroupKey: text("duplicate_group_key").notNull(),
  isDuplicate: boolean("is_duplicate").notNull().default(false),
  reviewStatus: text("review_status").notNull().default("accepted"),
  // pending_review | accepted | flagged
  rawPayload: text("raw_payload").default("{}")
});
var auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  actorUid: text("actor_uid").notNull(),
  actorEmail: text("actor_email").notNull(),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  tableName: text("table_name").notNull(),
  recordId: text("record_id").notNull(),
  summaryAr: text("summary_ar").notNull(),
  beforeData: text("before_data").default(""),
  afterData: text("after_data").default(""),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

// src/db/index.ts
function getConnectionString() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || process.env.SUPABASE_DB_URL;
}
function isDatabaseConfigured() {
  return Boolean(getConnectionString() || process.env.SQL_HOST);
}
var createPool = () => {
  if (!global._postgresPool) {
    const connectionString = getConnectionString();
    const maxConnections = process.env.VERCEL ? 3 : 10;
    if (connectionString) {
      const isLocal = connectionString.includes("localhost") || connectionString.includes("127.0.0.1");
      global._postgresPool = new Pool({
        connectionString,
        ssl: isLocal ? false : { rejectUnauthorized: false },
        max: maxConnections,
        connectionTimeoutMillis: 15e3
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        ssl: process.env.SQL_SSL === "true" ? { rejectUnauthorized: false } : void 0,
        max: maxConnections,
        connectionTimeoutMillis: 15e3
      });
    }
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/db/audit.ts
async function writeAuditLog(entry) {
  try {
    await db.insert(auditLogs).values({
      actorUid: entry.actorUid,
      actorEmail: entry.actorEmail,
      actorRole: entry.actorRole,
      action: entry.action,
      tableName: entry.tableName,
      recordId: String(entry.recordId),
      summaryAr: entry.summaryAr,
      beforeData: entry.beforeData !== void 0 ? JSON.stringify(entry.beforeData) : "",
      afterData: entry.afterData !== void 0 ? JSON.stringify(entry.afterData) : ""
    });
  } catch (error) {
    console.error("Failed to write audit log:", error);
    throw new Error("Audit logging failed.", { cause: error });
  }
}

// src/middleware/auth.ts
import { count as count2, eq } from "drizzle-orm";

// src/lib/firebase-admin.ts
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "qualified-eon-w4cnq",
  appId: "1:375656172618:web:205752ba0a4ffc2485aab3",
  apiKey: "AIzaSyAmq__9ihI3fAlKECNACfDKBt0Rt6oJK7I",
  authDomain: "qualified-eon-w4cnq.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-sondoserpv2-59634b49-61d0-4b78-ad2c-4dde7d07b1ae",
  storageBucket: "qualified-eon-w4cnq.firebasestorage.app",
  messagingSenderId: "375656172618",
  measurementId: "",
  oAuthClientId: "375656172618-ttd0ah9kfnjaqlv176irgslsc86duq5a.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/lib/firebase-admin.ts
if (!getApps().length) {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountJson) {
    initializeApp({
      credential: cert(JSON.parse(serviceAccountJson)),
      projectId: process.env.FIREBASE_PROJECT_ID || firebase_applet_config_default.projectId
    });
  } else {
    initializeApp({
      projectId: process.env.FIREBASE_PROJECT_ID || firebase_applet_config_default.projectId
    });
  }
}
var adminAuth = getAuth();

// src/db/seed.ts
import { count } from "drizzle-orm";

// src/db/bootstrap.ts
var SCHEMA_SQL = `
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
  model TEXT DEFAULT '\u0646\u0648\u0644 \u0633\u062C\u0627\u062F \u0635\u0646\u0627\u0639\u064A',
  status TEXT NOT NULL DEFAULT 'active',
  max_width_cm DOUBLE PRECISION DEFAULT 400,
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
  carpet_type TEXT NOT NULL DEFAULT '\u0633\u062C\u0627\u062F',
  width_cm DOUBLE PRECISION NOT NULL,
  length_cm DOUBLE PRECISION NOT NULL,
  density_picks DOUBLE PRECISION NOT NULL,
  custom_formula_factor DOUBLE PRECISION NOT NULL DEFAULT 1,
  custom_formula_label TEXT DEFAULT '\u0627\u0644\u0639\u0631\u0636 \xD7 \u0627\u0644\u0637\u0648\u0644 \xD7 \u0627\u0644\u0643\u062B\u0627\u0641\u0629 \xD7 \u0627\u0644\u0645\u0639\u0627\u0645\u0644 \xF7 10000',
  ordered_qty DOUBLE PRECISION NOT NULL,
  unit TEXT NOT NULL DEFAULT '\u0642\u0637\u0639\u0629',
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
  unit TEXT NOT NULL DEFAULT '\u0642\u0637\u0639\u0629',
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
  unit TEXT NOT NULL DEFAULT '\u0642\u0637\u0639\u0629',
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
  category TEXT NOT NULL DEFAULT '\u062E\u064A\u0648\u0637',
  unit TEXT NOT NULL DEFAULT '\u0643\u062C\u0645',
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
async function ensureSchemaReady() {
  const check = await pool.query(
    "SELECT to_regclass('public.audit_logs') AS ready"
  );
  if (check.rows[0]?.ready) {
    return;
  }
  await pool.query(SCHEMA_SQL);
}

// src/shared/rbac.ts
var APP_ROLES = [
  { code: "admin", nameAr: "\u0645\u062F\u064A\u0631 \u0627\u0644\u0646\u0638\u0627\u0645", description: "\u0635\u0644\u0627\u062D\u064A\u0627\u062A \u0643\u0627\u0645\u0644\u0629 \u0639\u0644\u0649 \u062C\u0645\u064A\u0639 \u0627\u0644\u0648\u062D\u062F\u0627\u062A \u0648\u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645\u064A\u0646 \u0648\u0627\u0644\u062A\u062F\u0642\u064A\u0642" },
  { code: "factory_manager", nameAr: "\u0645\u062F\u064A\u0631 \u0627\u0644\u0645\u0635\u0646\u0639", description: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0648\u0627\u0644\u0627\u0639\u062A\u0645\u0627\u062F\u0627\u062A \u0648\u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631 \u0648\u0627\u0644\u0645\u062E\u0632\u0648\u0646 \u0648\u0627\u0644\u0645\u0634\u062A\u0631\u064A\u0627\u062A" },
  { code: "production_manager", nameAr: "\u0645\u062F\u064A\u0631 \u0627\u0644\u0625\u0646\u062A\u0627\u062C", description: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u0628\u0646\u0637 \u0648\u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0627\u062A \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A \u0648\u0627\u0633\u062A\u064A\u0631\u0627\u062F Excel" },
  { code: "shift_supervisor", nameAr: "\u0645\u0634\u0631\u0641 \u0627\u0644\u0648\u0631\u062F\u064A\u0629", description: "\u062A\u0633\u062C\u064A\u0644 \u0648\u0645\u0631\u0627\u062C\u0639\u0629 \u0648\u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u0628\u0646\u0637 \u0648\u0645\u062A\u0627\u0628\u0639\u0629 \u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A \u0648\u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631" },
  { code: "cutting_operator", nameAr: "\u0645\u0633\u0624\u0648\u0644 \u0627\u0644\u0642\u0635", description: "\u062A\u0633\u062C\u064A\u0644 \u0648\u0645\u062A\u0627\u0628\u0639\u0629 \u0639\u0645\u0644\u064A\u0627\u062A \u0627\u0644\u0642\u0635 \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629 \u0628\u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A" },
  { code: "warehouse_manager", nameAr: "\u0623\u0645\u064A\u0646 \u0627\u0644\u0645\u062E\u0632\u0646", description: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062E\u0627\u0645\u0627\u062A \u0648\u062D\u0631\u0643\u0627\u062A \u0627\u0644\u0645\u062E\u0632\u0648\u0646 \u0648\u0627\u0644\u0645\u0634\u062A\u0631\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0631\u062F\u064A\u0646" },
  { code: "hr_manager", nameAr: "\u0645\u062F\u064A\u0631 \u0627\u0644\u0645\u0648\u0627\u0631\u062F \u0627\u0644\u0628\u0634\u0631\u064A\u0629", description: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646 \u0648\u0627\u0644\u062D\u0636\u0648\u0631 \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A \u0648\u062A\u0642\u0627\u0631\u064A\u0631 \u0627\u0644\u0623\u062F\u0627\u0621" },
  { code: "viewer", nameAr: "\u0645\u0631\u0627\u0642\u0628 (\u0644\u0644\u0642\u0631\u0627\u0621\u0629 \u0641\u0642\u0637)", description: "\u0627\u0633\u062A\u0639\u0631\u0627\u0636 \u0644\u0648\u062D\u0629 \u0627\u0644\u062A\u062D\u0643\u0645 \u0648\u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631 \u062F\u0648\u0646 \u0635\u0644\u0627\u062D\u064A\u0629 \u062A\u0639\u062F\u064A\u0644" }
];
var ALL_PERMISSIONS = [
  { code: "dashboard.view", moduleAr: "\u0644\u0648\u062D\u0629 \u0627\u0644\u062A\u062D\u0643\u0645", nameAr: "\u0639\u0631\u0636 \u0644\u0648\u062D\u0629 \u0627\u0644\u062A\u062D\u0643\u0645 \u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629" },
  { code: "orders.view", moduleAr: "\u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A", nameAr: "\u0639\u0631\u0636 \u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A \u0648\u0628\u0646\u0648\u062F\u0647\u0627" },
  { code: "orders.create", moduleAr: "\u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A", nameAr: "\u0625\u0646\u0634\u0627\u0621 \u0637\u0644\u0628\u064A\u0629 \u062C\u062F\u064A\u062F\u0629" },
  { code: "orders.update", moduleAr: "\u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A", nameAr: "\u062A\u0639\u062F\u064A\u0644 \u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A \u0648\u0645\u0639\u0627\u062F\u0644\u0627\u062A \u0627\u0644\u0628\u0646\u0637" },
  { code: "orders.manage", moduleAr: "\u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A", nameAr: "\u0625\u062F\u0627\u0631\u0629 \u062F\u0648\u0631\u0629 \u062D\u064A\u0627\u0629 \u0627\u0644\u0637\u0644\u0628\u064A\u0629 \u0648\u0625\u0644\u063A\u0627\u0626\u0647\u0627" },
  { code: "customers.view", moduleAr: "\u0627\u0644\u0639\u0645\u0644\u0627\u0621", nameAr: "\u0639\u0631\u0636 \u0627\u0644\u0639\u0645\u0644\u0627\u0621" },
  { code: "customers.create", moduleAr: "\u0627\u0644\u0639\u0645\u0644\u0627\u0621", nameAr: "\u0625\u0636\u0627\u0641\u0629 \u0639\u0645\u064A\u0644 \u062C\u062F\u064A\u062F" },
  { code: "customers.manage", moduleAr: "\u0627\u0644\u0639\u0645\u0644\u0627\u0621", nameAr: "\u062A\u0639\u062F\u064A\u0644 \u0648\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0639\u0645\u0644\u0627\u0621" },
  { code: "production.view", moduleAr: "\u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u0646\u0633\u062C", nameAr: "\u0639\u0631\u0636 \u0633\u062C\u0644\u0627\u062A \u0627\u0644\u0625\u0646\u062A\u0627\u062C" },
  { code: "production.create", moduleAr: "\u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u0646\u0633\u062C", nameAr: "\u062A\u0633\u062C\u064A\u0644 \u0625\u0646\u062A\u0627\u062C \u064A\u0648\u0645\u064A \u0648\u0645\u0634\u0627\u0631\u0643\u064A\u0646" },
  { code: "production.update", moduleAr: "\u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u0646\u0633\u062C", nameAr: "\u062A\u0639\u062F\u064A\u0644 \u0645\u0633\u0648\u062F\u0627\u062A \u0627\u0644\u0625\u0646\u062A\u0627\u062C" },
  { code: "production.manage", moduleAr: "\u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u0646\u0633\u062C", nameAr: "\u0625\u0635\u062F\u0627\u0631 \u062D\u0631\u0643\u0627\u062A \u0639\u0643\u0633\u064A\u0629 \u0648\u062A\u0635\u062D\u064A\u062D \u0627\u0644\u0625\u0646\u062A\u0627\u062C" },
  { code: "production.approve", moduleAr: "\u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u0646\u0633\u062C", nameAr: "\u0627\u0639\u062A\u0645\u0627\u062F \u0633\u062C\u0644\u0627\u062A \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0627\u0644\u0645\u0643\u062A\u0645\u0644\u0629" },
  { code: "bunt.view", moduleAr: "\u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u0628\u0646\u0637", nameAr: "\u0639\u0631\u0636 \u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u0628\u0646\u0637" },
  { code: "bunt.create", moduleAr: "\u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u0628\u0646\u0637", nameAr: "\u0625\u0646\u0634\u0627\u0621 \u062D\u0633\u0627\u0628 \u0628\u0646\u0637" },
  { code: "bunt.update", moduleAr: "\u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u0628\u0646\u0637", nameAr: "\u062A\u0639\u062F\u064A\u0644 \u0645\u0633\u0648\u062F\u0629 \u0627\u0644\u0628\u0646\u0637" },
  { code: "bunt.review", moduleAr: "\u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u0628\u0646\u0637", nameAr: "\u0645\u0631\u0627\u062C\u0639\u0629 \u062D\u0633\u0627\u0628 \u0627\u0644\u0628\u0646\u0637" },
  { code: "bunt.approve", moduleAr: "\u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u0628\u0646\u0637", nameAr: "\u0627\u0639\u062A\u0645\u0627\u062F \u062D\u0633\u0627\u0628 \u0627\u0644\u0628\u0646\u0637 \u0627\u0644\u0646\u0647\u0627\u0626\u064A" },
  { code: "cutting.view", moduleAr: "\u0627\u0644\u0642\u0635", nameAr: "\u0639\u0631\u0636 \u0633\u062C\u0644\u0627\u062A \u0627\u0644\u0642\u0635" },
  { code: "cutting.create", moduleAr: "\u0627\u0644\u0642\u0635", nameAr: "\u062A\u0633\u062C\u064A\u0644 \u0639\u0645\u0644\u064A\u0629 \u0642\u0635" },
  { code: "cutting.manage", moduleAr: "\u0627\u0644\u0642\u0635", nameAr: "\u0625\u062F\u0627\u0631\u0629 \u0648\u062A\u0635\u062D\u064A\u062D \u0633\u062C\u0644\u0627\u062A \u0627\u0644\u0642\u0635" },
  { code: "employees.view", moduleAr: "\u0627\u0644\u0645\u0648\u0638\u0641\u0648\u0646", nameAr: "\u0639\u0631\u0636 \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646 \u0648\u0627\u0644\u0646\u0633\u0627\u062C\u064A\u0646" },
  { code: "employees.create", moduleAr: "\u0627\u0644\u0645\u0648\u0638\u0641\u0648\u0646", nameAr: "\u0625\u0636\u0627\u0641\u0629 \u0645\u0648\u0638\u0641 \u062C\u062F\u064A\u062F" },
  { code: "employees.update", moduleAr: "\u0627\u0644\u0645\u0648\u0638\u0641\u0648\u0646", nameAr: "\u062A\u0639\u062F\u064A\u0644 \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0648\u0638\u0641" },
  { code: "employees.manage", moduleAr: "\u0627\u0644\u0645\u0648\u0638\u0641\u0648\u0646", nameAr: "\u0625\u062F\u0627\u0631\u0629 \u0623\u062F\u0648\u0627\u0631 \u0648\u062D\u0627\u0644\u0629 \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646" },
  { code: "attendance.view", moduleAr: "\u0627\u0644\u062D\u0636\u0648\u0631 \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A", nameAr: "\u0639\u0631\u0636 \u0627\u0644\u062D\u0636\u0648\u0631 \u0648\u0627\u0644\u0625\u0636\u0627\u0641\u064A \u0648\u0627\u0644\u062A\u0646\u0642\u0644" },
  { code: "attendance.manage", moduleAr: "\u0627\u0644\u062D\u0636\u0648\u0631 \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A", nameAr: "\u062A\u0633\u062C\u064A\u0644 \u0648\u062A\u0639\u062F\u064A\u0644 \u0627\u0644\u062D\u0636\u0648\u0631" },
  { code: "machines.view", moduleAr: "\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0627\u062A", nameAr: "\u0639\u0631\u0636 \u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0627\u062A \u0648\u0623\u0633\u0628\u0627\u0628 \u0627\u0644\u062A\u0648\u0642\u0641" },
  { code: "machines.manage", moduleAr: "\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0627\u062A", nameAr: "\u0625\u062F\u0627\u0631\u0629 \u062D\u0627\u0644\u0629 \u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0627\u062A \u0648\u0623\u0633\u0628\u0627\u0628 \u0627\u0644\u062A\u0648\u0642\u0641" },
  { code: "shifts.view", moduleAr: "\u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A", nameAr: "\u0639\u0631\u0636 \u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0633\u062A\u0647\u062F\u0641\u0627\u062A" },
  { code: "shifts.manage", moduleAr: "\u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A", nameAr: "\u062A\u0639\u062F\u064A\u0644 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A" },
  { code: "inventory.view", moduleAr: "\u0627\u0644\u0645\u062E\u0632\u0648\u0646 \u0648\u0627\u0644\u062E\u0627\u0645\u0627\u062A", nameAr: "\u0639\u0631\u0636 \u0627\u0644\u0645\u062E\u0627\u0632\u0646 \u0648\u0627\u0644\u0623\u0631\u0635\u062F\u0629" },
  { code: "inventory.create", moduleAr: "\u0627\u0644\u0645\u062E\u0632\u0648\u0646 \u0648\u0627\u0644\u062E\u0627\u0645\u0627\u062A", nameAr: "\u062A\u0633\u062C\u064A\u0644 \u062D\u0631\u0643\u0629 \u0635\u0631\u0641 \u0623\u0648 \u0625\u0636\u0627\u0641\u0629" },
  { code: "inventory.manage", moduleAr: "\u0627\u0644\u0645\u062E\u0632\u0648\u0646 \u0648\u0627\u0644\u062E\u0627\u0645\u0627\u062A", nameAr: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062E\u0627\u0645\u0627\u062A \u0648\u0627\u0644\u062D\u0631\u0643\u0627\u062A \u0627\u0644\u0639\u0643\u0633\u064A\u0629" },
  { code: "purchases.view", moduleAr: "\u0627\u0644\u0645\u0634\u062A\u0631\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0631\u062F\u0648\u0646", nameAr: "\u0639\u0631\u0636 \u0627\u0644\u0645\u0648\u0631\u062F\u064A\u0646 \u0648\u0623\u0648\u0627\u0645\u0631 \u0627\u0644\u0634\u0631\u0627\u0621" },
  { code: "purchases.create", moduleAr: "\u0627\u0644\u0645\u0634\u062A\u0631\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0631\u062F\u0648\u0646", nameAr: "\u0625\u0646\u0634\u0627\u0621 \u0623\u0645\u0631 \u0634\u0631\u0627\u0621" },
  { code: "purchases.manage", moduleAr: "\u0627\u0644\u0645\u0634\u062A\u0631\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0631\u062F\u0648\u0646", nameAr: "\u0627\u0633\u062A\u0644\u0627\u0645 \u0627\u0644\u0645\u0634\u062A\u0631\u064A\u0627\u062A \u0648\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0645\u0648\u0631\u062F\u064A\u0646" },
  { code: "reports.view", moduleAr: "\u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631", nameAr: "\u0639\u0631\u0636 \u062A\u0642\u0627\u0631\u064A\u0631 \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u0623\u062F\u0627\u0621" },
  { code: "imports.manage", moduleAr: "\u0627\u0633\u062A\u064A\u0631\u0627\u062F Excel", nameAr: "\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0648\u0645\u0631\u0627\u062C\u0639\u0629 \u062F\u0641\u0639\u0627\u062A Excel" },
  { code: "users.manage", moduleAr: "\u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645\u0648\u0646 \u0648\u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0627\u062A", nameAr: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645\u064A\u0646 \u0648\u062A\u0639\u064A\u064A\u0646 \u0627\u0644\u0623\u062F\u0648\u0627\u0631" },
  { code: "audit.view", moduleAr: "\u0633\u062C\u0644 \u0627\u0644\u062A\u062F\u0642\u064A\u0642", nameAr: "\u0639\u0631\u0636 \u0633\u062C\u0644 \u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0648\u0627\u0644\u062A\u062F\u0642\u064A\u0642" }
];
var ROLE_PERMISSION_MAP = {
  admin: ALL_PERMISSIONS.map((p) => p.code),
  factory_manager: ALL_PERMISSIONS.map((p) => p.code).filter((c) => c !== "users.manage"),
  production_manager: [
    "dashboard.view",
    "orders.view",
    "orders.create",
    "orders.update",
    "orders.manage",
    "customers.view",
    "production.view",
    "production.create",
    "production.update",
    "production.manage",
    "production.approve",
    "bunt.view",
    "bunt.create",
    "bunt.update",
    "bunt.review",
    "bunt.approve",
    "cutting.view",
    "employees.view",
    "attendance.view",
    "machines.view",
    "machines.manage",
    "shifts.view",
    "shifts.manage",
    "reports.view",
    "imports.manage"
  ],
  shift_supervisor: [
    // Matches the exact verified RBAC test in the specification:
    // Allowed: Dashboard, Orders, Production, Bunt, Reports (+ read-only machines/shifts/attendance for dropdowns)
    // Forbidden: Inventory, Cutting, Employees, Purchases, Customers, Users, Audit
    "dashboard.view",
    "orders.view",
    "production.view",
    "production.create",
    "production.update",
    "production.approve",
    "bunt.view",
    "bunt.create",
    "bunt.review",
    "machines.view",
    "shifts.view",
    "reports.view"
  ],
  cutting_operator: [
    "dashboard.view",
    "orders.view",
    "cutting.view",
    "cutting.create",
    "cutting.manage"
  ],
  warehouse_manager: [
    "dashboard.view",
    "inventory.view",
    "inventory.create",
    "inventory.manage",
    "purchases.view",
    "purchases.create",
    "purchases.manage",
    "reports.view"
  ],
  hr_manager: [
    "dashboard.view",
    "employees.view",
    "employees.create",
    "employees.update",
    "employees.manage",
    "attendance.view",
    "attendance.manage",
    "shifts.view",
    "shifts.manage",
    "reports.view"
  ],
  viewer: [
    "dashboard.view",
    "reports.view"
  ]
};

// src/db/seed.ts
var seedPromise = null;
async function ensureSeeded() {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}
async function runSeed() {
  await ensureSchemaReady();
  const existingRoles = await db.select({ value: count() }).from(appRoles);
  if ((existingRoles[0]?.value ?? 0) === 0) {
    const insertedRoles = await db.insert(appRoles).values(APP_ROLES).returning();
    const insertedPerms = await db.insert(permissions).values(ALL_PERMISSIONS).returning();
    const roleIdByCode = new Map(insertedRoles.map((r) => [r.code, r.id]));
    const permIdByCode = new Map(insertedPerms.map((p) => [p.code, p.id]));
    const rpRows = [];
    for (const [roleCode, permCodes] of Object.entries(ROLE_PERMISSION_MAP)) {
      const roleId = roleIdByCode.get(roleCode);
      if (!roleId) continue;
      for (const permCode of permCodes) {
        const permId = permIdByCode.get(permCode);
        if (permId) {
          rpRows.push({ roleId, permissionId: permId });
        }
      }
    }
    if (rpRows.length > 0) {
      await db.insert(rolePermissions).values(rpRows);
    }
  }
  const existingShifts = await db.select({ value: count() }).from(shifts);
  if ((existingShifts[0]?.value ?? 0) > 0) {
    return;
  }
  const insertedEmpRoles = await db.insert(employeeRoles).values([
    { code: "weaver", nameAr: "\u0646\u0633\u0627\u062C" },
    { code: "assistant", nameAr: "\u0645\u0633\u0627\u0639\u062F \u0646\u0633\u0627\u062C" },
    { code: "supervisor", nameAr: "\u0645\u0634\u0631\u0641 \u0648\u0631\u062F\u064A\u0629" },
    { code: "cutter", nameAr: "\u0641\u0646\u064A \u0642\u0635" },
    { code: "technician", nameAr: "\u0641\u0646\u064A \u0635\u064A\u0627\u0646\u0629" }
  ]).returning();
  const empRoleMap = new Map(insertedEmpRoles.map((r) => [r.code, r.id]));
  const insertedShifts = await db.insert(shifts).values([
    { code: "shift_1", nameAr: "\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u0627\u0644\u0623\u0648\u0644\u0649", durationHours: 8, targetBunt: 36, startTime: "07:00", endTime: "15:00", isActive: true },
    { code: "shift_2", nameAr: "\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u0627\u0644\u062B\u0627\u0646\u064A\u0629", durationHours: 7, targetBunt: 32, startTime: "15:00", endTime: "22:00", isActive: true },
    { code: "shift_3", nameAr: "\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u0627\u0644\u062B\u0627\u0644\u062B\u0629", durationHours: 9, targetBunt: 41, startTime: "22:00", endTime: "07:00", isActive: true }
  ]).returning();
  const shift1 = insertedShifts[0];
  const shift2 = insertedShifts[1];
  const shift3 = insertedShifts[2];
  const insertedMachines = await db.insert(machines).values([
    { machineNumber: "101", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 101", model: "\u0641\u0627\u0646 \u062F\u064A \u0641\u064A\u0644\u064A CRD", status: "active", maxWidthCm: 400, notes: "\u062E\u0637 \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0627\u0644\u0631\u0626\u064A\u0633\u064A" },
    { machineNumber: "102", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 102", model: "\u0641\u0627\u0646 \u062F\u064A \u0641\u064A\u0644\u064A CRD", status: "active", maxWidthCm: 400, notes: "\u062E\u0637 \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0627\u0644\u0631\u0626\u064A\u0633\u064A" },
    { machineNumber: "103", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 103", model: "\u0634\u0648\u0646\u0647\u0631 \u0623\u0644\u0641\u0627 400", status: "active", maxWidthCm: 400, notes: "\u0633\u062C\u0627\u062F \u0643\u062B\u0627\u0641\u0629 \u0639\u0627\u0644\u064A\u0629" },
    { machineNumber: "104", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 104", model: "\u0634\u0648\u0646\u0647\u0631 \u0623\u0644\u0641\u0627 400", status: "active", maxWidthCm: 400, notes: "\u0645\u0648\u0643\u064A\u062A \u0648\u0633\u062C\u0627\u062F" },
    { machineNumber: "105", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 105", model: "\u0641\u0627\u0646 \u062F\u064A \u0641\u064A\u0644\u064A HCP", status: "active", maxWidthCm: 400, notes: "\u0637\u0644\u0628\u064A\u0627\u062A \u062A\u0635\u062F\u064A\u0631" },
    { machineNumber: "106", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 106", model: "\u0634\u0648\u0646\u0647\u0631 \u0623\u0644\u0641\u0627 300", status: "inactive", maxWidthCm: 300, notes: "\u063A\u064A\u0631 \u0646\u0634\u0637\u0629 \u062D\u0627\u0644\u064A\u064B\u0627" },
    { machineNumber: "107", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 107", model: "\u0634\u0648\u0646\u0647\u0631 \u0623\u0644\u0641\u0627 300", status: "inactive", maxWidthCm: 300, notes: "\u063A\u064A\u0631 \u0646\u0634\u0637\u0629 \u062D\u0627\u0644\u064A\u064B\u0627" },
    { machineNumber: "108", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 108", model: "\u0641\u0627\u0646 \u062F\u064A \u0641\u064A\u0644\u064A CRT", status: "inactive", maxWidthCm: 400, notes: "\u063A\u064A\u0631 \u0646\u0634\u0637\u0629 \u062D\u0627\u0644\u064A\u064B\u0627" },
    { machineNumber: "109", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 109", model: "\u0641\u0627\u0646 \u062F\u064A \u0641\u064A\u0644\u064A CRT", status: "inactive", maxWidthCm: 400, notes: "\u063A\u064A\u0631 \u0646\u0634\u0637\u0629 \u062D\u0627\u0644\u064A\u064B\u0627" },
    { machineNumber: "110", nameAr: "\u0645\u0627\u0643\u064A\u0646\u0629 \u0646\u0633\u062C 110", model: "\u0646\u0648\u0644 \u0625\u0636\u0627\u0641\u064A 110", status: "inactive", maxWidthCm: 400, notes: "\u063A\u064A\u0631 \u0646\u0634\u0637\u0629 \u062D\u0627\u0644\u064A\u064B\u0627" }
  ]).returning();
  const insertedReasons = await db.insert(downtimeReasons).values([
    { code: "MECH", nameAr: "\u0639\u0637\u0644 \u0645\u064A\u0643\u0627\u0646\u064A\u0643\u064A \u0641\u064A \u0627\u0644\u0646\u0648\u0644", category: "mechanical" },
    { code: "ELEC", nameAr: "\u0627\u0646\u0642\u0637\u0627\u0639 \u0623\u0648 \u062A\u0630\u0628\u0630\u0628 \u0643\u0647\u0631\u0628\u0627\u0626\u064A", category: "electrical" },
    { code: "YARN", nameAr: "\u062A\u0642\u0637\u0639 \u062E\u064A\u0648\u0637 \u0627\u0644\u0633\u062F\u0627\u0621 \u0623\u0648 \u0627\u0644\u0644\u062D\u0645\u0629", category: "yarn" },
    { code: "DESIGN", nameAr: "\u062A\u063A\u064A\u064A\u0631 \u062A\u0635\u0645\u064A\u0645 / \u062A\u0647\u064A\u0626\u0629 \u0637\u0644\u0628\u064A\u0629", category: "changeover" },
    { code: "MAT", nameAr: "\u0627\u0646\u062A\u0638\u0627\u0631 \u062A\u063A\u0630\u064A\u0629 \u062E\u0627\u0645\u0627\u062A", category: "operational" },
    { code: "MAINT", nameAr: "\u0635\u064A\u0627\u0646\u0629 \u0648\u0642\u0627\u0626\u064A\u0629 \u0645\u062C\u062F\u0648\u0644\u0629", category: "mechanical" }
  ]).returning();
  const insertedEmployees = await db.insert(employees).values([
    { code: "EMP-001", fullName: "\u0645\u062D\u0645\u062F \u062D\u0633\u0627\u0646\u064A\u0646", roleId: empRoleMap.get("weaver"), roleType: "weaver", phone: "01001112201", defaultShiftId: shift1.id, notes: "\u0627\u0633\u0645 \u0645\u0631\u062C\u0639\u064A \u0645\u0633\u062A\u0642\u0644 \u0639\u0646 \u0645\u062D\u0645\u062F \u062D\u0645\u062F\u064A \u0645\u062D\u0645\u062F \u0633\u0644\u064A\u0645\u0627\u0646" },
    { code: "EMP-002", fullName: "\u0645\u062D\u0645\u062F \u062D\u0645\u062F\u064A \u0645\u062D\u0645\u062F \u0633\u0644\u064A\u0645\u0627\u0646", roleId: empRoleMap.get("weaver"), roleType: "weaver", phone: "01001112202", defaultShiftId: shift1.id, notes: "\u0627\u0633\u0645 \u0645\u0631\u062C\u0639\u064A \u0645\u0633\u062A\u0642\u0644 \u0639\u0646 \u0645\u062D\u0645\u062F \u062D\u0633\u0627\u0646\u064A\u0646" },
    { code: "EMP-003", fullName: "\u0645\u062D\u0645\u062F \u0646\u0628\u064A\u0644", roleId: empRoleMap.get("weaver"), roleType: "weaver", phone: "01001112203", defaultShiftId: shift2.id, notes: "\u064A\u062D\u0627\u0641\u0638 \u0639\u0644\u0649 \u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0645\u0637\u0627\u0628\u0642 \u0644\u0645\u0644\u0641 Excel" },
    { code: "EMP-004", fullName: "\u0623\u062D\u0645\u062F \u0627\u0644\u0633\u064A\u062F \u0645\u062D\u0645\u0648\u062F", roleId: empRoleMap.get("weaver"), roleType: "weaver", phone: "01001112204", defaultShiftId: shift2.id },
    { code: "EMP-005", fullName: "\u062E\u0627\u0644\u062F \u0639\u0628\u062F \u0627\u0644\u0631\u062D\u0645\u0646", roleId: empRoleMap.get("weaver"), roleType: "weaver", phone: "01001112205", defaultShiftId: shift3.id },
    { code: "EMP-006", fullName: "\u0645\u062D\u0645\u0648\u062F \u0631\u062C\u0628 \u0639\u0644\u064A", roleId: empRoleMap.get("assistant"), roleType: "assistant", phone: "01001112206", defaultShiftId: shift1.id },
    { code: "EMP-007", fullName: "\u0625\u0633\u0644\u0627\u0645 \u0641\u062A\u062D\u064A \u062D\u0633\u0646", roleId: empRoleMap.get("assistant"), roleType: "assistant", phone: "01001112207", defaultShiftId: shift1.id },
    { code: "EMP-008", fullName: "\u0643\u0631\u064A\u0645 \u0637\u0627\u0631\u0642 \u0633\u0639\u062F", roleId: empRoleMap.get("assistant"), roleType: "assistant", phone: "01001112208", defaultShiftId: shift2.id },
    { code: "EMP-009", fullName: "\u064A\u0648\u0633\u0641 \u062C\u0645\u0627\u0644 \u0625\u0628\u0631\u0627\u0647\u064A\u0645", roleId: empRoleMap.get("assistant"), roleType: "assistant", phone: "01001112209", defaultShiftId: shift3.id },
    { code: "EMP-010", fullName: "\u0637\u0627\u0631\u0642 \u0635\u0628\u0631\u064A \u0634\u0648\u0642\u064A", roleId: empRoleMap.get("supervisor"), roleType: "supervisor", phone: "01001112210", defaultShiftId: shift1.id },
    { code: "EMP-011", fullName: "\u0639\u0645\u0631\u0648 \u0645\u0635\u0637\u0641\u0649 \u0643\u0627\u0645\u0644", roleId: empRoleMap.get("cutter"), roleType: "cutter", phone: "01001112211", defaultShiftId: shift1.id }
  ]).returning();
  const insertedCustomers = await db.insert(customers).values([
    { code: "CUS-101", nameAr: "\u0634\u0631\u0643\u0629 \u0627\u0644\u0646\u064A\u0644 \u0644\u0644\u0645\u0641\u0631\u0648\u0634\u0627\u062A \u0648\u0627\u0644\u0633\u062C\u0627\u062F", phone: "01023456701", email: "orders@nilecarpets.example", address: "\u0627\u0644\u0639\u0627\u0634\u0631 \u0645\u0646 \u0631\u0645\u0636\u0627\u0646 - \u0627\u0644\u0645\u0646\u0637\u0642\u0629 \u0627\u0644\u0635\u0646\u0627\u0639\u064A\u0629" },
    { code: "CUS-102", nameAr: "\u0645\u0639\u0627\u0631\u0636 \u0627\u0644\u062F\u0644\u062A\u0627 \u0644\u0644\u0645\u0648\u0643\u064A\u062A \u0627\u0644\u062D\u062F\u064A\u062B", phone: "01023456702", email: "supply@deltamoquette.example", address: "\u0637\u0646\u0637\u0627 - \u0637\u0631\u064A\u0642 \u0627\u0644\u0625\u0633\u0643\u0646\u062F\u0631\u064A\u0629 \u0627\u0644\u0632\u0631\u0627\u0639\u064A" },
    { code: "CUS-103", nameAr: "\u0645\u062C\u0645\u0648\u0639\u0629 \u0627\u0644\u0641\u0627\u0631\u0648\u0642 \u0644\u0644\u062A\u0635\u062F\u064A\u0631", phone: "01023456703", email: "export@faroukgroup.example", address: "\u0627\u0644\u0642\u0627\u0647\u0631\u0629 - \u0645\u062F\u064A\u0646\u0629 \u0646\u0635\u0631" }
  ]).returning();
  const insertedOrders = await db.insert(orders).values([
    { orderNumber: "ORD-2026-001", customerId: insertedCustomers[0].id, orderDate: "2026-11-20", dueDate: "2026-12-10", status: "in_production", notes: "\u0637\u0644\u0628\u064A\u0629 \u0633\u062C\u0627\u062F \u0643\u0644\u0627\u0633\u064A\u0643 200\xD7300" },
    { orderNumber: "ORD-2026-002", customerId: insertedCustomers[1].id, orderDate: "2026-11-25", dueDate: "2026-12-15", status: "in_production", notes: "\u0645\u0648\u0643\u064A\u062A \u0645\u0633\u0627\u062C\u062F \u0648\u0641\u0646\u0627\u062F\u0642 \u0639\u0631\u0636 400 \u0633\u0645" },
    { orderNumber: "ORD-2026-003", customerId: insertedCustomers[2].id, orderDate: "2026-12-01", dueDate: "2026-12-22", status: "confirmed", notes: "\u0637\u0644\u0628\u064A\u0629 \u062A\u0635\u062F\u064A\u0631 \u0639\u0627\u0644\u064A\u0629 \u0627\u0644\u0643\u062B\u0627\u0641\u0629" }
  ]).returning();
  const insertedItems = await db.insert(orderItems).values([
    {
      orderId: insertedOrders[0].id,
      itemCode: "ITM-01",
      productName: "\u0633\u062C\u0627\u062F \u0627\u0644\u0633\u0646\u062F\u0633 \u0627\u0644\u0643\u0644\u0627\u0633\u064A\u0643\u064A 200\xD7300",
      carpetType: "\u0633\u062C\u0627\u062F",
      widthCm: 200,
      lengthCm: 300,
      densityPicks: 48,
      customFormulaFactor: 5e-4,
      customFormulaLabel: "(200 \xD7 300 \xD7 48 \xD7 0.0005) \xF7 1000 = 1.44 \u0628\u0646\u0637/\u0642\u0637\u0639\u0629",
      orderedQty: 250,
      unit: "\u0642\u0637\u0639\u0629",
      buntPerUnit: 1.44
    },
    {
      orderId: insertedOrders[1].id,
      itemCode: "ITM-02",
      productName: "\u0645\u0648\u0643\u064A\u062A \u0627\u0644\u0633\u0646\u062F\u0633 \u0627\u0644\u0641\u0646\u062F\u0642\u064A \u0639\u0631\u0636 400",
      carpetType: "\u0645\u0648\u0643\u064A\u062A",
      widthCm: 400,
      lengthCm: 100,
      densityPicks: 36,
      customFormulaFactor: 6e-4,
      customFormulaLabel: "(400 \xD7 100 \xD7 36 \xD7 0.0006) \xF7 1000 = 0.864 \u0628\u0646\u0637/\u0645\u062A\u0631",
      orderedQty: 600,
      unit: "\u0645\u062A\u0631",
      buntPerUnit: 0.864
    },
    {
      orderId: insertedOrders[2].id,
      itemCode: "ITM-03",
      productName: "\u0633\u062C\u0627\u062F \u0631\u0648\u064A\u0627\u0644 160\xD7230 \u0643\u062B\u0627\u0641\u0629 60",
      carpetType: "\u0633\u062C\u0627\u062F",
      widthCm: 160,
      lengthCm: 230,
      densityPicks: 60,
      customFormulaFactor: 55e-5,
      customFormulaLabel: "(160 \xD7 230 \xD7 60 \xD7 0.00055) \xF7 1000 = 1.2144 \u0628\u0646\u0637/\u0642\u0637\u0639\u0629",
      orderedQty: 180,
      unit: "\u0642\u0637\u0639\u0629",
      buntPerUnit: 1.2144
    }
  ]).returning();
  const insertedWarehouses = await db.insert(warehouses).values([
    { code: "WH-MAIN", nameAr: "\u0645\u062E\u0632\u0646 \u0627\u0644\u062E\u0627\u0645\u0627\u062A \u0627\u0644\u0631\u0626\u064A\u0633\u064A", location: "\u0639\u0646\u0628\u0631 \u0623 - \u0627\u0644\u0645\u0635\u0646\u0639" },
    { code: "WH-CHEM", nameAr: "\u0645\u062E\u0632\u0646 \u0627\u0644\u0644\u0627\u062A\u0643\u0633 \u0648\u0627\u0644\u062A\u0634\u0637\u064A\u0628", location: "\u0639\u0646\u0628\u0631 \u0628 - \u0627\u0644\u062A\u062C\u0647\u064A\u0632" }
  ]).returning();
  const insertedMaterials = await db.insert(rawMaterials).values([
    { sku: "RM-PP-01", nameAr: "\u063A\u0632\u0644 \u0628\u0648\u0644\u064A \u0628\u0631\u0648\u0628\u064A\u0644\u064A\u0646 \u0647\u064A\u062A \u0633\u062A (\u0628\u064A\u062C)", category: "\u062E\u064A\u0648\u0637", unit: "\u0643\u062C\u0645", minStockLevel: 500, currentStock: 2450, warehouseId: insertedWarehouses[0].id, unitCost: 92 },
    { sku: "RM-PP-02", nameAr: "\u063A\u0632\u0644 \u0628\u0648\u0644\u064A \u0628\u0631\u0648\u0628\u064A\u0644\u064A\u0646 \u0641\u0631\u064A\u0633\u064A\u0647 (\u0631\u0645\u0627\u062F\u064A)", category: "\u062E\u064A\u0648\u0637", unit: "\u0643\u062C\u0645", minStockLevel: 400, currentStock: 340, warehouseId: insertedWarehouses[0].id, unitCost: 96 },
    { sku: "RM-JUTE-01", nameAr: "\u062E\u064A\u0637 \u062C\u0648\u062A \u0644\u0644\u0638\u0647\u0631\u064A\u0629 12 \u0644\u064A\u0628\u0631\u0629", category: "\u0638\u0647\u0631\u064A\u0629", unit: "\u0643\u062C\u0645", minStockLevel: 300, currentStock: 1120, warehouseId: insertedWarehouses[0].id, unitCost: 68 },
    { sku: "RM-COT-01", nameAr: "\u062E\u064A\u0637 \u0633\u062F\u0627\u0621 \u0642\u0637\u0646 \u0645\u0628\u0631\u0648\u0645 20/3", category: "\u062E\u064A\u0648\u0637", unit: "\u0643\u062C\u0645", minStockLevel: 250, currentStock: 780, warehouseId: insertedWarehouses[0].id, unitCost: 115 },
    { sku: "RM-LAT-01", nameAr: "\u0644\u0627\u062A\u0643\u0633 \u062A\u062B\u0628\u064A\u062A \u0635\u0646\u0627\u0639\u064A SBR", category: "\u0643\u064A\u0645\u0627\u0648\u064A\u0627\u062A", unit: "\u0644\u062A\u0631", minStockLevel: 600, currentStock: 420, warehouseId: insertedWarehouses[1].id, unitCost: 48 }
  ]).returning();
  const insertedSuppliers = await db.insert(suppliers).values([
    { code: "SUP-01", nameAr: "\u0627\u0644\u0645\u062A\u062D\u062F\u0629 \u0644\u0644\u063A\u0632\u0644 \u0648\u0627\u0644\u062E\u064A\u0648\u0637 \u0627\u0644\u0635\u0646\u0627\u0639\u064A\u0629", contactPerson: "\u0645. \u0633\u0627\u0645\u064A \u0639\u0628\u062F \u0627\u0644\u0644\u0647", phone: "01122334455", address: "\u0627\u0644\u0639\u0627\u0634\u0631 \u0645\u0646 \u0631\u0645\u0636\u0627\u0646" },
    { code: "SUP-02", nameAr: "\u0634\u0631\u0643\u0629 \u0627\u0644\u0631\u0648\u0627\u062F \u0644\u0644\u0643\u064A\u0645\u0627\u0648\u064A\u0627\u062A \u0648\u0627\u0644\u0644\u0627\u062A\u0643\u0633", contactPerson: "\u0623. \u0647\u0627\u0646\u064A \u0641\u0624\u0627\u062F", phone: "01122334466", address: "\u0628\u0631\u062C \u0627\u0644\u0639\u0631\u0628 - \u0627\u0644\u0625\u0633\u0643\u0646\u062F\u0631\u064A\u0629" }
  ]).returning();
  const insertedPO = await db.insert(purchaseOrders).values([
    { poNumber: "PO-2026-014", supplierId: insertedSuppliers[0].id, warehouseId: insertedWarehouses[0].id, orderDate: "2026-11-28", expectedDate: "2026-12-05", status: "ordered", totalAmount: 96e3, notes: "\u062A\u0648\u0631\u064A\u062F \u0639\u0627\u062C\u0644 \u0644\u062A\u0639\u0648\u064A\u0636 \u0645\u062E\u0632\u0648\u0646 \u0627\u0644\u062E\u064A\u0648\u0637 \u0627\u0644\u0631\u0645\u0627\u062F\u064A" }
  ]).returning();
  await db.insert(purchaseOrderItems).values([
    { purchaseOrderId: insertedPO[0].id, materialId: insertedMaterials[1].id, quantityOrdered: 1e3, quantityReceived: 0, unitCost: 96, lineTotal: 96e3 }
  ]);
  await db.insert(inventoryTransactions).values([
    { txNumber: "TX-2026-101", warehouseId: insertedWarehouses[0].id, materialId: insertedMaterials[0].id, txType: "in", quantity: 2600, referenceType: "opening", referenceId: "INIT", reason: "\u0631\u0635\u064A\u062F \u0627\u0641\u062A\u062A\u0627\u062D\u064A \u0645\u0639\u062A\u0645\u062F", txDate: "2026-11-01" },
    { txNumber: "TX-2026-102", warehouseId: insertedWarehouses[0].id, materialId: insertedMaterials[0].id, txType: "out", quantity: 150, referenceType: "order", referenceId: "ORD-2026-001", reason: "\u0635\u0631\u0641 \u062A\u0634\u063A\u064A\u0644 \u0645\u0627\u0643\u064A\u0646\u0629 101 \u0648102", txDate: "2026-12-01" }
  ]);
  const m101 = insertedMachines[0];
  const m102 = insertedMachines[1];
  const m103 = insertedMachines[2];
  const insertedProd = await db.insert(productionEntries).values([
    {
      entryNumber: "PRD-2026-001",
      productionDate: "2026-12-01",
      machineId: m101.id,
      shiftId: shift1.id,
      orderId: insertedOrders[0].id,
      orderItemId: insertedItems[0].id,
      quantityProduced: 26,
      unit: "\u0642\u0637\u0639\u0629",
      operatingHours: 7.5,
      downtimeMinutes: 30,
      downtimeReasonId: insertedReasons[2].id,
      status: "approved",
      isDuplicateCandidate: false,
      duplicateGroupKey: "2026-12-01|101|shift_1",
      notes: "\u0648\u0631\u062F\u064A\u0629 \u0645\u0633\u062A\u0642\u0631\u0629 \u0628\u0645\u0634\u0627\u0631\u0643\u0629 \u0646\u0633\u0627\u062C \u0648\u0645\u0633\u0627\u0639\u062F",
      approvedByUid: "system-seed",
      approvedAt: /* @__PURE__ */ new Date()
    },
    {
      entryNumber: "PRD-2026-002",
      productionDate: "2026-12-02",
      machineId: m102.id,
      shiftId: shift2.id,
      orderId: insertedOrders[1].id,
      orderItemId: insertedItems[1].id,
      quantityProduced: 38,
      unit: "\u0645\u062A\u0631",
      operatingHours: 7,
      downtimeMinutes: 0,
      status: "ready_for_approval",
      isDuplicateCandidate: false,
      duplicateGroupKey: "2026-12-02|102|shift_2",
      notes: "\u0628\u0627\u0646\u062A\u0638\u0627\u0631 \u0627\u0639\u062A\u0645\u0627\u062F \u0645\u0634\u0631\u0641 \u0627\u0644\u0648\u0631\u062F\u064A\u0629"
    },
    {
      entryNumber: "PRD-2026-003",
      productionDate: "2026-12-02",
      machineId: m103.id,
      shiftId: shift1.id,
      orderId: insertedOrders[0].id,
      orderItemId: insertedItems[0].id,
      quantityProduced: 24,
      unit: "\u0642\u0637\u0639\u0629",
      operatingHours: 7.5,
      downtimeMinutes: 30,
      downtimeReasonId: insertedReasons[0].id,
      status: "ready_for_approval",
      isDuplicateCandidate: true,
      duplicateGroupKey: "2026-12-02|103|shift_1",
      notes: "\u0646\u0641\u0633 \u0627\u0644\u062A\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0629 \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u2014 \u0644\u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u064A\u062F\u0648\u064A\u0629"
    },
    {
      entryNumber: "PRD-2026-004",
      productionDate: "2026-12-02",
      machineId: m103.id,
      shiftId: shift1.id,
      orderId: insertedOrders[0].id,
      orderItemId: insertedItems[0].id,
      quantityProduced: 12,
      unit: "\u0642\u0637\u0639\u0629",
      operatingHours: 4,
      downtimeMinutes: 0,
      status: "draft",
      isDuplicateCandidate: true,
      duplicateGroupKey: "2026-12-02|103|shift_1",
      notes: "\u0633\u062C\u0644 \u062B\u0627\u0646\u064D \u0641\u064A \u0646\u0641\u0633 \u0627\u0644\u062A\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0629 \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0629 (\u0642\u064A\u062F \u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629)"
    }
  ]).returning();
  await db.insert(productionParticipants).values([
    {
      productionEntryId: insertedProd[0].id,
      employeeId: insertedEmployees[0].id,
      // محمد حسانين
      participantRole: "weaver",
      hoursWorked: 7.5,
      overtimeHours: 0,
      shareRatio: 0.5,
      attributedQuantity: 13,
      attributedBunt: 18.72
    },
    {
      productionEntryId: insertedProd[0].id,
      employeeId: insertedEmployees[5].id,
      // محمود رجب علي
      participantRole: "assistant",
      hoursWorked: 7.5,
      overtimeHours: 0,
      shareRatio: 0.5,
      attributedQuantity: 13,
      attributedBunt: 18.72
    },
    {
      productionEntryId: insertedProd[1].id,
      employeeId: insertedEmployees[2].id,
      // محمد نبيل
      participantRole: "weaver",
      hoursWorked: 7,
      overtimeHours: 1,
      shareRatio: 0.5,
      attributedQuantity: 19,
      attributedBunt: 16.416
    },
    {
      productionEntryId: insertedProd[1].id,
      employeeId: insertedEmployees[7].id,
      // كريم طارق سعد
      participantRole: "assistant",
      hoursWorked: 7,
      overtimeHours: 1,
      shareRatio: 0.5,
      attributedQuantity: 19,
      attributedBunt: 16.416
    },
    {
      productionEntryId: insertedProd[2].id,
      employeeId: insertedEmployees[1].id,
      // محمد حمدي محمد سليمان
      participantRole: "weaver",
      hoursWorked: 7.5,
      overtimeHours: 0,
      shareRatio: 1,
      attributedQuantity: 24,
      attributedBunt: 34.56
    }
  ]);
  await db.insert(buntCalculations).values([
    {
      calculationNumber: "BNT-2026-001",
      productionEntryId: insertedProd[0].id,
      orderItemId: insertedItems[0].id,
      widthCm: 200,
      lengthCm: 300,
      densityPicks: 48,
      formulaFactor: 5e-4,
      quantityProduced: 26,
      calculatedBunt: 37.44,
      status: "approved",
      reviewNotes: "\u0645\u0637\u0627\u0628\u0642 \u0644\u0645\u0639\u0627\u062F\u0644\u0629 \u0627\u0644\u0637\u0644\u0628\u064A\u0629",
      reviewedByUid: "system-seed",
      reviewedAt: /* @__PURE__ */ new Date(),
      approvedByUid: "system-seed",
      approvedAt: /* @__PURE__ */ new Date()
    },
    {
      calculationNumber: "BNT-2026-002",
      productionEntryId: insertedProd[1].id,
      orderItemId: insertedItems[1].id,
      widthCm: 400,
      lengthCm: 100,
      densityPicks: 36,
      formulaFactor: 6e-4,
      quantityProduced: 38,
      calculatedBunt: 32.832,
      status: "reviewed",
      reviewNotes: "\u062A\u0645\u062A \u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0648\u062C\u0627\u0647\u0632 \u0644\u0644\u0627\u0639\u062A\u0645\u0627\u062F",
      reviewedByUid: "system-seed",
      reviewedAt: /* @__PURE__ */ new Date()
    }
  ]);
  await db.insert(cuttingEntries).values([
    {
      cuttingNumber: "CUT-2026-001",
      cuttingDate: "2026-12-02",
      orderId: insertedOrders[0].id,
      orderItemId: insertedItems[0].id,
      operatorEmployeeId: insertedEmployees[10].id,
      cutQuantity: 20,
      wasteQuantity: 0.5,
      unit: "\u0642\u0637\u0639\u0629",
      status: "completed",
      notes: "\u0642\u0635 \u0648\u062A\u0634\u0637\u064A\u0628 \u0627\u0644\u062F\u0641\u0639\u0629 \u0627\u0644\u0623\u0648\u0644\u0649 \u0645\u0646 ORD-2026-001"
    }
  ]);
  await db.insert(attendanceRecords).values([
    {
      employeeId: insertedEmployees[0].id,
      workDate: "2026-12-01",
      shiftId: shift1.id,
      machineId: m101.id,
      status: "present",
      regularHours: 8,
      overtimeHours: 0,
      downtimeMinutes: 30
    },
    {
      employeeId: insertedEmployees[2].id,
      workDate: "2026-12-02",
      shiftId: shift2.id,
      machineId: m102.id,
      transferredFromMachineId: m101.id,
      status: "present",
      regularHours: 7,
      overtimeHours: 1,
      downtimeMinutes: 0,
      notes: "\u062A\u0646\u0642\u0644 \u0645\u0646 \u0645\u0627\u0643\u064A\u0646\u0629 101 \u0625\u0644\u0649 102 \u0645\u0639 \u0633\u0627\u0639\u0629 \u0625\u0636\u0627\u0641\u064A"
    }
  ]);
  await db.insert(auditLogs).values([
    {
      actorUid: "system-seed",
      actorEmail: "system@sondos-erp.local",
      actorRole: "admin",
      action: "SYSTEM_SEED",
      tableName: "all_tables",
      recordId: "baseline-v2",
      summaryAr: "\u062A\u0647\u064A\u0626\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0623\u0633\u0627\u0633\u064A\u0629 \u0644\u0645\u0635\u0646\u0639 \u0627\u0644\u0633\u0646\u062F\u0633 (\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0627\u062A 101\u2013110\u060C \u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A\u060C \u0627\u0644\u0623\u062F\u0648\u0627\u0631 \u0627\u0644\u0640 8\u060C \u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0627\u062A \u0627\u0644\u0640 41)",
      afterData: JSON.stringify({ machines: 10, shifts: 3, roles: 8, permissions: 41 })
    }
  ]);
}

// src/middleware/auth.ts
var VALID_ROLES = /* @__PURE__ */ new Set([
  "admin",
  "factory_manager",
  "production_manager",
  "shift_supervisor",
  "cutting_operator",
  "warehouse_manager",
  "hr_manager",
  "viewer"
]);
async function syncUserProfileAndRole(decoded, previewHeader) {
  await ensureSeeded();
  const email = decoded.email || `${decoded.uid}@user.local`;
  const displayName = decoded.name || email.split("@")[0] || "\u0645\u0633\u062A\u062E\u062F\u0645 \u0627\u0644\u0646\u0638\u0627\u0645";
  const upserted = await db.insert(profiles).values({
    uid: decoded.uid,
    email,
    fullName: displayName,
    isActive: true
  }).onConflictDoUpdate({
    target: profiles.uid,
    set: {
      email,
      updatedAt: /* @__PURE__ */ new Date()
    }
  }).returning();
  const profile = upserted[0];
  const existingUserRoles = await db.select({
    roleId: appRoles.id,
    roleCode: appRoles.code,
    roleNameAr: appRoles.nameAr
  }).from(userRoles).innerJoin(appRoles, eq(userRoles.roleId, appRoles.id)).where(eq(userRoles.profileId, profile.id));
  let actualRole = "viewer";
  let actualRoleNameAr = "\u0645\u0631\u0627\u0642\u0628 (\u0644\u0644\u0642\u0631\u0627\u0621\u0629 \u0641\u0642\u0637)";
  let actualRoleId = null;
  if (existingUserRoles.length > 0) {
    actualRole = existingUserRoles[0].roleCode;
    actualRoleNameAr = existingUserRoles[0].roleNameAr;
    actualRoleId = existingUserRoles[0].roleId;
  } else {
    const totalProfiles = await db.select({ value: count2() }).from(profiles);
    const isFirstUser = (totalProfiles[0]?.value ?? 0) <= 1;
    const targetCode = isFirstUser ? "admin" : "viewer";
    const roleRows = await db.select().from(appRoles).where(eq(appRoles.code, targetCode));
    if (roleRows[0]) {
      await db.insert(userRoles).values({
        profileId: profile.id,
        roleId: roleRows[0].id,
        assignedByUid: "system-bootstrap"
      });
      actualRole = roleRows[0].code;
      actualRoleNameAr = roleRows[0].nameAr;
      actualRoleId = roleRows[0].id;
    }
  }
  let effectiveRole = actualRole;
  let effectiveRoleNameAr = actualRoleNameAr;
  let isPreviewing = false;
  if (actualRole === "admin" && previewHeader && VALID_ROLES.has(previewHeader) && previewHeader !== actualRole) {
    effectiveRole = previewHeader;
    isPreviewing = true;
    const previewRoleRows = await db.select().from(appRoles).where(eq(appRoles.code, effectiveRole));
    if (previewRoleRows[0]) {
      effectiveRoleNameAr = previewRoleRows[0].nameAr;
      actualRoleId = previewRoleRows[0].id;
    }
  }
  let effectivePerms = [];
  if (actualRoleId) {
    const dbPerms = await db.select({ code: permissions.code }).from(rolePermissions).innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)).where(eq(rolePermissions.roleId, actualRoleId));
    effectivePerms = dbPerms.map((p) => p.code);
  }
  if (effectivePerms.length === 0) {
    effectivePerms = ROLE_PERMISSION_MAP[effectiveRole] ?? [];
  }
  return {
    uid: decoded.uid,
    email,
    fullName: profile.fullName,
    profileId: profile.id,
    actualRole,
    effectiveRole,
    effectiveRoleNameAr,
    permissions: effectivePerms,
    isPreviewing
  };
}
var requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "\u063A\u064A\u0631 \u0645\u0635\u0631\u062D: \u064A\u0631\u062C\u0649 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644 \u0623\u0648\u0644\u064B\u0627" });
  }
  const token = authHeader.split("Bearer ")[1];
  let decodedToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    return res.status(401).json({ error: "\u063A\u064A\u0631 \u0645\u0635\u0631\u062D: \u062C\u0644\u0633\u0629 \u0627\u0644\u062F\u062E\u0648\u0644 \u0645\u0646\u062A\u0647\u064A\u0629 \u0623\u0648 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629" });
  }
  try {
    req.firebaseUser = decodedToken;
    const previewHeader = typeof req.headers["x-preview-role"] === "string" ? req.headers["x-preview-role"] : void 0;
    req.authContext = await syncUserProfileAndRole(decodedToken, previewHeader);
    next();
  } catch (error) {
    const pgCode = error?.code;
    console.error("Database error during auth sync:", error);
    if (pgCode === "42P01") {
      return res.status(500).json({
        error: "\u062C\u062F\u0627\u0648\u0644 \u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u063A\u064A\u0631 \u0645\u0647\u064A\u0623\u0629 \u0628\u0639\u062F. \u064A\u0631\u062C\u0649 \u062A\u0634\u063A\u064A\u0644 \u0623\u0645\u0631 \u062F\u0641\u0639 \u0627\u0644\u0645\u062E\u0637\u0637 (npx drizzle-kit push) \u0639\u0644\u0649 \u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A."
      });
    }
    return res.status(500).json({
      error: "\u062A\u0639\u0630\u0631 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A. \u062A\u0623\u0643\u062F \u0645\u0646 \u0635\u062D\u0629 \u0631\u0627\u0628\u0637 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 DATABASE_URL \u0648\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0648\u0635\u0648\u0644 \u0627\u0644\u0634\u0628\u0643\u064A."
    });
  }
};
var requirePermission = (permissionCode) => {
  return (req, res, next) => {
    const ctx = req.authContext;
    if (!ctx) {
      return res.status(401).json({ error: "\u063A\u064A\u0631 \u0645\u0635\u0631\u062D" });
    }
    if (!ctx.permissions.includes(permissionCode)) {
      return res.status(403).json({
        error: `\u0644\u064A\u0633 \u0644\u062F\u064A\u0643 \u0635\u0644\u0627\u062D\u064A\u0629 \u062A\u0646\u0641\u064A\u0630 \u0647\u0630\u0627 \u0627\u0644\u0625\u062C\u0631\u0627\u0621 (${permissionCode})`,
        requiredPermission: permissionCode
      });
    }
    next();
  };
};

// src/server/routes.ts
var apiRouter = Router();
function computeBuntPerUnit(widthCm, lengthCm, densityPicks, factor) {
  const val = widthCm * lengthCm * densityPicks * factor / 1e3;
  return Number(val.toFixed(4));
}
apiRouter.get("/me", requireAuth, async (req, res) => {
  res.json({
    user: req.authContext,
    roles: APP_ROLES
  });
});
apiRouter.get("/dashboard", requireAuth, requirePermission("dashboard.view"), async (_req, res) => {
  try {
    const [allMachines, allShifts, allProd, allBunt, allOrders, allMaterials, allAudit] = await Promise.all([
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(shifts).orderBy(shifts.code),
      db.select().from(productionEntries).orderBy(desc(productionEntries.id)),
      db.select().from(buntCalculations).orderBy(desc(buntCalculations.id)),
      db.select().from(orders).orderBy(desc(orders.id)),
      db.select().from(rawMaterials),
      db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(8)
    ]);
    const nonReversedProd = allProd.filter((p) => p.status !== "reversed");
    const totalProduced = nonReversedProd.reduce((sum, p) => sum + Number(p.quantityProduced || 0), 0);
    const approvedProdCount = nonReversedProd.filter((p) => p.status === "approved").length;
    const pendingApprovalCount = nonReversedProd.filter((p) => p.status === "ready_for_approval").length;
    const duplicateFlaggedCount = nonReversedProd.filter((p) => p.isDuplicateCandidate).length;
    const totalApprovedBunt = allBunt.filter((b) => b.status === "approved").reduce((sum, b) => sum + Number(b.calculatedBunt || 0), 0);
    const lowStockMaterials = allMaterials.filter((m) => Number(m.currentStock) <= Number(m.minStockLevel));
    const activeMachines = allMachines.filter((m) => m.status === "active");
    res.json({
      kpis: {
        totalProduced: Number(totalProduced.toFixed(2)),
        totalApprovedBunt: Number(totalApprovedBunt.toFixed(2)),
        activeMachinesCount: activeMachines.length,
        totalMachinesCount: allMachines.length,
        pendingApprovalCount,
        approvedProdCount,
        duplicateFlaggedCount,
        activeOrdersCount: allOrders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length,
        lowStockCount: lowStockMaterials.length
      },
      machines: allMachines,
      shifts: allShifts,
      recentProduction: nonReversedProd.slice(0, 6),
      lowStockMaterials,
      recentAudit: allAudit
    });
  } catch (error) {
    console.error("Dashboard error:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062D\u0645\u064A\u0644 \u0628\u064A\u0627\u0646\u0627\u062A \u0644\u0648\u062D\u0629 \u0627\u0644\u062A\u062D\u0643\u0645" });
  }
});
apiRouter.get("/customers", requireAuth, requirePermission("customers.view"), async (_req, res) => {
  try {
    const rows = await db.select().from(customers).orderBy(desc(customers.id));
    res.json(rows);
  } catch (error) {
    console.error("Fetch customers failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0627\u0644\u0639\u0645\u0644\u0627\u0621" });
  }
});
apiRouter.post("/customers", requireAuth, requirePermission("customers.create"), async (req, res) => {
  try {
    const { nameAr, phone, email, address, notes } = req.body;
    if (!nameAr || !String(nameAr).trim()) {
      return res.status(400).json({ error: "\u0627\u0633\u0645 \u0627\u0644\u0639\u0645\u064A\u0644 \u0645\u0637\u0644\u0648\u0628" });
    }
    const code = `CUS-${Date.now().toString().slice(-5)}`;
    const inserted = await db.insert(customers).values({
      code,
      nameAr: String(nameAr).trim(),
      phone: String(phone || ""),
      email: String(email || ""),
      address: String(address || ""),
      notes: String(notes || "")
    }).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "customers",
      recordId: inserted[0].id,
      summaryAr: `\u0625\u0636\u0627\u0641\u0629 \u0639\u0645\u064A\u0644 \u062C\u062F\u064A\u062F: ${inserted[0].nameAr}`,
      afterData: inserted[0]
    });
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error("Create customer failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0625\u0636\u0627\u0641\u0629 \u0627\u0644\u0639\u0645\u064A\u0644" });
  }
});
apiRouter.patch("/customers/:id", requireAuth, requirePermission("customers.manage"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(customers).where(eq2(customers.id, id));
    if (!existing[0]) return res.status(404).json({ error: "\u0627\u0644\u0639\u0645\u064A\u0644 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    const { nameAr, phone, email, address, isActive, notes } = req.body;
    const updated = await db.update(customers).set({
      nameAr: nameAr !== void 0 ? String(nameAr).trim() : existing[0].nameAr,
      phone: phone !== void 0 ? String(phone) : existing[0].phone,
      email: email !== void 0 ? String(email) : existing[0].email,
      address: address !== void 0 ? String(address) : existing[0].address,
      isActive: isActive !== void 0 ? Boolean(isActive) : existing[0].isActive,
      notes: notes !== void 0 ? String(notes) : existing[0].notes
    }).where(eq2(customers.id, id)).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "UPDATE",
      tableName: "customers",
      recordId: id,
      summaryAr: `\u062A\u062D\u062F\u064A\u062B \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0639\u0645\u064A\u0644: ${updated[0].nameAr}`,
      beforeData: existing[0],
      afterData: updated[0]
    });
    res.json(updated[0]);
  } catch (error) {
    console.error("Update customer failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062D\u062F\u064A\u062B \u0627\u0644\u0639\u0645\u064A\u0644" });
  }
});
apiRouter.get("/orders", requireAuth, requirePermission("orders.view"), async (_req, res) => {
  try {
    const [allOrders, allItems, allCustomers] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.id)),
      db.select().from(orderItems),
      db.select({ id: customers.id, nameAr: customers.nameAr, code: customers.code }).from(customers)
    ]);
    const custMap = new Map(allCustomers.map((c) => [c.id, c]));
    const enriched = allOrders.map((o) => ({
      ...o,
      customerName: custMap.get(o.customerId)?.nameAr ?? "\u0639\u0645\u064A\u0644",
      items: allItems.filter((i) => i.orderId === o.id)
    }));
    res.json({ orders: enriched, customers: allCustomers });
  } catch (error) {
    console.error("Fetch orders failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0627\u0644\u0637\u0644\u0628\u064A\u0627\u062A" });
  }
});
apiRouter.post("/orders", requireAuth, requirePermission("orders.create"), async (req, res) => {
  try {
    const { customerId, orderDate, dueDate, notes, items } = req.body;
    if (!customerId || !orderDate || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "\u064A\u0631\u062C\u0649 \u062A\u062D\u062F\u064A\u062F \u0627\u0644\u0639\u0645\u064A\u0644 \u0648\u0627\u0644\u062A\u0627\u0631\u064A\u062E \u0648\u0628\u0646\u062F \u0648\u0627\u062D\u062F \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644" });
    }
    const orderNumber = `ORD-${(/* @__PURE__ */ new Date()).getFullYear()}-${Date.now().toString().slice(-4)}`;
    const created = await db.transaction(async (tx) => {
      const [ord] = await tx.insert(orders).values({
        orderNumber,
        customerId: Number(customerId),
        orderDate: String(orderDate),
        dueDate: String(dueDate || ""),
        status: "confirmed",
        notes: String(notes || ""),
        createdByUid: req.authContext.uid
      }).returning();
      const itemRows = items.map((it, idx) => {
        const widthCm = Number(it.widthCm || 200);
        const lengthCm = Number(it.lengthCm || 300);
        const densityPicks = Number(it.densityPicks || 48);
        const factor = Number(it.customFormulaFactor || 5e-4);
        const buntPerUnit = computeBuntPerUnit(widthCm, lengthCm, densityPicks, factor);
        return {
          orderId: ord.id,
          itemCode: `ITM-${String(idx + 1).padStart(2, "0")}`,
          productName: String(it.productName || "\u0635\u0646\u0641 \u0633\u062C\u0627\u062F"),
          carpetType: String(it.carpetType || "\u0633\u062C\u0627\u062F"),
          widthCm,
          lengthCm,
          densityPicks,
          customFormulaFactor: factor,
          customFormulaLabel: `(${widthCm} \xD7 ${lengthCm} \xD7 ${densityPicks} \xD7 ${factor}) \xF7 1000 = ${buntPerUnit}`,
          orderedQty: Number(it.orderedQty || 1),
          unit: String(it.unit || "\u0642\u0637\u0639\u0629"),
          buntPerUnit,
          notes: String(it.notes || "")
        };
      });
      const insertedItems = await tx.insert(orderItems).values(itemRows).returning();
      return { ...ord, items: insertedItems };
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "orders",
      recordId: created.id,
      summaryAr: `\u0625\u0646\u0634\u0627\u0621 \u0637\u0644\u0628\u064A\u0629 \u062C\u062F\u064A\u062F\u0629 ${created.orderNumber} \u0645\u0639 \u0645\u0639\u0627\u062F\u0644\u0627\u062A \u0627\u0644\u0628\u0646\u0637`,
      afterData: created
    });
    res.status(201).json(created);
  } catch (error) {
    console.error("Create order failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u0637\u0644\u0628\u064A\u0629" });
  }
});
apiRouter.patch("/orders/:id/status", requireAuth, requirePermission("orders.manage"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status, notes } = req.body;
    const validStatuses = ["draft", "confirmed", "in_production", "cutting", "ready", "delivered", "cancelled"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: "\u062D\u0627\u0644\u0629 \u0627\u0644\u0637\u0644\u0628\u064A\u0629 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629" });
    }
    const existing = await db.select().from(orders).where(eq2(orders.id, id));
    if (!existing[0]) return res.status(404).json({ error: "\u0627\u0644\u0637\u0644\u0628\u064A\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629" });
    const updated = await db.update(orders).set({
      status,
      notes: notes !== void 0 ? String(notes) : existing[0].notes,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(orders.id, id)).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "STATUS_CHANGE",
      tableName: "orders",
      recordId: id,
      summaryAr: `\u062A\u063A\u064A\u064A\u0631 \u062D\u0627\u0644\u0629 \u0627\u0644\u0637\u0644\u0628\u064A\u0629 ${existing[0].orderNumber} \u0625\u0644\u0649 ${status}`,
      beforeData: existing[0],
      afterData: updated[0]
    });
    res.json(updated[0]);
  } catch (error) {
    console.error("Order status change failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062D\u062F\u064A\u062B \u062D\u0627\u0644\u0629 \u0627\u0644\u0637\u0644\u0628\u064A\u0629" });
  }
});
apiRouter.get("/machines", requireAuth, requirePermission("machines.view"), async (_req, res) => {
  try {
    const [allMachines, allShifts, allReasons] = await Promise.all([
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(shifts).orderBy(shifts.code),
      db.select().from(downtimeReasons).orderBy(downtimeReasons.id)
    ]);
    res.json({ machines: allMachines, shifts: allShifts, downtimeReasons: allReasons });
  } catch (error) {
    console.error("Fetch machines failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0627\u062A \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0627\u062A" });
  }
});
apiRouter.patch("/machines/:id", requireAuth, requirePermission("machines.manage"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(machines).where(eq2(machines.id, id));
    if (!existing[0]) return res.status(404).json({ error: "\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629" });
    const { status, model, maxWidthCm, notes } = req.body;
    const updated = await db.update(machines).set({
      status: status || existing[0].status,
      model: model !== void 0 ? String(model) : existing[0].model,
      maxWidthCm: maxWidthCm !== void 0 ? Number(maxWidthCm) : existing[0].maxWidthCm,
      notes: notes !== void 0 ? String(notes) : existing[0].notes,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(machines.id, id)).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "UPDATE",
      tableName: "machines",
      recordId: id,
      summaryAr: `\u062A\u062D\u062F\u064A\u062B \u062D\u0627\u0644\u0629 \u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0629 ${existing[0].machineNumber} \u0625\u0644\u0649 ${updated[0].status}`,
      beforeData: existing[0],
      afterData: updated[0]
    });
    res.json(updated[0]);
  } catch (error) {
    console.error("Update machine failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062D\u062F\u064A\u062B \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0629" });
  }
});
apiRouter.patch("/shifts/:id", requireAuth, requirePermission("shifts.manage"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(shifts).where(eq2(shifts.id, id));
    if (!existing[0]) return res.status(404).json({ error: "\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629" });
    const { durationHours, targetBunt, startTime, endTime } = req.body;
    const updated = await db.update(shifts).set({
      durationHours: durationHours !== void 0 ? Number(durationHours) : existing[0].durationHours,
      targetBunt: targetBunt !== void 0 ? Number(targetBunt) : existing[0].targetBunt,
      startTime: startTime || existing[0].startTime,
      endTime: endTime || existing[0].endTime
    }).where(eq2(shifts.id, id)).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "UPDATE",
      tableName: "shifts",
      recordId: id,
      summaryAr: `\u062A\u062D\u062F\u064A\u062B \u0625\u0639\u062F\u0627\u062F\u0627\u062A ${existing[0].nameAr}`,
      beforeData: existing[0],
      afterData: updated[0]
    });
    res.json(updated[0]);
  } catch (error) {
    console.error("Update shift failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062D\u062F\u064A\u062B \u0627\u0644\u0648\u0631\u062F\u064A\u0629" });
  }
});
apiRouter.post("/downtime-reasons", requireAuth, requirePermission("machines.manage"), async (req, res) => {
  try {
    const { nameAr, category } = req.body;
    if (!nameAr || !String(nameAr).trim()) return res.status(400).json({ error: "\u0627\u0633\u0645 \u0633\u0628\u0628 \u0627\u0644\u062A\u0648\u0642\u0641 \u0645\u0637\u0644\u0648\u0628" });
    const code = `DT-${Date.now().toString().slice(-4)}`;
    const inserted = await db.insert(downtimeReasons).values({ code, nameAr: String(nameAr).trim(), category: String(category || "mechanical") }).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "downtime_reasons",
      recordId: inserted[0].id,
      summaryAr: `\u0625\u0636\u0627\u0641\u0629 \u0633\u0628\u0628 \u062A\u0648\u0642\u0641 \u062C\u062F\u064A\u062F: ${inserted[0].nameAr}`,
      afterData: inserted[0]
    });
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error("Create downtime reason failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0625\u0636\u0627\u0641\u0629 \u0633\u0628\u0628 \u0627\u0644\u062A\u0648\u0642\u0641" });
  }
});
apiRouter.get("/employees/reference", requireAuth, async (req, res) => {
  const perms = req.authContext.permissions;
  if (!perms.includes("production.view") && !perms.includes("cutting.view") && !perms.includes("employees.view")) {
    return res.status(403).json({ error: "\u063A\u064A\u0631 \u0645\u0635\u0631\u062D \u0628\u0627\u0644\u0648\u0635\u0648\u0644 \u0644\u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u0637\u0627\u0642\u0645" });
  }
  try {
    const list = await db.select({ id: employees.id, code: employees.code, fullName: employees.fullName, roleType: employees.roleType, isActive: employees.isActive }).from(employees).orderBy(employees.id);
    res.json(list);
  } catch (error) {
    console.error("Fetch employee reference failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646" });
  }
});
apiRouter.get("/employees", requireAuth, requirePermission("employees.view"), async (_req, res) => {
  try {
    const [allEmployees, allRoles, allShifts, allMachines, allAttendance] = await Promise.all([
      db.select().from(employees).orderBy(employees.id),
      db.select().from(employeeRoles),
      db.select().from(shifts),
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(attendanceRecords).orderBy(desc(attendanceRecords.id)).limit(100)
    ]);
    res.json({
      employees: allEmployees,
      employeeRoles: allRoles,
      shifts: allShifts,
      machines: allMachines,
      attendance: allAttendance
    });
  } catch (error) {
    console.error("Fetch employees failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646 \u0648\u0627\u0644\u062D\u0636\u0648\u0631" });
  }
});
apiRouter.post("/employees", requireAuth, requirePermission("employees.create"), async (req, res) => {
  try {
    const { fullName, roleType, phone, defaultShiftId, notes } = req.body;
    const exactName = String(fullName || "").trim();
    if (!exactName) return res.status(400).json({ error: "\u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0643\u0627\u0645\u0644 \u0645\u0637\u0644\u0648\u0628" });
    const existingExact = await db.select().from(employees).where(eq2(employees.fullName, exactName));
    if (existingExact[0]) {
      return res.status(409).json({ error: "\u064A\u0648\u062C\u062F \u0645\u0648\u0638\u0641 \u0645\u0633\u062C\u0644 \u0628\u0647\u0630\u0627 \u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0645\u0637\u0627\u0628\u0642 \u062A\u0645\u0627\u0645\u064B\u0627 \u0628\u0627\u0644\u0641\u0639\u0644" });
    }
    const roleRows = await db.select().from(employeeRoles).where(eq2(employeeRoles.code, String(roleType || "weaver")));
    const code = `EMP-${Date.now().toString().slice(-5)}`;
    const inserted = await db.insert(employees).values({
      code,
      fullName: exactName,
      roleId: roleRows[0]?.id ?? null,
      roleType: String(roleType || "weaver"),
      phone: String(phone || ""),
      defaultShiftId: defaultShiftId ? Number(defaultShiftId) : null,
      notes: String(notes || "")
    }).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "employees",
      recordId: inserted[0].id,
      summaryAr: `\u0625\u0636\u0627\u0641\u0629 \u0645\u0648\u0638\u0641 \u062C\u062F\u064A\u062F: ${inserted[0].fullName}`,
      afterData: inserted[0]
    });
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error("Create employee failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0625\u0636\u0627\u0641\u0629 \u0627\u0644\u0645\u0648\u0638\u0641" });
  }
});
apiRouter.patch("/employees/:id", requireAuth, requirePermission("employees.update"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(employees).where(eq2(employees.id, id));
    if (!existing[0]) return res.status(404).json({ error: "\u0627\u0644\u0645\u0648\u0638\u0641 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    const { roleType, phone, defaultShiftId, isActive, notes } = req.body;
    const updated = await db.update(employees).set({
      roleType: roleType || existing[0].roleType,
      phone: phone !== void 0 ? String(phone) : existing[0].phone,
      defaultShiftId: defaultShiftId !== void 0 ? defaultShiftId ? Number(defaultShiftId) : null : existing[0].defaultShiftId,
      isActive: isActive !== void 0 ? Boolean(isActive) : existing[0].isActive,
      notes: notes !== void 0 ? String(notes) : existing[0].notes
    }).where(eq2(employees.id, id)).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "UPDATE",
      tableName: "employees",
      recordId: id,
      summaryAr: `\u062A\u062D\u062F\u064A\u062B \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0648\u0638\u0641: ${existing[0].fullName}`,
      beforeData: existing[0],
      afterData: updated[0]
    });
    res.json(updated[0]);
  } catch (error) {
    console.error("Update employee failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062D\u062F\u064A\u062B \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0648\u0638\u0641" });
  }
});
apiRouter.post("/attendance", requireAuth, requirePermission("attendance.manage"), async (req, res) => {
  try {
    const { employeeId, workDate, shiftId, machineId, transferredFromMachineId, status, regularHours, overtimeHours, downtimeMinutes, notes } = req.body;
    if (!employeeId || !workDate || !shiftId) {
      return res.status(400).json({ error: "\u0627\u0644\u0645\u0648\u0638\u0641 \u0648\u0627\u0644\u062A\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u062D\u0642\u0648\u0644 \u0645\u0637\u0644\u0648\u0628\u0629" });
    }
    const inserted = await db.insert(attendanceRecords).values({
      employeeId: Number(employeeId),
      workDate: String(workDate),
      shiftId: Number(shiftId),
      machineId: machineId ? Number(machineId) : null,
      transferredFromMachineId: transferredFromMachineId ? Number(transferredFromMachineId) : null,
      status: String(status || "present"),
      regularHours: Number(regularHours ?? 8),
      overtimeHours: Number(overtimeHours ?? 0),
      downtimeMinutes: Number(downtimeMinutes ?? 0),
      notes: String(notes || ""),
      createdByUid: req.authContext.uid
    }).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "attendance_records",
      recordId: inserted[0].id,
      summaryAr: `\u062A\u0633\u062C\u064A\u0644 \u062D\u0636\u0648\u0631 \u0648\u0631\u062F\u064A\u0629 \u0628\u062A\u0627\u0631\u064A\u062E ${workDate}`,
      afterData: inserted[0]
    });
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error("Create attendance failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062D\u0636\u0648\u0631" });
  }
});
apiRouter.get("/production", requireAuth, requirePermission("production.view"), async (_req, res) => {
  try {
    const [entries, participants, allMachines, allShifts, allOrders, allItems, allReasons, allEmployees] = await Promise.all([
      db.select().from(productionEntries).orderBy(desc(productionEntries.id)),
      db.select().from(productionParticipants),
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(shifts).orderBy(shifts.code),
      db.select().from(orders),
      db.select().from(orderItems),
      db.select().from(downtimeReasons),
      db.select({ id: employees.id, code: employees.code, fullName: employees.fullName, roleType: employees.roleType }).from(employees)
    ]);
    const empMap = new Map(allEmployees.map((e) => [e.id, e]));
    const machineMap = new Map(allMachines.map((m) => [m.id, m]));
    const shiftMap = new Map(allShifts.map((s) => [s.id, s]));
    const orderMap = new Map(allOrders.map((o) => [o.id, o]));
    const itemMap = new Map(allItems.map((i) => [i.id, i]));
    const reasonMap = new Map(allReasons.map((r) => [r.id, r]));
    const enriched = entries.map((e) => {
      const entryParticipants = participants.filter((p) => p.productionEntryId === e.id).map((p) => ({
        ...p,
        employeeName: empMap.get(p.employeeId)?.fullName ?? "\u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641"
      }));
      const criteria = {
        hasQuantity: Number(e.quantityProduced) > 0,
        hasOrderLink: Boolean(e.orderId && e.orderItemId),
        hasCrew: entryParticipants.length > 0,
        hasHours: Number(e.operatingHours) > 0
      };
      return {
        ...e,
        machineNumber: machineMap.get(e.machineId)?.machineNumber ?? "",
        shiftName: shiftMap.get(e.shiftId)?.nameAr ?? "",
        orderNumber: e.orderId ? orderMap.get(e.orderId)?.orderNumber ?? "" : "",
        productName: e.orderItemId ? itemMap.get(e.orderItemId)?.productName ?? "" : "",
        buntPerUnit: e.orderItemId ? itemMap.get(e.orderItemId)?.buntPerUnit ?? 0 : 0,
        downtimeReasonName: e.downtimeReasonId ? reasonMap.get(e.downtimeReasonId)?.nameAr ?? "" : "",
        participants: entryParticipants,
        criteria
      };
    });
    res.json({
      entries: enriched,
      machines: allMachines,
      shifts: allShifts,
      orders: allOrders.map((o) => ({ ...o, items: allItems.filter((i) => i.orderId === o.id) })),
      downtimeReasons: allReasons,
      employees: allEmployees
    });
  } catch (error) {
    console.error("Fetch production failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0633\u062C\u0644\u0627\u062A \u0627\u0644\u0625\u0646\u062A\u0627\u062C" });
  }
});
apiRouter.post("/production", requireAuth, requirePermission("production.create"), async (req, res) => {
  try {
    const {
      productionDate,
      machineId,
      shiftId,
      orderId,
      orderItemId,
      quantityProduced,
      operatingHours,
      downtimeMinutes,
      downtimeReasonId,
      notes,
      participants
    } = req.body;
    if (!productionDate || !machineId || !shiftId) {
      return res.status(400).json({ error: "\u0627\u0644\u062A\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0629 \u0648\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u062D\u0642\u0648\u0644 \u0623\u0633\u0627\u0633\u064A\u0629 \u0645\u0637\u0644\u0648\u0628\u0629" });
    }
    const [machineRow] = await db.select().from(machines).where(eq2(machines.id, Number(machineId)));
    const [shiftRow] = await db.select().from(shifts).where(eq2(shifts.id, Number(shiftId)));
    if (!machineRow || !shiftRow) {
      return res.status(400).json({ error: "\u0627\u0644\u0645\u0627\u0643\u064A\u0646\u0629 \u0623\u0648 \u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u0627\u0644\u0645\u062D\u062F\u062F\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629" });
    }
    const duplicateGroupKey = `${productionDate}|${machineRow.machineNumber}|${shiftRow.code}`;
    const existingSameGroup = await db.select().from(productionEntries).where(eq2(productionEntries.duplicateGroupKey, duplicateGroupKey));
    const activeSameGroup = existingSameGroup.filter((r) => r.status !== "reversed");
    const isDuplicateCandidate = activeSameGroup.length > 0;
    const qty = Number(quantityProduced || 0);
    const opHours = Number(operatingHours || 0);
    const crewList = Array.isArray(participants) ? participants : [];
    let unit = "\u0642\u0637\u0639\u0629";
    let buntPerUnit = 0;
    if (orderItemId) {
      const [itemRow] = await db.select().from(orderItems).where(eq2(orderItems.id, Number(orderItemId)));
      if (itemRow) {
        unit = itemRow.unit;
        buntPerUnit = itemRow.buntPerUnit;
      }
    }
    const all4Met = qty > 0 && Boolean(orderId && orderItemId) && crewList.length > 0 && opHours > 0;
    const status = all4Met ? "ready_for_approval" : "draft";
    const entryNumber = `PRD-${(/* @__PURE__ */ new Date()).getFullYear()}-${Date.now().toString().slice(-5)}`;
    const created = await db.transaction(async (tx) => {
      if (isDuplicateCandidate) {
        const idsToFlag = activeSameGroup.map((r) => r.id);
        await tx.update(productionEntries).set({ isDuplicateCandidate: true }).where(inArray(productionEntries.id, idsToFlag));
      }
      const [entry] = await tx.insert(productionEntries).values({
        entryNumber,
        productionDate: String(productionDate),
        machineId: Number(machineId),
        shiftId: Number(shiftId),
        orderId: orderId ? Number(orderId) : null,
        orderItemId: orderItemId ? Number(orderItemId) : null,
        quantityProduced: qty,
        unit,
        operatingHours: opHours,
        downtimeMinutes: Number(downtimeMinutes || 0),
        downtimeReasonId: downtimeReasonId ? Number(downtimeReasonId) : null,
        status,
        isDuplicateCandidate,
        duplicateGroupKey,
        notes: String(notes || ""),
        createdByUid: req.authContext.uid
      }).returning();
      if (crewList.length > 0) {
        const n = crewList.length;
        const shareRatio = Number((1 / n).toFixed(4));
        const totalBunt = qty * buntPerUnit;
        const participantRows = crewList.map((p) => ({
          productionEntryId: entry.id,
          employeeId: Number(p.employeeId),
          participantRole: String(p.participantRole || "weaver"),
          hoursWorked: Number(p.hoursWorked || opHours || shiftRow.durationHours),
          overtimeHours: Number(p.overtimeHours || 0),
          shareRatio,
          attributedQuantity: Number((qty / n).toFixed(3)),
          attributedBunt: Number((totalBunt / n).toFixed(3))
        }));
        await tx.insert(productionParticipants).values(participantRows);
      }
      return entry;
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "production_entries",
      recordId: created.id,
      summaryAr: `\u062A\u0633\u062C\u064A\u0644 \u0625\u0646\u062A\u0627\u062C ${created.entryNumber} (\u0645\u0627\u0643\u064A\u0646\u0629 ${machineRow.machineNumber} - ${shiftRow.nameAr})${isDuplicateCandidate ? " [\u062A\u0646\u0628\u064A\u0647 \u062A\u0643\u0631\u0627\u0631 \u0644\u0644\u0645\u0631\u0627\u062C\u0639\u0629]" : ""}`,
      afterData: created
    });
    res.status(201).json(created);
  } catch (error) {
    console.error("Create production failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062D\u0641\u0638 \u0633\u062C\u0644 \u0627\u0644\u0625\u0646\u062A\u0627\u062C" });
  }
});
apiRouter.post("/production/:id/approve", requireAuth, requirePermission("production.approve"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [entry] = await db.select().from(productionEntries).where(eq2(productionEntries.id, id));
    if (!entry) return res.status(404).json({ error: "\u0633\u062C\u0644 \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    if (entry.status === "approved") return res.status(400).json({ error: "\u0627\u0644\u0633\u062C\u0644 \u0645\u0639\u062A\u0645\u062F \u0628\u0627\u0644\u0641\u0639\u0644" });
    if (entry.status === "reversed") return res.status(400).json({ error: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0627\u0639\u062A\u0645\u0627\u062F \u0633\u062C\u0644 \u0645\u0639\u0643\u0648\u0633" });
    const crew = await db.select().from(productionParticipants).where(eq2(productionParticipants.productionEntryId, id));
    const missing = [];
    if (!(Number(entry.quantityProduced) > 0)) missing.push("\u0627\u0644\u0643\u0645\u064A\u0629 \u0627\u0644\u0645\u0646\u062A\u062C\u0629");
    if (!entry.orderId || !entry.orderItemId) missing.push("\u0627\u0644\u0631\u0628\u0637 \u0628\u0637\u0644\u0628\u064A\u0629 \u0648\u0628\u0646\u062F \u0645\u062D\u062F\u062F");
    if (crew.length === 0) missing.push("\u0637\u0627\u0642\u0645 \u0627\u0644\u0646\u0633\u0627\u062C\u064A\u0646 \u0648\u0627\u0644\u0645\u0633\u0627\u0639\u062F\u064A\u0646");
    if (!(Number(entry.operatingHours) > 0)) missing.push("\u0633\u0627\u0639\u0627\u062A \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0644\u0644\u0648\u0631\u062F\u064A\u0629");
    if (missing.length > 0) {
      return res.status(400).json({
        error: `\u0644\u0627 \u064A\u0645\u0643\u0646 \u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u0633\u062C\u0644 \u0642\u0628\u0644 \u0627\u0633\u062A\u064A\u0641\u0627\u0621 \u0627\u0644\u0634\u0631\u0648\u0637 \u0627\u0644\u0623\u0631\u0628\u0639\u0629: ${missing.join("\u060C ")}`
      });
    }
    const [itemRow] = await db.select().from(orderItems).where(eq2(orderItems.id, entry.orderItemId));
    if (!itemRow) return res.status(400).json({ error: "\u0628\u0646\u062F \u0627\u0644\u0637\u0644\u0628\u064A\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    const updated = await db.transaction(async (tx) => {
      const [approved] = await tx.update(productionEntries).set({
        status: "approved",
        approvedByUid: req.authContext.uid,
        approvedAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(productionEntries.id, id)).returning();
      const existingBunt = await tx.select().from(buntCalculations).where(eq2(buntCalculations.productionEntryId, id));
      if (existingBunt.length === 0) {
        const calcBunt = Number((entry.quantityProduced * itemRow.buntPerUnit).toFixed(3));
        await tx.insert(buntCalculations).values({
          calculationNumber: `BNT-${(/* @__PURE__ */ new Date()).getFullYear()}-${Date.now().toString().slice(-5)}`,
          productionEntryId: id,
          orderItemId: itemRow.id,
          widthCm: itemRow.widthCm,
          lengthCm: itemRow.lengthCm,
          densityPicks: itemRow.densityPicks,
          formulaFactor: itemRow.customFormulaFactor,
          quantityProduced: entry.quantityProduced,
          calculatedBunt: calcBunt,
          status: "draft",
          createdByUid: req.authContext.uid
        });
      }
      return approved;
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "APPROVE_PRODUCTION",
      tableName: "production_entries",
      recordId: id,
      summaryAr: `\u0627\u0639\u062A\u0645\u0627\u062F \u0633\u062C\u0644 \u0627\u0644\u0625\u0646\u062A\u0627\u062C ${entry.entryNumber}`,
      beforeData: entry,
      afterData: updated
    });
    res.json(updated);
  } catch (error) {
    console.error("Approve production failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0627\u0639\u062A\u0645\u0627\u062F \u0633\u062C\u0644 \u0627\u0644\u0625\u0646\u062A\u0627\u062C" });
  }
});
apiRouter.post("/production/:id/reverse", requireAuth, requirePermission("production.update"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { correctionReason } = req.body;
    if (!correctionReason || !String(correctionReason).trim()) {
      return res.status(400).json({ error: "\u064A\u062C\u0628 \u0625\u062F\u062E\u0627\u0644 \u0633\u0628\u0628 \u0627\u0644\u062A\u0635\u062D\u064A\u062D/\u0627\u0644\u0639\u0643\u0633 \u0644\u062A\u0648\u062B\u064A\u0642 \u0627\u0644\u062D\u0631\u0643\u0629" });
    }
    const [entry] = await db.select().from(productionEntries).where(eq2(productionEntries.id, id));
    if (!entry) return res.status(404).json({ error: "\u0627\u0644\u0633\u062C\u0644 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    if (entry.status === "reversed") return res.status(400).json({ error: "\u062A\u0645 \u0639\u0643\u0633 \u0647\u0630\u0627 \u0627\u0644\u0633\u062C\u0644 \u0645\u0633\u0628\u0642\u064B\u0627" });
    const result = await db.transaction(async (tx) => {
      const [reversedOrig] = await tx.update(productionEntries).set({
        status: "reversed",
        correctionReason: String(correctionReason).trim(),
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(productionEntries.id, id)).returning();
      const [reversalEntry] = await tx.insert(productionEntries).values({
        entryNumber: `REV-${entry.entryNumber}`,
        productionDate: entry.productionDate,
        machineId: entry.machineId,
        shiftId: entry.shiftId,
        orderId: entry.orderId,
        orderItemId: entry.orderItemId,
        quantityProduced: -Number(entry.quantityProduced),
        unit: entry.unit,
        operatingHours: 0,
        downtimeMinutes: 0,
        status: "reversed",
        reversalOfId: entry.id,
        correctionReason: String(correctionReason).trim(),
        notes: `\u062D\u0631\u0643\u0629 \u0639\u0643\u0633\u064A\u0629 \u0645\u0648\u062B\u0642\u0629 \u0644\u0644\u0633\u062C\u0644 ${entry.entryNumber}`,
        createdByUid: req.authContext.uid
      }).returning();
      return { original: reversedOrig, reversal: reversalEntry };
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "REVERSE_PRODUCTION",
      tableName: "production_entries",
      recordId: id,
      summaryAr: `\u0639\u0643\u0633 \u0633\u062C\u0644 \u0627\u0644\u0625\u0646\u062A\u0627\u062C ${entry.entryNumber} \u2014 \u0627\u0644\u0633\u0628\u0628: ${correctionReason}`,
      beforeData: entry,
      afterData: result
    });
    res.json(result);
  } catch (error) {
    console.error("Reverse production failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u0646\u0641\u064A\u0630 \u0627\u0644\u062D\u0631\u0643\u0629 \u0627\u0644\u0639\u0643\u0633\u064A\u0629" });
  }
});
apiRouter.get("/bunt", requireAuth, requirePermission("bunt.view"), async (_req, res) => {
  try {
    const [calcs, prod, items, allOrders] = await Promise.all([
      db.select().from(buntCalculations).orderBy(desc(buntCalculations.id)),
      db.select().from(productionEntries),
      db.select().from(orderItems),
      db.select().from(orders)
    ]);
    const prodMap = new Map(prod.map((p) => [p.id, p]));
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const orderMap = new Map(allOrders.map((o) => [o.id, o]));
    const enriched = calcs.map((b) => {
      const p = prodMap.get(b.productionEntryId);
      const it = itemMap.get(b.orderItemId);
      const ord = it ? orderMap.get(it.orderId) : void 0;
      return {
        ...b,
        entryNumber: p?.entryNumber ?? "",
        productionDate: p?.productionDate ?? "",
        orderNumber: ord?.orderNumber ?? "",
        productName: it?.productName ?? ""
      };
    });
    res.json({ calculations: enriched, productionEntries: prod.filter((p) => p.status !== "reversed"), orderItems: items });
  } catch (error) {
    console.error("Fetch bunt failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u0628\u0646\u0637" });
  }
});
apiRouter.post("/bunt", requireAuth, requirePermission("bunt.create"), async (req, res) => {
  try {
    const { productionEntryId, orderItemId, reviewNotes } = req.body;
    const [prod] = await db.select().from(productionEntries).where(eq2(productionEntries.id, Number(productionEntryId)));
    const [item] = await db.select().from(orderItems).where(eq2(orderItems.id, Number(orderItemId)));
    if (!prod || !item) return res.status(400).json({ error: "\u0633\u062C\u0644 \u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0623\u0648 \u0628\u0646\u062F \u0627\u0644\u0637\u0644\u0628\u064A\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    const buntPerUnit = computeBuntPerUnit(item.widthCm, item.lengthCm, item.densityPicks, item.customFormulaFactor);
    const calculatedBunt = Number((prod.quantityProduced * buntPerUnit).toFixed(3));
    const inserted = await db.insert(buntCalculations).values({
      calculationNumber: `BNT-${(/* @__PURE__ */ new Date()).getFullYear()}-${Date.now().toString().slice(-5)}`,
      productionEntryId: prod.id,
      orderItemId: item.id,
      widthCm: item.widthCm,
      lengthCm: item.lengthCm,
      densityPicks: item.densityPicks,
      formulaFactor: item.customFormulaFactor,
      quantityProduced: prod.quantityProduced,
      calculatedBunt,
      status: "draft",
      reviewNotes: String(reviewNotes || ""),
      createdByUid: req.authContext.uid
    }).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "bunt_calculations",
      recordId: inserted[0].id,
      summaryAr: `\u062D\u0633\u0627\u0628 \u0628\u0646\u0637 \u062C\u062F\u064A\u062F ${inserted[0].calculationNumber} \u0628\u0642\u064A\u0645\u0629 ${calculatedBunt}`,
      afterData: inserted[0]
    });
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error("Create bunt failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0625\u0646\u0634\u0627\u0621 \u062D\u0633\u0627\u0628 \u0627\u0644\u0628\u0646\u0637" });
  }
});
apiRouter.post("/bunt/:id/review", requireAuth, requirePermission("bunt.review"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(buntCalculations).where(eq2(buntCalculations.id, id));
    if (!existing) return res.status(404).json({ error: "\u0633\u062C\u0644 \u0627\u0644\u0628\u0646\u0637 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    if (existing.status !== "draft") return res.status(400).json({ error: "\u064A\u0645\u0643\u0646 \u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0633\u062C\u0644\u0627\u062A \u0641\u064A \u062D\u0627\u0644\u0629 \u0627\u0644\u0645\u0633\u0648\u062F\u0629 \u0641\u0642\u0637" });
    const updated = await db.update(buntCalculations).set({
      status: "reviewed",
      reviewNotes: req.body.reviewNotes ? String(req.body.reviewNotes) : existing.reviewNotes,
      reviewedByUid: req.authContext.uid,
      reviewedAt: /* @__PURE__ */ new Date()
    }).where(eq2(buntCalculations.id, id)).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "REVIEW_BUNT",
      tableName: "bunt_calculations",
      recordId: id,
      summaryAr: `\u0645\u0631\u0627\u062C\u0639\u0629 \u062D\u0633\u0627\u0628 \u0627\u0644\u0628\u0646\u0637 ${existing.calculationNumber}`,
      beforeData: existing,
      afterData: updated[0]
    });
    res.json(updated[0]);
  } catch (error) {
    console.error("Review bunt failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0645\u0631\u0627\u062C\u0639\u0629 \u062D\u0633\u0627\u0628 \u0627\u0644\u0628\u0646\u0637" });
  }
});
apiRouter.post("/bunt/:id/approve", requireAuth, requirePermission("bunt.approve"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(buntCalculations).where(eq2(buntCalculations.id, id));
    if (!existing) return res.status(404).json({ error: "\u0633\u062C\u0644 \u0627\u0644\u0628\u0646\u0637 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    if (existing.status !== "reviewed") return res.status(400).json({ error: "\u064A\u062C\u0628 \u0645\u0631\u0627\u062C\u0639\u0629 \u062D\u0633\u0627\u0628 \u0627\u0644\u0628\u0646\u0637 \u0623\u0648\u0644\u064B\u0627 \u0642\u0628\u0644 \u0627\u0644\u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u0646\u0647\u0627\u0626\u064A" });
    const updated = await db.transaction(async (tx) => {
      const [approved] = await tx.update(buntCalculations).set({
        status: "approved",
        approvedByUid: req.authContext.uid,
        approvedAt: /* @__PURE__ */ new Date()
      }).where(eq2(buntCalculations.id, id)).returning();
      const participants = await tx.select().from(productionParticipants).where(eq2(productionParticipants.productionEntryId, existing.productionEntryId));
      if (participants.length > 0) {
        const perPersonBunt = Number((existing.calculatedBunt / participants.length).toFixed(3));
        await tx.update(productionParticipants).set({ attributedBunt: perPersonBunt }).where(eq2(productionParticipants.productionEntryId, existing.productionEntryId));
      }
      return approved;
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "APPROVE_BUNT",
      tableName: "bunt_calculations",
      recordId: id,
      summaryAr: `\u0627\u0639\u062A\u0645\u0627\u062F \u0646\u0647\u0627\u0626\u064A \u0644\u062D\u0633\u0627\u0628 \u0627\u0644\u0628\u0646\u0637 ${existing.calculationNumber} \u0648\u062A\u0648\u0632\u064A\u0639\u0647 \u0628\u0627\u0644\u062A\u0633\u0627\u0648\u064A \u0639\u0644\u0649 \u0627\u0644\u0637\u0627\u0642\u0645`,
      beforeData: existing,
      afterData: updated
    });
    res.json(updated);
  } catch (error) {
    console.error("Approve bunt failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0627\u0639\u062A\u0645\u0627\u062F \u062D\u0633\u0627\u0628 \u0627\u0644\u0628\u0646\u0637" });
  }
});
apiRouter.get("/cutting", requireAuth, requirePermission("cutting.view"), async (_req, res) => {
  try {
    const [entries, allOrders, allItems, allEmps] = await Promise.all([
      db.select().from(cuttingEntries).orderBy(desc(cuttingEntries.id)),
      db.select().from(orders),
      db.select().from(orderItems),
      db.select({ id: employees.id, fullName: employees.fullName, roleType: employees.roleType }).from(employees)
    ]);
    const orderMap = new Map(allOrders.map((o) => [o.id, o]));
    const itemMap = new Map(allItems.map((i) => [i.id, i]));
    const empMap = new Map(allEmps.map((e) => [e.id, e]));
    const enriched = entries.map((c) => ({
      ...c,
      orderNumber: orderMap.get(c.orderId)?.orderNumber ?? "",
      productName: itemMap.get(c.orderItemId)?.productName ?? "",
      operatorName: c.operatorEmployeeId ? empMap.get(c.operatorEmployeeId)?.fullName ?? "" : ""
    }));
    res.json({
      entries: enriched,
      orders: allOrders.map((o) => ({ ...o, items: allItems.filter((i) => i.orderId === o.id) })),
      operators: allEmps
    });
  } catch (error) {
    console.error("Fetch cutting failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0633\u062C\u0644\u0627\u062A \u0627\u0644\u0642\u0635" });
  }
});
apiRouter.post("/cutting", requireAuth, requirePermission("cutting.create"), async (req, res) => {
  try {
    const { cuttingDate, orderId, orderItemId, operatorEmployeeId, cutQuantity, wasteQuantity, unit, notes } = req.body;
    if (!cuttingDate || !orderId || !orderItemId || !(Number(cutQuantity) > 0)) {
      return res.status(400).json({ error: "\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0642\u0635 \u063A\u064A\u0631 \u0645\u0643\u062A\u0645\u0644\u0629" });
    }
    const cuttingNumber = `CUT-${(/* @__PURE__ */ new Date()).getFullYear()}-${Date.now().toString().slice(-5)}`;
    const inserted = await db.insert(cuttingEntries).values({
      cuttingNumber,
      cuttingDate: String(cuttingDate),
      orderId: Number(orderId),
      orderItemId: Number(orderItemId),
      operatorEmployeeId: operatorEmployeeId ? Number(operatorEmployeeId) : null,
      cutQuantity: Number(cutQuantity),
      wasteQuantity: Number(wasteQuantity || 0),
      unit: String(unit || "\u0642\u0637\u0639\u0629"),
      status: "completed",
      notes: String(notes || ""),
      createdByUid: req.authContext.uid
    }).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "cutting_entries",
      recordId: inserted[0].id,
      summaryAr: `\u062A\u0633\u062C\u064A\u0644 \u0639\u0645\u0644\u064A\u0629 \u0642\u0635 ${cuttingNumber} \u0628\u0643\u0645\u064A\u0629 ${cutQuantity}`,
      afterData: inserted[0]
    });
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error("Create cutting failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u0633\u062C\u064A\u0644 \u0639\u0645\u0644\u064A\u0629 \u0627\u0644\u0642\u0635" });
  }
});
apiRouter.get("/inventory", requireAuth, requirePermission("inventory.view"), async (_req, res) => {
  try {
    const [allWarehouses, allMaterials, allTxs] = await Promise.all([
      db.select().from(warehouses).orderBy(warehouses.id),
      db.select().from(rawMaterials).orderBy(rawMaterials.id),
      db.select().from(inventoryTransactions).orderBy(desc(inventoryTransactions.id)).limit(100)
    ]);
    const whMap = new Map(allWarehouses.map((w) => [w.id, w.nameAr]));
    const matMap = new Map(allMaterials.map((m) => [m.id, m]));
    res.json({
      warehouses: allWarehouses,
      materials: allMaterials.map((m) => ({ ...m, warehouseName: whMap.get(m.warehouseId) ?? "" })),
      transactions: allTxs.map((t) => ({
        ...t,
        warehouseName: whMap.get(t.warehouseId) ?? "",
        materialName: matMap.get(t.materialId)?.nameAr ?? "",
        materialUnit: matMap.get(t.materialId)?.unit ?? ""
      }))
    });
  } catch (error) {
    console.error("Fetch inventory failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u062E\u0632\u0648\u0646" });
  }
});
apiRouter.post("/inventory/materials", requireAuth, requirePermission("inventory.manage"), async (req, res) => {
  try {
    const { sku, nameAr, category, unit, minStockLevel, currentStock, warehouseId, unitCost } = req.body;
    if (!nameAr || !warehouseId) return res.status(400).json({ error: "\u0627\u0633\u0645 \u0627\u0644\u062E\u0627\u0645\u0629 \u0648\u0627\u0644\u0645\u062E\u0632\u0646 \u0645\u0637\u0644\u0648\u0628\u0627\u0646" });
    const finalSku = String(sku || `RM-${Date.now().toString().slice(-5)}`);
    const inserted = await db.insert(rawMaterials).values({
      sku: finalSku,
      nameAr: String(nameAr).trim(),
      category: String(category || "\u062E\u064A\u0648\u0637"),
      unit: String(unit || "\u0643\u062C\u0645"),
      minStockLevel: Number(minStockLevel || 50),
      currentStock: Number(currentStock || 0),
      warehouseId: Number(warehouseId),
      unitCost: Number(unitCost || 0)
    }).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "raw_materials",
      recordId: inserted[0].id,
      summaryAr: `\u0625\u0636\u0627\u0641\u0629 \u062E\u0627\u0645\u0629 \u062C\u062F\u064A\u062F\u0629: ${inserted[0].nameAr}`,
      afterData: inserted[0]
    });
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error("Create raw material failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0625\u0636\u0627\u0641\u0629 \u0627\u0644\u062E\u0627\u0645\u0629" });
  }
});
apiRouter.post("/inventory/transactions", requireAuth, requirePermission("inventory.create"), async (req, res) => {
  try {
    const { warehouseId, materialId, txType, quantity, reason, txDate, reversalOfId } = req.body;
    const qty = Number(quantity || 0);
    if (!warehouseId || !materialId || !txType || !(qty > 0)) {
      return res.status(400).json({ error: "\u0628\u064A\u0627\u0646\u0627\u062A \u062D\u0631\u0643\u0629 \u0627\u0644\u0645\u062E\u0632\u0648\u0646 \u063A\u064A\u0631 \u0645\u0643\u062A\u0645\u0644\u0629" });
    }
    const [mat] = await db.select().from(rawMaterials).where(eq2(rawMaterials.id, Number(materialId)));
    if (!mat) return res.status(404).json({ error: "\u0627\u0644\u062E\u0627\u0645\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629" });
    const delta = txType === "out" ? -qty : qty;
    if (mat.currentStock + delta < 0) {
      return res.status(400).json({ error: "\u0627\u0644\u0631\u0635\u064A\u062F \u0627\u0644\u062D\u0627\u0644\u064A \u0644\u0627 \u064A\u0643\u0641\u064A \u0644\u0625\u062A\u0645\u0627\u0645 \u062D\u0631\u0643\u0629 \u0627\u0644\u0635\u0631\u0641" });
    }
    const txNumber = `TX-${(/* @__PURE__ */ new Date()).getFullYear()}-${Date.now().toString().slice(-5)}`;
    const result = await db.transaction(async (tx) => {
      const [invTx] = await tx.insert(inventoryTransactions).values({
        txNumber,
        warehouseId: Number(warehouseId),
        materialId: Number(materialId),
        txType: String(txType),
        quantity: qty,
        referenceType: reversalOfId ? "reversal" : "manual",
        referenceId: reversalOfId ? String(reversalOfId) : "",
        reversalOfId: reversalOfId ? Number(reversalOfId) : null,
        reason: String(reason || ""),
        performedByUid: req.authContext.uid,
        txDate: String(txDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10))
      }).returning();
      await tx.update(rawMaterials).set({
        currentStock: sql`${rawMaterials.currentStock} + ${delta}`,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(rawMaterials.id, Number(materialId)));
      return invTx;
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "INVENTORY_TX",
      tableName: "inventory_transactions",
      recordId: result.id,
      summaryAr: `\u062D\u0631\u0643\u0629 \u0645\u062E\u0632\u0648\u0646 (${txType}) \u0644\u0644\u062E\u0627\u0645\u0629 ${mat.nameAr} \u0628\u0643\u0645\u064A\u0629 ${qty}`,
      afterData: result
    });
    res.status(201).json(result);
  } catch (error) {
    console.error("Inventory tx failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u0633\u062C\u064A\u0644 \u062D\u0631\u0643\u0629 \u0627\u0644\u0645\u062E\u0632\u0648\u0646" });
  }
});
apiRouter.get("/purchases", requireAuth, requirePermission("purchases.view"), async (_req, res) => {
  try {
    const [allSuppliers, allPOs, allPoItems, allMaterials, allWarehouses] = await Promise.all([
      db.select().from(suppliers).orderBy(desc(suppliers.id)),
      db.select().from(purchaseOrders).orderBy(desc(purchaseOrders.id)),
      db.select().from(purchaseOrderItems),
      db.select().from(rawMaterials),
      db.select().from(warehouses)
    ]);
    const supMap = new Map(allSuppliers.map((s) => [s.id, s.nameAr]));
    const whMap = new Map(allWarehouses.map((w) => [w.id, w.nameAr]));
    const matMap = new Map(allMaterials.map((m) => [m.id, m]));
    res.json({
      suppliers: allSuppliers,
      materials: allMaterials,
      warehouses: allWarehouses,
      purchaseOrders: allPOs.map((po) => ({
        ...po,
        supplierName: supMap.get(po.supplierId) ?? "",
        warehouseName: whMap.get(po.warehouseId) ?? "",
        items: allPoItems.filter((i) => i.purchaseOrderId === po.id).map((i) => ({ ...i, materialName: matMap.get(i.materialId)?.nameAr ?? "" }))
      }))
    });
  } catch (error) {
    console.error("Fetch purchases failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0627\u0644\u0645\u0634\u062A\u0631\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0631\u062F\u064A\u0646" });
  }
});
apiRouter.post("/purchases/suppliers", requireAuth, requirePermission("purchases.manage"), async (req, res) => {
  try {
    const { nameAr, contactPerson, phone, email, address } = req.body;
    if (!nameAr) return res.status(400).json({ error: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0648\u0631\u062F \u0645\u0637\u0644\u0648\u0628" });
    const code = `SUP-${Date.now().toString().slice(-4)}`;
    const inserted = await db.insert(suppliers).values({
      code,
      nameAr: String(nameAr).trim(),
      contactPerson: String(contactPerson || ""),
      phone: String(phone || ""),
      email: String(email || ""),
      address: String(address || "")
    }).returning();
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "suppliers",
      recordId: inserted[0].id,
      summaryAr: `\u0625\u0636\u0627\u0641\u0629 \u0645\u0648\u0631\u062F \u062C\u062F\u064A\u062F: ${inserted[0].nameAr}`,
      afterData: inserted[0]
    });
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error("Create supplier failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0625\u0636\u0627\u0641\u0629 \u0627\u0644\u0645\u0648\u0631\u062F" });
  }
});
apiRouter.post("/purchases/orders", requireAuth, requirePermission("purchases.create"), async (req, res) => {
  try {
    const { supplierId, warehouseId, orderDate, expectedDate, notes, items } = req.body;
    if (!supplierId || !warehouseId || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "\u0628\u064A\u0627\u0646\u0627\u062A \u0623\u0645\u0631 \u0627\u0644\u0634\u0631\u0627\u0621 \u063A\u064A\u0631 \u0645\u0643\u062A\u0645\u0644\u0629" });
    }
    const poNumber = `PO-${(/* @__PURE__ */ new Date()).getFullYear()}-${Date.now().toString().slice(-5)}`;
    const totalAmount = items.reduce((s, it) => s + Number(it.quantityOrdered || 0) * Number(it.unitCost || 0), 0);
    const created = await db.transaction(async (tx) => {
      const [po] = await tx.insert(purchaseOrders).values({
        poNumber,
        supplierId: Number(supplierId),
        warehouseId: Number(warehouseId),
        orderDate: String(orderDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)),
        expectedDate: String(expectedDate || ""),
        status: "ordered",
        totalAmount,
        notes: String(notes || ""),
        createdByUid: req.authContext.uid
      }).returning();
      const rows = items.map((it) => {
        const qty = Number(it.quantityOrdered || 0);
        const cost = Number(it.unitCost || 0);
        return {
          purchaseOrderId: po.id,
          materialId: Number(it.materialId),
          quantityOrdered: qty,
          quantityReceived: 0,
          unitCost: cost,
          lineTotal: qty * cost
        };
      });
      await tx.insert(purchaseOrderItems).values(rows);
      return po;
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "CREATE",
      tableName: "purchase_orders",
      recordId: created.id,
      summaryAr: `\u0625\u0646\u0634\u0627\u0621 \u0623\u0645\u0631 \u0634\u0631\u0627\u0621 ${poNumber} \u0628\u0625\u062C\u0645\u0627\u0644\u064A ${totalAmount}`,
      afterData: created
    });
    res.status(201).json(created);
  } catch (error) {
    console.error("Create PO failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0625\u0646\u0634\u0627\u0621 \u0623\u0645\u0631 \u0627\u0644\u0634\u0631\u0627\u0621" });
  }
});
apiRouter.post("/purchases/orders/:id/receive", requireAuth, requirePermission("purchases.manage"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [po] = await db.select().from(purchaseOrders).where(eq2(purchaseOrders.id, id));
    if (!po) return res.status(404).json({ error: "\u0623\u0645\u0631 \u0627\u0644\u0634\u0631\u0627\u0621 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    if (po.status === "received") return res.status(400).json({ error: "\u062A\u0645 \u0627\u0633\u062A\u0644\u0627\u0645 \u0623\u0645\u0631 \u0627\u0644\u0634\u0631\u0627\u0621 \u0628\u0627\u0644\u0641\u0639\u0644" });
    const items = await db.select().from(purchaseOrderItems).where(eq2(purchaseOrderItems.purchaseOrderId, id));
    await db.transaction(async (tx) => {
      await tx.update(purchaseOrders).set({ status: "received" }).where(eq2(purchaseOrders.id, id));
      for (const item of items) {
        await tx.update(purchaseOrderItems).set({ quantityReceived: item.quantityOrdered }).where(eq2(purchaseOrderItems.id, item.id));
        await tx.update(rawMaterials).set({
          currentStock: sql`${rawMaterials.currentStock} + ${item.quantityOrdered}`,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(rawMaterials.id, item.materialId));
        await tx.insert(inventoryTransactions).values({
          txNumber: `TX-PO-${po.id}-${item.id}-${Date.now().toString().slice(-3)}`,
          warehouseId: po.warehouseId,
          materialId: item.materialId,
          txType: "in",
          quantity: item.quantityOrdered,
          referenceType: "purchase_order",
          referenceId: po.poNumber,
          reason: `\u0627\u0633\u062A\u0644\u0627\u0645 \u0623\u0645\u0631 \u0634\u0631\u0627\u0621 ${po.poNumber}`,
          performedByUid: req.authContext.uid,
          txDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
        });
      }
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "RECEIVE_PO",
      tableName: "purchase_orders",
      recordId: id,
      summaryAr: `\u0627\u0633\u062A\u0644\u0627\u0645 \u0623\u0645\u0631 \u0627\u0644\u0634\u0631\u0627\u0621 ${po.poNumber} \u0648\u0625\u0636\u0627\u0641\u0629 \u0627\u0644\u0643\u0645\u064A\u0627\u062A \u0625\u0644\u0649 \u0627\u0644\u0645\u062E\u0632\u0648\u0646`,
      beforeData: po
    });
    res.json({ ok: true });
  } catch (error) {
    console.error("Receive PO failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u0627\u0633\u062A\u0644\u0627\u0645 \u0623\u0645\u0631 \u0627\u0644\u0634\u0631\u0627\u0621" });
  }
});
apiRouter.get("/reports", requireAuth, requirePermission("reports.view"), async (_req, res) => {
  try {
    const [allProd, allParticipants, allEmps, allMachines, allShifts, allReasons, allBunt, allBatches] = await Promise.all([
      db.select().from(productionEntries),
      db.select().from(productionParticipants),
      db.select().from(employees),
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(shifts).orderBy(shifts.code),
      db.select().from(downtimeReasons),
      db.select().from(buntCalculations),
      db.select().from(importBatches).orderBy(desc(importBatches.id))
    ]);
    const activeProd = allProd.filter((p) => p.status !== "reversed");
    const prodMap = new Map(activeProd.map((p) => [p.id, p]));
    const empMap = new Map(allEmps.map((e) => [e.id, e]));
    const reasonMap = new Map(allReasons.map((r) => [r.id, r]));
    const byMachine = allMachines.map((m) => {
      const rows = activeProd.filter((p) => p.machineId === m.id);
      const qty = rows.reduce((s, r) => s + Number(r.quantityProduced), 0);
      const hours = rows.reduce((s, r) => s + Number(r.operatingHours), 0);
      const downtimeMin = rows.reduce((s, r) => s + Number(r.downtimeMinutes), 0);
      return {
        machineNumber: m.machineNumber,
        status: m.status,
        entriesCount: rows.length,
        totalQuantity: Number(qty.toFixed(2)),
        operatingHours: Number(hours.toFixed(1)),
        downtimeMinutes: downtimeMin
      };
    });
    const byShift = allShifts.map((sh) => {
      const rows = activeProd.filter((p) => p.shiftId === sh.id);
      const qty = rows.reduce((s, r) => s + Number(r.quantityProduced), 0);
      const rowIds = new Set(rows.map((r) => r.id));
      const buntTotal = allBunt.filter((b) => rowIds.has(b.productionEntryId) && b.status !== "reversed").reduce((s, b) => s + Number(b.calculatedBunt), 0);
      const avgBuntPerEntry = rows.length > 0 ? buntTotal / rows.length : 0;
      return {
        shiftName: sh.nameAr,
        durationHours: sh.durationHours,
        targetBunt: sh.targetBunt,
        entriesCount: rows.length,
        totalQuantity: Number(qty.toFixed(2)),
        totalBunt: Number(buntTotal.toFixed(2)),
        avgBuntPerShift: Number(avgBuntPerEntry.toFixed(2))
      };
    });
    const workerAgg = /* @__PURE__ */ new Map();
    for (const part of allParticipants) {
      const entry = prodMap.get(part.productionEntryId);
      if (!entry) continue;
      const emp = empMap.get(part.employeeId);
      if (!emp) continue;
      const existing = workerAgg.get(emp.id) ?? {
        employeeId: emp.id,
        fullName: emp.fullName,
        roleType: emp.roleType,
        entriesCount: 0,
        machineIds: /* @__PURE__ */ new Set(),
        totalHours: 0,
        overtimeHours: 0,
        attributedQuantity: 0,
        attributedBunt: 0
      };
      existing.entriesCount += 1;
      existing.machineIds.add(entry.machineId);
      existing.totalHours += Number(part.hoursWorked || 0) + Number(part.overtimeHours || 0);
      existing.overtimeHours += Number(part.overtimeHours || 0);
      existing.attributedQuantity += Number(part.attributedQuantity || 0);
      existing.attributedBunt += Number(part.attributedBunt || 0);
      workerAgg.set(emp.id, existing);
    }
    const workerPerformance = Array.from(workerAgg.values()).map((w) => ({
      employeeId: w.employeeId,
      fullName: w.fullName,
      roleType: w.roleType,
      entriesCount: w.entriesCount,
      machinesWorkedCount: w.machineIds.size,
      totalHours: Number(w.totalHours.toFixed(2)),
      overtimeHours: Number(w.overtimeHours.toFixed(2)),
      attributedQuantity: Number(w.attributedQuantity.toFixed(2)),
      attributedBunt: Number(w.attributedBunt.toFixed(2)),
      buntPerHour: w.totalHours > 0 ? Number((w.attributedBunt / w.totalHours).toFixed(3)) : 0
    })).sort((a, b) => b.buntPerHour - a.buntPerHour);
    const downtimeAgg = /* @__PURE__ */ new Map();
    for (const entry of activeProd) {
      if (entry.downtimeMinutes > 0) {
        const name = entry.downtimeReasonId ? reasonMap.get(entry.downtimeReasonId)?.nameAr ?? "\u0633\u0628\u0628 \u063A\u064A\u0631 \u0645\u062D\u062F\u062F" : "\u063A\u064A\u0631 \u0645\u062D\u062F\u062F";
        const cur = downtimeAgg.get(name) ?? { reasonName: name, minutes: 0, occurrences: 0 };
        cur.minutes += entry.downtimeMinutes;
        cur.occurrences += 1;
        downtimeAgg.set(name, cur);
      }
    }
    const dailyAgg = /* @__PURE__ */ new Map();
    for (const entry of activeProd) {
      const cur = dailyAgg.get(entry.productionDate) ?? { date: entry.productionDate, entriesCount: 0, totalQuantity: 0, totalBunt: 0 };
      cur.entriesCount += 1;
      cur.totalQuantity += Number(entry.quantityProduced);
      const bSum = allBunt.filter((b) => b.productionEntryId === entry.id && b.status !== "reversed").reduce((s, b) => s + Number(b.calculatedBunt), 0);
      cur.totalBunt += bSum;
      dailyAgg.set(entry.productionDate, cur);
    }
    res.json({
      byMachine,
      byShift,
      workerPerformance,
      downtimeBreakdown: Array.from(downtimeAgg.values()),
      dailySummary: Array.from(dailyAgg.values()).sort((a, b) => b.date.localeCompare(a.date)),
      importBatches: allBatches
    });
  } catch (error) {
    console.error("Reports error:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062C\u0647\u064A\u0632 \u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631" });
  }
});
apiRouter.get("/imports/:batchId/rows", requireAuth, requirePermission("reports.view"), async (req, res) => {
  try {
    const batchId = Number(req.params.batchId);
    const rows = await db.select().from(importRows).where(eq2(importRows.batchId, batchId)).orderBy(importRows.rowIndex);
    res.json(rows);
  } catch (error) {
    console.error("Fetch import rows failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0635\u0641\u0648\u0641 \u062F\u0641\u0639\u0629 \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F" });
  }
});
apiRouter.post("/imports/excel", requireAuth, requirePermission("imports.manage"), async (req, res) => {
  try {
    const { fileName, sheetName, rows } = req.body;
    if (!fileName || !Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: "\u0628\u064A\u0627\u0646\u0627\u062A \u0645\u0644\u0641 Excel \u0641\u0627\u0631\u063A\u0629 \u0623\u0648 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629" });
    }
    const keyCounts = /* @__PURE__ */ new Map();
    const normalizedRows = rows.map((r, idx) => {
      const rawDate = String(r.rawDate || r.date || "").trim();
      const machineNumber = String(r.machineNumber || r.machine || "").trim();
      const shiftName = String(r.shiftName || r.shift || "").trim();
      const key = `${rawDate}|${machineNumber}|${shiftName}`;
      keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
      return {
        rowIndex: idx + 1,
        rawDate,
        machineNumber,
        shiftName,
        weaverNames: String(r.weaverNames || "").trim(),
        assistantNames: String(r.assistantNames || "").trim(),
        quantity: Number(r.quantity || 0),
        duplicateGroupKey: key,
        rawPayload: JSON.stringify(r)
      };
    });
    const duplicateGroupsCount = Array.from(keyCounts.values()).filter((c) => c > 1).length;
    const totalImportedQuantity = normalizedRows.reduce((s, r) => s + r.quantity, 0);
    const batchNumber = `IMP-${(/* @__PURE__ */ new Date()).getFullYear()}-${Date.now().toString().slice(-5)}`;
    const createdBatch = await db.transaction(async (tx) => {
      const [batch] = await tx.insert(importBatches).values({
        batchNumber,
        fileName: String(fileName),
        sheetName: String(sheetName || "\u0633\u062C\u0644 \u0627\u0644\u0625\u0646\u062A\u0627\u062C"),
        totalRows: normalizedRows.length,
        validRows: normalizedRows.filter((r) => r.quantity > 0).length,
        duplicateGroupsCount,
        totalImportedQuantity: Number(totalImportedQuantity.toFixed(2)),
        status: duplicateGroupsCount > 0 ? "preview" : "imported",
        importedByUid: req.authContext.uid
      }).returning();
      const rowsToInsert = normalizedRows.map((r) => {
        const isDup = (keyCounts.get(r.duplicateGroupKey) ?? 0) > 1;
        return {
          batchId: batch.id,
          rowIndex: r.rowIndex,
          rawDate: r.rawDate,
          machineNumber: r.machineNumber,
          shiftName: r.shiftName,
          weaverNames: r.weaverNames,
          assistantNames: r.assistantNames,
          quantity: r.quantity,
          duplicateGroupKey: r.duplicateGroupKey,
          isDuplicate: isDup,
          reviewStatus: isDup ? "pending_review" : "accepted",
          rawPayload: r.rawPayload
        };
      });
      for (let i = 0; i < rowsToInsert.length; i += 250) {
        await tx.insert(importRows).values(rowsToInsert.slice(i, i + 250));
      }
      return batch;
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "EXCEL_IMPORT",
      tableName: "import_batches",
      recordId: createdBatch.id,
      summaryAr: `\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u062F\u0641\u0639\u0629 Excel (${fileName}): ${normalizedRows.length} \u0635\u0641 \u2014 ${duplicateGroupsCount} \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u0643\u0631\u0631\u0629 \u0642\u064A\u062F \u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629`,
      afterData: createdBatch
    });
    res.status(201).json(createdBatch);
  } catch (error) {
    console.error("Excel import failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062D\u0641\u0638 \u062F\u0641\u0639\u0629 \u0627\u0633\u062A\u064A\u0631\u0627\u062F Excel" });
  }
});
apiRouter.patch("/imports/rows/:id/review", requireAuth, requirePermission("imports.manage"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { reviewStatus } = req.body;
    if (!["accepted", "flagged", "pending_review"].includes(reviewStatus)) {
      return res.status(400).json({ error: "\u062D\u0627\u0644\u0629 \u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629" });
    }
    const updated = await db.update(importRows).set({ reviewStatus }).where(eq2(importRows.id, id)).returning();
    if (!updated[0]) return res.status(404).json({ error: "\u0627\u0644\u0635\u0641 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "REVIEW_IMPORT_ROW",
      tableName: "import_rows",
      recordId: id,
      summaryAr: `\u0645\u0631\u0627\u062C\u0639\u0629 \u0635\u0641 \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F #${id} \u0625\u0644\u0649 ${reviewStatus}`,
      afterData: updated[0]
    });
    res.json(updated[0]);
  } catch (error) {
    console.error("Review import row failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062D\u062F\u064A\u062B \u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0635\u0641" });
  }
});
apiRouter.get("/users", requireAuth, requirePermission("users.manage"), async (_req, res) => {
  try {
    const [allProfiles, allRoles, allUserRoles, allPerms, allRolePerms] = await Promise.all([
      db.select().from(profiles).orderBy(profiles.id),
      db.select().from(appRoles).orderBy(appRoles.id),
      db.select().from(userRoles),
      db.select().from(permissions).orderBy(permissions.id),
      db.select().from(rolePermissions)
    ]);
    const roleMap = new Map(allRoles.map((r) => [r.id, r]));
    const usersWithRoles = allProfiles.map((p) => {
      const ur = allUserRoles.find((u) => u.profileId === p.id);
      const role = ur ? roleMap.get(ur.roleId) : void 0;
      return {
        ...p,
        roleCode: role?.code ?? "viewer",
        roleNameAr: role?.nameAr ?? "\u0645\u0631\u0627\u0642\u0628 (\u0644\u0644\u0642\u0631\u0627\u0621\u0629 \u0641\u0642\u0637)"
      };
    });
    res.json({
      users: usersWithRoles,
      roles: allRoles,
      permissions: allPerms,
      rolePermissions: allRolePerms
    });
  } catch (error) {
    console.error("Fetch users failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645\u064A\u0646 \u0648\u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0627\u062A" });
  }
});
apiRouter.patch("/users/:profileId/role", requireAuth, requirePermission("users.manage"), async (req, res) => {
  try {
    const profileId = Number(req.params.profileId);
    const { roleCode } = req.body;
    const [targetProfile] = await db.select().from(profiles).where(eq2(profiles.id, profileId));
    const [targetRole] = await db.select().from(appRoles).where(eq2(appRoles.code, roleCode));
    if (!targetProfile || !targetRole) {
      return res.status(400).json({ error: "\u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 \u0623\u0648 \u0627\u0644\u062F\u0648\u0631 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F" });
    }
    await db.transaction(async (tx) => {
      const existing = await tx.select().from(userRoles).where(eq2(userRoles.profileId, profileId));
      if (existing[0]) {
        await tx.update(userRoles).set({ roleId: targetRole.id, assignedByUid: req.authContext.uid, assignedAt: /* @__PURE__ */ new Date() }).where(eq2(userRoles.profileId, profileId));
      } else {
        await tx.insert(userRoles).values({
          profileId,
          roleId: targetRole.id,
          assignedByUid: req.authContext.uid
        });
      }
    });
    await writeAuditLog({
      actorUid: req.authContext.uid,
      actorEmail: req.authContext.email,
      actorRole: req.authContext.actualRole,
      action: "ASSIGN_ROLE",
      tableName: "user_roles",
      recordId: profileId,
      summaryAr: `\u062A\u0639\u064A\u064A\u0646 \u062F\u0648\u0631 "${targetRole.nameAr}" \u0644\u0644\u0645\u0633\u062A\u062E\u062F\u0645 ${targetProfile.email}`,
      afterData: { profileId, roleCode }
    });
    res.json({ ok: true });
  } catch (error) {
    console.error("Assign role failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062A\u062D\u062F\u064A\u062B \u062F\u0648\u0631 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645" });
  }
});
apiRouter.get("/audit-logs", requireAuth, requirePermission("audit.view"), async (_req, res) => {
  try {
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(200);
    res.json(logs);
  } catch (error) {
    console.error("Fetch audit logs failed:", error);
    res.status(500).json({ error: "\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0633\u062C\u0644 \u0627\u0644\u062A\u062F\u0642\u064A\u0642" });
  }
});

// src/server/app.ts
function createApiApp() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));
  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      ok: true,
      dbConfigured: isDatabaseConfigured(),
      runtime: process.env.VERCEL ? "vercel" : "node"
    });
  });
  app.use("/api", (_req, res, next) => {
    if (!isDatabaseConfigured()) {
      return res.status(503).json({
        error: "\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u063A\u064A\u0631 \u0645\u0636\u0628\u0648\u0637\u0629 \u0639\u0644\u0649 \u0627\u0644\u062E\u0627\u062F\u0645. \u064A\u0631\u062C\u0649 \u0625\u0636\u0627\u0641\u0629 \u0645\u062A\u063A\u064A\u0631 DATABASE_URL \u0641\u064A \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u0634\u0631\u0648\u0639 \u0639\u0644\u0649 Vercel \u062B\u0645 \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0646\u0634\u0631."
      });
    }
    next();
  });
  app.use("/api", apiRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "\u0627\u0644\u0645\u0633\u0627\u0631 \u0627\u0644\u0628\u0631\u0645\u062C\u064A \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F (404)" });
  });
  return app;
}

// src/server/vercel-entry.ts
var cachedApp = null;
function handler(req, res) {
  try {
    if (!cachedApp) {
      cachedApp = createApiApp();
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error("Vercel API handler error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : "\u062D\u062F\u062B \u062E\u0637\u0623 \u063A\u064A\u0631 \u0645\u062A\u0648\u0642\u0639 \u0641\u064A \u062E\u0627\u062F\u0645 \u0627\u0644\u062A\u0637\u0628\u064A\u0642"
      })
    );
  }
}
export {
  handler as default
};
