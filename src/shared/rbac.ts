export type RoleCode =
  | 'admin'
  | 'factory_manager'
  | 'production_manager'
  | 'shift_supervisor'
  | 'cutting_operator'
  | 'warehouse_manager'
  | 'hr_manager'
  | 'viewer';

export interface RoleDefinition {
  code: RoleCode;
  nameAr: string;
  description: string;
}

export interface PermissionDefinition {
  code: string;
  moduleAr: string;
  nameAr: string;
}

export const APP_ROLES: RoleDefinition[] = [
  { code: 'admin', nameAr: 'مدير النظام', description: 'صلاحيات كاملة على جميع الوحدات والمستخدمين والتدقيق' },
  { code: 'factory_manager', nameAr: 'مدير المصنع', description: 'إدارة التشغيل والاعتمادات والتقارير والمخزون والمشتريات' },
  { code: 'production_manager', nameAr: 'مدير الإنتاج', description: 'إدارة الإنتاج والبنط والطلبيات والماكينات والورديات واستيراد Excel' },
  { code: 'shift_supervisor', nameAr: 'مشرف الوردية', description: 'تسجيل ومراجعة واعتماد الإنتاج والبنط ومتابعة الطلبيات والتقارير' },
  { code: 'cutting_operator', nameAr: 'مسؤول القص', description: 'تسجيل ومتابعة عمليات القص المرتبطة بالطلبيات' },
  { code: 'warehouse_manager', nameAr: 'أمين المخزن', description: 'إدارة الخامات وحركات المخزون والمشتريات والموردين' },
  { code: 'hr_manager', nameAr: 'مدير الموارد البشرية', description: 'إدارة الموظفين والحضور والورديات وتقارير الأداء' },
  { code: 'viewer', nameAr: 'مراقب (للقراءة فقط)', description: 'استعراض لوحة التحكم والتقارير دون صلاحية تعديل' },
];

