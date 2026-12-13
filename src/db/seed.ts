import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureSchemaReady } from './bootstrap.ts';
import {
  appRoles,
  attendanceRecords,
  auditLogs,
  buntCalculations,
  customers,
  cuttingEntries,
  downtimeReasons,
  employeeRoles,
  employees,
  inventoryTransactions,
  machines,
  orderItems,
  orders,
  permissions,
  productionEntries,
  productionParticipants,
  purchaseOrderItems,
  purchaseOrders,
  rawMaterials,
  rolePermissions,
  shifts,
  suppliers,
  warehouses,
} from './schema.ts';
import { ALL_PERMISSIONS, APP_ROLES, ROLE_PERMISSION_MAP } from '../shared/rbac.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  await ensureSchemaReady();
  const existingRoles = await db.select({ value: count() }).from(appRoles);
  if ((existingRoles[0]?.value ?? 0) === 0) {
    const insertedRoles = await db
      .insert(appRoles)
      .values(APP_ROLES)
      .returning();

    const insertedPerms = await db
      .insert(permissions)
      .values(ALL_PERMISSIONS)
      .returning();

    const roleIdByCode = new Map(insertedRoles.map((r) => [r.code, r.id]));
    const permIdByCode = new Map(insertedPerms.map((p) => [p.code, p.id]));

    const rpRows: { roleId: number; permissionId: number }[] = [];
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
    // Keep existing shift rows and their IDs, but correct targets to the agreed factory baseline.
    await db.update(shifts).set({ targetBunt: 36 }).where(eq(shifts.durationHours, 8));
    await db.update(shifts).set({ targetBunt: 32 }).where(eq(shifts.durationHours, 7));
    await db.update(shifts).set({ targetBunt: 41 }).where(eq(shifts.durationHours, 9));
    return; // Preserve existing operational records; do not reseed them.
  }

  const insertedEmpRoles = await db
    .insert(employeeRoles)
    .values([
      { code: 'weaver', nameAr: 'نساج' },
      { code: 'assistant', nameAr: 'مساعد نساج' },
      { code: 'supervisor', nameAr: 'مشرف وردية' },
      { code: 'cutter', nameAr: 'فني قص' },
      { code: 'technician', nameAr: 'فني صيانة' },
    ])
    .returning();
  const empRoleMap = new Map(insertedEmpRoles.map((r) => [r.code, r.id]));

  const insertedShifts = await db
    .insert(shifts)
    .values([
      { code: 'shift_1', nameAr: 'الوردية الأولى', durationHours: 8, targetBunt: 36, startTime: '07:00', endTime: '15:00', isActive: true },
      { code: 'shift_2', nameAr: 'الوردية الثانية', durationHours: 7, targetBunt: 32, startTime: '15:00', endTime: '22:00', isActive: true },
      { code: 'shift_3', nameAr: 'الوردية الثالثة', durationHours: 9, targetBunt: 41, startTime: '22:00', endTime: '07:00', isActive: true },
    ])
    .returning();
  const shift1 = insertedShifts[0]!;
  const shift2 = insertedShifts[1]!;
  const shift3 = insertedShifts[2]!;

  // Machines 101-105 active, 106-110 inactive
  const insertedMachines = await db
    .insert(machines)
    .values([
      { machineNumber: '101', nameAr: 'ماكينة نسج 101', model: 'فان دي فيلي CRD', status: 'active', maxWidthCm: 400, notes: 'خط الإنتاج الرئيسي' },
      { machineNumber: '102', nameAr: 'ماكينة نسج 102', model: 'فان دي فيلي CRD', status: 'active', maxWidthCm: 400, notes: 'خط الإنتاج الرئيسي' },
      { machineNumber: '103', nameAr: 'ماكينة نسج 103', model: 'شونهر ألفا 400', status: 'active', maxWidthCm: 400, notes: 'سجاد كثافة عالية' },
      { machineNumber: '104', nameAr: 'ماكينة نسج 104', model: 'شونهر ألفا 400', status: 'active', maxWidthCm: 400, notes: 'موكيت وسجاد' },
      { machineNumber: '105', nameAr: 'ماكينة نسج 105', model: 'فان دي فيلي HCP', status: 'active', maxWidthCm: 400, notes: 'طلبيات تصدير' },
      { machineNumber: '106', nameAr: 'ماكينة نسج 106', model: 'شونهر ألفا 300', status: 'inactive', maxWidthCm: 300, notes: 'غير نشطة حاليًا' },
      { machineNumber: '107', nameAr: 'ماكينة نسج 107', model: 'شونهر ألفا 300', status: 'inactive', maxWidthCm: 300, notes: 'غير نشطة حاليًا' },
      { machineNumber: '108', nameAr: 'ماكينة نسج 108', model: 'فان دي فيلي CRT', status: 'inactive', maxWidthCm: 400, notes: 'غير نشطة حاليًا' },
      { machineNumber: '109', nameAr: 'ماكينة نسج 109', model: 'فان دي فيلي CRT', status: 'inactive', maxWidthCm: 400, notes: 'غير نشطة حاليًا' },
      { machineNumber: '110', nameAr: 'ماكينة نسج 110', model: 'نول إضافي 110', status: 'inactive', maxWidthCm: 400, notes: 'غير نشطة حاليًا' },
    ])
    .returning();

  const insertedReasons = await db
    .insert(downtimeReasons)
    .values([
      { code: 'MECH', nameAr: 'عطل ميكانيكي في النول', category: 'mechanical' },
      { code: 'ELEC', nameAr: 'انقطاع أو تذبذب كهربائي', category: 'electrical' },
      { code: 'YARN', nameAr: 'تقطع خيوط السداء أو اللحمة', category: 'yarn' },
      { code: 'DESIGN', nameAr: 'تغيير تصميم / تهيئة طلبية', category: 'changeover' },
      { code: 'MAT', nameAr: 'انتظار تغذية خامات', category: 'operational' },
      { code: 'MAINT', nameAr: 'صيانة وقائية مجدولة', category: 'mechanical' },
    ])
    .returning();

  // Exact employee names from specification (never auto-merged!)
  const insertedEmployees = await db
    .insert(employees)
    .values([
      { code: 'EMP-001', fullName: 'محمد حسانين', roleId: empRoleMap.get('weaver'), roleType: 'weaver', phone: '01001112201', defaultShiftId: shift1.id, notes: 'اسم مرجعي مستقل عن محمد حمدي محمد سليمان' },
      { code: 'EMP-002', fullName: 'محمد حمدي محمد سليمان', roleId: empRoleMap.get('weaver'), roleType: 'weaver', phone: '01001112202', defaultShiftId: shift1.id, notes: 'اسم مرجعي مستقل عن محمد حسانين' },
      { code: 'EMP-003', fullName: 'محمد نبيل', roleId: empRoleMap.get('weaver'), roleType: 'weaver', phone: '01001112203', defaultShiftId: shift2.id, notes: 'يحافظ على الاسم المطابق لملف Excel' },
      { code: 'EMP-004', fullName: 'أحمد السيد محمود', roleId: empRoleMap.get('weaver'), roleType: 'weaver', phone: '01001112204', defaultShiftId: shift2.id },
      { code: 'EMP-005', fullName: 'خالد عبد الرحمن', roleId: empRoleMap.get('weaver'), roleType: 'weaver', phone: '01001112205', defaultShiftId: shift3.id },
      { code: 'EMP-006', fullName: 'محمود رجب علي', roleId: empRoleMap.get('assistant'), roleType: 'assistant', phone: '01001112206', defaultShiftId: shift1.id },
      { code: 'EMP-007', fullName: 'إسلام فتحي حسن', roleId: empRoleMap.get('assistant'), roleType: 'assistant', phone: '01001112207', defaultShiftId: shift1.id },
      { code: 'EMP-008', fullName: 'كريم طارق سعد', roleId: empRoleMap.get('assistant'), roleType: 'assistant', phone: '01001112208', defaultShiftId: shift2.id },
      { code: 'EMP-009', fullName: 'يوسف جمال إبراهيم', roleId: empRoleMap.get('assistant'), roleType: 'assistant', phone: '01001112209', defaultShiftId: shift3.id },
      { code: 'EMP-010', fullName: 'طارق صبري شوقي', roleId: empRoleMap.get('supervisor'), roleType: 'supervisor', phone: '01001112210', defaultShiftId: shift1.id },
      { code: 'EMP-011', fullName: 'عمرو مصطفى كامل', roleId: empRoleMap.get('cutter'), roleType: 'cutter', phone: '01001112211', defaultShiftId: shift1.id },
    ])
    .returning();

  const insertedCustomers = await db
    .insert(customers)
    .values([
      { code: 'CUS-101', nameAr: 'شركة النيل للمفروشات والسجاد', phone: '01023456701', email: 'orders@nilecarpets.example', address: 'العاشر من رمضان - المنطقة الصناعية' },
      { code: 'CUS-102', nameAr: 'معارض الدلتا للموكيت الحديث', phone: '01023456702', email: 'supply@deltamoquette.example', address: 'طنطا - طريق الإسكندرية الزراعي' },
      { code: 'CUS-103', nameAr: 'مجموعة الفاروق للتصدير', phone: '01023456703', email: 'export@faroukgroup.example', address: 'القاهرة - مدينة نصر' },
    ])
    .returning();

  const insertedOrders = await db
    .insert(orders)
    .values([
      { orderNumber: 'ORD-2026-001', customerId: insertedCustomers[0]!.id, orderDate: '2026-11-20', dueDate: '2026-12-10', status: 'in_production', notes: 'طلبية سجاد كلاسيك 200×300' },
      { orderNumber: 'ORD-2026-002', customerId: insertedCustomers[1]!.id, orderDate: '2026-11-25', dueDate: '2026-12-15', status: 'in_production', notes: 'موكيت مساجد وفنادق عرض 400 سم' },
      { orderNumber: 'ORD-2026-003', customerId: insertedCustomers[2]!.id, orderDate: '2026-12-01', dueDate: '2026-12-22', status: 'confirmed', notes: 'طلبية تصدير عالية الكثافة' },
    ])
    .returning();

  const insertedItems = await db
    .insert(orderItems)
    .values([
      {
        orderId: insertedOrders[0]!.id,
        itemCode: 'ITM-01',
        productName: 'سجاد السندس الكلاسيكي 200×300',
        carpetType: 'سجاد',
        widthCm: 200,
        lengthCm: 300,
        densityPicks: 48,
        customFormulaFactor: 0.0005,
        customFormulaLabel: '(200 × 300 × 48 × 0.0005) ÷ 1000 = 1.44 بنط/قطعة',
        orderedQty: 250,
        unit: 'قطعة',
        buntPerUnit: 1.44,
      },
      {
        orderId: insertedOrders[1]!.id,
        itemCode: 'ITM-02',
        productName: 'موكيت السندس الفندقي عرض 400',
        carpetType: 'موكيت',
        widthCm: 400,
        lengthCm: 100,
        densityPicks: 36,
        customFormulaFactor: 0.0006,
        customFormulaLabel: '(400 × 100 × 36 × 0.0006) ÷ 1000 = 0.864 بنط/متر',
        orderedQty: 600,
        unit: 'متر',
        buntPerUnit: 0.864,
      },
      {
        orderId: insertedOrders[2]!.id,
        itemCode: 'ITM-03',
        productName: 'سجاد رويال 160×230 كثافة 60',
        carpetType: 'سجاد',
        widthCm: 160,
        lengthCm: 230,
        densityPicks: 60,
        customFormulaFactor: 0.00055,
        customFormulaLabel: '(160 × 230 × 60 × 0.00055) ÷ 1000 = 1.2144 بنط/قطعة',
        orderedQty: 180,
        unit: 'قطعة',
        buntPerUnit: 1.2144,
      },
    ])
    .returning();

  const insertedWarehouses = await db
    .insert(warehouses)
    .values([
      { code: 'WH-MAIN', nameAr: 'مخزن الخامات الرئيسي', location: 'عنبر أ - المصنع' },
      { code: 'WH-CHEM', nameAr: 'مخزن اللاتكس والتشطيب', location: 'عنبر ب - التجهيز' },
    ])
    .returning();

  const insertedMaterials = await db
    .insert(rawMaterials)
    .values([
      { sku: 'RM-PP-01', nameAr: 'غزل بولي بروبيلين هيت ست (بيج)', category: 'خيوط', unit: 'كجم', minStockLevel: 500, currentStock: 2450, warehouseId: insertedWarehouses[0]!.id, unitCost: 92 },
      { sku: 'RM-PP-02', nameAr: 'غزل بولي بروبيلين فريسيه (رمادي)', category: 'خيوط', unit: 'كجم', minStockLevel: 400, currentStock: 340, warehouseId: insertedWarehouses[0]!.id, unitCost: 96 },
      { sku: 'RM-JUTE-01', nameAr: 'خيط جوت للظهرية 12 ليبرة', category: 'ظهرية', unit: 'كجم', minStockLevel: 300, currentStock: 1120, warehouseId: insertedWarehouses[0]!.id, unitCost: 68 },
      { sku: 'RM-COT-01', nameAr: 'خيط سداء قطن مبروم 20/3', category: 'خيوط', unit: 'كجم', minStockLevel: 250, currentStock: 780, warehouseId: insertedWarehouses[0]!.id, unitCost: 115 },
      { sku: 'RM-LAT-01', nameAr: 'لاتكس تثبيت صناعي SBR', category: 'كيماويات', unit: 'لتر', minStockLevel: 600, currentStock: 420, warehouseId: insertedWarehouses[1]!.id, unitCost: 48 },
    ])
    .returning();

  const insertedSuppliers = await db
    .insert(suppliers)
    .values([
      { code: 'SUP-01', nameAr: 'المتحدة للغزل والخيوط الصناعية', contactPerson: 'م. سامي عبد الله', phone: '01122334455', address: 'العاشر من رمضان' },
      { code: 'SUP-02', nameAr: 'شركة الرواد للكيماويات واللاتكس', contactPerson: 'أ. هاني فؤاد', phone: '01122334466', address: 'برج العرب - الإسكندرية' },
    ])
    .returning();

  const insertedPO = await db
    .insert(purchaseOrders)
    .values([
      { poNumber: 'PO-2026-014', supplierId: insertedSuppliers[0]!.id, warehouseId: insertedWarehouses[0]!.id, orderDate: '2026-11-28', expectedDate: '2026-12-05', status: 'ordered', totalAmount: 96000, notes: 'توريد عاجل لتعويض مخزون الخيوط الرمادي' },
    ])
    .returning();

  await db.insert(purchaseOrderItems).values([
    { purchaseOrderId: insertedPO[0]!.id, materialId: insertedMaterials[1]!.id, quantityOrdered: 1000, quantityReceived: 0, unitCost: 96, lineTotal: 96000 },
  ]);

  await db.insert(inventoryTransactions).values([
    { txNumber: 'TX-2026-101', warehouseId: insertedWarehouses[0]!.id, materialId: insertedMaterials[0]!.id, txType: 'in', quantity: 2600, referenceType: 'opening', referenceId: 'INIT', reason: 'رصيد افتتاحي معتمد', txDate: '2026-11-01' },
    { txNumber: 'TX-2026-102', warehouseId: insertedWarehouses[0]!.id, materialId: insertedMaterials[0]!.id, txType: 'out', quantity: 150, referenceType: 'order', referenceId: 'ORD-2026-001', reason: 'صرف تشغيل ماكينة 101 و102', txDate: '2026-12-01' },
  ]);

  // Seed production entries: approved, ready_for_approval, and a duplicate group pair
  const m101 = insertedMachines[0]!;
  const m102 = insertedMachines[1]!;
  const m103 = insertedMachines[2]!;

  const insertedProd = await db
    .insert(productionEntries)
    .values([
      {
        entryNumber: 'PRD-2026-001',
        productionDate: '2026-12-01',
        machineId: m101.id,
        shiftId: shift1.id,
        orderId: insertedOrders[0]!.id,
        orderItemId: insertedItems[0]!.id,
        quantityProduced: 26,
        unit: 'قطعة',
        operatingHours: 7.5,
        downtimeMinutes: 30,
        downtimeReasonId: insertedReasons[2]!.id,
        status: 'approved',
        isDuplicateCandidate: false,
        duplicateGroupKey: '2026-12-01|101|shift_1',
        notes: 'وردية مستقرة بمشاركة نساج ومساعد',
        approvedByUid: 'system-seed',
        approvedAt: new Date(),
      },
      {
        entryNumber: 'PRD-2026-002',
        productionDate: '2026-12-02',
        machineId: m102.id,
        shiftId: shift2.id,
        orderId: insertedOrders[1]!.id,
        orderItemId: insertedItems[1]!.id,
        quantityProduced: 38,
        unit: 'متر',
        operatingHours: 7,
        downtimeMinutes: 0,
        status: 'ready_for_approval',
        isDuplicateCandidate: false,
        duplicateGroupKey: '2026-12-02|102|shift_2',
        notes: 'بانتظار اعتماد مشرف الوردية',
      },
      {
        entryNumber: 'PRD-2026-003',
        productionDate: '2026-12-02',
        machineId: m103.id,
        shiftId: shift1.id,
        orderId: insertedOrders[0]!.id,
        orderItemId: insertedItems[0]!.id,
        quantityProduced: 24,
        unit: 'قطعة',
        operatingHours: 7.5,
        downtimeMinutes: 30,
        downtimeReasonId: insertedReasons[0]!.id,
        status: 'ready_for_approval',
        isDuplicateCandidate: true,
        duplicateGroupKey: '2026-12-02|103|shift_1',
        notes: 'نفس التاريخ والماكينة والوردية — للمراجعة اليدوية',
      },
      {
        entryNumber: 'PRD-2026-004',
        productionDate: '2026-12-02',
        machineId: m103.id,
        shiftId: shift1.id,
        orderId: insertedOrders[0]!.id,
        orderItemId: insertedItems[0]!.id,
        quantityProduced: 12,
        unit: 'قطعة',
        operatingHours: 4,
        downtimeMinutes: 0,
        status: 'draft',
        isDuplicateCandidate: true,
        duplicateGroupKey: '2026-12-02|103|shift_1',
        notes: 'سجل ثانٍ في نفس التاريخ والماكينة والوردية (قيد المراجعة)',
      },
    ])
    .returning();

  // Equal distribution (no double counting!)
  await db.insert(productionParticipants).values([
    {
      productionEntryId: insertedProd[0]!.id,
      employeeId: insertedEmployees[0]!.id, // محمد حسانين
      participantRole: 'weaver',
      hoursWorked: 7.5,
      overtimeHours: 0,
      shareRatio: 0.5,
      attributedQuantity: 13,
      attributedBunt: 18.72,
    },
    {
      productionEntryId: insertedProd[0]!.id,
      employeeId: insertedEmployees[5]!.id, // محمود رجب علي
      participantRole: 'assistant',
      hoursWorked: 7.5,
      overtimeHours: 0,
      shareRatio: 0.5,
      attributedQuantity: 13,
      attributedBunt: 18.72,
    },
    {
      productionEntryId: insertedProd[1]!.id,
      employeeId: insertedEmployees[2]!.id, // محمد نبيل
      participantRole: 'weaver',
      hoursWorked: 7,
      overtimeHours: 1,
      shareRatio: 0.5,
      attributedQuantity: 19,
      attributedBunt: 16.416,
    },
    {
      productionEntryId: insertedProd[1]!.id,
      employeeId: insertedEmployees[7]!.id, // كريم طارق سعد
      participantRole: 'assistant',
      hoursWorked: 7,
      overtimeHours: 1,
      shareRatio: 0.5,
      attributedQuantity: 19,
      attributedBunt: 16.416,
    },
    {
      productionEntryId: insertedProd[2]!.id,
      employeeId: insertedEmployees[1]!.id, // محمد حمدي محمد سليمان
      participantRole: 'weaver',
      hoursWorked: 7.5,
      overtimeHours: 0,
      shareRatio: 1,
      attributedQuantity: 24,
      attributedBunt: 34.56,
    },
  ]);

  await db.insert(buntCalculations).values([
    {
      calculationNumber: 'BNT-2026-001',
      productionEntryId: insertedProd[0]!.id,
      orderItemId: insertedItems[0]!.id,
      widthCm: 200,
      lengthCm: 300,
      densityPicks: 48,
      formulaFactor: 0.0005,
      quantityProduced: 26,
      calculatedBunt: 37.44,
      status: 'approved',
      reviewNotes: 'مطابق لمعادلة الطلبية',
      reviewedByUid: 'system-seed',
      reviewedAt: new Date(),
      approvedByUid: 'system-seed',
      approvedAt: new Date(),
    },
    {
      calculationNumber: 'BNT-2026-002',
      productionEntryId: insertedProd[1]!.id,
      orderItemId: insertedItems[1]!.id,
      widthCm: 400,
      lengthCm: 100,
      densityPicks: 36,
      formulaFactor: 0.0006,
      quantityProduced: 38,
      calculatedBunt: 32.832,
      status: 'reviewed',
      reviewNotes: 'تمت المراجعة وجاهز للاعتماد',
      reviewedByUid: 'system-seed',
      reviewedAt: new Date(),
    },
  ]);

  await db.insert(cuttingEntries).values([
    {
      cuttingNumber: 'CUT-2026-001',
      cuttingDate: '2026-12-02',
      orderId: insertedOrders[0]!.id,
      orderItemId: insertedItems[0]!.id,
      operatorEmployeeId: insertedEmployees[10]!.id,
      cutQuantity: 20,
      wasteQuantity: 0.5,
      unit: 'قطعة',
      status: 'completed',
      notes: 'قص وتشطيب الدفعة الأولى من ORD-2026-001',
    },
  ]);

  await db.insert(attendanceRecords).values([
    {
      employeeId: insertedEmployees[0]!.id,
      workDate: '2026-12-01',
      shiftId: shift1.id,
      machineId: m101.id,
      status: 'present',
      regularHours: 8,
      overtimeHours: 0,
      downtimeMinutes: 30,
    },
    {
      employeeId: insertedEmployees[2]!.id,
      workDate: '2026-12-02',
      shiftId: shift2.id,
      machineId: m102.id,
      transferredFromMachineId: m101.id,
      status: 'present',
      regularHours: 7,
      overtimeHours: 1,
      downtimeMinutes: 0,
      notes: 'تنقل من ماكينة 101 إلى 102 مع ساعة إضافي',
    },
  ]);

  await db.insert(auditLogs).values([
    {
      actorUid: 'system-seed',
      actorEmail: 'system@sondos-erp.local',
      actorRole: 'admin',
      action: 'SYSTEM_SEED',
      tableName: 'all_tables',
      recordId: 'baseline-v2',
      summaryAr: 'تهيئة البيانات الأساسية لمصنع السندس (الماكينات 101–110، الورديات، الأدوار الـ 8، الصلاحيات الـ 41)',
      afterData: JSON.stringify({ machines: 10, shifts: 3, roles: 8, permissions: 41 }),
    },
  ]);
}