// 41 Granular Permissions
export const ALL_PERMISSIONS: PermissionDefinition[] = [
  { code: 'dashboard.view', moduleAr: 'لوحة التحكم', nameAr: 'عرض لوحة التحكم الرئيسية' },
  { code: 'orders.view', moduleAr: 'الطلبيات', nameAr: 'عرض الطلبيات وبنودها' },
  { code: 'orders.create', moduleAr: 'الطلبيات', nameAr: 'إنشاء طلبية جديدة' },
  { code: 'orders.update', moduleAr: 'الطلبيات', nameAr: 'تعديل الطلبيات ومعادلات البنط' },
  { code: 'orders.manage', moduleAr: 'الطلبيات', nameAr: 'إدارة دورة حياة الطلبية وإلغائها' },
  { code: 'customers.view', moduleAr: 'العملاء', nameAr: 'عرض العملاء' },
  { code: 'customers.create', moduleAr: 'العملاء', nameAr: 'إضافة عميل جديد' },
  { code: 'customers.manage', moduleAr: 'العملاء', nameAr: 'تعديل وإدارة العملاء' },
  { code: 'production.view', moduleAr: 'الإنتاج والنسج', nameAr: 'عرض سجلات الإنتاج' },
  { code: 'production.create', moduleAr: 'الإنتاج والنسج', nameAr: 'تسجيل إنتاج يومي ومشاركين' },
  { code: 'production.update', moduleAr: 'الإنتاج والنسج', nameAr: 'تعديل مسودات الإنتاج' },
  { code: 'production.manage', moduleAr: 'الإنتاج والنسج', nameAr: 'إصدار حركات عكسية وتصحيح الإنتاج' },
  { code: 'production.approve', moduleAr: 'الإنتاج والنسج', nameAr: 'اعتماد سجلات الإنتاج المكتملة' },
  { code: 'bunt.view', moduleAr: 'حسابات البنط', nameAr: 'عرض حسابات البنط' },
  { code: 'bunt.create', moduleAr: 'حسابات البنط', nameAr: 'إنشاء حساب بنط' },
  { code: 'bunt.update', moduleAr: 'حسابات البنط', nameAr: 'تعديل مسودة البنط' },
  { code: 'bunt.review', moduleAr: 'حسابات البنط', nameAr: 'مراجعة حساب البنط' },
  { code: 'bunt.approve', moduleAr: 'حسابات البنط', nameAr: 'اعتماد حساب البنط النهائي' },
  { code: 'cutting.view', moduleAr: 'قصات الطلبيات', nameAr: 'عرض ملفات القصات وربطها بالطلبيات' },
  { code: 'cutting.create', moduleAr: 'قصات الطلبيات', nameAr: 'استيراد ملفات القصات من Weave Link' },
  { code: 'cutting.manage', moduleAr: 'قصات الطلبيات', nameAr: 'إدارة وربط ملفات القصات' },
  { code: 'employees.view', moduleAr: 'الموظفون', nameAr: 'عرض الموظفين والنساجين' },
  { code: 'employees.create', moduleAr: 'الموظفون', nameAr: 'إضافة موظف جديد' },
  { code: 'employees.update', moduleAr: 'الموظفون', nameAr: 'تعديل بيانات الموظف' },
  { code: 'employees.manage', moduleAr: 'الموظفون', nameAr: 'إدارة أدوار وحالة الموظفين' },
  { code: 'attendance.view', moduleAr: 'الحضور والورديات', nameAr: 'عرض الحضور والإضافي والتنقل' },
  { code: 'attendance.manage', moduleAr: 'الحضور والورديات', nameAr: 'تسجيل وتعديل الحضور' },
  { code: 'machines.view', moduleAr: 'الماكينات', nameAr: 'عرض الماكينات وأسباب التوقف' },
  { code: 'machines.manage', moduleAr: 'الماكينات', nameAr: 'إدارة حالة الماكينات وأسباب التوقف' },
  { code: 'shifts.view', moduleAr: 'الورديات', nameAr: 'عرض الورديات والمستهدفات' },
  { code: 'shifts.manage', moduleAr: 'الورديات', nameAr: 'تعديل إعدادات الورديات' },
  { code: 'inventory.view', moduleAr: 'المخزون والخامات', nameAr: 'عرض المخازن والأرصدة' },
  { code: 'inventory.create', moduleAr: 'المخزون والخامات', nameAr: 'تسجيل حركة صرف أو إضافة' },
  { code: 'inventory.manage', moduleAr: 'المخزون والخامات', nameAr: 'إدارة الخامات والحركات العكسية' },
  { code: 'purchases.view', moduleAr: 'المشتريات والموردون', nameAr: 'عرض الموردين وأوامر الشراء' },
  { code: 'purchases.create', moduleAr: 'المشتريات والموردون', nameAr: 'إنشاء أمر شراء' },
  { code: 'purchases.manage', moduleAr: 'المشتريات والموردون', nameAr: 'استلام المشتريات وإدارة الموردين' },
  { code: 'reports.view', moduleAr: 'التقارير', nameAr: 'عرض تقارير الإنتاج والأداء' },
  { code: 'imports.manage', moduleAr: 'استيراد Excel', nameAr: 'استيراد ومراجعة دفعات Excel' },
  { code: 'users.manage', moduleAr: 'المستخدمون والصلاحيات', nameAr: 'إدارة المستخدمين وتعيين الأدوار' },
  { code: 'audit.view', moduleAr: 'سجل التدقيق', nameAr: 'عرض سجل المراجعة والتدقيق' },
];

export const ROLE_PERMISSION_MAP: Record<RoleCode, string[]> = {
  admin: ALL_PERMISSIONS.map((p) => p.code),
  factory_manager: ALL_PERMISSIONS.map((p) => p.code).filter((c) => c !== 'users.manage'),
  production_manager: [
    'dashboard.view',
    'orders.view',
    'orders.create',
    'orders.update',
    'orders.manage',
    'customers.view',
    'production.view',
    'production.create',
    'production.update',
    'production.manage',
    'production.approve',
    'bunt.view',
    'bunt.create',
    'bunt.update',
    'bunt.review',
    'bunt.approve',
    'cutting.view',
    'employees.view',
    'attendance.view',
    'machines.view',
    'machines.manage',
    'shifts.view',
    'shifts.manage',
    'reports.view',
    'imports.manage',
  ],
  shift_supervisor: [
    // Matches the exact verified RBAC test in the specification:
    // Allowed: Dashboard, Orders, Production, Bunt, Reports (+ read-only machines/shifts/attendance for dropdowns)
    // Forbidden: Inventory, Cutting, Employees, Purchases, Customers, Users, Audit
    'dashboard.view',
    'orders.view',
    'production.view',
    'production.create',
    'production.update',
    'production.approve',
    'bunt.view',
    'bunt.create',
    'bunt.review',
    'machines.view',
    'shifts.view',
    'reports.view',
  ],
  cutting_operator: [
    'dashboard.view',
    'orders.view',
    'cutting.view',
    'cutting.create',
    'cutting.manage',
  ],
  warehouse_manager: [
    'dashboard.view',
    'inventory.view',
    'inventory.create',
    'inventory.manage',
    'purchases.view',
    'purchases.create',
    'purchases.manage',
    'reports.view',
  ],
  hr_manager: [
    'dashboard.view',
    'employees.view',
    'employees.create',
    'employees.update',
    'employees.manage',
    'attendance.view',
    'attendance.manage',
    'shifts.view',
    'shifts.manage',
    'reports.view',
  ],
  viewer: [
    'dashboard.view',
    'reports.view',
  ],
};

export interface NavModuleMeta {
  key: string;
  labelAr: string;
  groupAr: string;
  requiredPermission: string;
}

export const ERP_MODULES: NavModuleMeta[] = [
  { key: 'dashboard', labelAr: 'لوحة التحكم', groupAr: 'النظرة العامة', requiredPermission: 'dashboard.view' },
  { key: 'orders', labelAr: 'الطلبيات', groupAr: 'المبيعات والتخطيط', requiredPermission: 'orders.view' },
  { key: 'designs', labelAr: 'التصميمات', groupAr: 'المبيعات والتخطيط', requiredPermission: 'orders.view' },
  { key: 'definitions', labelAr: 'القوائم والتعريفات', groupAr: 'المبيعات والتخطيط', requiredPermission: 'orders.view' },
  { key: 'customers', labelAr: 'العملاء', groupAr: 'المبيعات والتخطيط', requiredPermission: 'customers.view' },
  { key: 'production', labelAr: 'الإنتاج والنسج', groupAr: 'التشغيل والإنتاج', requiredPermission: 'production.view' },
  { key: 'bunt', labelAr: 'حسابات البنط', groupAr: 'التشغيل والإنتاج', requiredPermission: 'bunt.view' },
  { key: 'cutting', labelAr: 'قصات الطلبيات', groupAr: 'التشغيل والإنتاج', requiredPermission: 'cutting.view' },
  { key: 'machines', labelAr: 'الماكينات والورديات', groupAr: 'التشغيل والإنتاج', requiredPermission: 'machines.view' },
  { key: 'employees', labelAr: 'الموظفون والحضور', groupAr: 'الموارد البشرية', requiredPermission: 'employees.view' },
  { key: 'inventory', labelAr: 'الخامات والمخزون', groupAr: 'الإمداد والمخازن', requiredPermission: 'inventory.view' },
  { key: 'purchases', labelAr: 'المشتريات والموردون', groupAr: 'الإمداد والمخازن', requiredPermission: 'purchases.view' },
  { key: 'reports', labelAr: 'التقارير واستيراد Excel', groupAr: 'التحليل والبيانات', requiredPermission: 'reports.view' },
  { key: 'users', labelAr: 'المستخدمون والصلاحيات', groupAr: 'الإدارة والأمان', requiredPermission: 'users.manage' },
  { key: 'audit', labelAr: 'سجل التدقيق', groupAr: 'الإدارة والأمان', requiredPermission: 'audit.view' },
];
