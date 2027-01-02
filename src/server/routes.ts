import { Router } from 'express';
import type { Response } from 'express';
import { and, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appRoles,
  attendanceRecords,
  attendanceProductionLinks,
  auditLogs,
  buntCalculations,
  customers,
  cuttingEntries,
  downtimeReasons,
  designs,
  employeeNameAliases,
  employeeRoles,
  employees,
  holidays,
  importBatches,
  importRows,
  inventoryTransactions,
  finishedGoodsLots,
  finishedGoodsTransactions,
  lookupDefinitions,
  machines,
  machineMaintenanceRecords,
  machineMaintenanceSchedules,
  orderDesigns,
  orderStories,
  orderItems,
  orders,
  permissions,
  productionEntries,
  productionParticipants,
  profiles,
  purchaseOrderItems,
  purchaseOrders,
  rawMaterials,
  rolePermissions,
  shifts,
  suppliers,
  userPermissionOverrides,
  userRoles,
  warehouses,
} from '../db/schema.ts';
import { writeAuditLog } from '../db/audit.ts';
import { requireAuth, requirePermission } from '../middleware/auth.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { APP_ROLES } from '../shared/rbac.ts';
import type { RoleCode } from '../shared/rbac.ts';
import { calculateAdjustedStoryCount, calculateStoryLinearMeters, calculateStoryMetrics, getStoryCutGroupKey, getStoryInventoryGroupKey, sumUniqueStoryScheduleLengths, normalizeStoryColorCode, parseStoryDrawingCode, parseStoryIdFromFinishedGoodsLotNumber, calculateFinishedGoodsLotBalance, parseStorySourceCount, resolveStorySize, resolveStoryWeight } from './story-calculations.ts';
import { hasLegacyFinishedGoodsLotForStoryFile } from './story-deletion-guard.ts';
import { isSafeStoryStoragePath, parseStoryStorageCleanupState, serializeStoryStorageCleanupState } from './story-storage-cleanup.ts';
import { consumeMatchingFingerprint, fingerprintProductionImportRow, parseProductionImportPayload, splitProductionImportNames } from './production-import-dedupe.ts';
import { getShiftClockHours, isValidProductionParticipantRole } from './production-attendance.ts';

export const apiRouter = Router();
// Attendance is derived from approved production. Multiple approved entries
// for the same employee/date/shift share one attendance row and retain links.
async function createProductionAttendanceLinks(tx: any, entry: any, crew: any[]): Promise<void> {
  const [shift] = await tx.select().from(shifts).where(eq(shifts.id, entry.shiftId));
  if (!shift) throw new Error('ATTENDANCE_SHIFT_NOT_FOUND');
  const hours = getShiftClockHours(shift.startTime, shift.endTime, Number(shift.durationHours));
  const dateValue = String(entry.productionDate).slice(0, 10);
  for (const participant of crew) {
    const [existing] = await tx.select().from(attendanceRecords).where(and(
      eq(attendanceRecords.employeeId, participant.employeeId),
      eq(attendanceRecords.workDate, dateValue),
      eq(attendanceRecords.shiftId, entry.shiftId),
    ));
    let attendance = existing;
    if (!attendance) {
      const [created] = await tx.insert(attendanceRecords).values({
        employeeId: participant.employeeId,
        workDate: dateValue,
        shiftId: entry.shiftId,
        machineId: entry.machineId,
        status: 'present',
        sourceType: 'production',
        clockInTime: shift.startTime,
        clockOutTime: shift.endTime,
        regularHours: hours,
        overtimeHours: Number(participant.overtimeHours || 0),
        downtimeMinutes: 0,
        notes: 'حضور تلقائي من سجل الإنتاج ' + entry.entryNumber,
        createdByUid: entry.approvedByUid || 'system',
      }).onConflictDoNothing().returning();
      attendance = created;
      if (!attendance) {
        const [concurrentAttendance] = await tx.select().from(attendanceRecords).where(and(
          eq(attendanceRecords.employeeId, participant.employeeId),
          eq(attendanceRecords.workDate, dateValue),
          eq(attendanceRecords.shiftId, entry.shiftId),
        ));
        if (!concurrentAttendance) throw new Error('ATTENDANCE_CONCURRENT_CREATE_FAILED');
        attendance = concurrentAttendance;
      }
    } else if (attendance.sourceType === 'production') {
      const [updated] = await tx.update(attendanceRecords).set({
        status: 'present',
        clockInTime: shift.startTime,
        clockOutTime: shift.endTime,
        regularHours: hours,
        overtimeHours: Math.max(Number(attendance.overtimeHours || 0), Number(participant.overtimeHours || 0)),
        notes: String(attendance.notes || '').includes(entry.entryNumber)
          ? attendance.notes
          : [attendance.notes, 'سجل إنتاج إضافي/مستعاد ' + entry.entryNumber].filter(Boolean).join('؛ '),
      }).where(eq(attendanceRecords.id, attendance.id)).returning();
      attendance = updated || attendance;
    }
    const [existingLink] = await tx.select().from(attendanceProductionLinks).where(and(
      eq(attendanceProductionLinks.attendanceId, attendance.id),
      eq(attendanceProductionLinks.productionEntryId, entry.id),
    ));
    if (existingLink) {
      if (!existingLink.isActive) await tx.update(attendanceProductionLinks).set({ isActive: true, reversedAt: null })
        .where(eq(attendanceProductionLinks.id, existingLink.id));
    } else {
      await tx.insert(attendanceProductionLinks).values({ attendanceId: attendance.id, productionEntryId: entry.id });
    }
  }
}

async function reverseProductionAttendanceLinks(tx: any, productionEntryId: number): Promise<void> {
  const links = await tx.select().from(attendanceProductionLinks)
    .where(and(eq(attendanceProductionLinks.productionEntryId, productionEntryId), eq(attendanceProductionLinks.isActive, true)));
  for (const link of links) {
    await tx.update(attendanceProductionLinks).set({ isActive: false, reversedAt: new Date() })
      .where(eq(attendanceProductionLinks.id, link.id));
    const [attendance] = await tx.select().from(attendanceRecords).where(eq(attendanceRecords.id, link.attendanceId));
    if (!attendance || attendance.sourceType !== 'production') continue;
    const remaining = await tx.select({ id: attendanceProductionLinks.id }).from(attendanceProductionLinks)
      .where(and(eq(attendanceProductionLinks.attendanceId, attendance.id), eq(attendanceProductionLinks.isActive, true)));
    if (remaining.length === 0) {
      await tx.update(attendanceRecords).set({
        status: 'off',
        regularHours: 0,
        overtimeHours: 0,
        notes: [attendance.notes, 'تم إلغاء الحضور تلقائيًا بعد عكس سجل الإنتاج'].filter(Boolean).join('؛ '),
      }).where(eq(attendanceRecords.id, attendance.id));
    }
  }
}

async function deleteStoryStorageObject(storagePath: string): Promise<void> {
  if (!isSafeStoryStoragePath(storagePath)) {
    throw new Error('مسار ملف القصة غير صالح لتنظيف التخزين');
  }
  const { supabaseUrl, serviceKey } = getSupabaseStorageConfig();
  const response = await fetch(supabaseUrl + '/storage/v1/object/story-files', {
    method: 'DELETE',
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: [storagePath] }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error('Supabase Storage delete failed (' + response.status + '): ' + detail.slice(0, 300));
  }
}


function normalizeEmployeeAliasName(value: string): string {
  return String(value || '')
    .normalize('NFKC')
    .replace(/[\u0640\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ى/g, 'ي')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

function isPlaceholderEmployeeName(value: string): boolean {
  const normalized = normalizeEmployeeAliasName(value);
  return !normalized || ['مساعدثاني', 'لايوجد', '0', 'غيرموجود', 'بدون'].includes(normalized);
}

function requireSystemAdmin(req: AuthRequest, res: Response): boolean {
  if (req.authContext?.actualRole !== 'admin') {
    res.status(403).json({ error: 'إدارة الأسماء البديلة متاحة لمدير النظام فقط' });
    return false;
  }
  return true;
}

async function assertDesignItemOptions(tx: any, designId: number, customerId: number, item: { widthCm: number; lengthCm: number; carpetType: string; colors: string }): Promise<void> {
  const [design] = await tx.select({
    id: designs.id, linkedCustomerId: designs.linkedCustomerId,
    colors: designs.colors, sizeOptions: designs.sizeOptions, status: designs.status,
  }).from(designs).where(eq(designs.id, designId));
  if (!design || design.status !== 'active') throw new Error('التصميم المحدد غير موجود أو غير نشط');
  await assertDesignCustomer(tx, designId, customerId);
  const allowedSizes = String(design.sizeOptions || '').split('||').map((v: string) => v.trim()).filter(Boolean);
  if (allowedSizes.length) {
    const isRoll = /رول|roll/i.test(item.carpetType);
    const key = isRoll ? 'roll:' + Number(item.widthCm) : 'carpet:' + Number(item.widthCm) + 'x' + Number(item.lengthCm);
    if (!allowedSizes.includes(key)) throw new Error('المقاس المحدد غير مسموح به في هذا التصميم: ' + key);
  }
  const allowedColors = String(design.colors || '').split('||').map((v: string) => v.trim()).filter(Boolean);
  const selectedColor = String(item.colors || '').trim();
  if (allowedColors.length && (!selectedColor || !allowedColors.includes(selectedColor))) {
    throw new Error('اللون المحدد غير مسموح به في التصميم المختار.');
  }
}

async function assertDesignCustomer(tx: any, designId: number, customerId: number): Promise<void> {
  const [design] = await tx.select({ linkedCustomerId: designs.linkedCustomerId }).from(designs).where(eq(designs.id, designId));
  if (design?.linkedCustomerId && Number(design.linkedCustomerId) !== Number(customerId)) {
    throw new Error('التصميم مخصص لعميل مختلف عن العميل المحدد في الطلبية.');
  }
  const existingLinks = await tx.select({ customerId: orders.customerId }).from(orderDesigns)
    .innerJoin(orders, eq(orderDesigns.orderId, orders.id)).where(eq(orderDesigns.designId, designId));
  if (existingLinks.some((link: { customerId: number }) => link.customerId !== customerId)) {
    throw new Error('لا يمكن ربط التصميم بعميل مختلف؛ التصميم مخصص للعميل الذي ارتبط به أول مرة.');
  }
}

function getSupabaseStorageConfig() {
  const projectRef = process.env.SUPABASE_PROJECT_REF || '';
  const supabaseUrl = (process.env.SUPABASE_URL || (projectRef ? 'https://' + projectRef + '.supabase.co' : '')).replace(/\/$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) throw new Error('رفع ومعاينة التصميمات يحتاجان ضبط SUPABASE_URL أو SUPABASE_PROJECT_REF وSUPABASE_SERVICE_ROLE_KEY في إعدادات Vercel.');
  return { supabaseUrl, serviceKey };
}

async function createDesignSignedUrl(storagePath: string): Promise<string> {
  if (!storagePath) return '';
  try {
    const { supabaseUrl, serviceKey } = getSupabaseStorageConfig();
    const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(supabaseUrl + '/storage/v1/object/sign/design-files/' + encodedPath, {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 3600 }),
    });
    if (!response.ok) {
      console.warn('Design preview URL unavailable; keeping the saved design record available.');
      return '';
    }
    const data = await response.json() as { signedURL?: string };
    if (!data.signedURL) return '';
    return data.signedURL.startsWith('http') ? data.signedURL : supabaseUrl + '/storage/v1' + (data.signedURL.startsWith('/') ? '' : '/') + data.signedURL;
  } catch (error) {
    console.warn('Could not create a signed preview URL for a stored design:', error);
    return '';
  }
}

async function createDesignSignedUpload(fileName: string, mimeType: string): Promise<{ storagePath: string; signedUrl: string }> {
  const { supabaseUrl, serviceKey } = getSupabaseStorageConfig();
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/x-ms-bmp', 'application/pdf'];
  if (!allowed.includes(mimeType)) throw new Error('نوع ملف التصميم غير مدعوم');
  const safeName = fileName.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-120) || 'design-file';
  const storagePath = 'designs/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '-' + safeName;
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(supabaseUrl + '/storage/v1/object/upload/sign/design-files/' + encodedPath, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json', 'x-upsert': 'false' },
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('Create signed design upload failed:', response.status, detail);
    throw new Error('تعذر تجهيز رابط الرفع الآمن للتصميم');
  }
  const data = await response.json() as { signedURL?: string; token?: string };
  if (!data.signedURL) throw new Error('لم يرجع مخزن التصميمات رابط رفع صالحًا');
  const signedUrl = data.signedURL.startsWith('http') ? data.signedURL : supabaseUrl + '/storage/v1' + (data.signedURL.startsWith('/') ? '' : '/') + data.signedURL;
  return { storagePath, signedUrl };
}

async function uploadDesignFile(fileName: string, mimeType: string, base64: string): Promise<string> {
  const { supabaseUrl, serviceKey } = getSupabaseStorageConfig();
  const safeName = fileName.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-120) || 'design-file';
  const storagePath = 'stories/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '-' + safeName;
  const bytes = Buffer.from(base64.replace(/^data:[^,]+,/, ''), 'base64');
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new Error('حجم ملف التصميم يجب ألا يتجاوز 10 ميجابايت');
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/x-ms-bmp', 'application/pdf'];
  if (!allowed.includes(mimeType)) throw new Error('نوع الملف غير مدعوم. ارفع صورة JPG أو JPEG أو BMP أو PNG أو WEBP أو GIF أو ملف PDF.');
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(supabaseUrl + '/storage/v1/object/design-files/' + encodedPath, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': mimeType, 'x-upsert': 'false' },
    body: bytes,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('Design storage upload failed:', response.status, detail);
    throw new Error('تعذر رفع الملف إلى مخزن التصميمات الخاص؛ راجع إعدادات التخزين والمفتاح السري.');
  }
  return storagePath;
}


async function createStorageSignedUrl(bucket: string, storagePath: string): Promise<string> {
  if (bucket === 'story-files' && !isSafeStoryStoragePath(storagePath)) {
    throw new Error('مسار ملف القصة غير صالح');
  }
  if (!storagePath) throw new Error('مسار الملف غير موجود');
  const { supabaseUrl, serviceKey } = getSupabaseStorageConfig();
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(supabaseUrl + '/storage/v1/object/sign/' + bucket + '/' + encodedPath, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  if (!response.ok) throw new Error('تعذر إنشاء رابط تنزيل آمن لملف القصة');
  const data = await response.json() as { signedURL?: string };
  if (!data.signedURL) throw new Error('لم يرجع مخزن الملفات رابط تنزيل صالحًا');
  return data.signedURL.startsWith('http') ? data.signedURL : supabaseUrl + '/storage/v1' + (data.signedURL.startsWith('/') ? '' : '/') + data.signedURL;
}

function normalizeStoryUploadMimeType(fileName: string, mimeType: string, fileSize: unknown): string {
  const size = Number(fileSize);
  if (!Number.isSafeInteger(size) || size <= 0 || size > 20 * 1024 * 1024) {
    throw new Error('حجم ملف القصة يجب أن يكون أكبر من صفر ولا يتجاوز 20 ميجابايت');
  }
  const extension = String(fileName || '').trim().split('.').pop()?.toLowerCase() || '';
  const mimeByExtension: Record<string, string> = {
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  };
  const expectedMime = mimeByExtension[extension];
  const suppliedMime = String(mimeType || '').toLowerCase().trim();
  if (!expectedMime || ![expectedMime, 'application/octet-stream'].includes(suppliedMime)) {
    throw new Error('امتداد ملف القصة أو نوعه غير مدعوم؛ الملفات المسموحة XLS وXLSX وXLSM فقط');
  }
  return expectedMime;
}

async function createStorySignedUpload(fileName: string, mimeType: string, fileSize: unknown): Promise<{ storagePath: string; signedUrl: string }> {
  normalizeStoryUploadMimeType(fileName, mimeType, fileSize);
  const { supabaseUrl, serviceKey } = getSupabaseStorageConfig();
  const bucket = 'story-files';
  const bucketUrl = supabaseUrl + '/storage/v1/bucket/' + bucket;
  const bucketCheck = await fetch(bucketUrl, { headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey } });
  if (!bucketCheck.ok) {
    const created = await fetch(supabaseUrl + '/storage/v1/bucket', {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: bucket, name: bucket, public: false, file_size_limit: 20971520, allowed_mime_types: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'application/vnd.ms-excel.sheet.macroEnabled.12', 'application/octet-stream'] }),
    });
    if (!created.ok) {
      const verify = await fetch(bucketUrl, { headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey } });
      if (!verify.ok) throw new Error('تعذر تجهيز مخزن ملفات القصات في Supabase Storage');
    }
  }
  const safeName = String(fileName).trim().replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-120) || 'story.xlsx';
  const storagePath = 'stories/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '-' + safeName;
  if (!isSafeStoryStoragePath(storagePath)) throw new Error('تعذر إنشاء مسار آمن لملف القصة');
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(supabaseUrl + '/storage/v1/object/upload/sign/' + bucket + '/' + encodedPath, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json', 'x-upsert': 'false' },
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('Create signed story upload failed:', response.status, detail);
    throw new Error('تعذر تجهيز رابط رفع ملف القصة');
  }
  const data = await response.json() as { signedURL?: string; signedUrl?: string; url?: string; token?: string };
  // The Storage REST API returns "url" + "token"; the JS SDK exposes this as "signedUrl".
  // Accept all known response shapes so the raw REST call does not reject a valid upload URL.
  const returnedUrl = data.signedURL || data.signedUrl || data.url;
  if (!returnedUrl) {
    console.error('Create signed story upload returned no URL:', { responseKeys: Object.keys(data || {}), hasToken: Boolean(data?.token) });
    throw new Error('لم يرجع مخزن القصات رابط رفع صالحًا (استجابة التخزين غير مكتملة)');
  }
  let signedUrl = returnedUrl.startsWith('http')
    ? returnedUrl
    : supabaseUrl + '/storage/v1' + (returnedUrl.startsWith('/') ? '' : '/') + returnedUrl;
  const parsedSignedUrl = new URL(signedUrl);
  const expectedOrigin = new URL(supabaseUrl).origin;
  if (parsedSignedUrl.origin !== expectedOrigin || !parsedSignedUrl.pathname.includes('/storage/v1/object/upload/sign/' + bucket + '/')) {
    throw new Error('رابط رفع ملف القصة الذي رجع من التخزين غير صالح');
  }
  if (data.token) {
    const parsedUrl = new URL(signedUrl);
    if (!parsedUrl.searchParams.has('token')) parsedUrl.searchParams.set('token', data.token);
    signedUrl = parsedUrl.toString();
  }
  return { storagePath, signedUrl };
}

async function uploadStoryWorkbook(fileName: string, mimeType: string, base64: string): Promise<string> {
  const { supabaseUrl, serviceKey } = getSupabaseStorageConfig();
  const bucket = 'story-files';
  const bucketUrl = supabaseUrl + '/storage/v1/bucket/' + bucket;
  const bucketCheck = await fetch(bucketUrl, { headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey } });
  if (!bucketCheck.ok) {
    const created = await fetch(supabaseUrl + '/storage/v1/bucket', {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: bucket, name: bucket, public: false, file_size_limit: 20971520, allowed_mime_types: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'application/vnd.ms-excel.sheet.macroEnabled.12', 'application/octet-stream'] }),
    });
    if (!created.ok) {
      const verify = await fetch(bucketUrl, { headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey } });
      if (!verify.ok) throw new Error('تعذر تجهيز مخزن ملفات القصات في Supabase Storage');
    }
  }
  const safeName = fileName.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-120) || 'story.xlsx';
  const storagePath = 'stories/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '-' + safeName;
  const bytes = Buffer.from(base64.replace(/^data:[^,]+,/, ''), 'base64');
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error('حجم ملف القصة يجب ألا يتجاوز 20 ميجابايت');
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(supabaseUrl + '/storage/v1/object/' + bucket + '/' + encodedPath, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': mimeType || 'application/octet-stream', 'x-upsert': 'false' },
    body: bytes,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('Story file upload failed:', response.status, detail);
    throw new Error('تعذر حفظ ملف القصة الأصلي في مخزن الملفات');
  }
  return storagePath;
}

function computeBuntPerUnit(widthCm: number, lengthCm: number, densityPicks: number, factor: number): number {
  const val = (widthCm * lengthCm * densityPicks * factor) / 1000;
  return Number(val.toFixed(4));
}

// 1. Auth Profile & Session Info
apiRouter.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json({
    user: req.authContext,
    roles: APP_ROLES,
  });
});

// 2. Dashboard Overview
apiRouter.get('/dashboard', requireAuth, requirePermission('dashboard.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [allMachines, allShifts, allProd, allOrders, allOrderItems, allCustomers, allMaterials, allAudit, allParticipants, allEmployees] = await Promise.all([
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(shifts).orderBy(shifts.code),
      db.select().from(productionEntries).orderBy(desc(productionEntries.id)),
      db.select().from(orders).orderBy(desc(orders.id)),
      db.select().from(orderItems),
      db.select().from(customers),
      db.select().from(rawMaterials),
      db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(8),
      db.select().from(productionParticipants),
      db.select({ id: employees.id, roleType: employees.roleType, isActive: employees.isActive }).from(employees),
    ]);

    const nonReversedProd = allProd.filter((p) => p.status !== 'reversed');
    const reportableProd = nonReversedProd.filter((p) => p.status === 'approved' || Boolean(p.sourceImportRowId));
    const totalProduced = reportableProd.reduce((sum, p) => sum + Number(p.quantityProduced || 0), 0);
    const approvedProdCount = nonReversedProd.filter((p) => p.status === 'approved').length;
    const pendingApprovalCount = nonReversedProd.filter((p) => p.status === 'ready_for_approval').length;
    const duplicateFlaggedCount = nonReversedProd.filter((p) => p.isDuplicateCandidate).length;
    const totalApprovedBunt = reportableProd
      .filter((entry) => entry.status === 'approved')
      .reduce((sum, entry) => sum + Number(entry.quantityProduced || 0), 0);
    const lowStockMaterials = allMaterials.filter((m) => m.isActive && Number(m.currentStock) <= Number(m.minStockLevel));
    const todayParts = new Intl.DateTimeFormat('en', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const todayInEgypt = todayParts.find((part) => part.type === 'year')!.value + '-' + todayParts.find((part) => part.type === 'month')!.value + '-' + todayParts.find((part) => part.type === 'day')!.value;
    const overdueOrders = allOrders
      .filter((order) => !['delivered', 'cancelled'].includes(order.status) && Boolean(order.dueDate) && String(order.dueDate) < todayInEgypt)
      .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
      .slice(0, 8)
      .map((order) => ({ ...order, customerName: allCustomers.find((customer) => customer.id === order.customerId)?.nameAr ?? 'عميل غير معروف' }));
    const overdueOrdersCount = allOrders.filter((order) => !['delivered', 'cancelled'].includes(order.status) && Boolean(order.dueDate) && String(order.dueDate) < todayInEgypt).length;
    const activeMachines = allMachines.filter((m) => m.status === 'active');
    const latestProductionDate = reportableProd.reduce((latest, p) => p.productionDate > latest ? p.productionDate : latest, '');
    const latestDayEntries = latestProductionDate ? reportableProd.filter((p) => p.productionDate === latestProductionDate) : [];
    const machineById = new Map(allMachines.map((machine) => [machine.id, machine]));
    const employeeById = new Map(allEmployees.map((employee) => [employee.id, employee]));
    const participantsByEntry = new Map<number, typeof allParticipants>();
    for (const participant of allParticipants) {
      const list = participantsByEntry.get(participant.productionEntryId) ?? [];
      list.push(participant);
      participantsByEntry.set(participant.productionEntryId, list);
    }
    const productionByDate = new Map<string, { date: string; entriesCount: number; totalQuantity: number; approvedQuantity: number; targetQuantity: number; completeCrewCount: number; incompleteCrewCount: number }>();
    for (const entry of reportableProd) {
      const current = productionByDate.get(entry.productionDate) ?? { date: entry.productionDate, entriesCount: 0, totalQuantity: 0, approvedQuantity: 0, targetQuantity: 0, completeCrewCount: 0, incompleteCrewCount: 0 };
      current.entriesCount += 1;
      current.totalQuantity += Number(entry.quantityProduced || 0);
      if (entry.status === 'approved') current.approvedQuantity += Number(entry.quantityProduced || 0);
      const entryShift = allShifts.find((shift) => shift.id === entry.shiftId);
      const entryMachine = machineById.get(entry.machineId);
      const machineRate = Number(entryMachine?.targetBuntPerHour || 0);
      const fallbackShiftRate = entryShift && Number(entryShift.durationHours) > 0 ? Number(entryShift.targetBunt) / Number(entryShift.durationHours) : 0;
      // A configured machine target rate takes precedence; legacy machines fall back to the configured shift target.
      current.targetQuantity += (machineRate > 0 ? machineRate : fallbackShiftRate) * Number(entry.operatingHours || 0);
      const participants = participantsByEntry.get(entry.id) ?? [];
      const employeeIds = new Set<number>();
      let weaverCount = 0;
      let assistantCount = 0;
      let invalidParticipant = false;
      for (const participant of participants) {
        const employee = employeeById.get(participant.employeeId);
        if (!employee || !employee.isActive || employee.roleType !== participant.participantRole || employeeIds.has(participant.employeeId)) {
          invalidParticipant = true;
          continue;
        }
        employeeIds.add(participant.employeeId);
        if (participant.participantRole === 'weaver') weaverCount += 1;
        else if (participant.participantRole === 'assistant') assistantCount += 1;
        else invalidParticipant = true;
      }
      if (!invalidParticipant && weaverCount === 1 && assistantCount === 2 && employeeIds.size === 3) current.completeCrewCount += 1;
      else current.incompleteCrewCount += 1;
      productionByDate.set(entry.productionDate, current);
    }
    const dailySummary = Array.from(productionByDate.values()).sort((a, b) => a.date.localeCompare(b.date)).map((row) => ({
      ...row,
      totalQuantity: Number(row.totalQuantity.toFixed(2)),
      approvedQuantity: Number(row.approvedQuantity.toFixed(2)),
      targetQuantity: Number(row.targetQuantity.toFixed(2)),
    }));
    const productionTrend = dailySummary.slice(-7).map(({ date, totalQuantity }) => ({ date, quantity: totalQuantity }));
    const customerNames = new Map(allCustomers.map((c) => [c.id, c.nameAr]));
    const latestOrders = allOrders.slice(0, 5).map((o) => ({
      ...o,
      customerName: customerNames.get(o.customerId) ?? 'عميل غير معروف',
      items: allOrderItems.filter((item) => item.orderId === o.id),
    }));

    res.json({
      kpis: {
        totalProduced: Number(totalProduced.toFixed(2)),
        totalApprovedBunt: Number(totalApprovedBunt.toFixed(2)),
        activeMachinesCount: activeMachines.length,
        inactiveMachinesCount: allMachines.filter((machine) => machine.status === 'inactive').length,
        maintenanceMachinesCount: allMachines.filter((machine) => machine.status === 'maintenance').length,
        totalMachinesCount: allMachines.length,
        pendingApprovalCount,
        approvedProdCount,
        duplicateFlaggedCount,
        activeOrdersCount: allOrders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length,
        lowStockCount: lowStockMaterials.length,
        overdueOrdersCount,
      },
      machines: allMachines,
      shifts: allShifts,
      recentProduction: [...nonReversedProd].sort((a, b) => b.productionDate.localeCompare(a.productionDate) || b.id - a.id).slice(0, 6),
      latestProductionDay: {
        date: latestProductionDate,
        entriesCount: latestDayEntries.length,
        totalQuantity: Number(latestDayEntries.reduce((sum, p) => sum + Number(p.quantityProduced || 0), 0).toFixed(2)),
        machineCount: new Set(latestDayEntries.map((p) => p.machineId)).size,
        totalDowntimeMinutes: latestDayEntries.reduce((sum, p) => sum + Number(p.downtimeMinutes || 0), 0),
      },
      latestOrders,
      overdueOrders,
      productionTrend,
      dailySummary,
      lowStockMaterials,
      recentAudit: allAudit,
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'تعذر تحميل بيانات لوحة التحكم' });
  }
});

apiRouter.post('/storage/story-upload-url', requireAuth, requirePermission('cutting.create'), async (req: AuthRequest, res: Response) => {
  try {
    const { fileName, mimeType, fileSize } = req.body || {};
    if (typeof fileName !== 'string' || !fileName.trim() || fileName.length > 255 || typeof mimeType !== 'string') {
      return res.status(400).json({ error: 'اسم الملف أو نوعه غير صالح' });
    }
    const upload = await createStorySignedUpload(fileName, mimeType, fileSize);
    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'ISSUE_STORY_UPLOAD_URL',
      tableName: 'order_stories',
      recordId: upload.storagePath,
      summaryAr: 'إنشاء رابط رفع مؤقت لملف قصة',
      afterData: { fileName: fileName.trim(), mimeType: normalizeStoryUploadMimeType(fileName, mimeType, fileSize), fileSize: Number(fileSize) },
    });
    res.json(upload);
  } catch (error) {
    console.error('Create story upload URL failed:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'تعذر تجهيز رفع ملف القصة' });
  }
});

apiRouter.post('/storage/design-upload-url', requireAuth, requirePermission('orders.update'), async (req: AuthRequest, res: Response) => {
  try {
    const { fileName, mimeType, fileSize } = req.body || {};
    if (!fileName || !mimeType || !Number.isFinite(Number(fileSize)) || Number(fileSize) <= 0 || Number(fileSize) > 10 * 1024 * 1024) {
      return res.status(400).json({ error: 'بيانات الملف غير صالحة أو تجاوز الحد الأقصى 10 ميجابايت' });
    }
    const upload = await createDesignSignedUpload(String(fileName), String(mimeType));
    res.json(upload);
  } catch (error) {
    console.error('Create design upload URL failed:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'تعذر تجهيز رفع التصميم' });
  }
});

// 3. Customers & Orders
apiRouter.get('/customers', requireAuth, requirePermission('customers.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(customers).orderBy(desc(customers.id));
    res.json(rows);
  } catch (error) {
    console.error('Fetch customers failed:', error);
    res.status(500).json({ error: 'تعذر جلب العملاء' });
  }
});

apiRouter.post('/customers', requireAuth, requirePermission('customers.create'), async (req: AuthRequest, res: Response) => {
  try {
    const { nameAr, phone, email, address, notes } = req.body;
    if (!nameAr || !String(nameAr).trim()) {
      return res.status(400).json({ error: 'اسم العميل مطلوب' });
    }
    const existingCustomers = await db.select({ code: customers.code }).from(customers);
    const nextCustomerSequence = existingCustomers.reduce((max, row) => {
      const numericCode = /^\d+$/.test(String(row.code || '')) ? Number(row.code) : 0;
      return Math.max(max, numericCode);
    }, 0) + 1;
    const code = String(nextCustomerSequence).padStart(2, '0');
    const inserted = await db
      .insert(customers)
      .values({
        code,
        nameAr: String(nameAr).trim(),
        phone: String(phone || ''),
        email: String(email || ''),
        address: String(address || ''),
        notes: String(notes || ''),
      })
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'customers',
      recordId: inserted[0]!.id,
      summaryAr: `إضافة عميل جديد: ${inserted[0]!.nameAr}`,
      afterData: inserted[0],
    });

    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error('Create customer failed:', error);
    res.status(500).json({ error: 'تعذر إضافة العميل' });
  }
});

apiRouter.patch('/customers/:id', requireAuth, requirePermission('customers.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(customers).where(eq(customers.id, id));
    if (!existing[0]) return res.status(404).json({ error: 'العميل غير موجود' });

    const { nameAr, phone, email, address, isActive, notes } = req.body;
    const updated = await db
      .update(customers)
      .set({
        nameAr: nameAr !== undefined ? String(nameAr).trim() : existing[0].nameAr,
        phone: phone !== undefined ? String(phone) : existing[0].phone,
        email: email !== undefined ? String(email) : existing[0].email,
        address: address !== undefined ? String(address) : existing[0].address,
        isActive: isActive !== undefined ? Boolean(isActive) : existing[0].isActive,
        notes: notes !== undefined ? String(notes) : existing[0].notes,
      })
      .where(eq(customers.id, id))
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'UPDATE',
      tableName: 'customers',
      recordId: id,
      summaryAr: `تحديث بيانات العميل: ${updated[0]!.nameAr}`,
      beforeData: existing[0],
      afterData: updated[0],
    });

    res.json(updated[0]);
  } catch (error) {
    console.error('Update customer failed:', error);
    res.status(500).json({ error: 'تعذر تحديث العميل' });
  }
});

apiRouter.get('/designs', requireAuth, requirePermission('orders.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select({
      id: designs.id, designCode: designs.designCode, nameAr: designs.nameAr,
      description: designs.description, colors: designs.colors, drawingGear: designs.drawingGear,
      linkedCustomerId: designs.linkedCustomerId, sizeOptions: designs.sizeOptions,
      storagePath: designs.storagePath, previewPath: designs.previewPath, fileName: designs.fileName,
      mimeType: designs.mimeType, status: designs.status,
    }).from(designs).where(eq(designs.status, 'active')).orderBy(desc(designs.id));
    const linkedCustomers = await db.select({ designId: orderDesigns.designId, customerId: orders.customerId })
      .from(orderDesigns).innerJoin(orders, eq(orderDesigns.orderId, orders.id));
    const customerByDesign = new Map<number, number>();
    for (const link of linkedCustomers) if (!customerByDesign.has(link.designId)) customerByDesign.set(link.designId, link.customerId);
    const withPreviews = await Promise.all(rows.map(async (row) => ({
      ...row, linkedCustomerId: row.linkedCustomerId ?? customerByDesign.get(row.id) ?? null,
      previewPath: row.storagePath ? await createDesignSignedUrl(row.storagePath) : row.previewPath,
    })));
    res.json(withPreviews);
  } catch (error) {
    console.error('Fetch designs failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'تعذر تحميل مكتبة التصميمات' });
  }
});

apiRouter.post('/designs', requireAuth, requirePermission('orders.update'), async (req: AuthRequest, res: Response) => {
  try {
    const { designCode, nameAr, description, colors, drawingGear, linkedCustomerId, sizeOptions, fileName, mimeType, fileBase64, storagePath: uploadedStoragePath } = req.body || {};
    if (!String(designCode || '').trim() || !String(nameAr || '').trim() || (!fileBase64 && !uploadedStoragePath) || !fileName || !mimeType) {
      return res.status(400).json({ error: 'كود التصميم واسمه وملفه مطلوبة' });
    }
    const customerId = linkedCustomerId ? Number(linkedCustomerId) : null;
    if (customerId) {
      const [customer] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId));
      if (!customer) return res.status(400).json({ error: 'العميل المحدد للتصميم غير موجود' });
    }
    const storagePath = uploadedStoragePath ? String(uploadedStoragePath) : await uploadDesignFile(String(fileName), String(mimeType), String(fileBase64));
    if (uploadedStoragePath && !String(uploadedStoragePath).startsWith('designs/')) return res.status(400).json({ error: 'مسار ملف التصميم غير صالح' });
    const [created] = await db.insert(designs).values({
      designCode: String(designCode).trim(), nameAr: String(nameAr).trim(),
      description: String(description || ''), colors: String(colors || ''), drawingGear: String(drawingGear || ''),
      linkedCustomerId: customerId, sizeOptions: String(sizeOptions || ''), storagePath, previewPath: '',
      fileName: String(fileName), mimeType: String(mimeType), status: 'active',
      createdByUid: req.authContext!.uid,
    }).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'CREATE', tableName: 'designs', recordId: created.id, summaryAr: 'إضافة تصميم ' + created.designCode + ' - ' + created.nameAr, afterData: created });
    res.status(201).json({ ...created, previewPath: await createDesignSignedUrl(storagePath) });
  } catch (error) {
    console.error('Create design failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'تعذر إضافة التصميم' });
  }
});

apiRouter.patch('/designs/:id', requireAuth, requirePermission('orders.update'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(designs).where(eq(designs.id, id));
    if (!existing) return res.status(404).json({ error: 'التصميم غير موجود' });
    const { designCode, nameAr, description, colors, drawingGear, linkedCustomerId, sizeOptions, fileName, mimeType, fileBase64, storagePath: uploadedStoragePath } = req.body || {};
    let storagePath = existing.storagePath;
    let nextFileName = existing.fileName;
    let nextMimeType = existing.mimeType;
    if (fileBase64 || uploadedStoragePath) {
      if (!fileName || !mimeType) return res.status(400).json({ error: 'اسم الملف ونوعه مطلوبان لاستبدال الملف' });
      if (uploadedStoragePath && !String(uploadedStoragePath).startsWith('designs/')) return res.status(400).json({ error: 'مسار ملف التصميم غير صالح' });
      storagePath = uploadedStoragePath ? String(uploadedStoragePath) : await uploadDesignFile(String(fileName), String(mimeType), String(fileBase64));
      nextFileName = String(fileName);
      nextMimeType = String(mimeType);
    }
    const nextCustomerId = linkedCustomerId !== undefined ? (linkedCustomerId ? Number(linkedCustomerId) : null) : existing.linkedCustomerId;
    if (linkedCustomerId !== undefined && nextCustomerId !== null && (!Number.isInteger(nextCustomerId) || nextCustomerId <= 0)) {
      return res.status(400).json({ error: 'العميل المحدد للتصميم غير صالح' });
    }
    const linkedOrderCustomers = await db.select({ customerId: orders.customerId }).from(orderDesigns)
      .innerJoin(orders, eq(orderDesigns.orderId, orders.id)).where(eq(orderDesigns.designId, id));
    if (nextCustomerId) {
      if (!Number.isInteger(nextCustomerId) || nextCustomerId <= 0) return res.status(400).json({ error: 'العميل المحدد للتصميم غير صالح' });
      const [customer] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, nextCustomerId));
      if (!customer) return res.status(400).json({ error: 'العميل المحدد للتصميم غير موجود' });
      if (linkedOrderCustomers.some((link: { customerId: number }) => Number(link.customerId) !== nextCustomerId)) {
        return res.status(409).json({ error: 'لا يمكن تغيير عميل التصميم بعد ربطه بطلبية لعميل آخر.' });
      }
    } else if (linkedCustomerId !== undefined && linkedOrderCustomers.length > 0) {
      return res.status(409).json({ error: 'لا يمكن إلغاء ربط التصميم بعميل بعد استخدامه في طلبية؛ احتفظ بملكية التصميم التاريخية.' });
    }
    const [updated] = await db.update(designs).set({
      designCode: designCode !== undefined ? String(designCode).trim() : existing.designCode,
      nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
      description: description !== undefined ? String(description) : existing.description,
      colors: colors !== undefined ? String(colors) : existing.colors,
      drawingGear: drawingGear !== undefined ? String(drawingGear) : existing.drawingGear,
      linkedCustomerId: nextCustomerId,
      sizeOptions: sizeOptions !== undefined ? String(sizeOptions) : existing.sizeOptions,
      storagePath, fileName: nextFileName, mimeType: nextMimeType, updatedAt: new Date(),
    }).where(eq(designs.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'designs', recordId: id, summaryAr: 'تعديل التصميم ' + updated.designCode + ' - ' + updated.nameAr, beforeData: existing, afterData: updated });
    res.json({ ...updated, previewPath: storagePath ? await createDesignSignedUrl(storagePath) : '' });
  } catch (error) {
    console.error('Update design failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'تعذر تعديل التصميم' });
  }
});

apiRouter.get('/orders', requireAuth, requirePermission('orders.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [allOrders, allItems, allCustomers, allDesignLinks, allDesigns, allStories] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.id)),
      db.select().from(orderItems),
      db.select({ id: customers.id, nameAr: customers.nameAr, code: customers.code }).from(customers),
      db.select().from(orderDesigns),
      db.select().from(designs).where(eq(designs.status, 'active')),
      db.select({
        orderId: orderStories.orderId,
        storyKey: orderStories.storyKey,
        storagePath: orderStories.storagePath,
        fileName: orderStories.fileName,
        sheetName: orderStories.sheetName,
        drawingCode: orderStories.drawingCode,
        colorCode: orderStories.colorCode,
        sourceCount: orderStories.sourceCount,
        adjustedCount: orderStories.adjustedCount,
        rawPayload: orderStories.rawPayload,
      }).from(orderStories).where(isNotNull(orderStories.orderId)),
    ]);
    const designsWithPreviews = await Promise.all(allDesigns.map(async (design) => ({
      ...design,
      previewPath: design.storagePath ? await createDesignSignedUrl(design.storagePath) : design.previewPath,
    })));
    const custMap = new Map(allCustomers.map((c) => [c.id, c]));
    const storiesByOrder = new Map<number, typeof allStories>();
    for (const story of allStories) {
      if (story.orderId == null) continue;
      const list = storiesByOrder.get(story.orderId) ?? [];
      list.push(story);
      storiesByOrder.set(story.orderId, list);
    }
    const enriched = allOrders.map((o) => {
      const orderStories = storiesByOrder.get(o.id) ?? [];
      const scheduleLengths: Array<{ storagePath: string; fileName: string; sheetName: string; scheduleLength: number }> = [];
      let cutSourceCount = 0;
      let cutAdjustedCount = 0;
      let cutSquareMeters = 0;
      let cutLinearMeters = 0;
      const cutColors = new Set<string>();
      for (const story of orderStories) {
        const sourceCount = Number(story.sourceCount || 0);
        const adjustedCount = Number(story.adjustedCount || 0);
        const payload = (story.rawPayload || {}) as Record<string, any>;
        const parsedSizeCode = String(payload?.parsedSize?.sizeCode || parseStoryDrawingCode(String(story.drawingCode || '')).sizeCode || '');
        const resolvedSize = resolveStorySize(parsedSizeCode);
        const storedSquareMeters = Number(payload?.calculation?.squareMeters);
        const squareMeters = Number.isFinite(storedSquareMeters) && storedSquareMeters >= 0
          ? storedSquareMeters
          : resolvedSize ? calculateStoryMetrics(adjustedCount, resolvedSize, null).squareMeters : 0;
        const rollLengthCm = resolvedSize?.productType === 'roll' ? Number(resolvedSize.rollLengthM) * 100 : null;
        cutSourceCount += Number.isFinite(sourceCount) ? sourceCount : 0;
        cutAdjustedCount += Number.isFinite(adjustedCount) ? adjustedCount : 0;
        cutSquareMeters += squareMeters;
        cutLinearMeters += calculateStoryLinearMeters(adjustedCount, rollLengthCm) ?? 0;
        if (story.colorCode) cutColors.add(String(story.colorCode));
        const scheduleLength = Number(payload?.scheduleLength);
        if (Number.isFinite(scheduleLength) && scheduleLength > 0) {
          scheduleLengths.push({
            storagePath: String(story.storagePath || ''),
            fileName: String(story.fileName || ''),
            sheetName: String(story.sheetName || ''),
            scheduleLength,
          });
        }
      }
      return {
        ...o,
        customerName: custMap.get(o.customerId)?.nameAr ?? 'عميل',
        customerCode: custMap.get(o.customerId)?.code ?? '',
        cuttingSummary: {
          rowsCount: orderStories.length,
          sourceCount: Number(cutSourceCount.toFixed(4)),
          adjustedCount: Number(cutAdjustedCount.toFixed(4)),
          squareMeters: Number(cutSquareMeters.toFixed(4)),
          linearMeters: Number(cutLinearMeters.toFixed(4)),
          scheduleLength: sumUniqueStoryScheduleLengths(scheduleLengths),
          colors: [...cutColors].sort(),
        },
        items: allItems.filter((i) => i.orderId === o.id).map((item) => {
          const link = allDesignLinks.find((d) => d.orderItemId === item.id);
          const design = link ? designsWithPreviews.find((d) => d.id === link.designId) : undefined;
          return { ...item, design: design ? { id: design.id, designCode: design.designCode, nameAr: design.nameAr, colors: design.colors, drawingGear: design.drawingGear, previewPath: design.previewPath, mimeType: design.mimeType, fileName: design.fileName } : null };
        }),
      };
    });
    res.json({ orders: enriched, customers: allCustomers });
  } catch (error) {
    console.error('Fetch orders failed:', error);
    res.status(500).json({ error: 'تعذر جلب الطلبيات' });
  }
});

apiRouter.post('/orders', requireAuth, requirePermission('orders.create'), async (req: AuthRequest, res: Response) => {
  try {
    const { customerId, orderDate, dueDate, notes, items } = req.body;
    if (!customerId || !orderDate || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'يرجى تحديد العميل والتاريخ وبند واحد على الأقل' });
    }
    const invalidQuantityItem = items.find((item: Record<string, unknown>) => {
      const quantity = Number(item.orderedQty);
      const isRoll = /رول|roll/i.test(String(item.carpetType || '') + ' ' + String(item.unit || ''));
      return !Number.isInteger(quantity) || quantity <= 0 || (!isRoll && quantity % 2 !== 0);
    });
    if (invalidQuantityItem) {
      return res.status(400).json({ error: 'كمية السجاد يجب أن تكون عددًا صحيحًا موجبًا وزوجيًا، أما الرول فيقبل أي عدد صحيح موجب' });
    }
    const created = await db.transaction(async (tx) => {
      const [customer] = await tx.select({ id: customers.id, code: customers.code }).from(customers).where(eq(customers.id, Number(customerId))).limit(1);
      if (!customer) throw new Error('العميل المحدد غير موجود');
      const rawCustomerCode = String(customer.code || customer.id);
      const customerCode = /^\d+$/.test(rawCustomerCode) ? rawCustomerCode.padStart(2, '0') : rawCustomerCode;
      const customerOrders = await tx.select({ orderNumber: orders.orderNumber }).from(orders).where(eq(orders.customerId, Number(customerId)));
      const nextOrderSequence = customerOrders.reduce((max, row) => {
        const orderNumber = String(row.orderNumber || '');
        const sequence = orderNumber.startsWith(customerCode) ? Number(orderNumber.slice(customerCode.length)) : 0;
        return Math.max(max, Number.isFinite(sequence) ? sequence : 0);
      }, 0) + 1;
      const orderNumber = customerCode + String(nextOrderSequence).padStart(2, '0');
      const [ord] = await tx
        .insert(orders)
        .values({
          orderNumber,
          customerId: Number(customerId),
          orderDate: String(orderDate),
          dueDate: String(dueDate || ''),
          status: 'confirmed',
          notes: String(notes || ''),
          createdByUid: req.authContext!.uid,
        })
        .returning();

      const itemRows = items.map((it: Record<string, unknown>, idx: number) => {
        const widthCm = Number(it.widthCm || 200);
        const lengthCm = Number(it.lengthCm || 300);
        const densityPicks = Number(it.densityPicks || 48);
        const factor = Number(it.customFormulaFactor || 0.0005);
        const buntPerUnit = computeBuntPerUnit(widthCm, lengthCm, densityPicks, factor);
        return {
          orderId: ord!.id,
          itemCode: `ITM-${String(idx + 1).padStart(2, '0')}`,
          productName: String(it.productName || 'صنف سجاد'),
          carpetType: String(it.carpetType || 'سجاد'),
          widthCm,
          lengthCm,
          densityPicks,
          customFormulaFactor: factor,
          customFormulaLabel: `(${widthCm} × ${lengthCm} × ${densityPicks} × ${factor}) ÷ 1000 = ${buntPerUnit}`,
          orderedQty: Number(it.orderedQty || 1),
          unit: String(it.unit || 'قطعة'),
          buntPerUnit,
          notes: String(it.notes || ''),
          colors: String(it.colors || ''),
        };
      });

      const insertedItems = await tx.insert(orderItems).values(itemRows).returning();
      const links = insertedItems.flatMap((item, idx) => {
        const designId = Number((items[idx] as Record<string, unknown>).designId || 0);
        return designId > 0 ? [{ orderId: ord!.id, orderItemId: item.id, designId, linkedByUid: req.authContext!.uid }] : [];
      });
      if (links.length) {
        const validDesigns = await tx.select({ id: designs.id }).from(designs).where(and(inArray(designs.id, links.map((l) => l.designId)), eq(designs.status, 'active')));
        for (const link of links) {
          const item = insertedItems.find((row) => row.id === link.orderItemId)!;
          await assertDesignItemOptions(tx, link.designId, Number(customerId), item);
        }
        const validIds = new Set(validDesigns.map((d) => d.id));
        const safeLinks = links.filter((l) => validIds.has(l.designId));
        if (safeLinks.length !== links.length) throw new Error('تم اختيار تصميم غير موجود أو غير نشط');
        await tx.insert(orderDesigns).values(safeLinks);
      }
      return { ...ord!, items: insertedItems };
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'orders',
      recordId: created.id,
      summaryAr: `إنشاء طلبية جديدة ${created.orderNumber} مع معادلات البنط`,
      afterData: created,
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Create order failed:', error);
    res.status(error instanceof Error && error.message.startsWith('لا يمكن ربط التصميم') ? 409 : error instanceof Error && /التصميم|المقاس المحدد|اللون المحدد/.test(error.message) ? 400 : 500).json({ error: error instanceof Error ? error.message : 'تعذر إنشاء الطلبية' });
  }
});

apiRouter.patch('/orders/:id/items/:itemId', requireAuth, requirePermission('orders.update'), async (req: AuthRequest, res: Response) => {
  try {
    const orderId = Number(req.params.id);
    const itemId = Number(req.params.itemId);
    if (!Number.isInteger(orderId) || !Number.isInteger(itemId)) return res.status(400).json({ error: 'رقم الطلبية أو البند غير صالح' });
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
    if (!order) return res.status(404).json({ error: 'الطلبية غير موجودة' });
    if (['delivered', 'cancelled'].includes(order.status)) return res.status(409).json({ error: 'لا يمكن تعديل بنود طلبية تم تسليمها أو إلغاؤها' });
    const [existing] = await db.select().from(orderItems).where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)));
    if (!existing) return res.status(404).json({ error: 'بند الطلبية غير موجود' });
    const [productionRef] = await db.select({ id: productionEntries.id }).from(productionEntries).where(eq(productionEntries.orderItemId, itemId)).limit(1);
    const [cuttingRef] = await db.select({ id: cuttingEntries.id }).from(cuttingEntries).where(eq(cuttingEntries.orderItemId, itemId)).limit(1);
    const [buntRef] = await db.select({ id: buntCalculations.id }).from(buntCalculations).where(eq(buntCalculations.orderItemId, itemId)).limit(1);
    if (productionRef || cuttingRef || buntRef) return res.status(409).json({ error: 'لا يمكن تعديل هذا البند بعد ارتباطه بسجلات إنتاج أو قص أو حساب بنط. حافظنا على السجلات المرتبطة كما هي.' });

    const { productName, carpetType, widthCm, lengthCm, densityPicks, customFormulaFactor, orderedQty, unit, notes, colors, designId } = req.body;
    const width = widthCm !== undefined ? Number(widthCm) : existing.widthCm;
    const length = lengthCm !== undefined ? Number(lengthCm) : existing.lengthCm;
    const density = densityPicks !== undefined ? Number(densityPicks) : existing.densityPicks;
    const factor = customFormulaFactor !== undefined ? Number(customFormulaFactor) : existing.customFormulaFactor;
    const quantity = orderedQty !== undefined ? Number(orderedQty) : existing.orderedQty;
    const nextCarpetType = carpetType !== undefined ? String(carpetType) : existing.carpetType;
    const nextUnit = unit !== undefined ? String(unit) : existing.unit;
    const isRoll = /رول|roll/i.test(String(nextCarpetType || '') + ' ' + String(nextUnit || ''));
    if (![width, length, density, factor, quantity].every(Number.isFinite) || width <= 0 || length <= 0 || density <= 0 || factor <= 0 || quantity <= 0) {
      return res.status(400).json({ error: 'راجع المقاس والكثافة والمعامل والكمية؛ يجب أن تكون قيمًا أكبر من صفر' });
    }
    if (!Number.isInteger(quantity) || (!isRoll && quantity % 2 !== 0)) {
      return res.status(400).json({ error: 'كمية السجاد يجب أن تكون عددًا صحيحًا موجبًا وزوجيًا، أما الرول فيقبل أي عدد صحيح موجب' });
    }
    const buntPerUnit = computeBuntPerUnit(width, length, density, factor);
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(orderItems).set({
        productName: productName !== undefined ? String(productName).trim() : existing.productName,
        carpetType: carpetType !== undefined ? String(carpetType) : existing.carpetType,
        widthCm: width,
        lengthCm: length,
        densityPicks: density,
        customFormulaFactor: factor,
        customFormulaLabel: `(${width} × ${length} × ${density} × ${factor}) ÷ 1000 = ${buntPerUnit}`,
        orderedQty: quantity,
        unit: unit !== undefined ? String(unit) : existing.unit,
        buntPerUnit,
        notes: notes !== undefined ? String(notes) : existing.notes,
        colors: colors !== undefined ? String(colors) : existing.colors,
      }).where(eq(orderItems.id, itemId)).returning();
      if (designId !== undefined) {
        await tx.delete(orderDesigns).where(eq(orderDesigns.orderItemId, itemId));
        const selected = Number(designId || 0);
        if (selected > 0) {
          await assertDesignItemOptions(tx, selected, order.customerId, {
            widthCm: width, lengthCm: length,
            carpetType: String(carpetType !== undefined ? carpetType : existing.carpetType),
            colors: String(colors !== undefined ? colors : existing.colors),
          });
          await tx.insert(orderDesigns).values({ orderId, orderItemId: itemId, designId: selected, linkedByUid: req.authContext!.uid });
        }
      }
      return row;
    });
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'order_items', recordId: itemId, summaryAr: `تعديل بند في الطلبية ${order.orderNumber}`, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update order item failed:', error);
    res.status(error instanceof Error && error.message.startsWith('لا يمكن ربط التصميم') ? 409 : error instanceof Error && /التصميم|المقاس المحدد|اللون المحدد/.test(error.message) ? 400 : 500).json({ error: error instanceof Error ? error.message : 'تعذر تعديل بند الطلبية' });
  }
});

apiRouter.delete('/orders/:id/items/:itemId', requireAuth, requirePermission('orders.update'), async (req: AuthRequest, res: Response) => {
  try {
    const orderId = Number(req.params.id);
    const itemId = Number(req.params.itemId);
    if (!Number.isInteger(orderId) || !Number.isInteger(itemId)) return res.status(400).json({ error: 'رقم الطلبية أو البند غير صالح' });
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
    if (!order) return res.status(404).json({ error: 'الطلبية غير موجودة' });
    if (['delivered', 'cancelled'].includes(order.status)) return res.status(409).json({ error: 'لا يمكن حذف بند من طلبية تم تسليمها أو إلغاؤها' });
    const [existing] = await db.select().from(orderItems).where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)));
    if (!existing) return res.status(404).json({ error: 'بند الطلبية غير موجود' });
    const [productionRef] = await db.select({ id: productionEntries.id }).from(productionEntries).where(eq(productionEntries.orderItemId, itemId)).limit(1);
    const [cuttingRef] = await db.select({ id: cuttingEntries.id }).from(cuttingEntries).where(eq(cuttingEntries.orderItemId, itemId)).limit(1);
    const [buntRef] = await db.select({ id: buntCalculations.id }).from(buntCalculations).where(eq(buntCalculations.orderItemId, itemId)).limit(1);
    if (productionRef || cuttingRef || buntRef) return res.status(409).json({ error: 'لا يمكن حذف هذا البند لوجود سجلات إنتاج أو قص أو حساب بنط مرتبطة به. لم يتم حذف أي بيانات.' });
    await db.transaction(async (tx) => {
      await tx.delete(orderDesigns).where(eq(orderDesigns.orderItemId, itemId));
      await tx.delete(orderItems).where(eq(orderItems.id, itemId));
    });
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'DELETE', tableName: 'order_items', recordId: itemId, summaryAr: `حذف بند غير مستخدم من الطلبية ${order.orderNumber}`, beforeData: existing });
    res.json({ success: true, deletedItemId: itemId });
  } catch (error) {
    console.error('Delete order item failed:', error);
    res.status(500).json({ error: 'تعذر حذف بند الطلبية' });
  }
});

apiRouter.delete('/orders/:id', requireAuth, requirePermission('orders.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'رقم الطلبية غير صالح' });
    const [order] = await db.select().from(orders).where(eq(orders.id, id));
    if (!order) return res.status(404).json({ error: 'الطلبية غير موجودة' });
    if (order.status === 'delivered') return res.status(409).json({ error: 'لا يمكن حذف طلبية تم تسليمها؛ احتفظ بسجلها التاريخي.' });
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, id));
    const [productionRef] = await db.select({ id: productionEntries.id }).from(productionEntries).where(eq(productionEntries.orderId, id)).limit(1);
    const [cuttingRef] = await db.select({ id: cuttingEntries.id }).from(cuttingEntries).where(eq(cuttingEntries.orderId, id)).limit(1);
    let itemProductionRef = null;
    let buntRef = null;
    for (const item of items) {
      const [productionItem] = await db.select({ id: productionEntries.id }).from(productionEntries).where(eq(productionEntries.orderItemId, item.id)).limit(1);
      const [foundBunt] = await db.select({ id: buntCalculations.id }).from(buntCalculations).where(eq(buntCalculations.orderItemId, item.id)).limit(1);
      if (productionItem) itemProductionRef = productionItem;
      if (foundBunt) buntRef = foundBunt;
      if (itemProductionRef && buntRef) break;
    }
    if (productionRef || itemProductionRef || cuttingRef || buntRef) return res.status(409).json({ error: 'لا يمكن حذف الطلبية لوجود سجلات إنتاج أو قص أو حساب بنط مرتبطة بها. لم يتم حذف أي بيانات.' });
    await db.transaction(async (tx) => {
      await tx.delete(orderDesigns).where(eq(orderDesigns.orderId, id));
      await tx.delete(orderItems).where(eq(orderItems.orderId, id));
      await tx.delete(orders).where(eq(orders.id, id));
    });
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'DELETE', tableName: 'orders', recordId: id, summaryAr: `حذف طلبية غير مستخدمة ${order.orderNumber}`, beforeData: { order, items } });
    res.json({ success: true, deletedOrderId: id });
  } catch (error) {
    console.error('Delete order failed:', error);
    res.status(500).json({ error: 'تعذر حذف الطلبية' });
  }
});

apiRouter.patch('/orders/:id', requireAuth, requirePermission('orders.update'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'رقم الطلبية غير صالح' });
    const { customerId, orderDate, dueDate, notes } = req.body || {};
    if (customerId !== undefined && (!Number.isInteger(Number(customerId)) || Number(customerId) <= 0)) {
      return res.status(400).json({ error: 'العميل المحدد غير صالح' });
    }

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from orders where id = ${id} for update`);
      const [existing] = await tx.select().from(orders).where(eq(orders.id, id));
      if (!existing) throw new Error('ORDER_NOT_FOUND');
      if (['delivered', 'cancelled'].includes(existing.status)) throw new Error('ORDER_NOT_EDITABLE');

      const nextCustomerId = customerId !== undefined ? Number(customerId) : Number(existing.customerId);
      if (customerId !== undefined && nextCustomerId !== Number(existing.customerId)) {
        const [customer] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, nextCustomerId));
        if (!customer) throw new Error('CUSTOMER_NOT_FOUND');
        const links = await tx.select({ designId: orderDesigns.designId }).from(orderDesigns).where(eq(orderDesigns.orderId, id));
        for (const link of links) await assertDesignCustomer(tx, Number(link.designId), nextCustomerId);
      }

      const [updated] = await tx.update(orders).set({
        customerId: nextCustomerId,
        orderDate: orderDate !== undefined ? String(orderDate) : existing.orderDate,
        dueDate: dueDate !== undefined ? String(dueDate) : existing.dueDate,
        notes: notes !== undefined ? String(notes) : existing.notes,
        updatedAt: new Date(),
      }).where(eq(orders.id, id)).returning();
      return { before: existing, after: updated! };
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'UPDATE',
      tableName: 'orders',
      recordId: id,
      summaryAr: `تعديل بيانات الطلبية ${result.before.orderNumber}`,
      beforeData: result.before,
      afterData: result.after,
    });
    res.json(result.after);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'ORDER_NOT_FOUND') return res.status(404).json({ error: 'الطلبية غير موجودة' });
    if (message === 'ORDER_NOT_EDITABLE') return res.status(409).json({ error: 'لا يمكن تعديل طلبية تم تسليمها أو إلغاؤها' });
    if (message === 'CUSTOMER_NOT_FOUND') return res.status(400).json({ error: 'العميل المحدد غير موجود' });
    if (message.includes('التصميم')) return res.status(409).json({ error: message });
    console.error('Update order failed:', error);
    res.status(500).json({ error: 'تعذر تعديل بيانات الطلبية' });
  }
});

apiRouter.patch('/orders/:id/status', requireAuth, requirePermission('orders.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { status, notes } = req.body;
    const validStatuses = ['draft', 'confirmed', 'in_production', 'cutting', 'ready', 'delivered', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'حالة الطلبية غير صالحة' });
    }
    const existing = await db.select().from(orders).where(eq(orders.id, id));
    if (!existing[0]) return res.status(404).json({ error: 'الطلبية غير موجودة' });

    const updated = await db
      .update(orders)
      .set({
        status,
        notes: notes !== undefined ? String(notes) : existing[0].notes,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, id))
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'STATUS_CHANGE',
      tableName: 'orders',
      recordId: id,
      summaryAr: `تغيير حالة الطلبية ${existing[0].orderNumber} إلى ${status}`,
      beforeData: existing[0],
      afterData: updated[0],
    });

    res.json(updated[0]);
  } catch (error) {
    console.error('Order status change failed:', error);
    res.status(500).json({ error: 'تعذر تحديث حالة الطلبية' });
  }
});

// 4. Machines, Shifts & Downtime Reasons
apiRouter.get('/definitions', requireAuth, requirePermission('orders.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(lookupDefinitions).orderBy(lookupDefinitions.category, lookupDefinitions.code);
    res.json(rows);
  } catch (error) {
    console.error('Fetch lookup definitions failed:', error);
    res.status(500).json({ error: 'تعذر تحميل القوائم والتعريفات' });
  }
});

apiRouter.post('/definitions', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const category = String(req.body?.category || '').trim();
    const code = String(req.body?.code || '').trim();
    const nameAr = String(req.body?.nameAr || '').trim();
    const allowed = ['color_code', 'color', 'roll_size', 'carpet_size', 'drawing_abbreviation'];
    if (!allowed.includes(category) || !code || !nameAr) return res.status(400).json({ error: 'حدد نوع التعريف والكود والاسم' });
    const [created] = await db.insert(lookupDefinitions).values({ category, code, nameAr, notes: String(req.body?.notes || ''), isActive: true }).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'CREATE', tableName: 'lookup_definitions', recordId: created.id, summaryAr: 'إضافة تعريف ' + category + ': ' + code, afterData: created });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create lookup definition failed:', error);
    res.status(409).json({ error: 'التعريف موجود بالفعل أو البيانات غير صالحة' });
  }
});

apiRouter.patch('/definitions/:id', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(lookupDefinitions).where(eq(lookupDefinitions.id, id));
    if (!existing) return res.status(404).json({ error: 'التعريف غير موجود' });
    const [updated] = await db.update(lookupDefinitions).set({
      category: req.body?.category !== undefined ? String(req.body.category) : existing.category,
      code: req.body?.code !== undefined ? String(req.body.code).trim() : existing.code,
      nameAr: req.body?.nameAr !== undefined ? String(req.body.nameAr).trim() : existing.nameAr,
      notes: req.body?.notes !== undefined ? String(req.body.notes) : existing.notes,
      isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive,
      updatedAt: new Date(),
    }).where(eq(lookupDefinitions.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'lookup_definitions', recordId: id, summaryAr: 'تعديل تعريف ' + updated.category + ': ' + updated.code, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update lookup definition failed:', error);
    res.status(409).json({ error: 'تعذر تحديث التعريف؛ قد يكون الكود مستخدمًا بالفعل' });
  }
});

apiRouter.get('/machines', requireAuth, requirePermission('machines.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [allMachines, allShifts, allReasons] = await Promise.all([
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(shifts).orderBy(shifts.code),
      db.select().from(downtimeReasons).orderBy(downtimeReasons.id),
    ]);
    res.json({ machines: allMachines, shifts: allShifts, downtimeReasons: allReasons });
  } catch (error) {
    console.error('Fetch machines failed:', error);
    res.status(500).json({ error: 'تعذر جلب الماكينات والورديات' });
  }
});


apiRouter.post('/machines', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { machineNumber, nameAr, model, maxWidthCm, speed, speedUnit, reedSpec, pickRatio, targetBuntPerHour, gearSpec, colorNames, notes } = req.body || {};
    if (!String(machineNumber || '').trim() || !String(nameAr || '').trim()) return res.status(400).json({ error: 'رقم الماكينة واسمها مطلوبان' });
    const width = maxWidthCm === undefined || maxWidthCm === null || maxWidthCm === '' ? null : Number(maxWidthCm);
    const parsedSpeed = speed === undefined || speed === null || speed === '' ? null : Number(speed);
    if (width !== null && (!Number.isFinite(width) || width <= 0)) return res.status(400).json({ error: 'عرض النول يجب أن يكون أكبر من صفر' });
    if (parsedSpeed !== null && (!Number.isFinite(parsedSpeed) || parsedSpeed < 0)) return res.status(400).json({ error: 'سرعة الماكينة غير صالحة' });
    const parsedRatio = pickRatio === undefined || pickRatio === null || pickRatio === '' ? null : Number(pickRatio);
    if (parsedRatio !== null && (!Number.isFinite(parsedRatio) || parsedRatio <= 0)) return res.status(400).json({ error: 'نسبة الطرح يجب أن تكون أكبر من صفر' });
    const parsedTargetRate = targetBuntPerHour === undefined || targetBuntPerHour === null || targetBuntPerHour === '' ? null : Number(targetBuntPerHour);
    if (parsedTargetRate !== null && (!Number.isFinite(parsedTargetRate) || parsedTargetRate <= 0)) return res.status(400).json({ error: 'المستهدف بنط/ساعة يجب أن يكون أكبر من صفر' });
    const [created] = await db.insert(machines).values({
      machineNumber: String(machineNumber).trim(), nameAr: String(nameAr).trim(), model: String(model || ''),
      status: 'active', maxWidthCm: width, speed: parsedSpeed, speedUnit: String(speedUnit || ''),
      reedSpec: String(reedSpec || ''), pickRatio: parsedRatio, targetBuntPerHour: parsedTargetRate, gearSpec: String(gearSpec || ''), colorNames: Array.isArray(colorNames) ? colorNames.slice(0, 8).map((v: unknown) => String(v || '').trim()) : ['', '', '', '', '', '', '', ''], notes: String(notes || ''),
    }).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'CREATE', tableName: 'machines', recordId: created.id, summaryAr: 'إضافة ماكينة ' + created.machineNumber, afterData: created });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create machine failed:', error);
    res.status(500).json({ error: 'تعذر إضافة الماكينة؛ تأكد من عدم تكرار رقمها' });
  }
});

apiRouter.patch('/machines/:id', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(machines).where(eq(machines.id, id));
    if (!existing[0]) return res.status(404).json({ error: 'الماكينة غير موجودة' });

    const { status, nameAr, model, maxWidthCm, speed, speedUnit, reedSpec, pickRatio, targetBuntPerHour, gearSpec, colorNames, notes } = req.body;
    const parsedSpeed = speed === undefined ? existing[0].speed : (speed === null || speed === '' ? null : Number(speed));
    const parsedWidth = maxWidthCm === undefined ? existing[0].maxWidthCm : (maxWidthCm === null || maxWidthCm === '' ? null : Number(maxWidthCm));
    if (parsedSpeed !== null && (!Number.isFinite(parsedSpeed) || parsedSpeed < 0)) {
      return res.status(400).json({ error: 'سرعة الماكينة يجب أن تكون رقمًا موجبًا أو صفرًا' });
    }
    const parsedRatio = pickRatio === undefined ? existing[0].pickRatio : (pickRatio === null || pickRatio === '' ? null : Number(pickRatio));
    if (parsedRatio !== null && (!Number.isFinite(parsedRatio) || parsedRatio <= 0)) return res.status(400).json({ error: 'نسبة الطرح يجب أن تكون أكبر من صفر' });
    const parsedTargetRate = targetBuntPerHour === undefined ? existing[0].targetBuntPerHour : (targetBuntPerHour === null || targetBuntPerHour === '' ? null : Number(targetBuntPerHour));
    if (parsedTargetRate !== null && (!Number.isFinite(parsedTargetRate) || parsedTargetRate <= 0)) return res.status(400).json({ error: 'المستهدف بنط/ساعة يجب أن يكون أكبر من صفر' });
    if (parsedWidth !== null && (!Number.isFinite(parsedWidth) || parsedWidth <= 0)) {
      return res.status(400).json({ error: 'عرض النول يجب أن يكون أكبر من صفر' });
    }
    if (status !== undefined && !['active', 'inactive', 'maintenance'].includes(String(status))) {
      return res.status(400).json({ error: 'حالة الماكينة غير صالحة' });
    }
    const updated = await db
      .update(machines)
      .set({
        status: status !== undefined ? String(status) : existing[0].status,
        nameAr: nameAr !== undefined ? String(nameAr).trim() : existing[0].nameAr,
        model: model !== undefined ? String(model) : existing[0].model,
        maxWidthCm: parsedWidth,
        speed: parsedSpeed,
        speedUnit: speedUnit !== undefined ? String(speedUnit) : existing[0].speedUnit,
        reedSpec: reedSpec !== undefined ? String(reedSpec) : existing[0].reedSpec,
        pickRatio: parsedRatio,
        targetBuntPerHour: parsedTargetRate,
        gearSpec: gearSpec !== undefined ? String(gearSpec) : existing[0].gearSpec,
        colorNames: colorNames !== undefined && Array.isArray(colorNames) ? colorNames.slice(0, 8).map((v: unknown) => String(v || '').trim()) : existing[0].colorNames,
        notes: notes !== undefined ? String(notes) : existing[0].notes,
        updatedAt: new Date(),
      })
      .where(eq(machines.id, id))
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'UPDATE',
      tableName: 'machines',
      recordId: id,
      summaryAr: `تحديث حالة الماكينة ${existing[0].machineNumber} إلى ${updated[0]!.status}`,
      beforeData: existing[0],
      afterData: updated[0],
    });

    res.json(updated[0]);
  } catch (error) {
    console.error('Update machine failed:', error);
    res.status(500).json({ error: 'تعذر تحديث بيانات الماكينة' });
  }
});


apiRouter.post('/shifts', requireAuth, requirePermission('shifts.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { code, nameAr, durationHours, targetBunt, startTime, endTime } = req.body || {};
    if (!String(code || '').trim() || !String(nameAr || '').trim()) return res.status(400).json({ error: 'كود الوردية واسمها مطلوبان' });
    const hours = Number(durationHours), target = Number(targetBunt);
    if (!(hours > 0) || !(target >= 0) || !Number.isFinite(hours) || !Number.isFinite(target)) return res.status(400).json({ error: 'مدة الوردية والمستهدف غير صالحين' });
    const [created] = await db.insert(shifts).values({ code: String(code).trim(), nameAr: String(nameAr).trim(), durationHours: hours, targetBunt: target, startTime: String(startTime || '08:00'), endTime: String(endTime || '16:00'), isActive: true }).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'CREATE', tableName: 'shifts', recordId: created.id, summaryAr: 'إضافة وردية ' + created.nameAr, afterData: created });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create shift failed:', error);
    res.status(500).json({ error: 'تعذر إضافة الوردية؛ تأكد من عدم تكرار الكود' });
  }
});

apiRouter.patch('/shifts/:id', requireAuth, requirePermission('shifts.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(shifts).where(eq(shifts.id, id));
    if (!existing[0]) return res.status(404).json({ error: 'الوردية غير موجودة' });

    const { code, nameAr, durationHours, targetBunt, startTime, endTime, isActive } = req.body;
    const parsedDurationHours = durationHours === undefined ? Number(existing[0].durationHours) : Number(durationHours);
    const parsedTargetBunt = targetBunt === undefined ? Number(existing[0].targetBunt) : Number(targetBunt);
    if (!Number.isFinite(parsedDurationHours) || parsedDurationHours <= 0 || !Number.isFinite(parsedTargetBunt) || parsedTargetBunt < 0) {
      return res.status(400).json({ error: 'مدة الوردية والمستهدف غير صالحين' });
    }
    const updated = await db
      .update(shifts)
      .set({
        code: code !== undefined ? String(code).trim() : existing[0].code,
        nameAr: nameAr !== undefined ? String(nameAr).trim() : existing[0].nameAr,
        isActive: isActive !== undefined ? Boolean(isActive) : existing[0].isActive,
        durationHours: parsedDurationHours,
        targetBunt: parsedTargetBunt,
        startTime: startTime || existing[0].startTime,
        endTime: endTime || existing[0].endTime,
      })
      .where(eq(shifts.id, id))
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'UPDATE',
      tableName: 'shifts',
      recordId: id,
      summaryAr: `تحديث إعدادات ${existing[0].nameAr}`,
      beforeData: existing[0],
      afterData: updated[0],
    });

    res.json(updated[0]);
  } catch (error) {
    console.error('Update shift failed:', error);
    res.status(500).json({ error: 'تعذر تحديث الوردية' });
  }
});


apiRouter.patch('/downtime-reasons/:id', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(downtimeReasons).where(eq(downtimeReasons.id, id));
    if (!existing) return res.status(404).json({ error: 'سبب التوقف غير موجود' });
    const { nameAr, category, isActive } = req.body || {};
    const [updated] = await db.update(downtimeReasons).set({
      nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
      category: category !== undefined ? String(category) : existing.category,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
    }).where(eq(downtimeReasons.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'downtime_reasons', recordId: id, summaryAr: 'تعديل سبب التوقف ' + updated.nameAr, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update downtime reason failed:', error);
    res.status(500).json({ error: 'تعذر تعديل سبب التوقف' });
  }
});

apiRouter.post('/downtime-reasons', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { nameAr, category } = req.body;
    if (!nameAr || !String(nameAr).trim()) return res.status(400).json({ error: 'اسم سبب التوقف مطلوب' });
    const code = `DT-${Date.now().toString().slice(-4)}`;
    const inserted = await db
      .insert(downtimeReasons)
      .values({ code, nameAr: String(nameAr).trim(), category: String(category || 'mechanical') })
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'downtime_reasons',
      recordId: inserted[0]!.id,
      summaryAr: `إضافة سبب توقف جديد: ${inserted[0]!.nameAr}`,
      afterData: inserted[0],
    });

    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error('Create downtime reason failed:', error);
    res.status(500).json({ error: 'تعذر إضافة سبب التوقف' });
  }
});

// 5. Employees & Attendance
apiRouter.get('/machine-maintenance-schedules', requireAuth, requirePermission('machines.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select({
      id: machineMaintenanceSchedules.id, machineId: machineMaintenanceSchedules.machineId,
      machineNumber: machines.machineNumber, title: machineMaintenanceSchedules.title,
      category: machineMaintenanceSchedules.category, intervalDays: machineMaintenanceSchedules.intervalDays,
      lastCompletedAt: machineMaintenanceSchedules.lastCompletedAt, nextDueAt: machineMaintenanceSchedules.nextDueAt,
      technicianEmployeeId: machineMaintenanceSchedules.technicianEmployeeId, technicianName: employees.fullName,
      notes: machineMaintenanceSchedules.notes, isActive: machineMaintenanceSchedules.isActive,
    }).from(machineMaintenanceSchedules)
      .innerJoin(machines, eq(machineMaintenanceSchedules.machineId, machines.id))
      .leftJoin(employees, eq(machineMaintenanceSchedules.technicianEmployeeId, employees.id))
      .orderBy(machineMaintenanceSchedules.nextDueAt).limit(1000);
    res.json({ schedules: rows });
  } catch (error) {
    console.error('Fetch maintenance schedules failed:', error);
    res.status(500).json({ error: 'تعذر تحميل جدول الصيانة الوقائية' });
  }
});

apiRouter.post('/machine-maintenance-schedules', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body || {};
    const machineId = Number(body.machineId), intervalDays = Number(body.intervalDays);
    const title = String(body.title || '').trim();
    const nextDueAt = new Date(String(body.nextDueAt || ''));
    if (!Number.isInteger(machineId) || machineId <= 0 || !title || !Number.isInteger(intervalDays) || intervalDays < 1 || Number.isNaN(nextDueAt.getTime())) {
      return res.status(400).json({ error: 'الماكينة واسم المهمة والفترة بالأيام وموعد الاستحقاق بيانات مطلوبة وصحيحة' });
    }
    if (!['mechanical','electrical','operational','other'].includes(String(body.category || 'mechanical'))) return res.status(400).json({ error: 'تصنيف الصيانة غير صالح' });
    const [machine] = await db.select({ id: machines.id }).from(machines).where(eq(machines.id, machineId));
    if (!machine) return res.status(404).json({ error: 'الماكينة غير موجودة' });
    const technicianEmployeeId = body.technicianEmployeeId ? Number(body.technicianEmployeeId) : null;
    if (technicianEmployeeId !== null && !Number.isInteger(technicianEmployeeId)) return res.status(400).json({ error: 'الفني المسؤول غير صالح' });
    const [created] = await db.insert(machineMaintenanceSchedules).values({
      machineId, title, category: String(body.category || 'mechanical'), intervalDays, nextDueAt,
      technicianEmployeeId, notes: String(body.notes || ''), createdByUid: req.authContext!.uid,
    }).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'CREATE', tableName: 'machine_maintenance_schedules', recordId: created.id, summaryAr: 'إضافة خطة صيانة وقائية للماكينة ' + machineId, afterData: created });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create maintenance schedule failed:', error);
    res.status(500).json({ error: 'تعذر إنشاء خطة الصيانة الوقائية' });
  }
});

apiRouter.patch('/machine-maintenance-schedules/:id', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(machineMaintenanceSchedules).where(eq(machineMaintenanceSchedules.id, id));
    if (!existing) return res.status(404).json({ error: 'خطة الصيانة غير موجودة' });
    const body = req.body || {};
    const intervalDays = body.intervalDays === undefined ? existing.intervalDays : Number(body.intervalDays);
    const nextDueAt = body.nextDueAt === undefined ? existing.nextDueAt : new Date(String(body.nextDueAt));
    const title = body.title === undefined ? existing.title : String(body.title).trim();
    const category = body.category === undefined ? existing.category : String(body.category);
    const technicianEmployeeId = body.technicianEmployeeId === undefined ? existing.technicianEmployeeId : (body.technicianEmployeeId ? Number(body.technicianEmployeeId) : null);
    if (!Number.isInteger(intervalDays) || intervalDays < 1 || Number.isNaN(nextDueAt.getTime()) || !title) return res.status(400).json({ error: 'اسم الخطة والفترة وموعد الاستحقاق بيانات مطلوبة وصحيحة' });
    if (!['mechanical','electrical','operational','other'].includes(category)) return res.status(400).json({ error: 'تصنيف الصيانة غير صالح' });
    if (technicianEmployeeId !== null && !Number.isInteger(technicianEmployeeId)) return res.status(400).json({ error: 'الفني المسؤول غير صالح' });
    if (technicianEmployeeId !== null) {
      const [technician] = await db.select({ id: employees.id }).from(employees).where(eq(employees.id, technicianEmployeeId));
      if (!technician) return res.status(400).json({ error: 'الفني المسؤول غير موجود' });
    }
    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') return res.status(400).json({ error: 'حالة الخطة غير صالحة' });
    const [updated] = await db.update(machineMaintenanceSchedules).set({
      title, category, intervalDays, nextDueAt, notes: body.notes === undefined ? existing.notes : String(body.notes),
      technicianEmployeeId,
      isActive: body.isActive === undefined ? existing.isActive : body.isActive, updatedAt: new Date(),
    }).where(eq(machineMaintenanceSchedules.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'machine_maintenance_schedules', recordId: id, summaryAr: 'تحديث خطة الصيانة الوقائية رقم ' + id, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update maintenance schedule failed:', error);
    res.status(500).json({ error: 'تعذر تحديث خطة الصيانة الوقائية' });
  }
});

apiRouter.post('/machine-maintenance-schedules/:id/complete', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [schedule] = await db.select().from(machineMaintenanceSchedules).where(eq(machineMaintenanceSchedules.id, id));
    if (!schedule || !schedule.isActive) return res.status(404).json({ error: 'خطة الصيانة غير موجودة أو غير نشطة' });
    const completedAt = new Date();
    const nextDueAt = new Date(completedAt.getTime() + schedule.intervalDays * 86400000);
    const downtimeMinutes = req.body?.downtimeMinutes === undefined ? 0 : Number(req.body.downtimeMinutes);
    if (!Number.isInteger(downtimeMinutes) || downtimeMinutes < 0) return res.status(400).json({ error: 'مدة التوقف يجب أن تكون صفرًا أو عدد دقائق صحيحًا موجبًا' });
    const description = String(req.body?.description || schedule.title).trim();
    const actionTaken = String(req.body?.actionTaken || 'تم تنفيذ الصيانة الوقائية المجدولة').trim();
    const [record] = await db.insert(machineMaintenanceRecords).values({
      machineId: schedule.machineId, recordType: 'preventive', category: schedule.category, status: 'resolved',
      reportedAt: completedAt, startedAt: completedAt, completedAt, technicianEmployeeId: schedule.technicianEmployeeId,
      description, actionTaken, spareParts: String(req.body?.spareParts || ''), downtimeMinutes,
      createdByUid: req.authContext!.uid,
    }).returning();
    const [updated] = await db.update(machineMaintenanceSchedules).set({ lastCompletedAt: completedAt, nextDueAt, updatedAt: completedAt }).where(eq(machineMaintenanceSchedules.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'machine_maintenance_schedules', recordId: id, summaryAr: 'تنفيذ الصيانة الوقائية وتجديد موعدها للماكينة ' + schedule.machineId, beforeData: schedule, afterData: updated });
    res.json({ schedule: updated, maintenanceRecord: record });
  } catch (error) {
    console.error('Complete maintenance schedule failed:', error);
    res.status(500).json({ error: 'تعذر تسجيل تنفيذ الصيانة الوقائية' });
  }
});

apiRouter.get('/machine-maintenance', requireAuth, requirePermission('machines.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select({
      id: machineMaintenanceRecords.id, machineId: machineMaintenanceRecords.machineId,
      machineNumber: machines.machineNumber, machineName: machines.nameAr,
      recordType: machineMaintenanceRecords.recordType, category: machineMaintenanceRecords.category,
      status: machineMaintenanceRecords.status, reportedAt: machineMaintenanceRecords.reportedAt,
      startedAt: machineMaintenanceRecords.startedAt, completedAt: machineMaintenanceRecords.completedAt,
      technicianEmployeeId: machineMaintenanceRecords.technicianEmployeeId,
      technicianName: employees.fullName, description: machineMaintenanceRecords.description,
      actionTaken: machineMaintenanceRecords.actionTaken, spareParts: machineMaintenanceRecords.spareParts,
      downtimeMinutes: machineMaintenanceRecords.downtimeMinutes, createdByUid: machineMaintenanceRecords.createdByUid,
    }).from(machineMaintenanceRecords)
      .innerJoin(machines, eq(machineMaintenanceRecords.machineId, machines.id))
      .leftJoin(employees, eq(machineMaintenanceRecords.technicianEmployeeId, employees.id))
      .orderBy(desc(machineMaintenanceRecords.reportedAt), desc(machineMaintenanceRecords.id)).limit(1000);
    res.json({ records: rows });
  } catch (error) {
    console.error('Fetch machine maintenance failed:', error);
    res.status(500).json({ error: 'تعذر تحميل سجل أعطال وصيانة الماكينات' });
  }
});

apiRouter.post('/machine-maintenance', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body || {};
    const machineId = Number(body.machineId);
    const description = String(body.description || '').trim();
    const recordType = String(body.recordType || 'breakdown');
    const category = String(body.category || 'mechanical');
    const status = String(body.status || 'open');
    const downtimeMinutes = Number(body.downtimeMinutes || 0);
    if (!Number.isInteger(machineId) || machineId <= 0 || !description) return res.status(400).json({ error: 'الماكينة ووصف العطل مطلوبان' });
    if (!['breakdown', 'preventive', 'inspection'].includes(recordType) || !['mechanical', 'electrical', 'operational', 'other'].includes(category) || !['open', 'in_progress', 'resolved', 'cancelled'].includes(status)) return res.status(400).json({ error: 'نوع أو تصنيف أو حالة سجل الصيانة غير صحيحة' });
    if (!Number.isInteger(downtimeMinutes) || downtimeMinutes < 0) return res.status(400).json({ error: 'مدة التوقف يجب أن تكون عدد دقائق صحيحًا غير سالب' });
    const [machine] = await db.select({ id: machines.id }).from(machines).where(eq(machines.id, machineId));
    if (!machine) return res.status(404).json({ error: 'الماكينة غير موجودة' });
    const technicianEmployeeId = body.technicianEmployeeId ? Number(body.technicianEmployeeId) : null;
    if (technicianEmployeeId && !Number.isInteger(technicianEmployeeId)) return res.status(400).json({ error: 'الفني المسؤول غير صالح' });
    const parseDate = (value: unknown) => value ? new Date(String(value)) : null;
    const reportedAt = parseDate(body.reportedAt) || new Date();
    const startedAt = parseDate(body.startedAt);
    const completedAt = parseDate(body.completedAt);
    if ([reportedAt, startedAt, completedAt].some(d => d && Number.isNaN(d.getTime()))) return res.status(400).json({ error: 'تاريخ البلاغ أو الإصلاح غير صالح' });
    if (completedAt && completedAt < reportedAt) return res.status(400).json({ error: 'وقت إتمام الإصلاح لا يمكن أن يسبق وقت البلاغ' });
    const [created] = await db.insert(machineMaintenanceRecords).values({
      machineId, recordType, category, status, reportedAt, startedAt, completedAt,
      technicianEmployeeId, description, actionTaken: String(body.actionTaken || ''),
      spareParts: String(body.spareParts || ''), downtimeMinutes, createdByUid: req.authContext!.uid,
    }).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'CREATE', tableName: 'machine_maintenance_records', recordId: created.id, summaryAr: 'تسجيل عطل/صيانة للماكينة ' + machineId, afterData: created });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create machine maintenance failed:', error);
    res.status(500).json({ error: 'تعذر تسجيل العطل أو الصيانة' });
  }
});

apiRouter.patch('/machine-maintenance/:id', requireAuth, requirePermission('machines.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(machineMaintenanceRecords).where(eq(machineMaintenanceRecords.id, id));
    if (!existing) return res.status(404).json({ error: 'سجل الصيانة غير موجود' });
    const body = req.body || {};
    const allowedTypes = ['breakdown', 'preventive', 'inspection'];
    const allowedCategories = ['mechanical', 'electrical', 'operational', 'other'];
    const allowedStatuses = ['open', 'in_progress', 'resolved', 'cancelled'];
    const recordType = body.recordType === undefined ? existing.recordType : String(body.recordType);
    const category = body.category === undefined ? existing.category : String(body.category);
    const status = body.status === undefined ? existing.status : String(body.status);
    if (!allowedTypes.includes(recordType) || !allowedCategories.includes(category) || !allowedStatuses.includes(status)) return res.status(400).json({ error: 'نوع أو تصنيف أو حالة سجل الصيانة غير صحيحة' });
    const downtimeMinutes = body.downtimeMinutes === undefined ? existing.downtimeMinutes : Number(body.downtimeMinutes);
    if (!Number.isInteger(downtimeMinutes) || downtimeMinutes < 0) return res.status(400).json({ error: 'مدة التوقف يجب أن تكون عدد دقائق صحيحًا غير سالب' });
    const parseDate = (value: unknown, fallback: Date | null) => value === undefined ? fallback : value === null || value === '' ? null : new Date(String(value));
    const reportedAt = parseDate(body.reportedAt, existing.reportedAt)!;
    const startedAt = parseDate(body.startedAt, existing.startedAt);
    const completedAt = parseDate(body.completedAt, existing.completedAt);
    if ([reportedAt, startedAt, completedAt].some(d => d && Number.isNaN(d.getTime()))) return res.status(400).json({ error: 'تاريخ البلاغ أو الإصلاح غير صالح' });
    if (completedAt && completedAt < reportedAt) return res.status(400).json({ error: 'وقت إتمام الإصلاح لا يمكن أن يسبق وقت البلاغ' });
    const [updated] = await db.update(machineMaintenanceRecords).set({
      recordType, category, status, reportedAt, startedAt, completedAt, downtimeMinutes,
      technicianEmployeeId: body.technicianEmployeeId === undefined ? existing.technicianEmployeeId : body.technicianEmployeeId ? Number(body.technicianEmployeeId) : null,
      description: body.description === undefined ? existing.description : String(body.description).trim(),
      actionTaken: body.actionTaken === undefined ? existing.actionTaken : String(body.actionTaken),
      spareParts: body.spareParts === undefined ? existing.spareParts : String(body.spareParts),
      updatedAt: new Date(),
    }).where(eq(machineMaintenanceRecords.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'machine_maintenance_records', recordId: id, summaryAr: 'تحديث سجل عطل/صيانة رقم ' + id, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update machine maintenance failed:', error);
    res.status(500).json({ error: 'تعذر تحديث سجل الصيانة' });
  }
});

apiRouter.get('/employees/reference', requireAuth, async (req: AuthRequest, res: Response) => {
  const perms = req.authContext!.permissions;
  if (!perms.includes('production.view') && !perms.includes('cutting.view') && !perms.includes('employees.view')) {
    return res.status(403).json({ error: 'غير مصرح بالوصول لقائمة الطاقم' });
  }
  try {
    const list = await db
      .select({ id: employees.id, code: employees.code, fullName: employees.fullName, roleType: employees.roleType, isActive: employees.isActive })
      .from(employees)
      .orderBy(employees.id);
    res.json(list);
  } catch (error) {
    console.error('Fetch employee reference failed:', error);
    res.status(500).json({ error: 'تعذر جلب الموظفين' });
  }
});

apiRouter.get('/employees', requireAuth, requirePermission('employees.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [allEmployees, allRoles, allShifts, allMachines, allAttendance, allHolidays, allAliases] = await Promise.all([
      db.select().from(employees).orderBy(employees.id),
      db.select().from(employeeRoles),
      db.select().from(shifts),
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(attendanceRecords).orderBy(desc(attendanceRecords.id)).limit(100),
      db.select().from(holidays).orderBy(desc(holidays.holidayDate)),
      db.select({ id: employeeNameAliases.id, sourceName: employeeNameAliases.sourceName, normalizedName: employeeNameAliases.normalizedName, roleType: employeeNameAliases.roleType, employeeId: employeeNameAliases.employeeId, employeeName: employees.fullName, createdAt: employeeNameAliases.createdAt, createdBy: employeeNameAliases.createdBy }).from(employeeNameAliases).innerJoin(employees, eq(employeeNameAliases.employeeId, employees.id)).orderBy(employeeNameAliases.roleType, employeeNameAliases.sourceName),
    ]);
    res.json({
      employees: allEmployees,
      employeeRoles: allRoles,
      shifts: allShifts,
      machines: allMachines,
      attendance: allAttendance,
      holidays: allHolidays,
      employeeNameAliases: allAliases,
    });
  } catch (error) {
    console.error('Fetch employees failed:', error);
    res.status(500).json({ error: 'تعذر جلب بيانات الموظفين والحضور' });
  }
});

apiRouter.post('/employees', requireAuth, requirePermission('employees.create'), async (req: AuthRequest, res: Response) => {
  try {
    const { fullName, roleType, phone, defaultShiftId, notes } = req.body;
    const exactName = String(fullName || '').trim();
    if (!exactName) return res.status(400).json({ error: 'الاسم الكامل مطلوب' });

    const existingExact = await db.select().from(employees).where(eq(employees.fullName, exactName));
    if (existingExact[0]) {
      return res.status(409).json({ error: 'يوجد موظف مسجل بهذا الاسم المطابق تمامًا بالفعل' });
    }

    const roleRows = await db.select().from(employeeRoles).where(eq(employeeRoles.code, String(roleType || 'weaver')));
    const code = `EMP-${Date.now().toString().slice(-5)}`;
    const inserted = await db
      .insert(employees)
      .values({
        code,
        fullName: exactName,
        roleId: roleRows[0]?.id ?? null,
        roleType: String(roleType || 'weaver'),
        phone: String(phone || ''),
        defaultShiftId: defaultShiftId ? Number(defaultShiftId) : null,
        notes: String(notes || ''),
      })
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'employees',
      recordId: inserted[0]!.id,
      summaryAr: `إضافة موظف جديد: ${inserted[0]!.fullName}`,
      afterData: inserted[0],
    });

    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error('Create employee failed:', error);
    res.status(500).json({ error: 'تعذر إضافة الموظف' });
  }
});

apiRouter.patch('/employees/:id', requireAuth, requirePermission('employees.update'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(employees).where(eq(employees.id, id));
    if (!existing[0]) return res.status(404).json({ error: 'الموظف غير موجود' });

    const { fullName, code, roleType, phone, defaultShiftId, isActive, notes } = req.body;
    const updated = await db
      .update(employees)
      .set({
        fullName: fullName !== undefined ? String(fullName).trim() : existing[0].fullName,
        code: code !== undefined ? String(code).trim() : existing[0].code,
        roleType: roleType || existing[0].roleType,
        roleId: roleType !== undefined ? ((await db.select().from(employeeRoles).where(eq(employeeRoles.code, String(roleType))))[0]?.id ?? null) : existing[0].roleId,
        phone: phone !== undefined ? String(phone) : existing[0].phone,
        defaultShiftId: defaultShiftId !== undefined ? (defaultShiftId ? Number(defaultShiftId) : null) : existing[0].defaultShiftId,
        isActive: isActive !== undefined ? Boolean(isActive) : existing[0].isActive,
        notes: notes !== undefined ? String(notes) : existing[0].notes,
      })
      .where(eq(employees.id, id))
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'UPDATE',
      tableName: 'employees',
      recordId: id,
      summaryAr: `تحديث بيانات الموظف: ${existing[0].fullName}`,
      beforeData: existing[0],
      afterData: updated[0],
    });

    res.json(updated[0]);
  } catch (error) {
    console.error('Update employee failed:', error);
    res.status(500).json({ error: 'تعذر تحديث بيانات الموظف' });
  }
});

apiRouter.post('/employee-name-aliases', requireAuth, requirePermission('employees.update'), async (req: AuthRequest, res: Response) => {
  try {
    if (!requireSystemAdmin(req, res)) return;
    const sourceName = String(req.body?.sourceName || '').trim();
    const roleType = String(req.body?.roleType || '');
    const employeeId = Number(req.body?.employeeId);
    const normalizedName = normalizeEmployeeAliasName(sourceName);
    if (!sourceName || !normalizedName || !['weaver', 'assistant'].includes(roleType) || !Number.isInteger(employeeId)) {
      return res.status(400).json({ error: 'اسم المصدر ونوع العامل والموظف المستهدف مطلوبة' });
    }
    const [employee] = await db.select().from(employees).where(eq(employees.id, employeeId));
    if (!employee || employee.roleType !== roleType) {
      return res.status(400).json({ error: 'الموظف المستهدف غير موجود أو نوعه لا يطابق نوع الاسم البديل' });
    }
    const [exactEmployee] = await db.select().from(employees).where(eq(employees.fullName, sourceName));
    if (exactEmployee) return res.status(409).json({ error: 'هذا الاسم مسجل بالفعل كاسم موظف؛ لا يحتاج إلى اسم بديل' });
    const [created] = await db.insert(employeeNameAliases).values({
      sourceName, normalizedName, roleType, employeeId,
      createdBy: req.authContext!.uid,
    }).returning();
    await writeAuditLog({
      actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole,
      action: 'CREATE_EMPLOYEE_NAME_ALIAS', tableName: 'employee_name_aliases', recordId: created.id,
      summaryAr: 'إضافة اسم بديل ' + sourceName + ' وربطه بالموظف ' + employee.fullName,
      afterData: { ...created, employeeName: employee.fullName },
    });
    res.status(201).json({ ...created, employeeName: employee.fullName });
  } catch (error) {
    console.error('Create employee alias failed:', error);
    const message = error instanceof Error ? error.message : '';
    res.status(message.includes('duplicate') || message.includes('unique') ? 409 : 500).json({
      error: message.includes('duplicate') || message.includes('unique') ? 'الاسم البديل مسجل بالفعل لنفس نوع العامل' : 'تعذر حفظ الاسم البديل',
    });
  }
});

apiRouter.delete('/employee-name-aliases/:id', requireAuth, requirePermission('employees.update'), async (req: AuthRequest, res: Response) => {
  try {
    if (!requireSystemAdmin(req, res)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'رقم الاسم البديل غير صالح' });
    const [existing] = await db.select().from(employeeNameAliases).where(eq(employeeNameAliases.id, id));
    if (!existing) return res.status(404).json({ error: 'الاسم البديل غير موجود' });
    const [employee] = await db.select().from(employees).where(eq(employees.id, existing.employeeId));
    await db.delete(employeeNameAliases).where(eq(employeeNameAliases.id, id));
    await writeAuditLog({
      actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole,
      action: 'DELETE_EMPLOYEE_NAME_ALIAS', tableName: 'employee_name_aliases', recordId: id,
      summaryAr: 'حذف الاسم البديل ' + existing.sourceName + ' للموظف ' + (employee?.fullName || existing.employeeId),
      beforeData: { ...existing, employeeName: employee?.fullName || '' },
    });
    res.json({ success: true, id });
  } catch (error) {
    console.error('Delete employee alias failed:', error);
    res.status(500).json({ error: 'تعذر حذف الاسم البديل' });
  }
});

apiRouter.post('/holidays', requireAuth, requirePermission('attendance.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { holidayDate, nameAr, substituteDate, notes } = req.body || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(holidayDate || '')) || !String(nameAr || '').trim()) {
      return res.status(400).json({ error: 'تاريخ الإجازة واسمها مطلوبان' });
    }
    const [created] = await db.insert(holidays).values({
      holidayDate: String(holidayDate),
      nameAr: String(nameAr).trim(),
      substituteDate: substituteDate ? String(substituteDate) : null,
      notes: String(notes || ''),
      createdByUid: req.authContext!.uid,
    }).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'CREATE', tableName: 'holidays', recordId: created.id, summaryAr: 'إضافة إجازة: ' + created.nameAr, afterData: created });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create holiday failed:', error);
    res.status(500).json({ error: 'تعذر إضافة الإجازة' });
  }
});

apiRouter.patch('/holidays/:id', requireAuth, requirePermission('attendance.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(holidays).where(eq(holidays.id, id));
    if (!existing) return res.status(404).json({ error: 'الإجازة غير موجودة' });
    const { holidayDate, nameAr, substituteDate, notes, isActive } = req.body || {};
    if (holidayDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(holidayDate))) return res.status(400).json({ error: 'تاريخ الإجازة غير صالح' });
    if (nameAr !== undefined && !String(nameAr).trim()) return res.status(400).json({ error: 'اسم الإجازة مطلوب' });
    const [updated] = await db.update(holidays).set({
      holidayDate: holidayDate !== undefined ? String(holidayDate) : existing.holidayDate,
      nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
      substituteDate: substituteDate !== undefined ? (substituteDate ? String(substituteDate) : null) : existing.substituteDate,
      notes: notes !== undefined ? String(notes) : existing.notes,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
      updatedAt: new Date(),
    }).where(eq(holidays.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'holidays', recordId: id, summaryAr: 'تعديل الإجازة: ' + updated.nameAr, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update holiday failed:', error);
    res.status(500).json({ error: 'تعذر تعديل الإجازة' });
  }
});

apiRouter.get('/attendance', requireAuth, async (req: AuthRequest, res: Response) => {
  const perms = req.authContext!.permissions;
  if (!perms.includes('employees.view') && !perms.includes('attendance.manage')) {
    return res.status(403).json({ error: 'غير مصرح بعرض سجلات الحضور' });
  }
  try {
    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();
    const employeeId = req.query.employeeId ? Number(req.query.employeeId) : null;
    const page = Math.max(1, Math.min(100000, Number(req.query.page) || 1));
    const pageSize = Math.max(10, Math.min(200, Number(req.query.pageSize) || 100));
    if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) {
      return res.status(400).json({ error: 'صيغة التاريخ يجب أن تكون YYYY-MM-DD' });
    }
    if (from && to && from > to) return res.status(400).json({ error: 'تاريخ البداية يجب ألا يتجاوز تاريخ النهاية' });
    if (employeeId !== null && (!Number.isInteger(employeeId) || employeeId <= 0)) {
      return res.status(400).json({ error: 'رقم الموظف غير صالح' });
    }
    const conditions = [];
    if (from) conditions.push(sql`${attendanceRecords.workDate} >= ${from}`);
    if (to) conditions.push(sql`${attendanceRecords.workDate} <= ${to}`);
    if (employeeId !== null) conditions.push(eq(attendanceRecords.employeeId, employeeId));
    const where = conditions.length ? and(...conditions) : undefined;
    const [countRows, records] = await Promise.all([
      db.select({ total: sql<number>`count(*)::int` }).from(attendanceRecords).where(where),
      db.select().from(attendanceRecords).where(where)
        .orderBy(desc(attendanceRecords.workDate), desc(attendanceRecords.id))
        .limit(pageSize).offset((page - 1) * pageSize),
    ]);
    res.json({ records, total: Number(countRows[0]?.total || 0), page, pageSize, totalPages: Math.ceil(Number(countRows[0]?.total || 0) / pageSize) });
  } catch (error) {
    console.error('Fetch attendance page failed:', error);
    res.status(500).json({ error: 'تعذر جلب سجلات الحضور' });
  }
});

apiRouter.post('/attendance', requireAuth, requirePermission('attendance.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, workDate, shiftId, machineId, transferredFromMachineId, status, regularHours, overtimeHours, downtimeMinutes, notes } = req.body || {};
    const empId = Number(employeeId);
    const shId = Number(shiftId);
    const regularInput = regularHours === undefined || regularHours === null || regularHours === '' ? null : Number(regularHours);
    const overtime = Number(overtimeHours ?? 0);
    const downtime = Number(downtimeMinutes ?? 0);
    const dateValue = String(workDate || '');
    const dateParts = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const validDate = Boolean(dateParts && (() => {
      const parsed = new Date(Date.UTC(Number(dateParts![1]), Number(dateParts![2]) - 1, Number(dateParts![3])));
      return parsed.getUTCFullYear() === Number(dateParts![1]) && parsed.getUTCMonth() === Number(dateParts![2]) - 1 && parsed.getUTCDate() === Number(dateParts![3]);
    })());
    if (!Number.isInteger(empId) || empId <= 0 || !Number.isInteger(shId) || shId <= 0 || !validDate) {
      return res.status(400).json({ error: 'الموظف والتاريخ والوردية بيانات مطلوبة وصحيحة' });
    }
    if ((regularInput !== null && (!Number.isFinite(regularInput) || regularInput < 0)) ||
      !Number.isFinite(overtime) || overtime < 0 || !Number.isInteger(downtime) || downtime < 0) {
      return res.status(400).json({ error: 'ساعات العمل والإضافي ووقت التوقف يجب أن تكون أرقامًا غير سالبة' });
    }
    const normalizedStatus = String(status || 'present');
    if (!['present', 'absent', 'late', 'leave', 'off'].includes(normalizedStatus)) {
      return res.status(400).json({ error: 'حالة الحضور غير معروفة' });
    }
    const machine = machineId ? Number(machineId) : null;
    const fromMachine = transferredFromMachineId ? Number(transferredFromMachineId) : null;
    if ((machine !== null && (!Number.isInteger(machine) || machine <= 0)) ||
      (fromMachine !== null && (!Number.isInteger(fromMachine) || fromMachine <= 0)) ||
      (machine !== null && fromMachine !== null && machine === fromMachine)) {
      return res.status(400).json({ error: 'بيانات الماكينة أو التنقل غير صحيحة' });
    }

    const [employee] = await db.select().from(employees).where(eq(employees.id, empId));
    if (!employee || !employee.isActive) return res.status(400).json({ error: 'الموظف غير موجود أو غير نشط' });
    const [shift] = await db.select().from(shifts).where(eq(shifts.id, shId));
    if (!shift || !shift.isActive) return res.status(400).json({ error: 'الوردية غير موجودة أو غير نشطة' });
    const regular = regularInput ?? Number(shift.durationHours);
    if (!Number.isFinite(regular) || regular < 0) return res.status(400).json({ error: 'عدد ساعات العمل غير صالح' });
    if (machine !== null) {
      const [currentMachine] = await db.select().from(machines).where(eq(machines.id, machine));
      if (!currentMachine || currentMachine.status !== 'active') return res.status(400).json({ error: 'الماكينة الحالية غير موجودة أو غير نشطة' });
    }
    if (fromMachine !== null) {
      const [previousMachine] = await db.select().from(machines).where(eq(machines.id, fromMachine));
      if (!previousMachine || previousMachine.status !== 'active') return res.status(400).json({ error: 'ماكينة النقل السابقة غير موجودة أو غير نشطة' });
    }

    const [existing] = await db.select({ id: attendanceRecords.id }).from(attendanceRecords)
      .where(and(eq(attendanceRecords.employeeId, empId), eq(attendanceRecords.workDate, dateValue), eq(attendanceRecords.shiftId, shId)));
    if (existing) return res.status(409).json({ error: 'تم تسجيل حضور هذا الموظف في نفس التاريخ والوردية بالفعل' });

    const inserted = await db.insert(attendanceRecords).values({
      employeeId: empId,
      workDate: dateValue,
      shiftId: shId,
      machineId: machine,
      transferredFromMachineId: fromMachine,
      status: normalizedStatus,
      regularHours: regular,
      overtimeHours: overtime,
      downtimeMinutes: downtime,
      notes: String(notes || ''),
      createdByUid: req.authContext!.uid,
    }).returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'attendance_records',
      recordId: inserted[0]!.id,
      summaryAr: `تسجيل حضور وردية بتاريخ ${dateValue} للموظف ${employee.fullName}`,
      afterData: inserted[0],
    });

    res.status(201).json(inserted[0]);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('duplicate') || message.includes('unique')) {
      return res.status(409).json({ error: 'تم تسجيل حضور هذا الموظف في نفس التاريخ والوردية بالفعل' });
    }
    console.error('Create attendance failed:', error);
    res.status(500).json({ error: 'تعذر تسجيل الحضور' });
  }
});

apiRouter.patch('/attendance/:id', requireAuth, requirePermission('attendance.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { correctionReason } = req.body || {};
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'رقم سجل الحضور غير صالح' });
    if (!String(correctionReason || '').trim()) return res.status(400).json({ error: 'يجب كتابة سبب التصحيح لحفظه في سجل المراجعة' });

    const [existing] = await db.select().from(attendanceRecords).where(eq(attendanceRecords.id, id));
    if (!existing) return res.status(404).json({ error: 'سجل الحضور غير موجود' });

    const body = req.body || {};
    const status = body.status === undefined ? existing.status : String(body.status);
    const clockInTime = body.clockInTime === undefined ? existing.clockInTime : String(body.clockInTime || '');
    const clockOutTime = body.clockOutTime === undefined ? existing.clockOutTime : String(body.clockOutTime || '');
    const regularHours = body.regularHours === undefined ? Number(existing.regularHours) : Number(body.regularHours);
    const overtimeHours = body.overtimeHours === undefined ? Number(existing.overtimeHours) : Number(body.overtimeHours);
    const downtimeMinutes = body.downtimeMinutes === undefined ? Number(existing.downtimeMinutes) : Number(body.downtimeMinutes);
    const validClock = (value: string) => value === '' || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
    if (!['present', 'absent', 'late', 'leave', 'off'].includes(status) ||
      !validClock(clockInTime) || !validClock(clockOutTime) ||
      !Number.isFinite(regularHours) || regularHours < 0 ||
      !Number.isFinite(overtimeHours) || overtimeHours < 0 ||
      !Number.isInteger(downtimeMinutes) || downtimeMinutes < 0) {
      return res.status(400).json({ error: 'بيانات التصحيح غير صحيحة؛ راجع الحالة والأوقات والساعات والتوقف' });
    }

    const updated = await db.transaction(async (tx) => {
      const [locked] = await tx.select().from(attendanceRecords).where(eq(attendanceRecords.id, id)).for('update');
      if (!locked) throw new Error('ATTENDANCE_NOT_FOUND');
      const [saved] = await tx.update(attendanceRecords).set({
        status,
        clockInTime,
        clockOutTime,
        regularHours,
        overtimeHours,
        downtimeMinutes,
        notes: [String(body.notes === undefined ? locked.notes || '' : body.notes || '').trim(),
          'تصحيح يدوي: ' + String(correctionReason).trim()].filter(Boolean).join('؛ '),
        sourceType: 'manual',
      }).where(eq(attendanceRecords.id, id)).returning();
      return { before: locked, after: saved! };
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CORRECT_ATTENDANCE',
      tableName: 'attendance_records',
      recordId: id,
      summaryAr: 'تصحيح يدوي لسجل حضور بتاريخ ' + updated.after.workDate + ' — السبب: ' + String(correctionReason).trim(),
      beforeData: updated.before,
      afterData: updated.after,
    });
    res.json(updated.after);
  } catch (error) {
    console.error('Correct attendance failed:', error);
    res.status(500).json({ error: 'تعذر حفظ تصحيح الحضور' });
  }
});

// 6. Production & Weaving (with 4-Condition Completion Gate, Equal Split, Duplicate Detection, Approval & Reversal)
apiRouter.get('/production', requireAuth, requirePermission('production.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [entries, participants, allMachines, allShifts, allOrders, allItems, allReasons, allEmployees, allStories] = await Promise.all([
      db.select().from(productionEntries).orderBy(desc(productionEntries.id)),
      db.select().from(productionParticipants),
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(shifts).orderBy(shifts.code),
      db.select().from(orders),
      db.select().from(orderItems),
      db.select().from(downtimeReasons),
      db.select({ id: employees.id, code: employees.code, fullName: employees.fullName, roleType: employees.roleType }).from(employees),
      db.select().from(orderStories).orderBy(desc(orderStories.createdAt)),
    ]);

    const empMap = new Map(allEmployees.map((e) => [e.id, e]));
    const machineMap = new Map(allMachines.map((m) => [m.id, m]));
    const shiftMap = new Map(allShifts.map((s) => [s.id, s]));
    const orderMap = new Map(allOrders.map((o) => [o.id, o]));
    const itemMap = new Map(allItems.map((i) => [i.id, i]));
    const reasonMap = new Map(allReasons.map((r) => [r.id, r]));
    const enriched = entries.map((e) => {
      const entryParticipants = participants
        .filter((p) => p.productionEntryId === e.id)
        .map((p) => ({
          ...p,
          employeeName: empMap.get(p.employeeId)?.fullName ?? 'غير معروف',
        }));

      const criteria = {
        hasQuantity: Number(e.quantityProduced) > 0 || Boolean(e.sourceImportRowId),
        hasCrew: entryParticipants.length > 0 || Boolean(e.sourceImportRowId),
        hasHours: Number(e.operatingHours) > 0,
        hasDowntimeReason: Number(e.downtimeMinutes || 0) <= 0 || Boolean(e.downtimeReasonId),
      };

      const isHistoricalImport = Boolean(e.sourceImportRowId);

      return {
        ...e,
        machineNumber: machineMap.get(e.machineId)?.machineNumber ?? '',
        shiftName: shiftMap.get(e.shiftId)?.nameAr ?? '',
        orderNumber: e.orderId ? orderMap.get(e.orderId)?.orderNumber ?? '' : '',
        productName: e.orderItemId ? itemMap.get(e.orderItemId)?.productName ?? '' : e.sourceImportRowId ? 'سجل تاريخي' : '',
        isHistoricalImport,
        buntPerUnit: e.orderItemId ? itemMap.get(e.orderItemId)?.buntPerUnit ?? 0 : 0,
        downtimeReasonName: e.downtimeReasonId ? reasonMap.get(e.downtimeReasonId)?.nameAr ?? '' : '',
        participants: entryParticipants,
        criteria,
      };
    });

    res.json({
      entries: enriched,
      machines: allMachines,
      shifts: allShifts,
      orders: allOrders.map((o) => ({ ...o, items: allItems.filter((i) => i.orderId === o.id) })),
      downtimeReasons: allReasons,
      employees: allEmployees,
      storyFiles: [...new Map(allStories.map((story) => [story.fileName, {
        fileName: story.fileName,
        storyName: story.storyName,
        machineId: story.machineId,
        orderId: story.orderId,
        operatingGear: story.operatingGear,
        drawingGear: story.drawingGear,
        pickRatio: story.pickRatio,
      }])).values()],
    });
  } catch (error) {
    console.error('Fetch production failed:', error);
    res.status(500).json({ error: 'تعذر جلب سجلات الإنتاج' });
  }
});

apiRouter.post('/production', requireAuth, requirePermission('production.create'), async (req: AuthRequest, res: Response) => {
  try {
    const {
      productionDate,
      machineId,
      shiftId,
      quantityProduced,
      operatingHours,
      downtimeMinutes,
      downtimeReasonId,
      notes,
      participants,
    } = req.body;

    const dateValue = String(productionDate || '');
    const dateParts = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const validProductionDate = Boolean(dateParts && (() => {
      const parsed = new Date(Date.UTC(Number(dateParts![1]), Number(dateParts![2]) - 1, Number(dateParts![3])));
      return parsed.getUTCFullYear() === Number(dateParts![1]) && parsed.getUTCMonth() === Number(dateParts![2]) - 1 && parsed.getUTCDate() === Number(dateParts![3]);
    })());
    if (!validProductionDate || !machineId || !shiftId) {
      return res.status(400).json({ error: 'التاريخ والماكينة والوردية حقول أساسية مطلوبة ويجب أن يكون التاريخ صحيحًا' });
    }

    const [machineRow] = await db.select().from(machines).where(eq(machines.id, Number(machineId)));
    const [shiftRow] = await db.select().from(shifts).where(eq(shifts.id, Number(shiftId)));
    if (!machineRow || !shiftRow) {
      return res.status(400).json({ error: 'الماكينة أو الوردية المحددة غير موجودة' });
    }
    if (machineRow.status !== 'active' || !shiftRow.isActive) {
      return res.status(400).json({ error: 'لا يمكن تسجيل إنتاج على ماكينة أو وردية غير نشطة' });
    }
    // Production is intentionally independent from order/story imports.
    // Story-derived weights and meters belong to the cutting/inventory workflow.
    const operatingGear = null;
    const drawingGear = null;
    const pickRatio = machineRow.pickRatio ?? null;
    const squareMetersPerBunt = null;

    const duplicateGroupKey = `${productionDate}|${machineRow.machineNumber}|${shiftRow.code}`;
    const existingSameGroup = await db
      .select()
      .from(productionEntries)
      .where(eq(productionEntries.duplicateGroupKey, duplicateGroupKey));
    const activeSameGroup = existingSameGroup.filter((r) => r.status !== 'reversed');
    const isDuplicateCandidate = activeSameGroup.length > 0;

    const qty = Number(quantityProduced ?? 0);
    const opHours = Number(operatingHours ?? 0);
    const downtime = Number(downtimeMinutes ?? 0);
    const crewList: Array<{ employeeId: number; participantRole: string; hoursWorked?: number; overtimeHours?: number }> =
      Array.isArray(participants) ? participants : [];

    const unit = 'بنط';

    if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(opHours) || opHours < 0 ||
      !Number.isInteger(downtime) || downtime < 0) {
      return res.status(400).json({ error: 'كمية الإنتاج وساعات التشغيل ووقت التوقف يجب أن تكون أرقامًا غير سالبة، ووقت التوقف بالدقائق' });
    }
    const parsedDowntimeReasonId = downtimeReasonId === undefined || downtimeReasonId === null || downtimeReasonId === ''
      ? null
      : Number(downtimeReasonId);
    if (parsedDowntimeReasonId !== null && (!Number.isInteger(parsedDowntimeReasonId) || parsedDowntimeReasonId <= 0)) {
      return res.status(400).json({ error: 'سبب التوقف المحدد غير صالح' });
    }
    if (downtime > 0 && parsedDowntimeReasonId === null) {
      return res.status(400).json({ error: 'يجب تحديد سبب التوقف عند تسجيل وقت توقف أكبر من صفر' });
    }
    if (parsedDowntimeReasonId !== null) {
      const [reason] = await db.select({ id: downtimeReasons.id, isActive: downtimeReasons.isActive })
        .from(downtimeReasons).where(eq(downtimeReasons.id, parsedDowntimeReasonId));
      if (!reason || !reason.isActive) return res.status(400).json({ error: 'سبب التوقف غير موجود أو غير نشط' });
    }
    if (crewList.some((person) => !Number.isInteger(Number(person.employeeId)) || Number(person.employeeId) <= 0 ||
      !['weaver', 'assistant'].includes(String(person.participantRole)) ||
      (person.hoursWorked !== undefined && (!Number.isFinite(Number(person.hoursWorked)) || Number(person.hoursWorked) <= 0)) ||
      (person.overtimeHours !== undefined && (!Number.isFinite(Number(person.overtimeHours)) || Number(person.overtimeHours) < 0)))) {
      return res.status(400).json({ error: 'راجع أسماء وأدوار أفراد الطاقم وساعات العمل والإضافي قبل الحفظ' });
    }
    const crewEmployeeIds = crewList.map((person) => Number(person.employeeId));
    if (new Set(crewEmployeeIds).size !== crewEmployeeIds.length) {
      return res.status(400).json({ error: 'لا يمكن إضافة العامل نفسه أكثر من مرة في طاقم الوردية' });
    }
    if (crewEmployeeIds.length > 0) {
      const crewEmployees = await db.select({ id: employees.id, roleType: employees.roleType, isActive: employees.isActive }).from(employees).where(inArray(employees.id, crewEmployeeIds));
      if (crewEmployees.length !== crewEmployeeIds.length || crewList.some((person) => {
        const employee = crewEmployees.find((candidate) => candidate.id === Number(person.employeeId));
        return !employee || !employee.isActive || employee.roleType !== person.participantRole;
      })) {
        return res.status(400).json({ error: 'تأكد أن كل أفراد الطاقم نشطون وأن وظيفة كل عامل تطابق دوره' });
      }
    }
    const crewComplete = crewList.filter((person) => person.participantRole === 'weaver').length === 1 &&
      crewList.filter((person) => person.participantRole === 'assistant').length === 2;
    const downtimeReasonComplete = downtime <= 0 || parsedDowntimeReasonId !== null;
    const all4Met = qty > 0 && crewComplete && opHours > 0 && downtimeReasonComplete;
    const status = all4Met ? 'ready_for_approval' : 'draft';
    const compactDate = String(productionDate).replace(/-/g, '');
    const sameDayMachine = await db.select({ id: productionEntries.id }).from(productionEntries)
      .where(and(eq(productionEntries.productionDate, String(productionDate)), eq(productionEntries.machineId, Number(machineId))));
    const entryNumber = `PR-${compactDate}-M${machineRow.machineNumber}-${String(sameDayMachine.length + 1).padStart(3, '0')}`;

    const created = await db.transaction(async (tx) => {
      if (isDuplicateCandidate) {
        const idsToFlag = activeSameGroup.map((r) => r.id);
        await tx
          .update(productionEntries)
          .set({ isDuplicateCandidate: true })
          .where(inArray(productionEntries.id, idsToFlag));
      }

      const [entry] = await tx
        .insert(productionEntries)
        .values({
          entryNumber,
          productionDate: String(productionDate),
          machineId: Number(machineId),
          shiftId: Number(shiftId),
          orderId: null,
          orderItemId: null,
          quantityProduced: qty,
          unit,
          storyFileName: '',
          operatingGear,
          drawingGear,
          pickRatio,
          squareMetersPerBunt,
          reedSpec: machineRow.reedSpec || '',
          operatingHours: opHours,
          downtimeMinutes: downtime,
          downtimeReasonId: parsedDowntimeReasonId,
          status,
          isDuplicateCandidate,
          duplicateGroupKey,
          notes: String(notes || ''),
          createdByUid: req.authContext!.uid,
        })
        .returning();

      if (crewList.length > 0) {
        const shareRatio = 1;
        const totalBunt = qty;
        const participantRows = crewList.map((p) => ({
          productionEntryId: entry!.id,
          employeeId: Number(p.employeeId),
          participantRole: String(p.participantRole || 'weaver'),
          hoursWorked: Number(p.hoursWorked ?? (opHours > 0 ? opHours : shiftRow.durationHours)),
          overtimeHours: Number(p.overtimeHours ?? 0),
          shareRatio,
          attributedQuantity: Number(qty.toFixed(3)),
          attributedBunt: Number(totalBunt.toFixed(3)),
          attributedSquareMeters: squareMetersPerBunt ? Number((qty * squareMetersPerBunt).toFixed(3)) : 0,
        }));
        await tx.insert(productionParticipants).values(participantRows);
      }

      return entry!;
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'production_entries',
      recordId: created.id,
      summaryAr: `تسجيل إنتاج ${created.entryNumber} (ماكينة ${machineRow.machineNumber} - ${shiftRow.nameAr})${isDuplicateCandidate ? ' [تنبيه تكرار للمراجعة]' : ''}`,
      afterData: created,
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Create production failed:', error);
    res.status(500).json({ error: 'تعذر حفظ سجل الإنتاج' });
  }
});

// Dedicated Approve Function (approve_production_entry)
apiRouter.post('/production/:id/approve', requireAuth, requirePermission('production.approve'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [entry] = await db.select().from(productionEntries).where(eq(productionEntries.id, id));
    if (!entry) return res.status(404).json({ error: 'سجل الإنتاج غير موجود' });
    if (entry.status === 'approved') return res.status(400).json({ error: 'السجل معتمد بالفعل' });
    if (entry.status === 'reversed') return res.status(400).json({ error: 'لا يمكن اعتماد سجل معكوس' });

    const crew = await db.select().from(productionParticipants).where(eq(productionParticipants.productionEntryId, id));

    const missing: string[] = [];
    if (!(Number(entry.quantityProduced) > 0)) missing.push('الكمية المنتجة');
    const weaverCount = crew.filter((person) => person.participantRole === 'weaver').length;
    const assistantCount = crew.filter((person) => person.participantRole === 'assistant').length;
    const crewIds = crew.map((person) => person.employeeId);
    const uniqueCrew = new Set(crewIds).size === crewIds.length;
    const crewEmployees = crew.length ? await db.select({ id: employees.id, roleType: employees.roleType, isActive: employees.isActive }).from(employees).where(inArray(employees.id, crewIds)) : [];
    const validCrewRoles = crewEmployees.length === crew.length && crew.every((person) => {
      const employee = crewEmployees.find((candidate) => candidate.id === person.employeeId);
      return employee?.isActive === true && isValidProductionParticipantRole(employee.roleType, person.participantRole);
    });
    if (weaverCount !== 1 || assistantCount !== 2 || !uniqueCrew || !validCrewRoles) missing.push('طاقم كامل: ناسج واحد ومساعدان مختلفان');
    if (!(Number(entry.operatingHours) > 0)) missing.push('ساعات التشغيل للوردية');
    if (Number(entry.downtimeMinutes || 0) > 0) {
      if (!entry.downtimeReasonId) {
        missing.push('سبب التوقف عند تسجيل وقت توقف');
      } else {
        const [reason] = await db.select({ id: downtimeReasons.id }).from(downtimeReasons)
          .where(eq(downtimeReasons.id, entry.downtimeReasonId));
        if (!reason) missing.push('سبب توقف صالح');
      }
    }

    if (missing.length > 0) {
      return res.status(400).json({
        error: `لا يمكن اعتماد السجل قبل استيفاء الشروط الأربعة: ${missing.join('، ')}`,
      });
    }

    const updated = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from production_entries where id = ${id} for update`);
      const [lockedEntry] = await tx.select().from(productionEntries).where(eq(productionEntries.id, id));
      if (!lockedEntry) throw new Error('PRODUCTION_NOT_FOUND');
      if (lockedEntry.status === 'approved') throw new Error('PRODUCTION_ALREADY_APPROVED');
      if (lockedEntry.status === 'reversed') throw new Error('PRODUCTION_ALREADY_REVERSED');

      // Revalidate the crew inside the approval transaction so an employee
      // deactivated after draft creation cannot be approved on stale checks.
      const lockedCrew = await tx.select().from(productionParticipants)
        .where(eq(productionParticipants.productionEntryId, id));
      const lockedCrewIds = lockedCrew.map((person) => person.employeeId);
      const lockedEmployees = lockedCrewIds.length
        ? await tx.select({ id: employees.id, roleType: employees.roleType, isActive: employees.isActive })
          .from(employees).where(inArray(employees.id, lockedCrewIds))
        : [];
      const lockedCrewValid = lockedCrew.length === 3 &&
        lockedCrew.filter((person) => person.participantRole === 'weaver').length === 1 &&
        lockedCrew.filter((person) => person.participantRole === 'assistant').length === 2 &&
        new Set(lockedCrewIds).size === lockedCrewIds.length &&
        lockedEmployees.length === lockedCrew.length &&
        lockedCrew.every((person) => {
          const employee = lockedEmployees.find((candidate) => candidate.id === person.employeeId);
          return employee?.isActive === true && isValidProductionParticipantRole(employee.roleType, person.participantRole);
        });
      if (!lockedCrewValid) throw new Error('PRODUCTION_CREW_INVALID');

      const [approved] = await tx
        .update(productionEntries)
        .set({
          status: 'approved',
          approvedByUid: req.authContext!.uid,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(productionEntries.id, id))
        .returning();

      await createProductionAttendanceLinks(tx, approved!, lockedCrew);
      return approved!;
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'APPROVE_PRODUCTION',
      tableName: 'production_entries',
      recordId: id,
      summaryAr: `اعتماد سجل الإنتاج ${entry.entryNumber}`,
      beforeData: entry,
      afterData: updated,
    });

    res.json(updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'PRODUCTION_NOT_FOUND') return res.status(404).json({ error: 'سجل الإنتاج غير موجود' });
    if (message === 'PRODUCTION_ALREADY_APPROVED') return res.status(409).json({ error: 'تم اعتماد سجل الإنتاج بالفعل' });
    if (message === 'PRODUCTION_ALREADY_REVERSED') return res.status(409).json({ error: 'لا يمكن اعتماد سجل معكوس' });
    if (message === 'PRODUCTION_CREW_INVALID') return res.status(409).json({ error: 'تغيرت بيانات طاقم الوردية أو تم إيقاف أحد أفراده؛ راجع الطاقم النشط وأعد المحاولة' });
    console.error('Approve production failed:', error);
    res.status(500).json({ error: 'تعذر اعتماد سجل الإنتاج' });
  }
});

// Reversal / Correction instead of Hard Delete
apiRouter.post('/production/:id/reverse', requireAuth, requirePermission('production.update'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { correctionReason } = req.body || {};
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'رقم سجل الإنتاج غير صالح' });
    if (!correctionReason || !String(correctionReason).trim()) {
      return res.status(400).json({ error: 'يجب إدخال سبب التصحيح/العكس لتوثيق الحركة' });
    }

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from production_entries where id = ${id} for update`);
      const [currentEntry] = await tx.select().from(productionEntries).where(eq(productionEntries.id, id));
      if (!currentEntry) throw new Error('PRODUCTION_NOT_FOUND');
      if (currentEntry.status === 'reversed') throw new Error('PRODUCTION_ALREADY_REVERSED');

      const [reversedOrig] = await tx
        .update(productionEntries)
        .set({
          status: 'reversed',
          correctionReason: String(correctionReason).trim(),
          updatedAt: new Date(),
        })
        .where(eq(productionEntries.id, id))
        .returning();

      const [reversalEntry] = await tx
        .insert(productionEntries)
        .values({
          entryNumber: `REV-${currentEntry.entryNumber}`,
          productionDate: currentEntry.productionDate,
          machineId: currentEntry.machineId,
          shiftId: currentEntry.shiftId,
          orderId: currentEntry.orderId,
          orderItemId: currentEntry.orderItemId,
          quantityProduced: -Number(currentEntry.quantityProduced),
          unit: currentEntry.unit,
          storyFileName: currentEntry.storyFileName || '',
          operatingGear: currentEntry.operatingGear,
          drawingGear: currentEntry.drawingGear,
          pickRatio: currentEntry.pickRatio,
          squareMetersPerBunt: currentEntry.squareMetersPerBunt,
          reedSpec: currentEntry.reedSpec || '',
          operatingHours: 0,
          downtimeMinutes: 0,
          status: 'reversed',
          reversalOfId: currentEntry.id,
          correctionReason: String(correctionReason).trim(),
          notes: `حركة عكسية موثقة للسجل ${currentEntry.entryNumber}`,
          createdByUid: req.authContext!.uid,
        })
        .returning();

      const [reversedBunt] = await tx.update(buntCalculations).set({
        status: 'reversed',
        reviewNotes: sql`concat(coalesce(${buntCalculations.reviewNotes}, ''), chr(10), ${'عكس سجل الإنتاج: ' + String(correctionReason).trim()})`,
      }).where(eq(buntCalculations.productionEntryId, currentEntry.id)).returning();

      await reverseProductionAttendanceLinks(tx, currentEntry.id);
      return { before: currentEntry, original: reversedOrig!, reversal: reversalEntry!, reversedBunt: reversedBunt ?? null };
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'REVERSE_PRODUCTION',
      tableName: 'production_entries',
      recordId: id,
      summaryAr: `عكس سجل الإنتاج ${result.original.entryNumber} — السبب: ${correctionReason}`,
      beforeData: result.before,
      afterData: { original: result.original, reversal: result.reversal },
    });

    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'PRODUCTION_NOT_FOUND') return res.status(404).json({ error: 'سجل الإنتاج غير موجود' });
    if (message === 'PRODUCTION_ALREADY_REVERSED') return res.status(409).json({ error: 'تم عكس هذا السجل مسبقًا' });
    console.error('Reverse production failed:', error);
    res.status(500).json({ error: 'تعذر تنفيذ الحركة العكسية' });
  }
});

// 7. Bunt Calculations (Dedicated review & approve workflow)
apiRouter.get('/bunt', requireAuth, requirePermission('bunt.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [calcs, prod, items, allOrders] = await Promise.all([
      db.select().from(buntCalculations).orderBy(desc(buntCalculations.id)),
      db.select().from(productionEntries),
      db.select().from(orderItems),
      db.select().from(orders),
    ]);
    const prodMap = new Map(prod.map((p) => [p.id, p]));
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const orderMap = new Map(allOrders.map((o) => [o.id, o]));

    const enriched = calcs.map((b) => {
      const p = prodMap.get(b.productionEntryId);
      const it = itemMap.get(b.orderItemId);
      const ord = it ? orderMap.get(it.orderId) : undefined;
      return {
        ...b,
        entryNumber: p?.entryNumber ?? '',
        productionDate: p?.productionDate ?? '',
        orderNumber: ord?.orderNumber ?? '',
        productName: it?.productName ?? '',
      };
    });

    res.json({ calculations: enriched, productionEntries: prod.filter((p) => p.status !== 'reversed'), orderItems: items });
  } catch (error) {
    console.error('Fetch bunt failed:', error);
    res.status(500).json({ error: 'تعذر جلب حسابات البنط' });
  }
});

apiRouter.post('/bunt', requireAuth, requirePermission('bunt.create'), async (_req: AuthRequest, res: Response) => {
  return res.status(409).json({ error: 'حسابات البنط متوقفة مؤقتًا؛ سيتم ربطها بتسجيل القصات لاحقًا، ولا يتم إنشاؤها من الإنتاج.' });
});

apiRouter.post('/bunt/:id/review', requireAuth, requirePermission('bunt.review'), async (_req: AuthRequest, res: Response) => {
  return res.status(409).json({ error: 'مراجعة حسابات البنط متوقفة مؤقتًا لحين إعادة تصميمها لتعمل مع تسجيل القصات.' });
});

apiRouter.post('/bunt/:id/approve', requireAuth, requirePermission('bunt.approve'), async (_req: AuthRequest, res: Response) => {
  return res.status(409).json({ error: 'اعتماد حسابات البنط متوقف مؤقتًا لحين إعادة تصميمها لتعمل مع تسجيل القصات.' });
});

// 8. Cutting
apiRouter.get('/stories', requireAuth, requirePermission('cutting.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [rows, allMachines, allOrders, allDesigns, colorDefinitions] = await Promise.all([
      db.select().from(orderStories).orderBy(desc(orderStories.createdAt)),
      db.select().from(machines),
      db.select().from(orders),
      db.select().from(designs),
      db.select().from(lookupDefinitions).where(and(eq(lookupDefinitions.category, 'color_code'), eq(lookupDefinitions.isActive, true))),
    ]);
    const machineMap = new Map(allMachines.map((m) => [m.id, m]));
    const orderMap = new Map(allOrders.map((o) => [o.id, o]));
    const designMap = new Map(allDesigns.map((d) => [d.id, d]));
    const designCodeMap = new Map(allDesigns.map((d) => [String(d.designCode || '').toLowerCase(), d]));
    const knownColorCodes = colorDefinitions.map((item) => item.code);
    const colorNameMap = new Map(colorDefinitions.map((item) => [normalizeStoryColorCode(item.code, knownColorCodes), item.nameAr]));
    // The receipt-tracking column is introduced by a separate migration.
    // Keep story browsing available before that migration reaches the database.
    let receivedStoryIds = new Set<number>();
    try {
      const receivedRows = await db.select({ sourceStoryRowId: finishedGoodsTransactions.sourceStoryRowId }).from(finishedGoodsTransactions);
      receivedStoryIds = new Set(receivedRows.map((item) => Number(item.sourceStoryRowId)).filter(Number.isFinite));
    } catch (trackingError) {
      console.warn('Story receipt status is unavailable until the finished-goods migration is applied:', trackingError);
    }
    res.json({
      stories: rows.map((row) => {
        const machineNumber = machineMap.get(row.machineId)?.machineNumber ?? '';
        const payload = (row.rawPayload || {}) as any;
        const parsedDrawing = parseStoryDrawingCode(String(row.drawingCode || ''), knownColorCodes);
        const savedSizeCode = String(payload?.parsedSize?.sizeCode || '').trim();
        const sizeMatch = String(row.drawingCode || '').match(/(?:^|[_-])(\d+(?:[.,]\d+)?)x(\d+(?:[.,]\d+)?)(?:$|[_-])/i);
        const sizeCode = savedSizeCode || parsedDrawing.sizeCode || (sizeMatch ? sizeMatch[1] + 'x' + sizeMatch[2] : '');
        const designCode = parsedDrawing.isValid ? parsedDrawing.designCode : String(row.designCode || '');
        const colorCode = parsedDrawing.isValid ? parsedDrawing.colorCode : String(row.colorCode || '');
        const colorName = colorNameMap.get(normalizeStoryColorCode(colorCode, knownColorCodes)) || String(row.colorName || '');
        const design = designCodeMap.get(designCode.toLowerCase());
        const resolvedSize = resolveStorySize(sizeCode);
        const scheduleName = String(payload?.scheduleName || ['s' + machineNumber, row.storyName, row.operatingGear ?? ''].filter(Boolean).join('_'));
        const scheduleLength = payload?.scheduleLength == null || !Number.isFinite(Number(payload.scheduleLength)) ? null : Number(payload.scheduleLength);
        const weightInfo = resolveStoryWeight(String(machineNumber), scheduleName);
        // Recalculate on read so existing imported rows are repaired without re-importing.
        const calculation = resolvedSize
          ? calculateStoryMetrics(Number(row.adjustedCount || 0), resolvedSize, weightInfo.weightValue)
          : { adjustedCount: Number(row.adjustedCount || 0), squareMeters: null, weightValue: weightInfo.weightValue, weightKg: null };
        return {
          ...row,
          scheduleLength,
          calculation: { ...calculation, weightKey: weightInfo.gearCode, calculationStatus: resolvedSize ? (weightInfo.weightValue == null ? 'weight_unconfigured' : 'calculated') : 'size_unconfigured' },
          receivedInFinishedGoods: receivedStoryIds.has(Number(row.id)),
          sizeCode,
          designCode,
          colorCode,
          colorName,
          rollWidthCm: resolvedSize?.productType === 'roll' ? resolvedSize.widthCm : null,
          rollLengthCm: resolvedSize?.productType === 'roll' ? Number(resolvedSize.rollLengthM) * 100 : null,
          machineNumber,
          orderNumber: row.orderId ? orderMap.get(row.orderId)?.orderNumber ?? '' : '',
          designName: row.designId ? designMap.get(row.designId)?.nameAr ?? '' : design?.nameAr ?? '',
        };
      }),
      machines: allMachines.map((m) => ({ id: m.id, machineNumber: m.machineNumber, nameAr: m.nameAr, pickRatio: m.pickRatio })),
      orders: allOrders.map((o) => ({ id: o.id, orderNumber: o.orderNumber, customerId: o.customerId })),
      colorCodes: colorDefinitions.map((row) => ({ code: row.code, nameAr: row.nameAr })),
    });
  } catch (error) {
    console.error('Fetch story files failed:', error);
    res.status(500).json({ error: 'تعذر تحميل قصات الطلبيات' });
  }
});

apiRouter.post('/stories/import', requireAuth, requirePermission('cutting.create'), async (req: AuthRequest, res: Response) => {
  try {
    const { fileName, mimeType, fileBase64, storagePath: uploadedStoragePath, sheetName, storyName, scheduleName, machineNumber, operatingGear, orderId, uploadBatchId, rows } = req.body || {};
    const countMultiplier = Number(req.body?.countMultiplier ?? 2);
    if (!Number.isInteger(countMultiplier) || countMultiplier < 1 || countMultiplier > 10) {
      return res.status(400).json({ error: 'معامل العدد يجب أن يكون رقمًا صحيحًا من 1 إلى 10' });
    }
    const importBatchKey = String(uploadedStoragePath || ('legacy-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10)));
    if (!String(fileName || '').trim() || (!String(uploadedStoragePath || '').trim() && !String(fileBase64 || '').trim()) || !Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'ملف القصة أو صفوفه غير مكتملة' });
    }
    const machineRows = await db.select().from(machines).where(eq(machines.machineNumber, String(machineNumber || '')));
    const machine = machineRows[0];
    if (!machine) return res.status(400).json({ error: 'رقم النول الموجود في اسم الملف غير مسجل في الماكينات' });
    const gear = Number(operatingGear);
    const ratio = machine.pickRatio == null ? null : Number(machine.pickRatio);
    if (!Number.isFinite(gear) || gear <= 0) return res.status(400).json({ error: 'المسنن التشغيلي في اسم الملف غير صالح' });
    // The converter chooses the weight table from the loom in the workbook Schedule.
    // Refuse a mismatch rather than silently applying another loom's weight table.
    const scheduleParts = String(scheduleName || '').trim().split('_').filter(Boolean);
    const scheduleLoom = scheduleParts[0] || '';
    if (scheduleLoom && /^s\d+$/i.test(scheduleLoom)) {
      const scheduleMachineNumber = scheduleLoom.slice(1);
      if (scheduleMachineNumber !== String(machineNumber).replace(/^s/i, '')) {
        return res.status(400).json({ error: 'رقم النول في Schedule داخل ملف الإكسيل لا يطابق رقم النول في اسم الملف؛ راجع الملف قبل الاستيراد.' });
      }
      const lastSchedulePart = scheduleParts[scheduleParts.length - 1] || '';
      const previousSchedulePart = scheduleParts[scheduleParts.length - 2] || '';
      const hasSplitScheduleGear = /^\d+$/.test(previousSchedulePart) && /^\d+$/.test(lastSchedulePart);
      const parsedScheduleGear = Number(hasSplitScheduleGear ? previousSchedulePart + '.' + lastSchedulePart : lastSchedulePart.replace(',', '.'));
      if (Number.isFinite(parsedScheduleGear) && parsedScheduleGear > 0 && Math.abs(parsedScheduleGear - gear) > 0.0001) {
        return res.status(400).json({ error: 'المسنن في Schedule داخل ملف الإكسيل لا يطابق المسنن في اسم الملف؛ راجع الملف قبل الاستيراد.' });
      }
    }
    if (ratio == null || !Number.isFinite(ratio) || ratio <= 0) return res.status(409).json({ error: 'يجب تسجيل نسبة الطرح للماكينة قبل استيراد القصة' });
    const selectedOrderId = orderId ? Number(orderId) : null;
    if (selectedOrderId) {
      const [selectedOrder] = await db.select({ id: orders.id }).from(orders).where(eq(orders.id, selectedOrderId));
      if (!selectedOrder) return res.status(400).json({ error: 'الطلبية المختارة غير موجودة' });
    }
    const colorDefinitions = await db.select().from(lookupDefinitions).where(and(eq(lookupDefinitions.category, 'color_code'), eq(lookupDefinitions.isActive, true)));
    const knownColorCodes = colorDefinitions.map((definition) => definition.code);
    const normalizedRows = rows.map((row: Record<string, unknown>, index: number) => {
      const drawingCode = String(row.drawingCode || '').trim();
      if (row.count === undefined || row.count === null || String(row.count).trim() === '') {
        throw new Error('خانة Count فارغة لكود EP "' + drawingCode + '" عند السطر ' + String(row.sourceRow || index + 5));
      }
      const sourceCount = parseStorySourceCount(row.count);
      const cmValue = Number(row.cm || 0);
      const picksValue = Number(row.picks || 0);
      const cutbar1 = Number(row.cutbar1 || 0);
      const cutbar2 = Number(row.cutbar2 || 0);
      if (!drawingCode || !Number.isSafeInteger(sourceCount) || sourceCount < 0 || ![cmValue, picksValue, cutbar1, cutbar2].every(Number.isFinite)) {
        throw new Error('يوجد صف غير صالح في ملف القصة عند السطر ' + String(row.sourceRow || index + 5));
      }
      const parsedDrawing = parseStoryDrawingCode(drawingCode, knownColorCodes);
      if (!parsedDrawing.isValid) throw new Error('كود EP لا يحتوي على مقاس نهائي معروف عند السطر ' + String(row.sourceRow || index + 5));
      const designCode = parsedDrawing.designCode;
      const colorCode = parsedDrawing.colorCode;
      const sizeCode = parsedDrawing.sizeCode;
      const resolvedSize = resolveStorySize(sizeCode);
      const weightInfo = resolveStoryWeight(String(machineNumber), String(scheduleName || ''));
      const adjustedCount = calculateAdjustedStoryCount(sourceCount, countMultiplier);
      const storyMetrics = resolvedSize ? calculateStoryMetrics(adjustedCount, resolvedSize, weightInfo.weightValue) : null;
      const rollWidthCm = resolvedSize?.productType === 'roll' ? resolvedSize.widthCm : null;
      const rollLengthCm = resolvedSize?.productType === 'roll' ? Number(resolvedSize.rollLengthM) * 100 : null;
      return {
        storyKey: importBatchKey + '::' + String(row.sheetName || sheetName || '') + '::' + String(row.sourceRow || index + 5),
        fileName: String(fileName).trim(),
        storagePath: '',
        sheetName: String(row.sheetName || sheetName || ''),
        storyName: String(storyName || ''),
        machineId: machine.id,
        orderId: selectedOrderId,
        designCode,
        colorCode,
        colorName: '',
        operatingGear: gear,
        drawingGear: Number((gear + ratio).toFixed(4)),
        pickRatio: ratio,
        sourceCount,
        adjustedCount,
        cmValue,
        picksValue,
        cutbar1,
        cutbar2,
        sourceRow: Number(row.sourceRow || index + 5),
        drawingCode,
        rawPayload: { ...row, uploadBatchId: String(uploadBatchId || ''), scheduleName: String(scheduleName || ''), scheduleLength: row.scheduleLength == null || !Number.isFinite(Number(row.scheduleLength)) ? null : Number(row.scheduleLength), parsedSize: { sizeCode, rollWidthCm, rollLengthCm, widthCm: resolvedSize?.widthCm ?? null, lengthCm: resolvedSize?.lengthCm ?? null, rollLengthM: resolvedSize?.rollLengthM ?? null, productType: resolvedSize?.productType ?? null, areaPerUnitM2: resolvedSize?.areaPerUnitM2 ?? null }, calculation: storyMetrics ? { ...storyMetrics, sizeCode, countMultiplier, weightKey: weightInfo.gearCode, calculationStatus: weightInfo.weightValue == null ? 'weight_unconfigured' : 'calculated' } : { calculationStatus: 'size_unconfigured', sizeCode, countMultiplier, weightKey: weightInfo.gearCode } },
      };
    });
    const existing = await db.select({ id: orderStories.id }).from(orderStories).where(inArray(orderStories.storyKey, normalizedRows.map((r) => r.storyKey)));
    if (existing.length) return res.status(409).json({ error: 'تم استيراد هذا الملف أو بعض صفوفه من قبل؛ لم نكرر السجلات.' });
    const codes = [...new Set(normalizedRows.map((row) => row.designCode).filter(Boolean))];
    const matchedDesigns = codes.length ? await db.select().from(designs) : [];
    const designMap = new Map(matchedDesigns.map((design) => [design.designCode.toLowerCase(), design]));
    const colorMap = new Map(colorDefinitions.map((definition) => [normalizeStoryColorCode(definition.code, knownColorCodes), definition.nameAr]));
    const rowsWithDesigns = normalizedRows.map((row) => ({ ...row, designId: designMap.get(row.designCode.toLowerCase())?.id ?? null, colorName: colorMap.get(normalizeStoryColorCode(row.colorCode, knownColorCodes)) || '' }));
    if (selectedOrderId) {
      const [selectedOrder] = await db.select().from(orders).where(eq(orders.id, selectedOrderId));
      if (!selectedOrder) return res.status(400).json({ error: 'الطلبية المختارة غير موجودة' });
      for (const designId of [...new Set(rowsWithDesigns.map((row) => row.designId).filter((id): id is number => id !== null))]) {
        await assertDesignCustomer(db, designId, selectedOrder.customerId);
      }
    }
    if (uploadedStoragePath && !isSafeStoryStoragePath(uploadedStoragePath)) return res.status(400).json({ error: 'مسار ملف القصة غير صالح' });
    if (uploadedStoragePath) {
      const [issuedUpload] = await db.select({ id: auditLogs.id }).from(auditLogs).where(and(
        eq(auditLogs.action, 'ISSUE_STORY_UPLOAD_URL'),
        eq(auditLogs.tableName, 'order_stories'),
        eq(auditLogs.recordId, String(uploadedStoragePath)),
        eq(auditLogs.actorUid, req.authContext!.uid),
      )).limit(1);
      if (!issuedUpload) return res.status(403).json({ error: 'مسار الرفع غير صادر من جلسة المستخدم الحالية؛ اطلب رابط رفع جديدًا.' });
      const [priorCleanup] = await db.select({ id: auditLogs.id }).from(auditLogs).where(and(
        eq(auditLogs.action, 'DELETE_STORY_FILE'),
        eq(auditLogs.tableName, 'order_stories'),
        eq(auditLogs.recordId, String(uploadedStoragePath)),
      )).limit(1);
      if (priorCleanup) return res.status(409).json({ error: 'مسار ملف القصة سبق استخدامه وحذفه؛ ارفع الملف من جديد للحصول على مسار مستقل.' });
    }
    const storagePath = uploadedStoragePath ? String(uploadedStoragePath) : await uploadStoryWorkbook(String(fileName), String(mimeType || 'application/octet-stream'), String(fileBase64));
    const imported = await db.transaction(async (tx) => {
      if (uploadedStoragePath) {
        await tx.execute(sql`select pg_advisory_xact_lock(0, hashtext(${storagePath}))`);
        const [cleanupMarker] = await tx.select({ id: auditLogs.id }).from(auditLogs).where(and(
          eq(auditLogs.action, 'DELETE_STORY_FILE'),
          eq(auditLogs.tableName, 'order_stories'),
          eq(auditLogs.recordId, storagePath),
        )).limit(1);
        if (cleanupMarker) throw new Error('STORY_UPLOAD_ALREADY_ABORTED');
      }
      const inserted = await tx.insert(orderStories).values(rowsWithDesigns.map((row) => ({
        ...row,
        storagePath,
        status: selectedOrderId ? 'linked' : 'unlinked',
        createdByUid: req.authContext!.uid,
      }))).returning();
      const [carpetWarehouse] = await tx.select().from(warehouses).where(eq(warehouses.code, 'WH-CARPET'));
      if (!carpetWarehouse || !carpetWarehouse.isActive) throw new Error('CARPET_WAREHOUSE_MISSING');
      const [linkedOrder] = selectedOrderId
        ? await tx.select().from(orders).where(eq(orders.id, selectedOrderId))
        : [];
      let receivedCount = 0;
      for (const story of inserted) {
        const payload = (story.rawPayload || {}) as any;
        const size = payload.parsedSize || {};
        const calculation = payload.calculation || {};
        const quantity = Number(story.adjustedCount || 0);
        const squareMeters = Number(calculation.squareMeters);
        if (!Number.isInteger(quantity) || quantity <= 0) continue;
        if (!['carpet', 'roll'].includes(String(size.productType || '')) ||
            !Number.isFinite(Number(size.widthCm)) || Number(size.widthCm) <= 0 ||
            !Number.isFinite(squareMeters) || squareMeters <= 0 ||
            (size.productType === 'carpet' && (!Number.isFinite(Number(size.lengthCm)) || Number(size.lengthCm) <= 0)) ||
            (size.productType === 'roll' && (!Number.isFinite(Number(size.rollLengthM)) || Number(size.rollLengthM) <= 0))) {
          throw new Error('STORY_INVENTORY_CALCULATION_INCOMPLETE');
        }
        const [alreadyReceived] = await tx.select({ id: finishedGoodsTransactions.id })
          .from(finishedGoodsTransactions)
          .where(eq(finishedGoodsTransactions.sourceStoryRowId, Number(story.id)))
          .limit(1);
        if (alreadyReceived) continue;
        const linkedDesigns = story.designId && story.orderId
          ? await tx.select().from(orderDesigns).where(and(eq(orderDesigns.orderId, story.orderId), eq(orderDesigns.designId, Number(story.designId))))
          : [];
        const orderItemId = linkedDesigns.length === 1 ? linkedDesigns[0]!.orderItemId : null;
        const lotNumber = 'FG-STORY-' + String(story.id);
        const [lot] = await tx.insert(finishedGoodsLots).values({
          lotNumber,
          warehouseId: carpetWarehouse.id,
          orderId: story.orderId,
          orderItemId,
          designId: story.designId,
          customerId: linkedOrder?.customerId ?? null,
          productType: size.productType,
          color: story.colorName || story.colorCode || '',
          widthCm: Number(size.widthCm),
          lengthCm: size.productType === 'carpet' ? Number(size.lengthCm) : null,
          rollLengthM: size.productType === 'roll' ? Number(size.rollLengthM) : null,
          squareMeters,
          weightKg: 0,
          sourceStoryFileName: story.fileName,
          quantity,
          unit: size.productType === 'roll' ? 'رول' : 'قطعة',
          notes: 'كود التصميم: ' + String(story.designCode || '') + '؛ استلام تلقائي من رفع القصات — ' + story.fileName + ' / الصف ' + story.sourceRow + ' — الوزن غير محسوب',
          createdByUid: req.authContext!.uid,
        }).returning();
        await tx.insert(finishedGoodsTransactions).values({
          txNumber: 'FGTX-STORY-' + String(story.id),
          lotId: lot!.id,
          txType: 'in',
          quantity,
          reason: 'استلام تلقائي من رفع ملف القصات ' + story.fileName + ' — الصف ' + story.sourceRow,
          txDate: new Date().toISOString().slice(0, 10),
          performedByUid: req.authContext!.uid,
          sourceStoryRowId: Number(story.id),
        });
        receivedCount += 1;
      }
      if (selectedOrderId) {
        const linkedDesignIds = [...new Set(rowsWithDesigns.map((row) => row.designId).filter((id): id is number => id !== null))];
        const priorLinks = linkedDesignIds.length ? await tx.select({ designId: orderDesigns.designId }).from(orderDesigns).where(and(eq(orderDesigns.orderId, selectedOrderId), inArray(orderDesigns.designId, linkedDesignIds))) : [];
        const alreadyLinked = new Set(priorLinks.map((link) => link.designId));
        const newLinks = linkedDesignIds.filter((id) => !alreadyLinked.has(id)).map((designId) => ({ orderId: selectedOrderId, designId, linkedByUid: req.authContext!.uid }));
        if (newLinks.length) await tx.insert(orderDesigns).values(newLinks);
      }
      const [importLog] = await tx.insert(auditLogs).values({
        actorUid: req.authContext!.uid,
        actorEmail: req.authContext!.email,
        actorRole: req.authContext!.actualRole,
        action: 'IMPORT',
        tableName: 'order_stories',
        recordId: String(inserted.length),
        summaryAr: 'استيراد قصة ' + String(storyName || fileName) + ' للنول ' + String(machineNumber) + ' — ' + inserted.length + ' تصميم',
        afterData: JSON.stringify({ fileName, machineNumber, operatingGear: gear, drawingGear: gear + ratio, pickRatio: ratio, scheduleName: String(scheduleName || ''), countMultiplier, orderId: selectedOrderId, rows: inserted.length }),
      }).returning({ id: auditLogs.id });
      if (!importLog) throw new Error('STORY_IMPORT_AUDIT_FAILED');
      return { inserted, receivedCount };
    });
    const inserted = imported.inserted;
    res.status(201).json({ success: true, importedRows: inserted.length, receivedToFinishedGoods: imported.receivedCount, machineNumber, operatingGear: gear, drawingGear: Number((gear + ratio).toFixed(4)), pickRatio: ratio, countMultiplier, storagePath, calculatedRows: rowsWithDesigns.filter((row) => Boolean((row.rawPayload as any)?.calculation?.squareMeters)).length, weightConfigured: resolveStoryWeight(String(machineNumber), String(scheduleName || '')).weightValue != null });
  } catch (error) {
    console.error('Import story workbook failed:', error);
    const message = error instanceof Error ? error.message : '';
    if (message === 'STORY_UPLOAD_ALREADY_ABORTED') {
      return res.status(409).json({ error: 'تم إلغاء رفع ملف القصة وتنظيفه؛ ارفع الملف مرة أخرى قبل الاستيراد.' });
    }
    if (message === 'STORY_INVENTORY_CALCULATION_INCOMPLETE') {
      return res.status(409).json({ error: 'نوع المنتج أو المقاس أو المساحة غير مكتملة في أحد صفوف القصة؛ لم يتم حفظ الاستيراد أو ترحيل المخزون.' });
    }
    if (message === 'CARPET_WAREHOUSE_MISSING') {
      return res.status(409).json({ error: 'مخزن السجاد WH-CARPET غير موجود أو غير نشط؛ لم يتم حفظ الاستيراد.' });
    }
    res.status(500).json({ error: error instanceof Error ? error.message : 'تعذر استيراد ملف القصة' });
  }
});


apiRouter.patch('/stories/file/link-order', requireAuth, requirePermission('cutting.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const storagePath = String(req.body?.storagePath || '').trim();
    const orderId = Number(req.body?.orderId);
    if (!isSafeStoryStoragePath(storagePath)) {
      return res.status(400).json({ error: 'مسار ملف القصة غير صالح' });
    }
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'اختر طلبية صحيحة لربط القصة بها' });
    }
    const linked = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from order_stories where storage_path = ${storagePath} for update`);
      const rows = await tx.select({
        id: orderStories.id,
        orderId: orderStories.orderId,
        designId: orderStories.designId,
      }).from(orderStories).where(eq(orderStories.storagePath, storagePath));
      if (!rows.length) throw new Error('STORY_FILE_NOT_FOUND');
      const [order] = await tx.select({ id: orders.id, customerId: orders.customerId }).from(orders).where(eq(orders.id, orderId));
      if (!order) throw new Error('STORY_ORDER_NOT_FOUND');
      const existingOrderIds = [...new Set(rows.map(row => row.orderId).filter((id): id is number => id != null))];
      if (existingOrderIds.length && (existingOrderIds.length !== 1 || existingOrderIds[0] !== orderId)) {
        throw new Error('STORY_FILE_ALREADY_LINKED');
      }
      const alreadyLinked = existingOrderIds.length === 1 && existingOrderIds[0] === orderId;
      const designIds = [...new Set(rows.map(row => row.designId).filter((id): id is number => id != null))];
      for (const designId of designIds) await assertDesignCustomer(tx, designId, order.customerId);
      if (!alreadyLinked) {
        await tx.update(orderStories).set({ orderId, status: 'linked' }).where(eq(orderStories.storagePath, storagePath));
      }
      const priorLinks = designIds.length
        ? await tx.select({ designId: orderDesigns.designId }).from(orderDesigns)
            .where(and(eq(orderDesigns.orderId, orderId), inArray(orderDesigns.designId, designIds)))
        : [];
      const existingDesignLinks = new Set(priorLinks.map(link => link.designId));
      const newLinks = designIds.filter(id => !existingDesignLinks.has(id)).map(designId => ({
        orderId, designId, linkedByUid: req.authContext!.uid,
      }));
      if (newLinks.length) await tx.insert(orderDesigns).values(newLinks);

      // Story rows are received into finished goods immediately on import, even
      // when they are not linked to an order yet. Keep those existing stock lots
      // in sync when the file is linked later, including customer and order item.
      const orderDesignLinks = designIds.length
        ? await tx.select({ designId: orderDesigns.designId, orderItemId: orderDesigns.orderItemId })
            .from(orderDesigns)
            .where(and(eq(orderDesigns.orderId, orderId), inArray(orderDesigns.designId, designIds)))
        : [];
      const orderItemByDesign = new Map(orderDesignLinks.map(link => [Number(link.designId), link.orderItemId]));
      const storyIds = rows.map(row => Number(row.id));
      const receipts = await tx.select({
        sourceStoryRowId: finishedGoodsTransactions.sourceStoryRowId,
        lotId: finishedGoodsTransactions.lotId,
      }).from(finishedGoodsTransactions)
        .where(inArray(finishedGoodsTransactions.sourceStoryRowId, storyIds));
      const storyById = new Map(rows.map(row => [Number(row.id), row]));
      for (const receipt of receipts) {
        if (receipt.sourceStoryRowId == null) continue;
        const story = storyById.get(Number(receipt.sourceStoryRowId));
        if (!story) continue;
        await tx.update(finishedGoodsLots).set({
          orderId,
          customerId: order.customerId,
          orderItemId: story.designId ? orderItemByDesign.get(Number(story.designId)) ?? null : null,
          updatedAt: new Date(),
        }).where(eq(finishedGoodsLots.id, Number(receipt.lotId)));
      }
      return { orderId, rowsCount: rows.length, alreadyLinked, designIds };
    });
    if (!linked.alreadyLinked) {
      await writeAuditLog({
        actorUid: req.authContext!.uid,
        actorEmail: req.authContext!.email,
        actorRole: req.authContext!.actualRole,
        action: 'LINK',
        tableName: 'order_stories',
        recordId: storagePath,
        summaryAr: 'ربط ملف قصة بطلبية — ' + linked.rowsCount + ' صف',
        afterData: { storagePath, orderId, rows: linked.rowsCount, designIds: linked.designIds },
      });
    }
    res.json({ success: true, ...linked });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'STORY_FILE_NOT_FOUND') return res.status(404).json({ error: 'ملف القصة غير موجود' });
    if (message === 'STORY_ORDER_NOT_FOUND') return res.status(404).json({ error: 'الطلبية المختارة غير موجودة' });
    if (message === 'STORY_FILE_ALREADY_LINKED') return res.status(409).json({ error: 'ملف القصة مرتبط بالفعل بطلبية أخرى؛ لن نغيّر ربطه تلقائيًا.' });
    if (message.includes('عميل مختلف') || message.includes('مخصص لعميل')) return res.status(409).json({ error: 'يوجد تصميم في الملف لا يتبع عميل الطلبية المختارة.' });
    console.error('Link story file to order failed:', error);
    res.status(500).json({ error: 'تعذر ربط ملف القصة بالطلبية' });
  }
});

apiRouter.get('/stories/inventory-backfill/preview', requireAuth, requirePermission('inventory.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const stories = await db.select({
      id: orderStories.id,
      fileName: orderStories.fileName,
      sourceRow: orderStories.sourceRow,
      orderId: orderStories.orderId,
      designId: orderStories.designId,
      designCode: orderStories.designCode,
      colorCode: orderStories.colorCode,
      colorName: orderStories.colorName,
      adjustedCount: orderStories.adjustedCount,
      rawPayload: orderStories.rawPayload,
    }).from(orderStories).orderBy(orderStories.id);
    const [colorDefinitions, targetWarehouseRows] = await Promise.all([
      db.select({ code: lookupDefinitions.code })
        .from(lookupDefinitions)
        .where(and(eq(lookupDefinitions.category, 'color_code'), eq(lookupDefinitions.isActive, true))),
      db.select({ id: warehouses.id, nameAr: warehouses.nameAr, isActive: warehouses.isActive })
        .from(warehouses)
        .where(eq(warehouses.code, 'WH-CARPET'))
        .limit(1),
    ]);
    const knownColorCodes = colorDefinitions.map((definition) => definition.code);
    const targetWarehouse = targetWarehouseRows[0] || null;
    const storyIds = stories.map(story => Number(story.id));
    const receipts = storyIds.length
      ? await db.select({
          sourceStoryRowId: finishedGoodsTransactions.sourceStoryRowId,
          lotId: finishedGoodsTransactions.lotId,
          quantity: finishedGoodsTransactions.quantity,
        }).from(finishedGoodsTransactions)
          .where(inArray(finishedGoodsTransactions.sourceStoryRowId, storyIds))
      : [];
    const receiptByStoryId = new Map<number, number>(receipts.map(receipt => [Number(receipt.sourceStoryRowId), Number(receipt.lotId)] as const));
    const receiptQuantityByStoryId = new Map<number, number>(receipts.map(receipt => [Number(receipt.sourceStoryRowId), Number(receipt.quantity)] as const));
    const receiptCountByStoryId = new Map<number, number>();
    for (const receipt of receipts) {
      const id = Number(receipt.sourceStoryRowId);
      receiptCountByStoryId.set(id, (receiptCountByStoryId.get(id) || 0) + 1);
    }
    const receiptLotIds = [...new Set(receipts.map(receipt => Number(receipt.lotId)))];
    const receiptLots = receiptLotIds.length
      ? await db.select({
          id: finishedGoodsLots.id,
          quantity: finishedGoodsLots.quantity,
          productType: finishedGoodsLots.productType,
          widthCm: finishedGoodsLots.widthCm,
          lengthCm: finishedGoodsLots.lengthCm,
          rollLengthM: finishedGoodsLots.rollLengthM,
          squareMeters: finishedGoodsLots.squareMeters,
          orderId: finishedGoodsLots.orderId,
        }).from(finishedGoodsLots).where(inArray(finishedGoodsLots.id, receiptLotIds))
      : [];
    const lotMovements = receiptLotIds.length
      ? await db.select({ lotId: finishedGoodsTransactions.lotId, txType: finishedGoodsTransactions.txType, quantity: finishedGoodsTransactions.quantity })
          .from(finishedGoodsTransactions).where(inArray(finishedGoodsTransactions.lotId, receiptLotIds))
      : [];
    const movementsByLotId = new Map<number, Array<{ txType: string; quantity: number }>>();
    for (const movement of lotMovements) {
      const lotId = Number(movement.lotId);
      const entries = movementsByLotId.get(lotId) || [];
      entries.push({ txType: String(movement.txType), quantity: Number(movement.quantity) });
      movementsByLotId.set(lotId, entries);
    }
    const lotBalanceById = new Map<number, number | null>(receiptLots.map(lot => [
      Number(lot.id), calculateFinishedGoodsLotBalance(movementsByLotId.get(Number(lot.id)) || []),
    ]));
    const receiptLotById = new Map(receiptLots.map(lot => [Number(lot.id), lot] as const));
    const validReceiptLotIds = new Set(receiptLots.map(lot => Number(lot.id)));
    // Detect both the current deterministic lot numbers and the older manual-receive format.
    // This prevents an orphaned legacy lot from being silently counted as pending stock.
    const legacyLots = await db.select({
      id: finishedGoodsLots.id,
      lotNumber: finishedGoodsLots.lotNumber,
    }).from(finishedGoodsLots).where(sql`(${finishedGoodsLots.lotNumber} like 'FG-STORY-%' or ${finishedGoodsLots.lotNumber} like 'FG-ST-%')`);
    const legacyLotIdsByStory = new Map<number, number[]>();
    for (const lot of legacyLots) {
      const storyId = parseStoryIdFromFinishedGoodsLotNumber(String(lot.lotNumber));
      if (!storyId) continue;
      const ids = legacyLotIdsByStory.get(storyId) || [];
      ids.push(Number(lot.id));
      legacyLotIdsByStory.set(storyId, ids);
    }
    const alreadyReceivedIds = new Set<number>();
    const inconsistentRows: Array<{ id: number; fileName: string; sourceRow: number; issue: string }> = [];
    for (const story of stories) {
      const id = Number(story.id);
      const hasReceipt = receiptByStoryId.has(id);
      const associatedLotIds = legacyLotIdsByStory.get(id) || [];
      const receiptLotId = receiptByStoryId.get(id);
      const receiptLot = receiptLotId == null ? null : receiptLotById.get(receiptLotId);
      const storyPayload = (story.rawPayload || {}) as any;
      const storySize = storyPayload.parsedSize || {};
      const expectedQuantity = Number(story.adjustedCount || 0);
      const receiptLotBalance = receiptLotId == null ? null : lotBalanceById.get(receiptLotId) ?? null;
      const sizeDefinition = resolveStorySize(String(storySize.sizeCode || ''));
      const expectedRemainingSquareMeters = receiptLotBalance == null || !sizeDefinition
        ? NaN
        : Number((receiptLotBalance * sizeDefinition.areaPerUnitM2).toFixed(4));
      const receiptMatchesStory = Boolean(receiptLot) &&
        Number(receiptQuantityByStoryId.get(id)) === expectedQuantity &&
        receiptLotBalance != null && Number(receiptLot!.quantity) === receiptLotBalance &&
        String(receiptLot!.productType || '') === String(storySize.productType || '') &&
        Number(receiptLot!.widthCm) === Number(storySize.widthCm) &&
        (storySize.productType !== 'carpet' || Number(receiptLot!.lengthCm) === Number(storySize.lengthCm)) &&
        (storySize.productType !== 'roll' || Number(receiptLot!.rollLengthM) === Number(storySize.rollLengthM)) &&
        Number.isFinite(expectedRemainingSquareMeters) &&
        Math.abs(Number(receiptLot!.squareMeters) - expectedRemainingSquareMeters) <= 0.01 &&
        (story.orderId == null || Number(receiptLot!.orderId) === Number(story.orderId));
      const receiptLotIsValid = hasReceipt && validReceiptLotIds.has(receiptLotId!) && receiptMatchesStory;
      const hasDuplicateReceipts = (receiptCountByStoryId.get(id) || 0) > 1;
      const hasOrphanOrExtraLot = associatedLotIds.some(lotId => !hasReceipt || lotId !== receiptLotId);
      if (hasDuplicateReceipts) {
        inconsistentRows.push({ id, fileName: story.fileName, sourceRow: Number(story.sourceRow), issue: 'يوجد أكثر من حركة استلام مرتبطة بصف القصة نفسه' });
      } else if (hasOrphanOrExtraLot) {
        inconsistentRows.push({ id, fileName: story.fileName, sourceRow: Number(story.sourceRow), issue: 'يوجد دفعة مخزون قديمة أو إضافية لا تطابق حركة الاستلام المرتبطة' });
      } else if (hasReceipt && receiptLotIsValid) {
        alreadyReceivedIds.add(id);
      } else if (hasReceipt) {
        inconsistentRows.push({
          id,
          fileName: story.fileName,
          sourceRow: Number(story.sourceRow),
          issue: receiptLot
            ? 'بيانات حركة الاستلام أو كمية/مقاس دفعة المخزون لا تطابق صف القصة'
            : 'حركة الاستلام موجودة لكن دفعة المخزون المرتبطة غير موجودة',
        });
      }
    }
    const pending = stories.filter(story =>
      !alreadyReceivedIds.has(Number(story.id)) &&
      !inconsistentRows.some(row => row.id === Number(story.id))
    );
    const eligible: typeof pending = [];
    const skipped: Array<{ id: number; fileName: string; sourceRow: number; reason: string }> = [];
    const groups = new Map<string, {
      orderId: number | null; batchId: string | null; productType: string; designCode: string; colorCode: string; colorName: string;
      sizeCode: string; widthCm: number; lengthCm: number | null; rollLengthM: number | null;
      rows: number; quantity: number; squareMeters: number; linkedRows: number; unlinkedRows: number;
    }>();
    for (const story of pending) {
      const payload = (story.rawPayload || {}) as any;
      const size = payload.parsedSize || {};
      const calculation = payload.calculation || {};
      const quantity = Number(story.adjustedCount || 0);
      const squareMeters = Number(calculation.squareMeters);
      const widthCm = Number(size.widthCm);
      const resolvedSize = resolveStorySize(String(size.sizeCode || ''));
      const expectedSquareMeters = resolvedSize
        ? Number((quantity * resolvedSize.areaPerUnitM2).toFixed(4))
        : NaN;
      const squareMetersMatch = Number.isFinite(squareMeters) &&
        Number.isFinite(expectedSquareMeters) &&
        Math.abs(squareMeters - expectedSquareMeters) <= 0.01;
      const valid = Number.isInteger(quantity) && quantity > 0 &&
        ['carpet', 'roll'].includes(String(size.productType || '')) &&
        Number.isFinite(widthCm) && widthCm > 0 &&
        Number.isFinite(squareMeters) && squareMeters > 0 &&
        squareMetersMatch &&
        Boolean(resolvedSize) &&
        resolvedSize?.productType === size.productType &&
        Number(resolvedSize?.widthCm) === widthCm &&
        (size.productType !== 'carpet' || (Number(size.lengthCm) > 0 && Number(resolvedSize?.lengthCm) === Number(size.lengthCm))) &&
        (size.productType !== 'roll' || (Number(size.rollLengthM) > 0 && Number(resolvedSize?.rollLengthM) === Number(size.rollLengthM)));
      if (!valid) {
        skipped.push({
          id: Number(story.id), fileName: story.fileName, sourceRow: Number(story.sourceRow),
          reason: 'العدد أو نوع المنتج أو المقاس أو المساحة غير مكتملة',
        });
        continue;
      }
      eligible.push(story);
      const sizeCode = String(size.sizeCode || '').normalize('NFKC').toLowerCase().replace(/[×X]/g, 'x').trim();
      const colorCode = normalizeStoryColorCode(String(story.colorCode || ''), knownColorCodes);
      const designCode = String(story.designCode || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '');
      const batchId = String(payload.uploadBatchId || '').trim() || null;
      const key = getStoryInventoryGroupKey({
        orderId: story.orderId == null ? null : Number(story.orderId),
        fileName: String(story.fileName || ''),
        batchId,
        designCode,
        colorCode,
        sizeCode,
        productType: String(size.productType),
        widthCm,
        lengthCm: size.productType === 'carpet' ? Number(size.lengthCm) : null,
        rollLengthM: size.productType === 'roll' ? Number(size.rollLengthM) : null,
      });
      const group = groups.get(key) || {
        orderId: story.orderId == null ? null : Number(story.orderId),
        batchId: story.orderId == null ? batchId : null,
        productType: String(size.productType), designCode: String(story.designCode || ''),
        colorCode, colorName: String(story.colorName || ''), sizeCode, widthCm,
        lengthCm: size.productType === 'carpet' ? Number(size.lengthCm) : null,
        rollLengthM: size.productType === 'roll' ? Number(size.rollLengthM) : null,
        rows: 0, quantity: 0, squareMeters: 0, linkedRows: 0, unlinkedRows: 0,
      };
      group.rows += 1;
      group.quantity += quantity;
      group.squareMeters += squareMeters;
      if (story.orderId == null) group.unlinkedRows += 1; else group.linkedRows += 1;
      groups.set(key, group);
    }
    const total = (rows: typeof eligible) => ({
      rows: rows.length,
      quantity: rows.reduce((sum, story) => sum + Number(story.adjustedCount || 0), 0),
      squareMeters: Number(rows.reduce((sum, story) => sum + Number(((story.rawPayload || {}) as any)?.calculation?.squareMeters || 0), 0).toFixed(2)),
    });
    res.json({
      readOnly: true,
      warehouseCode: 'WH-CARPET',
      warehouse: targetWarehouse
        ? { exists: true, id: Number(targetWarehouse.id), name: targetWarehouse.nameAr, isActive: Boolean(targetWarehouse.isActive) }
        : { exists: false, id: null, name: null, isActive: false },
      warehouseReady: Boolean(targetWarehouse?.isActive),
      canProceedWithPosting: false,
      totalStoryRows: stories.length,
      alreadyReceivedRows: alreadyReceivedIds.size,
      pendingRows: pending.length,
      eligibleRows: eligible.length,
      skippedCount: skipped.length,
      inconsistentCount: inconsistentRows.length,
      eligible: total(eligible),
      skippedRows: skipped,
      inconsistentRows,
      groups: [...groups.values()].map(group => ({ ...group, squareMeters: Number(group.squareMeters.toFixed(2)) })),
      confirmationRequiredBeforePosting: true,
    });
  } catch (error) {
    console.error('Preview story inventory backfill failed:', error);
    res.status(500).json({ error: 'تعذر إعداد معاينة ترحيل القصات القديمة للمخزن' });
  }
});
apiRouter.post('/stories/:id/receive', requireAuth, requirePermission('inventory.create'), async (req: AuthRequest, res: Response) => {
  try {
    const storyId = Number(req.params.id);
    if (!Number.isInteger(storyId) || storyId <= 0) return res.status(400).json({ error: 'رقم صف القصة غير صالح' });
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from order_stories where id = ${storyId} for update`);
      const [story] = await tx.select().from(orderStories).where(eq(orderStories.id, storyId));
      if (!story) throw new Error('STORY_NOT_FOUND');
      if (!story.orderId) throw new Error('STORY_ORDER_REQUIRED');
      const [existing] = await tx.select().from(finishedGoodsTransactions).where(eq(finishedGoodsTransactions.sourceStoryRowId, storyId)).limit(1);
      if (existing) throw new Error('STORY_ALREADY_RECEIVED');
      const [legacyLot] = await tx.select({ id: finishedGoodsLots.id }).from(finishedGoodsLots)
        .where(sql`${finishedGoodsLots.lotNumber} like ${'FG-ST-' + storyId + '-%'}`).limit(1);
      const [currentLot] = await tx.select({ id: finishedGoodsLots.id }).from(finishedGoodsLots)
        .where(eq(finishedGoodsLots.lotNumber, 'FG-STORY-' + storyId)).limit(1);
      if (legacyLot || currentLot) throw new Error('STORY_INVENTORY_INCONSISTENT');
      const payload = (story.rawPayload || {}) as any;
      const size = payload.parsedSize || {};
      const calc = payload.calculation || {};
      const squareMeters = Number(calc.squareMeters);
      if (!['carpet', 'roll'].includes(String(size.productType || '')) ||
          !Number.isFinite(Number(size.widthCm)) || Number(size.widthCm) <= 0 ||
          !Number.isFinite(squareMeters) || squareMeters <= 0 ||
          (size.productType === 'carpet' && (!Number.isFinite(Number(size.lengthCm)) || Number(size.lengthCm) <= 0)) ||
          (size.productType === 'roll' && (!Number.isFinite(Number(size.rollLengthM)) || Number(size.rollLengthM) <= 0))) {
        throw new Error('STORY_CALCULATION_INCOMPLETE');
      }
      const quantity = Number(story.adjustedCount);
      if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('STORY_QUANTITY_INVALID');
      const [order] = await tx.select().from(orders).where(eq(orders.id, story.orderId));
      if (!order) throw new Error('STORY_ORDER_REQUIRED');
      const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.code, 'WH-CARPET'));
      if (!warehouse || !warehouse.isActive) throw new Error('CARPET_WAREHOUSE_MISSING');
      const linked = story.designId ? await tx.select().from(orderDesigns).where(and(eq(orderDesigns.orderId, story.orderId), eq(orderDesigns.designId, Number(story.designId)))) : [];
      const orderItemId = linked.length === 1 ? linked[0]!.orderItemId : null;
      const lotNumber = 'FG-STORY-' + storyId;
      const [lot] = await tx.insert(finishedGoodsLots).values({
        lotNumber, warehouseId: warehouse.id, orderId: story.orderId, orderItemId,
        designId: story.designId, customerId: order.customerId,
        productType: size.productType, color: story.colorName || story.colorCode || '',
        widthCm: Number(size.widthCm), lengthCm: size.productType === 'carpet' ? Number(size.lengthCm) : null,
        rollLengthM: size.productType === 'roll' ? Number(size.rollLengthM) : null,
        squareMeters, sourceStoryFileName: story.fileName,
        quantity, unit: size.productType === 'roll' ? 'رول' : 'قطعة',
        notes: 'كود التصميم: ' + String(story.designCode || '') + '؛ ترحيل تلقائي من صف القصة ' + story.fileName + ' / ' + story.sourceRow + ' — الوزن غير محسوب',
        createdByUid: req.authContext!.uid,
      }).returning();
      const [movement] = await tx.insert(finishedGoodsTransactions).values({
        txNumber: 'FGTX-STORY-' + storyId, lotId: lot!.id, txType: 'in', quantity,
        reason: 'استلام منتج تام من ملف القصة ' + story.fileName + ' — الصف ' + story.sourceRow,
        txDate: new Date().toISOString().slice(0, 10), performedByUid: req.authContext!.uid, sourceStoryRowId: storyId,
      }).returning();
      return { lot: lot!, movement: movement! };
    });
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'FINISHED_GOODS_FROM_STORY', tableName: 'finished_goods_transactions', recordId: String(result.movement.id), summaryAr: 'ترحيل قصة إلى مخزن السجاد: ' + result.lot.lotNumber, afterData: result });
    res.status(201).json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    const errors: Record<string, [number, string]> = {
      STORY_NOT_FOUND: [404, 'صف القصة غير موجود'], STORY_ORDER_REQUIRED: [400, 'اربط ملف القصة بطلبية قبل الترحيل للمخزن'],
      STORY_ALREADY_RECEIVED: [409, 'تم ترحيل صف القصة للمخزن من قبل'], STORY_INVENTORY_INCONSISTENT: [409, 'توجد دفعة مخزون قديمة لهذا الصف دون حركة استلام متطابقة؛ راجع معاينة المخزون قبل إعادة الترحيل'], STORY_CALCULATION_INCOMPLETE: [409, 'نوع المنتج أو المقاس أو المساحة غير مكتملة؛ لم يتم الترحيل'],
      STORY_QUANTITY_INVALID: [400, 'العدد الفعلي يجب أن يكون عددًا صحيحًا موجبًا'], CARPET_WAREHOUSE_MISSING: [404, 'مخزن السجاد WH-CARPET غير موجود أو غير نشط'],
    };
    if (errors[msg]) return res.status(errors[msg]![0]).json({ error: errors[msg]![1] });
    console.error('Receive story row failed:', error);
    res.status(500).json({ error: 'تعذر ترحيل صف القصة إلى مخزن السجاد' });
  }
});

apiRouter.post('/stories/upload-abort', requireAuth, requirePermission('cutting.create'), async (req: AuthRequest, res: Response) => {
  try {
    const storagePath = String(req.body?.storagePath || '').trim();
    const fileName = String(req.body?.fileName || '').trim();
    if (!isSafeStoryStoragePath(storagePath)) {
      return res.status(400).json({ error: 'مسار ملف القصة غير صالح لتنظيف الرفع' });
    }

    // Serialize abort and import for the same object key. If import wins, its
    // rows are visible before abort checks; if abort wins, its audit marker
    // prevents a later import from claiming an object being removed.
    const decision = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(0, hashtext(${storagePath}))`);
      const [issuedUpload] = await tx.select({ id: auditLogs.id }).from(auditLogs).where(and(
        eq(auditLogs.action, 'ISSUE_STORY_UPLOAD_URL'),
        eq(auditLogs.tableName, 'order_stories'),
        eq(auditLogs.recordId, storagePath),
        eq(auditLogs.actorUid, req.authContext!.uid),
      )).limit(1);
      if (!issuedUpload) return { skipped: true as const, reason: 'not_owned' as const };

      const [referenced] = await tx.select({ id: orderStories.id }).from(orderStories)
        .where(eq(orderStories.storagePath, storagePath)).limit(1);
      if (referenced) return { skipped: true as const, reason: 'referenced' as const };

      const [priorCleanup] = await tx.select({ id: auditLogs.id }).from(auditLogs).where(and(
        eq(auditLogs.action, 'DELETE_STORY_FILE'),
        eq(auditLogs.tableName, 'order_stories'),
        eq(auditLogs.recordId, storagePath),
      )).limit(1);
      if (priorCleanup) return { skipped: true as const, reason: 'already_processed' as const };

      const [cleanupLog] = await tx.insert(auditLogs).values({
        actorUid: req.authContext!.uid,
        actorEmail: req.authContext!.email,
        actorRole: req.authContext!.actualRole,
        action: 'DELETE_STORY_FILE',
        tableName: 'order_stories',
        recordId: storagePath,
        summaryAr: 'تنظيف ملف قصة مرفوع لم يكتمل استيراده' + (fileName ? ': ' + fileName : ''),
        beforeData: JSON.stringify({ fileName, storagePath, uploadAborted: true }),
        afterData: serializeStoryStorageCleanupState({ status: 'pending', storagePath, attempts: 0 }),
      }).returning({ id: auditLogs.id });
      if (!cleanupLog) throw new Error('STORY_UPLOAD_CLEANUP_JOB_NOT_CREATED');
      return { skipped: false as const, cleanupAuditId: cleanupLog.id };
    });
    if (decision.skipped) {
      return res.json({ success: true, deleted: false, skipped: true, reason: decision.reason });
    }

    let deleted = false;
    let lastError = '';
    try {
      await deleteStoryStorageObject(storagePath);
      deleted = true;
    } catch (cleanupError) {
      lastError = cleanupError instanceof Error ? cleanupError.message : 'تعذر حذف الملف من التخزين';
      console.warn('Aborted story upload cleanup remains pending:', cleanupError);
    }

    try {
      await db.update(auditLogs).set({
        afterData: serializeStoryStorageCleanupState({
          status: deleted ? 'deleted' : 'pending',
          storagePath,
          attempts: 1,
          ...(lastError ? { lastError } : {}),
        }),
      }).where(eq(auditLogs.id, decision.cleanupAuditId));
    } catch (auditError) {
      deleted = false;
      console.error('Could not update aborted story upload cleanup status:', auditError);
    }
    return res.json({ success: true, deleted, cleanupPending: !deleted });
  } catch (error) {
    console.error('Abort story upload cleanup failed:', error);
    return res.status(500).json({ error: 'تعذر تنظيف ملف القصة المرفوع بعد فشل الاستيراد' });
  }
});

apiRouter.delete('/stories/file', requireAuth, requirePermission('cutting.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const storagePath = String(req.query.storagePath || '').trim();
    if (!isSafeStoryStoragePath(storagePath)) {
      return res.status(400).json({ error: 'مسار ملف القصة غير صالح' });
    }
    const deleted = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from order_stories where storage_path = ${storagePath} for update`);
      const rows = await tx.select({ id: orderStories.id, fileName: orderStories.fileName, storagePath: orderStories.storagePath }).from(orderStories).where(eq(orderStories.storagePath, storagePath));
      if (!rows.length) throw new Error('STORY_FILE_NOT_FOUND');
      const fileName = String(rows[0]!.fileName || '');
      const rowIds = rows.map((row) => Number(row.id));
      const [received, existingLots] = await Promise.all([
        tx.select({ id: finishedGoodsTransactions.id }).from(finishedGoodsTransactions)
          .where(inArray(finishedGoodsTransactions.sourceStoryRowId, rowIds)),
        tx.select({ id: finishedGoodsLots.id, sourceStoryFileName: finishedGoodsLots.sourceStoryFileName }).from(finishedGoodsLots)
          .where(eq(finishedGoodsLots.sourceStoryFileName, fileName)),
      ]);
      const lotIds = existingLots.map((lot) => Number(lot.id));
      const lotMovements = lotIds.length
        ? await tx.select({ lotId: finishedGoodsTransactions.lotId, sourceStoryRowId: finishedGoodsTransactions.sourceStoryRowId })
            .from(finishedGoodsTransactions).where(inArray(finishedGoodsTransactions.lotId, lotIds))
        : [];
      const hasLegacyLot = hasLegacyFinishedGoodsLotForStoryFile(fileName, existingLots, lotMovements);
      if (received.length || hasLegacyLot) throw new Error('STORY_FILE_ALREADY_RECEIVED');

      // Persist the cleanup job in the same transaction as row deletion. If
      // Storage is temporarily unavailable, the job survives for a later retry.
      const [cleanupLog] = await tx.insert(auditLogs).values({
        actorUid: req.authContext!.uid,
        actorEmail: req.authContext!.email,
        actorRole: req.authContext!.actualRole,
        action: 'DELETE_STORY_FILE',
        tableName: 'order_stories',
        recordId: storagePath,
        summaryAr: 'حذف نسخة ملف قصة ' + fileName + ' — ' + rows.length + ' صف',
        beforeData: JSON.stringify({ fileName, storagePath, deletedRows: rows.length }),
        afterData: serializeStoryStorageCleanupState({ status: 'pending', storagePath, attempts: 0 }),
      }).returning({ id: auditLogs.id });
      if (!cleanupLog) throw new Error('STORY_CLEANUP_JOB_NOT_CREATED');

      await tx.delete(orderStories).where(eq(orderStories.storagePath, storagePath));
      return { fileName, deletedRows: rows.length, cleanupAuditId: cleanupLog.id };
    });

    let storageDeleted = false;
    let lastError = '';
    let attempts = 1;
    try {
      await deleteStoryStorageObject(storagePath);
      storageDeleted = true;
    } catch (storageError) {
      lastError = storageError instanceof Error ? storageError.message : 'تعذر حذف الملف من التخزين';
      console.warn('Story storage cleanup remains pending:', storageError);
    }
    try {
      await db.update(auditLogs).set({
        afterData: serializeStoryStorageCleanupState({
          status: storageDeleted ? 'deleted' : 'pending',
          storagePath,
          attempts,
          ...(lastError ? { lastError } : {}),
        }),
      }).where(eq(auditLogs.id, deleted.cleanupAuditId));
    } catch (auditError) {
      // The initial pending record was committed with the row deletion. If
      // this status update fails, leave it pending so the retry endpoint can
      // safely attempt cleanup again.
      storageDeleted = false;
      console.error('Could not update story storage cleanup status:', auditError);
    }
    res.json({
      success: true,
      deletedRows: deleted.deletedRows,
      storageDeleted,
      cleanupPending: !storageDeleted,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'STORY_FILE_NOT_FOUND') return res.status(404).json({ error: 'نسخة ملف القصة غير موجودة' });
    if (message === 'STORY_FILE_ALREADY_RECEIVED') return res.status(409).json({ error: 'لا يمكن حذف نسخة ملف القصة؛ تم ترحيل صف أو أكثر منها إلى مخزن السجاد. راجع حركات المخزون أولًا.' });
    console.error('Delete story file failed:', error);
    res.status(500).json({ error: 'تعذر حذف ملف القصة' });
  }
});

apiRouter.post('/stories/storage-cleanup/retry', requireAuth, requirePermission('cutting.manage'), async (_req: AuthRequest, res: Response) => {
  try {
    const candidates = await db.select({
      id: auditLogs.id,
      recordId: auditLogs.recordId,
      beforeData: auditLogs.beforeData,
      afterData: auditLogs.afterData,
    }).from(auditLogs)
      .where(and(
        eq(auditLogs.action, 'DELETE_STORY_FILE'),
        eq(auditLogs.tableName, 'order_stories'),
        or(
          sql`${auditLogs.afterData} like ${'%"status":"pending"%'}`,
          sql`${auditLogs.afterData} like ${'%"storageDeleted":false%'}`,
        ),
      ))
      .orderBy(desc(auditLogs.id))
      .limit(50);
    const pending = candidates.flatMap((entry) => {
      const state = parseStoryStorageCleanupState(entry.afterData || '', entry.beforeData || '', entry.recordId);
      return state?.status === 'pending' && state.storagePath === entry.recordId
        ? [{ ...entry, state }]
        : [];
    });

    let deletedCount = 0;
    let skippedCount = 0;
    for (const entry of pending) {
      const [stillReferenced] = await db.select({ id: orderStories.id }).from(orderStories)
        .where(eq(orderStories.storagePath, entry.state.storagePath)).limit(1);
      if (stillReferenced) {
        skippedCount++;
        continue;
      }
      const nextAttempts = entry.state.attempts + 1;
      try {
        await deleteStoryStorageObject(entry.state.storagePath);
        await db.update(auditLogs).set({
          afterData: serializeStoryStorageCleanupState({
            status: 'deleted',
            storagePath: entry.state.storagePath,
            attempts: nextAttempts,
          }),
        }).where(eq(auditLogs.id, entry.id));
        deletedCount++;
      } catch (cleanupError) {
        const lastError = cleanupError instanceof Error ? cleanupError.message : 'تعذر حذف الملف من التخزين';
        try {
          await db.update(auditLogs).set({
            afterData: serializeStoryStorageCleanupState({
              status: 'pending',
              storagePath: entry.state.storagePath,
              attempts: nextAttempts,
              lastError,
            }),
          }).where(eq(auditLogs.id, entry.id));
        } catch (auditError) {
          console.error('Could not update pending story cleanup attempt:', auditError);
        }
        console.warn('Retrying story storage cleanup failed:', cleanupError);
      }
    }
    res.json({
      success: true,
      attempted: pending.length,
      deleted: deletedCount,
      skipped: skippedCount,
      remainingInBatch: pending.length - deletedCount - skippedCount,
    });
  } catch (error) {
    console.error('Retry story storage cleanup failed:', error);
    res.status(500).json({ error: 'تعذر إعادة محاولة تنظيف ملفات القصص' });
  }
});

apiRouter.get('/stories/storage-audit/dry-run', requireAuth, requirePermission('cutting.manage'), async (_req: AuthRequest, res: Response) => {
  try {
    const { supabaseUrl, serviceKey } = getSupabaseStorageConfig();
    const bucket = 'story-files';
    const pageSize = 1000;
    const maxPages = 10;
    const objects: Array<{ storagePath: string; createdAt: string | null; updatedAt: string | null; size: number | null }> = [];
    let pagesRead = 0;
    let hasMore = false;

    for (let page = 0; page < maxPages; page++) {
      const response = await fetch(supabaseUrl + '/storage/v1/object/list/' + bucket, {
        method: 'POST',
        headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: 'stories', limit: pageSize, offset: page * pageSize, sortBy: { column: 'name', order: 'asc' } }),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error('تعذر قراءة قائمة ملفات القصات من التخزين (' + response.status + '): ' + detail.slice(0, 200));
      }
      const entries = await response.json() as Array<{ name?: string; id?: string | null; created_at?: string; updated_at?: string; metadata?: { size?: number } }>;
      pagesRead++;
      const files = entries.filter((entry) => typeof entry.name === 'string' && entry.id !== null);
      for (const entry of files) {
        const storagePath = 'stories/' + entry.name;
        if (!isSafeStoryStoragePath(storagePath)) continue;
        objects.push({
          storagePath,
          createdAt: entry.created_at || null,
          updatedAt: entry.updated_at || null,
          size: Number.isFinite(Number(entry.metadata?.size)) ? Number(entry.metadata?.size) : null,
        });
      }
      if (entries.length < pageSize) {
        hasMore = false;
        break;
      }
      hasMore = page === maxPages - 1;
    }

    const [storedRows, uploadAuditRows, cleanupAuditRows] = await Promise.all([
      db.select({ storagePath: orderStories.storagePath }).from(orderStories),
      db.select({ recordId: auditLogs.recordId, actorUid: auditLogs.actorUid }).from(auditLogs)
        .where(and(eq(auditLogs.action, 'ISSUE_STORY_UPLOAD_URL'), eq(auditLogs.tableName, 'order_stories'))),
      db.select({ recordId: auditLogs.recordId, afterData: auditLogs.afterData, beforeData: auditLogs.beforeData }).from(auditLogs)
        .where(and(eq(auditLogs.action, 'DELETE_STORY_FILE'), eq(auditLogs.tableName, 'order_stories')))
        .orderBy(desc(auditLogs.id)),
    ]);
    const referencedPaths = new Set(storedRows.map((row) => row.storagePath).filter((path): path is string => Boolean(path)));
    const issuedPaths = new Set(uploadAuditRows.map((row) => row.recordId).filter((path): path is string => Boolean(path)));
    const cleanupByPath = new Map<string, string>();
    for (const entry of cleanupAuditRows) {
      const state = parseStoryStorageCleanupState(entry.afterData || '', entry.beforeData || '', entry.recordId || '');
      if (state && !cleanupByPath.has(state.storagePath)) cleanupByPath.set(state.storagePath, state.status);
    }

    const unreferenced = objects.filter((object) => !referencedPaths.has(object.storagePath));
    const candidates = unreferenced.map((object) => ({
      ...object,
      classification: cleanupByPath.get(object.storagePath) === 'pending'
        ? 'cleanup_pending'
        : cleanupByPath.get(object.storagePath) === 'deleted'
          ? 'cleanup_record_but_object_exists'
          : issuedPaths.has(object.storagePath)
            ? 'issued_upload_not_imported'
            : 'no_database_reference_or_upload_audit',
    }));
    const counts = candidates.reduce((acc, item) => {
      acc[item.classification] = (acc[item.classification] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    res.json({
      dryRun: true,
      deletionPerformed: false,
      bucket,
      pagesRead,
      pageSize,
      hasMore,
      objectsScanned: objects.length,
      referencedObjects: objects.length - unreferenced.length,
      unreferencedObjects: unreferenced.length,
      classifications: counts,
      candidates: candidates.slice(0, 500),
      candidatesTruncated: candidates.length > 500,
      note: 'التقرير للمعاينة فقط. الملفات غير المرتبطة قد تكون قديمة أو قيد الرفع؛ لا تُحذف تلقائيًا.',
    });
  } catch (error) {
    console.error('Story storage dry-run audit failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'تعذر تجهيز تقرير مراجعة ملفات القصات' });
  }
});

apiRouter.get('/stories/:id/download', requireAuth, requirePermission('cutting.view'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'رقم صف القصة غير صالح' });
    const [row] = await db.select().from(orderStories).where(eq(orderStories.id, id));
    if (!row) return res.status(404).json({ error: 'ملف القصة غير موجود' });
    const url = await createStorageSignedUrl('story-files', row.storagePath);
    res.json({ url });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'تعذر إنشاء رابط تنزيل ملف القصة' });
  }
});

apiRouter.get('/cutting', requireAuth, requirePermission('cutting.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [entries, allOrders, allItems, allEmps, receivedRows, designLinks, allDesigns] = await Promise.all([
      db.select().from(cuttingEntries).orderBy(desc(cuttingEntries.id)),
      db.select().from(orders),
      db.select().from(orderItems),
      db.select({ id: employees.id, fullName: employees.fullName, roleType: employees.roleType }).from(employees).where(eq(employees.isActive, true)),
      db.select({ sourceCuttingEntryId: finishedGoodsTransactions.sourceCuttingEntryId }).from(finishedGoodsTransactions).where(sql`source_cutting_entry_id is not null`),
      db.select().from(orderDesigns),
      db.select({ id: designs.id, designCode: designs.designCode, nameAr: designs.nameAr, colors: designs.colors, linkedCustomerId: designs.linkedCustomerId, status: designs.status }).from(designs),
    ]);
    const receivedCuttingIds = new Set(receivedRows.map(row => Number(row.sourceCuttingEntryId)));
    const orderMap = new Map(allOrders.map((o) => [o.id, o]));
    const itemMap = new Map(allItems.map((i) => [i.id, i]));
    const empMap = new Map(allEmps.map((e) => [e.id, e]));

    const enriched = entries.map((c) => ({
      ...c,
      orderNumber: orderMap.get(c.orderId)?.orderNumber ?? '',
      productName: itemMap.get(c.orderItemId)?.productName ?? '',
      operatorName: c.operatorEmployeeId ? empMap.get(c.operatorEmployeeId)?.fullName ?? '' : '',
      receivedInFinishedGoods: receivedCuttingIds.has(c.id),
    }));

    res.json({
      entries: enriched,
      orders: allOrders.map((o) => ({ ...o, items: allItems.filter((i) => i.orderId === o.id).map((item) => ({
        ...item,
        designs: designLinks.filter((link) => link.orderId === o.id && link.orderItemId === item.id)
          .map((link) => allDesigns.find((design) => design.id === link.designId))
          .filter((design) => design && design.status === 'active'),
      })) })),
      operators: allEmps,
    });
  } catch (error) {
    console.error('Fetch cutting failed:', error);
    res.status(500).json({ error: 'تعذر جلب سجلات القص' });
  }
});

apiRouter.post('/cutting', requireAuth, requirePermission('cutting.create'), async (req: AuthRequest, res: Response) => {
  try {
    const { cuttingDate, orderId, orderItemId, operatorEmployeeId, cutQuantity, wasteQuantity, unit, notes } = req.body || {};
    const dateValue = String(cuttingDate || '');
    const order = Number(orderId);
    const itemId = Number(orderItemId);
    const operatorId = Number(operatorEmployeeId);
    const quantity = Number(cutQuantity);
    const waste = Number(wasteQuantity ?? 0);
    const dateParts = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const validDate = Boolean(dateParts && (() => {
      const parsed = new Date(Date.UTC(Number(dateParts![1]), Number(dateParts![2]) - 1, Number(dateParts![3])));
      return parsed.getUTCFullYear() === Number(dateParts![1]) && parsed.getUTCMonth() === Number(dateParts![2]) - 1 && parsed.getUTCDate() === Number(dateParts![3]);
    })());
    if (!validDate || !Number.isInteger(order) || order <= 0 || !Number.isInteger(itemId) || itemId <= 0 ||
      !Number.isInteger(operatorId) || operatorId <= 0 || !Number.isInteger(quantity) || quantity <= 0 ||
      !Number.isFinite(waste) || waste < 0) {
      return res.status(400).json({ error: 'تاريخ القص والطلبية والبند ومسؤول القص والكمية والهالك بيانات مطلوبة وصحيحة' });
    }

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from order_items where id = ${itemId} for update`);
      const [itemRow] = await tx.select().from(orderItems).where(eq(orderItems.id, itemId));
      if (!itemRow || Number(itemRow.orderId) !== order) throw new Error('CUTTING_ORDER_ITEM_MISMATCH');

      await tx.execute(sql`select id from orders where id = ${order} for update`);
      const [orderRow] = await tx.select().from(orders).where(eq(orders.id, order));
      if (!orderRow) throw new Error('CUTTING_ORDER_NOT_FOUND');
      if (['delivered', 'cancelled'].includes(orderRow.status)) throw new Error('CUTTING_ORDER_CLOSED');

      const [operator] = await tx.select().from(employees).where(eq(employees.id, operatorId));
      if (!operator || !operator.isActive) throw new Error('CUTTING_OPERATOR_UNAVAILABLE');

      const expectedUnit = /رول|roll/i.test(String(itemRow.carpetType || '') + ' ' + String(itemRow.unit || '')) ? 'رول' : 'قطعة';
      const finalUnit = String(unit || expectedUnit).trim();
      if ((expectedUnit === 'رول' && !/رول|roll/i.test(finalUnit)) || (expectedUnit === 'قطعة' && !/قطعة|سجادة|carpet/i.test(finalUnit))) {
        throw new Error('CUTTING_UNIT_MISMATCH');
      }

      const previousCuts = await tx.select().from(cuttingEntries).where(eq(cuttingEntries.orderItemId, itemId));
      const alreadyCut = previousCuts.reduce((sum, entry) => sum + Number(entry.cutQuantity), 0);
      const orderedQuantity = Number(itemRow.orderedQty);
      if (!Number.isInteger(orderedQuantity) || orderedQuantity <= 0) throw new Error('CUTTING_INVALID_ORDER_QUANTITY');
      if (alreadyCut + quantity > orderedQuantity) throw new Error('CUTTING_EXCEEDS_ORDER_QUANTITY');

      const cuttingNumber = `CUT-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
      const [created] = await tx.insert(cuttingEntries).values({
        cuttingNumber,
        cuttingDate: dateValue,
        orderId: order,
        orderItemId: itemId,
        operatorEmployeeId: operatorId,
        cutQuantity: quantity,
        wasteQuantity: waste,
        unit: finalUnit,
        status: 'completed',
        notes: String(notes || ''),
        createdByUid: req.authContext!.uid,
      }).returning();
      return { cutting: created!, operatorName: operator.fullName, orderNumber: orderRow.orderNumber, orderedQuantity, alreadyCut };
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'cutting_entries',
      recordId: result.cutting.id,
      summaryAr: `تسجيل عملية قص ${result.cutting.cuttingNumber} بكمية ${quantity} بواسطة ${result.operatorName}`,
      afterData: result,
    });

    res.status(201).json(result.cutting);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'CUTTING_ORDER_ITEM_MISMATCH') return res.status(400).json({ error: 'بند القص لا يتبع الطلبية المحددة' });
    if (message === 'CUTTING_ORDER_NOT_FOUND') return res.status(404).json({ error: 'الطلبية غير موجودة' });
    if (message === 'CUTTING_ORDER_CLOSED') return res.status(409).json({ error: 'لا يمكن تسجيل قص لطلبية تم تسليمها أو إلغاؤها' });
    if (message === 'CUTTING_OPERATOR_UNAVAILABLE') return res.status(400).json({ error: 'مسؤول القص غير موجود أو غير نشط' });
    if (message === 'CUTTING_UNIT_MISMATCH') return res.status(400).json({ error: 'وحدة القص لا تطابق نوع بند الطلبية' });
    if (message === 'CUTTING_INVALID_ORDER_QUANTITY') return res.status(409).json({ error: 'كمية بند الطلبية غير صالحة؛ راجع بيانات الطلبية قبل القص' });
    if (message === 'CUTTING_EXCEEDS_ORDER_QUANTITY') return res.status(409).json({ error: 'إجمالي الكمية المقصوصة يتجاوز كمية بند الطلبية؛ راجع القص السابق والكمية المطلوبة' });
    if (message.includes('duplicate') || message.includes('unique')) return res.status(409).json({ error: 'رقم عملية القص مسجل بالفعل؛ حاول مرة أخرى' });
    console.error('Create cutting failed:', error);
    res.status(500).json({ error: 'تعذر تسجيل عملية القص' });
  }
});

// 9. Inventory & Raw Materials
apiRouter.get('/inventory', requireAuth, requirePermission('inventory.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [allWarehouses, allMaterials, allTxs] = await Promise.all([
      db.select().from(warehouses).orderBy(warehouses.id),
      db.select().from(rawMaterials).orderBy(rawMaterials.id),
      db.select().from(inventoryTransactions).orderBy(desc(inventoryTransactions.id)).limit(100),
    ]);
    const whMap = new Map(allWarehouses.map((w) => [w.id, w.nameAr]));
    const matMap = new Map(allMaterials.map((m) => [m.id, m]));

    res.json({
      warehouses: allWarehouses,
      materials: allMaterials.map((m) => ({ ...m, warehouseName: whMap.get(m.warehouseId) ?? '' })),
      transactions: allTxs.map((t) => ({
        ...t,
        warehouseName: whMap.get(t.warehouseId) ?? '',
        materialName: matMap.get(t.materialId)?.nameAr ?? '',
        materialUnit: matMap.get(t.materialId)?.unit ?? '',
      })),
    });
  } catch (error) {
    console.error('Fetch inventory failed:', error);
    res.status(500).json({ error: 'تعذر جلب بيانات المخزون' });
  }
});

apiRouter.post('/inventory/materials', requireAuth, requirePermission('inventory.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { sku, nameAr, category, unit, minStockLevel, currentStock, warehouseId, unitCost } = req.body || {};
    const openingStock = Number(currentStock ?? 0);
    const min = Number(minStockLevel ?? 50);
    const cost = Number(unitCost ?? 0);
    const whId = Number(warehouseId);
    if (!String(nameAr || '').trim() || !Number.isInteger(whId) || whId <= 0) {
      return res.status(400).json({ error: 'اسم الخامة والمخزن مطلوبان' });
    }
    if (![openingStock, min, cost].every(Number.isFinite) || openingStock < 0 || min < 0 || cost < 0) {
      return res.status(400).json({ error: 'الرصيد والحد الأدنى والتكلفة يجب أن تكون أرقامًا صحيحة غير سالبة' });
    }
    const [warehouse] = await db.select().from(warehouses).where(eq(warehouses.id, whId));
    if (!warehouse || !warehouse.isActive) return res.status(400).json({ error: 'المخزن المحدد غير موجود أو غير نشط' });
    const finalSku = String(sku || `RM-${Date.now().toString().slice(-5)}`).trim();
    const created = await db.transaction(async (tx) => {
      const [material] = await tx.insert(rawMaterials).values({
        sku: finalSku,
        nameAr: String(nameAr).trim(),
        category: String(category || 'خيوط'),
        unit: String(unit || 'كجم'),
        minStockLevel: min,
        currentStock: openingStock,
        warehouseId: whId,
        unitCost: cost,
      }).returning();
      if (openingStock > 0) {
        await tx.insert(inventoryTransactions).values({
          txNumber: `TX-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          warehouseId: whId,
          materialId: material!.id,
          txType: 'in',
          quantity: openingStock,
          referenceType: 'opening_balance',
          referenceId: String(material!.id),
          reason: 'رصيد افتتاحي عند إنشاء الخامة',
          performedByUid: req.authContext!.uid,
          txDate: new Date().toISOString().slice(0, 10),
        });
      }
      return material!;
    });
    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'raw_materials',
      recordId: created.id,
      summaryAr: `إضافة خامة جديدة: ${created.nameAr}`,
      afterData: created,
    });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create raw material failed:', error);
    res.status(500).json({ error: 'تعذر إضافة الخامة' });
  }
});


apiRouter.post('/inventory/warehouses', requireAuth, requirePermission('inventory.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { code, nameAr, location } = req.body || {};
    if (!String(code || '').trim() || !String(nameAr || '').trim()) return res.status(400).json({ error: 'كود المخزن واسمه مطلوبان' });
    const [created] = await db.insert(warehouses).values({ code: String(code).trim(), nameAr: String(nameAr).trim(), location: String(location || ''), isActive: true }).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'CREATE', tableName: 'warehouses', recordId: created.id, summaryAr: 'إضافة مخزن ' + created.nameAr, afterData: created });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create warehouse failed:', error);
    res.status(500).json({ error: 'تعذر إضافة المخزن؛ تأكد من عدم تكرار الكود' });
  }
});

apiRouter.patch('/inventory/warehouses/:id', requireAuth, requirePermission('inventory.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(warehouses).where(eq(warehouses.id, id));
    if (!existing) return res.status(404).json({ error: 'المخزن غير موجود' });
    const { code, nameAr, location, isActive } = req.body || {};
    const [updated] = await db.update(warehouses).set({
      code: code !== undefined ? String(code).trim() : existing.code,
      nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
      location: location !== undefined ? String(location) : existing.location,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
    }).where(eq(warehouses.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'warehouses', recordId: id, summaryAr: 'تعديل المخزن ' + updated.nameAr, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update warehouse failed:', error);
    res.status(500).json({ error: 'تعذر تعديل المخزن' });
  }
});

apiRouter.patch('/inventory/materials/:id', requireAuth, requirePermission('inventory.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'رقم الخامة غير صالح' });
    const { sku, nameAr, category, unit, minStockLevel, warehouseId, unitCost, isActive } = req.body || {};
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from raw_materials where id = ${id} for update`);
      const [existing] = await tx.select().from(rawMaterials).where(eq(rawMaterials.id, id));
      if (!existing) throw new Error('MATERIAL_NOT_FOUND');
      const min = minStockLevel !== undefined ? Number(minStockLevel) : Number(existing.minStockLevel);
      const cost = unitCost !== undefined ? Number(unitCost) : Number(existing.unitCost);
      const nextWarehouseId = warehouseId !== undefined ? Number(warehouseId) : Number(existing.warehouseId);
      if (!Number.isFinite(min) || min < 0 || !Number.isFinite(cost) || cost < 0 ||
        !Number.isInteger(nextWarehouseId) || nextWarehouseId <= 0) throw new Error('INVALID_MATERIAL_FIELDS');

      let transferReference = '';
      if (nextWarehouseId !== Number(existing.warehouseId)) {
        const [targetWarehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, nextWarehouseId));
        if (!targetWarehouse || !targetWarehouse.isActive) throw new Error('TARGET_WAREHOUSE_UNAVAILABLE');
        const stock = Number(existing.currentStock);
        if (stock > 0) {
          transferReference = `RM-XFER-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
          const txDate = new Date().toISOString().slice(0, 10);
          const txSuffix = Math.random().toString(36).slice(2, 5).toUpperCase();
          await tx.insert(inventoryTransactions).values([
            {
              txNumber: `TX-${transferReference}-O-${txSuffix}`,
              warehouseId: Number(existing.warehouseId),
              materialId: id,
              txType: 'out',
              quantity: stock,
              referenceType: 'warehouse_transfer',
              referenceId: transferReference,
              reason: `تحويل رصيد ${existing.nameAr} إلى مخزن ${targetWarehouse.nameAr}`,
              performedByUid: req.authContext!.uid,
              txDate,
            },
            {
              txNumber: `TX-${transferReference}-I-${txSuffix}`,
              warehouseId: nextWarehouseId,
              materialId: id,
              txType: 'in',
              quantity: stock,
              referenceType: 'warehouse_transfer',
              referenceId: transferReference,
              reason: `استلام رصيد ${existing.nameAr} من المخزن السابق`,
              performedByUid: req.authContext!.uid,
              txDate,
            },
          ]);
        }
      }

      const [updated] = await tx.update(rawMaterials).set({
        sku: sku !== undefined ? String(sku).trim() : existing.sku,
        nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
        category: category !== undefined ? String(category) : existing.category,
        unit: unit !== undefined ? String(unit) : existing.unit,
        minStockLevel: min,
        warehouseId: nextWarehouseId,
        unitCost: cost,
        isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
        updatedAt: new Date(),
      }).where(eq(rawMaterials.id, id)).returning();
      return { existing, updated: updated!, transferReference };
    });
    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'UPDATE',
      tableName: 'raw_materials',
      recordId: id,
      summaryAr: 'تعديل بيانات الخامة ' + result.updated.nameAr + (result.transferReference ? ' — تحويل رصيد بين المخازن ' + result.transferReference : ''),
      beforeData: result.existing,
      afterData: result.updated,
    });
    res.json(result.updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'MATERIAL_NOT_FOUND') return res.status(404).json({ error: 'الخامة غير موجودة' });
    if (message === 'INVALID_MATERIAL_FIELDS') return res.status(400).json({ error: 'راجع الحد الأدنى والتكلفة والمخزن المحدد' });
    if (message === 'TARGET_WAREHOUSE_UNAVAILABLE') return res.status(400).json({ error: 'المخزن الجديد غير موجود أو غير نشط' });
    console.error('Update raw material failed:', error);
    res.status(500).json({ error: 'تعذر تعديل بيانات الخامة' });
  }
});

apiRouter.post('/inventory/transactions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { warehouseId, materialId, txType, quantity, reason, txDate, reversalOfId } = req.body || {};
    const type = String(txType || '');
    const requestedQty = Number(quantity);
    const whId = Number(warehouseId);
    const matId = Number(materialId);
    const dateValue = String(txDate || new Date().toISOString().slice(0, 10));
    const dateParts = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const validTxDate = Boolean(dateParts && (() => {
      const parsed = new Date(Date.UTC(Number(dateParts![1]), Number(dateParts![2]) - 1, Number(dateParts![3])));
      return parsed.getUTCFullYear() === Number(dateParts![1]) && parsed.getUTCMonth() === Number(dateParts![2]) - 1 && parsed.getUTCDate() === Number(dateParts![3]);
    })());
    if (!['in', 'out', 'return', 'reversal'].includes(type) || !Number.isFinite(requestedQty) || requestedQty <= 0 ||
      !Number.isInteger(whId) || whId <= 0 || !Number.isInteger(matId) || matId <= 0 || !validTxDate) {
      return res.status(400).json({ error: 'نوع الحركة والكمية والمخزن والخامة وتاريخ الحركة بيانات مطلوبة وصحيحة' });
    }
    const requiredPermission = type === 'reversal' ? 'inventory.manage' : 'inventory.create';
    if (!req.authContext!.permissions.includes(requiredPermission)) {
      return res.status(403).json({ error: type === 'reversal' ? 'عكس حركات المخزون متاح لمن لديه صلاحية إدارة المخزون فقط' : 'ليس لديك صلاحية تسجيل حركات المخزون' });
    }

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from raw_materials where id = ${matId} for update`);
      const [mat] = await tx.select().from(rawMaterials).where(eq(rawMaterials.id, matId));
      if (!mat || !mat.isActive) throw new Error('MATERIAL_NOT_FOUND');
      if (Number(mat.warehouseId) !== whId) throw new Error('WAREHOUSE_MISMATCH');

      let qty = requestedQty;
      let delta = type === 'out' ? -qty : qty;
      let originalId: number | null = null;
      if (type === 'reversal') {
        const originalTxId = Number(reversalOfId);
        if (!Number.isInteger(originalTxId) || originalTxId <= 0) throw new Error('REVERSAL_REFERENCE_REQUIRED');
        await tx.execute(sql`select id from inventory_transactions where id = ${originalTxId} for update`);
        const [original] = await tx.select().from(inventoryTransactions).where(eq(inventoryTransactions.id, originalTxId));
        if (!original || original.materialId !== matId || original.warehouseId !== whId ||
          !['in', 'out', 'return'].includes(original.txType)) throw new Error('INVALID_REVERSAL_REFERENCE');
        const [existingReversal] = await tx.select().from(inventoryTransactions).where(eq(inventoryTransactions.reversalOfId, originalTxId)).limit(1);
        if (existingReversal) throw new Error('TRANSACTION_ALREADY_REVERSED');
        qty = Number(original.quantity);
        delta = original.txType === 'out' ? qty : -qty;
        originalId = original.id;
      }
      if (Number(mat.currentStock) + delta < 0) throw new Error('INSUFFICIENT_STOCK');

      const txNumber = `TX-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const [movement] = await tx.insert(inventoryTransactions).values({
        txNumber,
        warehouseId: whId,
        materialId: matId,
        txType: type,
        quantity: qty,
        referenceType: originalId ? 'reversal' : 'manual',
        referenceId: originalId ? String(originalId) : '',
        reversalOfId: originalId,
        reason: String(reason || (originalId ? 'عكس حركة ' + originalId : '')),
        performedByUid: req.authContext!.uid,
        txDate: dateValue,
      }).returning();
      await tx.update(rawMaterials).set({
        currentStock: sql`${rawMaterials.currentStock} + ${delta}`,
        updatedAt: new Date(),
      }).where(eq(rawMaterials.id, matId));
      return { movement: movement!, materialName: mat.nameAr, delta };
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: type === 'reversal' ? 'INVENTORY_TX_REVERSAL' : 'INVENTORY_TX',
      tableName: 'inventory_transactions',
      recordId: result.movement.id,
      summaryAr: `${type === 'reversal' ? 'عكس حركة' : 'حركة مخزون'} (${type}) للخامة ${result.materialName} بكمية ${result.movement.quantity}`,
      afterData: result,
    });
    res.status(201).json(result.movement);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'MATERIAL_NOT_FOUND') return res.status(404).json({ error: 'الخامة غير موجودة أو غير نشطة' });
    if (message === 'WAREHOUSE_MISMATCH') return res.status(400).json({ error: 'المخزن المحدد لا يطابق المخزن المسجل للخامة' });
    if (message === 'INSUFFICIENT_STOCK') return res.status(400).json({ error: 'الرصيد الحالي لا يكفي لإتمام الحركة' });
    if (message === 'REVERSAL_REFERENCE_REQUIRED') return res.status(400).json({ error: 'اختر حركة أصلية لعكسها' });
    if (message === 'INVALID_REVERSAL_REFERENCE') return res.status(400).json({ error: 'الحركة الأصلية غير صالحة للعكس أو لا تخص هذه الخامة والمخزن' });
    if (message === 'TRANSACTION_ALREADY_REVERSED') return res.status(409).json({ error: 'تم عكس هذه الحركة من قبل' });
    console.error('Inventory tx failed:', error);
    res.status(500).json({ error: 'تعذر تسجيل حركة المخزون' });
  }
});


apiRouter.post('/inventory/finished-goods/from-cutting/:id', requireAuth, requirePermission('inventory.create'), async (req: AuthRequest, res: Response) => {
  try {
    const cuttingId = Number(req.params.id);
    const body = req.body || {};
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from cutting_entries where id = ${cuttingId} for update`);
      const [cut] = await tx.select().from(cuttingEntries).where(eq(cuttingEntries.id, cuttingId));
      if (!cut) throw new Error('CUTTING_NOT_FOUND');
      if (cut.status !== 'completed') throw new Error('CUTTING_NOT_COMPLETED');
      const [existing] = await tx.select().from(finishedGoodsTransactions).where(eq(finishedGoodsTransactions.sourceCuttingEntryId, cuttingId)).limit(1);
      if (existing) throw new Error('CUTTING_ALREADY_RECEIVED');

      const quantity = Number(cut.cutQuantity);
      if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('INVALID_CUT_QUANTITY');
      const [order] = await tx.select().from(orders).where(eq(orders.id, cut.orderId));
      const [item] = await tx.select().from(orderItems).where(eq(orderItems.id, cut.orderItemId));
      if (!order || !item || item.orderId !== order.id) throw new Error('ORDER_ITEM_MISMATCH');

      const productType = /رول|roll/i.test(String(item.carpetType || '') + ' ' + String(item.unit || '')) ? 'roll' : 'carpet';
      const unit = String(cut.unit || (productType === 'roll' ? 'رول' : 'قطعة')).trim();
      if ((productType === 'roll' && !/رول|roll/i.test(unit)) || (productType === 'carpet' && !/قطعة|سجادة|carpet/i.test(unit))) {
        throw new Error('CUTTING_UNIT_MISMATCH');
      }
      const rollLengthM = productType === 'roll' ? Number(body.rollLengthM) : null;
      if (productType === 'roll' && (!Number.isFinite(rollLengthM) || Number(rollLengthM) <= 0)) throw new Error('ROLL_LENGTH_REQUIRED');

      const linkedDesigns = await tx.select().from(orderDesigns).where(and(
        eq(orderDesigns.orderId, cut.orderId),
        eq(orderDesigns.orderItemId, cut.orderItemId),
      ));
      let designId = body.designId ? Number(body.designId) : null;
      if (!designId && linkedDesigns.length === 1) designId = Number(linkedDesigns[0]!.designId);
      if (!designId && linkedDesigns.length > 1) throw new Error('DESIGN_SELECTION_REQUIRED');
      if (designId && !linkedDesigns.some((link) => Number(link.designId) === designId)) throw new Error('DESIGN_NOT_LINKED');
      const [design] = designId ? await tx.select().from(designs).where(eq(designs.id, designId)) : [null];
      if (designId && (!design || design.status !== 'active')) throw new Error('DESIGN_NOT_ACTIVE');
      if (design?.linkedCustomerId && design.linkedCustomerId !== order.customerId) throw new Error('DESIGN_CUSTOMER_MISMATCH');

      const warehouseId = body.warehouseId ? Number(body.warehouseId) : null;
      const [warehouse] = warehouseId
        ? await tx.select().from(warehouses).where(eq(warehouses.id, warehouseId))
        : await tx.select().from(warehouses).where(eq(warehouses.code, 'WH-CARPET'));
      if (!warehouse || !warehouse.isActive) throw new Error('WAREHOUSE_NOT_FOUND');

      const color = String(body.color || item.colors || design?.colors || '').trim();
      const [lot] = await tx.insert(finishedGoodsLots).values({
        lotNumber: 'FG-' + new Date().getFullYear() + '-' + Date.now().toString().slice(-7),
        warehouseId: warehouse.id,
        designId: designId,
        customerId: order.customerId,
        productType,
        color,
        widthCm: item.widthCm,
        lengthCm: productType === 'carpet' ? item.lengthCm : null,
        rollLengthM,
        quantity,
        unit,
        notes: 'استلام ناتج القص ' + cut.cuttingNumber + ' للطلبية ' + order.orderNumber,
        createdByUid: req.authContext!.uid,
      }).returning();
      const [movement] = await tx.insert(finishedGoodsTransactions).values({
        txNumber: 'FGTX-' + Date.now() + '-CUT-' + cuttingId,
        lotId: lot!.id,
        txType: 'in',
        quantity,
        reason: 'استلام منتج تام من عملية القص ' + cut.cuttingNumber,
        txDate: String(cut.cuttingDate),
        performedByUid: req.authContext!.uid,
        sourceCuttingEntryId: cuttingId,
      }).returning();
      return { lot: lot!, movement: movement!, cutting: cut.cuttingNumber };
    });
    await writeAuditLog({
      actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole,
      action: 'FINISHED_GOODS_FROM_CUTTING', tableName: 'finished_goods_transactions',
      recordId: String(result.movement.id),
      summaryAr: 'استلام ' + result.lot.quantity + ' ' + result.lot.unit + ' من القص ' + result.cutting,
      afterData: result,
    });
    res.status(201).json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    const errors: Record<string, [number, string]> = {
      CUTTING_NOT_FOUND: [404, 'عملية القص غير موجودة'],
      CUTTING_NOT_COMPLETED: [400, 'لا يمكن الاستلام إلا بعد اكتمال عملية القص'],
      CUTTING_ALREADY_RECEIVED: [409, 'تم استلام ناتج عملية القص إلى المخزن من قبل'],
      INVALID_CUT_QUANTITY: [400, 'كمية القص يجب أن تكون عددًا صحيحًا أكبر من صفر'],
      ORDER_ITEM_MISMATCH: [400, 'بند القص لا يتبع الطلبية المحددة'],
      CUTTING_UNIT_MISMATCH: [400, 'وحدة القص لا تتوافق مع نوع المنتج في بند الطلبية'],
      ROLL_LENGTH_REQUIRED: [400, 'حدد طول الرول بالمتر قبل الاستلام'],
      DESIGN_SELECTION_REQUIRED: [400, 'البند مرتبط بأكثر من تصميم؛ حدد التصميم المطلوب'],
      DESIGN_NOT_LINKED: [400, 'التصميم المحدد غير مرتبط ببند الطلبية'],
      DESIGN_NOT_ACTIVE: [400, 'التصميم المحدد غير نشط'],
      DESIGN_CUSTOMER_MISMATCH: [400, 'العميل المرتبط بالتصميم لا يطابق عميل الطلبية'],
      WAREHOUSE_NOT_FOUND: [404, 'مخزن السجاد غير موجود أو غير نشط'],
    };
    if (errors[msg]) return res.status(errors[msg]![0]).json({ error: errors[msg]![1] });
    console.error('Receive finished goods from cutting failed:', error);
    res.status(500).json({ error: 'تعذر استلام ناتج القص إلى مخزن المنتج التام' });
  }
});

apiRouter.get('/inventory/finished-goods', requireAuth, requirePermission('inventory.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [lots, whs, ds, cs, allOrders, txs] = await Promise.all([
      db.select().from(finishedGoodsLots).orderBy(desc(finishedGoodsLots.id)),
      db.select().from(warehouses).orderBy(warehouses.id),
      db.select().from(designs).orderBy(designs.designCode),
      db.select().from(customers).orderBy(customers.nameAr),
      db.select().from(orders),
      db.select().from(finishedGoodsTransactions).orderBy(desc(finishedGoodsTransactions.id)).limit(100),
    ]);
    const wh = new Map(whs.map(x => [x.id, x.nameAr]));
    const dm = new Map(ds.map(x => [Number(x.id), x]));
    const cm = new Map(cs.map(x => [x.id, x.nameAr]));
    const om = new Map(allOrders.map(x => [x.id, x.orderNumber]));
    const lotNumbers = new Map(lots.map(x => [Number(x.id), x.lotNumber]));
    res.json({
      warehouses: whs.filter(x => x.isActive),
      designs: ds.map(x => ({ id: Number(x.id), designCode: x.designCode, nameAr: x.nameAr, linkedCustomerId: x.linkedCustomerId, colors: x.colors, sizeOptions: x.sizeOptions })),
      customers: cs.filter(x => x.isActive),
      lots: lots.map(x => ({ ...x, orderNumber: x.orderId ? om.get(x.orderId) || '' : '', designCode: x.designId ? dm.get(Number(x.designId))?.designCode || '' : (String(x.notes || '').match(/كود التصميم:\s*([^؛\s]+)/)?.[1] || ''), designName: x.designId ? dm.get(Number(x.designId))?.nameAr || '' : '', customerName: x.customerId ? cm.get(x.customerId) || '' : 'غير مخصص', warehouseName: wh.get(x.warehouseId) || '' })),
      transactions: txs.map(x => ({ ...x, lotNumber: lotNumbers.get(Number(x.lotId)) || '' })),
    });
  } catch (error) { console.error(error); res.status(500).json({ error: 'تعذر جلب مخزون السجاد والرول' }); }
});
apiRouter.post('/inventory/finished-goods', requireAuth, requirePermission('inventory.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const b = req.body || {}, type = String(b.productType || ''), wh = Number(b.warehouseId);
    const designId = b.designId ? Number(b.designId) : null, customerId = b.customerId ? Number(b.customerId) : null;
    const width = Number(b.widthCm), qty = Number(b.quantity);
    const length = type === 'carpet' ? Number(b.lengthCm) : null, rollLength = type === 'roll' ? Number(b.rollLengthM) : null;
    if (!['carpet','roll'].includes(type) || !wh || !(width > 0) || !Number.isInteger(qty) || qty < 0 ||
      (type === 'carpet' && !(Number(length) > 0)) || (type === 'roll' && !(Number(rollLength) > 0))) return res.status(400).json({ error: 'راجع نوع المنتج والمقاسات والكمية' });
    if (designId) {
      const [d] = await db.select().from(designs).where(eq(designs.id, designId));
      if (!d) return res.status(404).json({ error: 'التصميم غير موجود' });
      if (d.linkedCustomerId && d.linkedCustomerId !== customerId) return res.status(400).json({ error: 'العميل لا يطابق العميل المرتبط بالتصميم' });
    }
    const lotNumber = 'FG-' + new Date().getFullYear() + '-' + Date.now().toString().slice(-7);
    const created = await db.transaction(async tx => {
      const [lot] = await tx.insert(finishedGoodsLots).values({
        lotNumber, warehouseId: wh, designId, customerId, productType: type, color: String(b.color || ''),
        widthCm: width, lengthCm: length, rollLengthM: rollLength, quantity: qty,
        unit: type === 'carpet' ? 'قطعة' : 'رول', notes: String(b.notes || ''), createdByUid: req.authContext!.uid,
      }).returning();
      if (qty > 0) await tx.insert(finishedGoodsTransactions).values({
        txNumber: 'FGTX-' + Date.now(), lotId: lot!.id, txType: 'in', quantity: qty,
        reason: 'رصيد افتتاحي / إضافة مخزون', txDate: String(b.txDate || new Date().toISOString().slice(0,10)), performedByUid: req.authContext!.uid,
      });
      return lot!;
    });
    await writeAuditLog({ actorUid:req.authContext!.uid, actorEmail:req.authContext!.email, actorRole:req.authContext!.actualRole, action:'CREATE', tableName:'finished_goods_lots', recordId:created.id, summaryAr:'إضافة دفعة مخزون منتج تام '+created.lotNumber, afterData:created });
    res.status(201).json(created);
  } catch (error) { console.error(error); res.status(500).json({ error: 'تعذر إضافة دفعة المخزون' }); }
});
apiRouter.post('/inventory/finished-goods/:id/transactions', requireAuth, requirePermission('inventory.create'), async (req: AuthRequest, res: Response) => {
  try {
    const lotId = Number(req.params.id), b = req.body || {}, type = String(b.txType || ''), qty = Number(b.quantity);
    if (!['in','out','adjustment'].includes(type) || !Number.isInteger(qty) || qty <= 0) return res.status(400).json({ error: 'نوع الحركة والكمية الصحيحة مطلوبان' });
    const result = await db.transaction(async tx => {
      await tx.execute(sql`select id from finished_goods_lots where id = ${lotId} for update`);
      const [lot] = await tx.select().from(finishedGoodsLots).where(eq(finishedGoodsLots.id, lotId));
      if (!lot || !lot.isActive) throw new Error('LOT_NOT_FOUND');
      const next = type === 'in' ? lot.quantity + qty : type === 'out' ? lot.quantity - qty : qty;
      if (next < 0) throw new Error('INSUFFICIENT_STOCK');
      const currentQty = Number(lot.quantity);
      const areaPerUnit = currentQty > 0 ? Number(lot.squareMeters || 0) / currentQty : 0;
      const weightPerUnit = currentQty > 0 ? Number(lot.weightKg || 0) / currentQty : 0;
      const nextArea = type === 'in' ? Number(lot.squareMeters || 0) + areaPerUnit * qty : type === 'out' ? Math.max(0, Number(lot.squareMeters || 0) - areaPerUnit * qty) : areaPerUnit * next;
      const nextWeight = type === 'in' ? Number(lot.weightKg || 0) + weightPerUnit * qty : type === 'out' ? Math.max(0, Number(lot.weightKg || 0) - weightPerUnit * qty) : weightPerUnit * next;
      const [updated] = await tx.update(finishedGoodsLots).set({ quantity:next, squareMeters:Number(nextArea.toFixed(4)), weightKg:Number(nextWeight.toFixed(4)), updatedAt:new Date() }).where(eq(finishedGoodsLots.id,lotId)).returning();
      const [movement] = await tx.insert(finishedGoodsTransactions).values({
        txNumber:'FGTX-'+Date.now(), lotId, txType:type, quantity:qty, reason:String(b.reason||''),
        txDate:String(b.txDate||new Date().toISOString().slice(0,10)), performedByUid:req.authContext!.uid,
      }).returning();
      return { lot:updated!, movement:movement! };
    });
    await writeAuditLog({ actorUid:req.authContext!.uid, actorEmail:req.authContext!.email, actorRole:req.authContext!.actualRole, action:'FINISHED_GOODS_TX', tableName:'finished_goods_transactions', recordId:result.movement.id, summaryAr:'حركة مخزون '+result.lot.lotNumber, afterData:result });
    res.status(201).json(result);
  } catch(error) {
    const msg=error instanceof Error?error.message:'';
    if(msg==='LOT_NOT_FOUND') return res.status(404).json({error:'دفعة المخزون غير موجودة'});
    if(msg==='INSUFFICIENT_STOCK') return res.status(400).json({error:'الرصيد الحالي لا يكفي للصرف'});
    console.error(error); res.status(500).json({error:'تعذر تسجيل الحركة'});
  }
});
apiRouter.post('/inventory/finished-goods/:id/transfer', requireAuth, requirePermission('inventory.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const sourceId=Number(req.params.id), targetId=Number(req.body?.targetWarehouseId), qty=Number(req.body?.quantity);
    if(!targetId || !Number.isInteger(qty) || qty<=0) return res.status(400).json({error:'المخزن المستلم والكمية مطلوبان'});
    const result=await db.transaction(async tx=>{
      await tx.execute(sql`select id from finished_goods_lots where id = ${sourceId} for update`);
      const [source]=await tx.select().from(finishedGoodsLots).where(eq(finishedGoodsLots.id,sourceId));
      if(!source || !source.isActive) throw new Error('LOT_NOT_FOUND');
      if(source.quantity<qty) throw new Error('INSUFFICIENT_STOCK');
      if(source.warehouseId===targetId) throw new Error('SAME_WAREHOUSE');
      const [warehouse]=await tx.select().from(warehouses).where(eq(warehouses.id,targetId));
      if(!warehouse || !warehouse.isActive) throw new Error('WAREHOUSE_NOT_FOUND');
      const areaMoved = Number((Number(source.squareMeters || 0) * qty / source.quantity).toFixed(4));
      const weightMoved = Number((Number(source.weightKg || 0) * qty / source.quantity).toFixed(4));
      const [updated]=await tx.update(finishedGoodsLots).set({quantity:source.quantity-qty,squareMeters:Number((Number(source.squareMeters || 0)-areaMoved).toFixed(4)),weightKg:Number((Number(source.weightKg || 0)-weightMoved).toFixed(4)),updatedAt:new Date()}).where(eq(finishedGoodsLots.id,sourceId)).returning();
      const [target]=await tx.insert(finishedGoodsLots).values({
        lotNumber:'FG-'+new Date().getFullYear()+'-'+Date.now().toString().slice(-7), warehouseId:targetId,
        orderId:source.orderId, orderItemId:source.orderItemId, designId:source.designId, customerId:source.customerId, productType:source.productType, color:source.color,
        widthCm:source.widthCm, lengthCm:source.lengthCm, rollLengthM:source.rollLengthM, squareMeters:areaMoved, weightKg:weightMoved, sourceStoryFileName:source.sourceStoryFileName, quantity:qty,
        unit:source.unit, notes:'تحويل من '+source.lotNumber, createdByUid:req.authContext!.uid,
      }).returning();
      const relation='XFER-'+Date.now();
      await tx.insert(finishedGoodsTransactions).values([
        {txNumber:'FGTX-'+Date.now()+'-O',lotId:sourceId,txType:'transfer_out',quantity:qty,relatedTxNumber:relation,reason:'تحويل إلى '+warehouse.nameAr,txDate:new Date().toISOString().slice(0,10),performedByUid:req.authContext!.uid},
        {txNumber:'FGTX-'+Date.now()+'-I',lotId:target!.id,txType:'transfer_in',quantity:qty,relatedTxNumber:relation,reason:'تحويل من '+source.lotNumber,txDate:new Date().toISOString().slice(0,10),performedByUid:req.authContext!.uid},
      ]);
      return {source:updated!,target:target!};
    });
    await writeAuditLog({ actorUid:req.authContext!.uid, actorEmail:req.authContext!.email, actorRole:req.authContext!.actualRole, action:'FINISHED_GOODS_TRANSFER', tableName:'finished_goods_lots', recordId:result.source.id, summaryAr:'تحويل مخزون '+result.source.lotNumber+' إلى '+result.target.lotNumber, afterData:result });
    res.status(201).json(result);
  } catch(error) {
    const msg=error instanceof Error?error.message:'';
    if(msg==='LOT_NOT_FOUND') return res.status(404).json({error:'دفعة المخزون غير موجودة'});
    if(msg==='INSUFFICIENT_STOCK') return res.status(400).json({error:'الرصيد الحالي لا يكفي للتحويل'});
    if(msg==='SAME_WAREHOUSE') return res.status(400).json({error:'اختر مخزنًا مختلفًا عن المخزن الحالي'});
    if(msg==='WAREHOUSE_NOT_FOUND') return res.status(404).json({error:'المخزن المستلم غير موجود'});
    console.error(error); res.status(500).json({error:'تعذر تحويل المخزون'});
  }
});

// 10. Purchases & Suppliers
apiRouter.get('/purchases', requireAuth, requirePermission('purchases.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [allSuppliers, allPOs, allPoItems, allMaterials, allWarehouses] = await Promise.all([
      db.select().from(suppliers).orderBy(desc(suppliers.id)),
      db.select().from(purchaseOrders).orderBy(desc(purchaseOrders.id)),
      db.select().from(purchaseOrderItems),
      db.select().from(rawMaterials),
      db.select().from(warehouses),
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
        supplierName: supMap.get(po.supplierId) ?? '',
        warehouseName: whMap.get(po.warehouseId) ?? '',
        items: allPoItems
          .filter((i) => i.purchaseOrderId === po.id)
          .map((i) => ({ ...i, materialName: matMap.get(i.materialId)?.nameAr ?? '' })),
      })),
    });
  } catch (error) {
    console.error('Fetch purchases failed:', error);
    res.status(500).json({ error: 'تعذر جلب المشتريات والموردين' });
  }
});

apiRouter.post('/purchases/suppliers', requireAuth, requirePermission('purchases.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { nameAr, contactPerson, phone, email, address } = req.body;
    if (!nameAr) return res.status(400).json({ error: 'اسم المورد مطلوب' });
    const code = `SUP-${Date.now().toString().slice(-4)}`;
    const inserted = await db
      .insert(suppliers)
      .values({
        code,
        nameAr: String(nameAr).trim(),
        contactPerson: String(contactPerson || ''),
        phone: String(phone || ''),
        email: String(email || ''),
        address: String(address || ''),
      })
      .returning();

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'suppliers',
      recordId: inserted[0]!.id,
      summaryAr: `إضافة مورد جديد: ${inserted[0]!.nameAr}`,
      afterData: inserted[0],
    });

    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error('Create supplier failed:', error);
    res.status(500).json({ error: 'تعذر إضافة المورد' });
  }
});


apiRouter.patch('/purchases/suppliers/:id', requireAuth, requirePermission('purchases.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(suppliers).where(eq(suppliers.id, id));
    if (!existing) return res.status(404).json({ error: 'المورد غير موجود' });
    const { code, nameAr, contactPerson, phone, email, address, isActive, notes } = req.body || {};
    const [updated] = await db.update(suppliers).set({
      code: code !== undefined ? String(code).trim() : existing.code,
      nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
      contactPerson: contactPerson !== undefined ? String(contactPerson) : existing.contactPerson,
      phone: phone !== undefined ? String(phone) : existing.phone,
      email: email !== undefined ? String(email) : existing.email,
      address: address !== undefined ? String(address) : existing.address,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
      notes: notes !== undefined ? String(notes) : existing.notes,
    }).where(eq(suppliers.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'suppliers', recordId: id, summaryAr: 'تعديل بيانات المورد ' + updated.nameAr, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update supplier failed:', error);
    res.status(500).json({ error: 'تعذر تعديل بيانات المورد' });
  }
});

apiRouter.post('/purchases/orders', requireAuth, requirePermission('purchases.create'), async (req: AuthRequest, res: Response) => {
  try {
    const { supplierId, warehouseId, orderDate, expectedDate, notes, items } = req.body || {};
    const supId = Number(supplierId);
    const whId = Number(warehouseId);
    if (!Number.isInteger(supId) || supId <= 0 || !Number.isInteger(whId) || whId <= 0 || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'بيانات أمر الشراء غير مكتملة' });
    }
    const normalizedItems = items.map((item: Record<string, unknown>) => ({
      materialId: Number(item.materialId),
      quantityOrdered: Number(item.quantityOrdered),
      unitCost: Number(item.unitCost ?? 0),
    }));
    if (normalizedItems.some((item) => !Number.isInteger(item.materialId) || item.materialId <= 0 ||
      !Number.isFinite(item.quantityOrdered) || item.quantityOrdered <= 0 ||
      !Number.isFinite(item.unitCost) || item.unitCost < 0)) {
      return res.status(400).json({ error: 'راجع الخامات والكميات وتكلفة الوحدة في بنود أمر الشراء' });
    }
    const totalAmount = normalizedItems.reduce((sum, item) => sum + item.quantityOrdered * item.unitCost, 0);
    const poNumber = `PO-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const created = await db.transaction(async (tx) => {
      const [supplier] = await tx.select().from(suppliers).where(eq(suppliers.id, supId));
      if (!supplier || !supplier.isActive) throw new Error('PO_SUPPLIER_UNAVAILABLE');
      const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, whId));
      if (!warehouse || !warehouse.isActive) throw new Error('PO_WAREHOUSE_UNAVAILABLE');
      const materialIds = [...new Set(normalizedItems.map((item) => item.materialId))];
      const availableMaterials = await tx.select().from(rawMaterials).where(inArray(rawMaterials.id, materialIds));
      const materialMap = new Map(availableMaterials.map((material) => [material.id, material]));
      for (const item of normalizedItems) {
        const material = materialMap.get(item.materialId);
        if (!material || !material.isActive) throw new Error('PO_MATERIAL_UNAVAILABLE');
        if (Number(material.warehouseId) !== whId) throw new Error('PO_WAREHOUSE_MISMATCH');
      }

      const [po] = await tx.insert(purchaseOrders).values({
        poNumber,
        supplierId: supId,
        warehouseId: whId,
        orderDate: String(orderDate || new Date().toISOString().slice(0, 10)),
        expectedDate: String(expectedDate || ''),
        status: 'ordered',
        totalAmount,
        notes: String(notes || ''),
        createdByUid: req.authContext!.uid,
      }).returning();

      const rows = normalizedItems.map((item) => ({
        purchaseOrderId: po!.id,
        materialId: item.materialId,
        quantityOrdered: item.quantityOrdered,
        quantityReceived: 0,
        unitCost: item.unitCost,
        lineTotal: item.quantityOrdered * item.unitCost,
      }));
      await tx.insert(purchaseOrderItems).values(rows);
      return po!;
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'CREATE',
      tableName: 'purchase_orders',
      recordId: created.id,
      summaryAr: `إنشاء أمر شراء ${poNumber} بإجمالي ${totalAmount}`,
      afterData: created,
    });
    res.status(201).json(created);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'PO_SUPPLIER_UNAVAILABLE') return res.status(400).json({ error: 'المورد المحدد غير موجود أو غير نشط' });
    if (message === 'PO_WAREHOUSE_UNAVAILABLE') return res.status(400).json({ error: 'المخزن المحدد غير موجود أو غير نشط' });
    if (message === 'PO_MATERIAL_UNAVAILABLE') return res.status(400).json({ error: 'إحدى الخامات غير موجودة أو غير نشطة' });
    if (message === 'PO_WAREHOUSE_MISMATCH') return res.status(400).json({ error: 'كل خامة في أمر الشراء يجب أن تكون مرتبطة بمخزن أمر الشراء' });
    console.error('Create PO failed:', error);
    res.status(500).json({ error: 'تعذر إنشاء أمر الشراء' });
  }
});

apiRouter.post('/purchases/orders/:id/receive', requireAuth, requirePermission('purchases.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'رقم أمر الشراء غير صالح' });

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from purchase_orders where id = ${id} for update`);
      const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id));
      if (!po) throw new Error('PO_NOT_FOUND');
      if (po.status === 'received') throw new Error('PO_ALREADY_RECEIVED');
      if (po.status !== 'ordered') throw new Error('PO_NOT_RECEIVABLE');

      const items = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, id));
      if (!items.length) throw new Error('PO_HAS_NO_ITEMS');

      for (const item of items) {
        const qty = Number(item.quantityOrdered);
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('PO_INVALID_QUANTITY');
        await tx.execute(sql`select id from raw_materials where id = ${item.materialId} for update`);
        const [material] = await tx.select().from(rawMaterials).where(eq(rawMaterials.id, item.materialId));
        if (!material || !material.isActive) throw new Error('PO_MATERIAL_UNAVAILABLE');
        if (Number(material.warehouseId) !== Number(po.warehouseId)) throw new Error('PO_WAREHOUSE_MISMATCH');

        await tx.update(purchaseOrderItems).set({ quantityReceived: qty }).where(eq(purchaseOrderItems.id, item.id));
        await tx.update(rawMaterials).set({
          currentStock: sql`${rawMaterials.currentStock} + ${qty}`,
          updatedAt: new Date(),
        }).where(eq(rawMaterials.id, item.materialId));
        await tx.insert(inventoryTransactions).values({
          txNumber: `TX-PO-${po.id}-${item.id}-${Date.now().toString().slice(-4)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
          warehouseId: po.warehouseId,
          materialId: item.materialId,
          txType: 'in',
          quantity: qty,
          referenceType: 'purchase_order',
          referenceId: po.poNumber,
          reason: `استلام أمر شراء ${po.poNumber}`,
          performedByUid: req.authContext!.uid,
          txDate: new Date().toISOString().slice(0, 10),
        });
      }
      const [updatedPo] = await tx.update(purchaseOrders).set({ status: 'received' }).where(eq(purchaseOrders.id, id)).returning();
      return { purchaseOrder: updatedPo!, receivedItems: items.length };
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'RECEIVE_PO',
      tableName: 'purchase_orders',
      recordId: id,
      summaryAr: `استلام أمر الشراء ${result.purchaseOrder.poNumber} وإضافة الكميات إلى المخزون`,
      afterData: result,
    });
    res.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'PO_NOT_FOUND') return res.status(404).json({ error: 'أمر الشراء غير موجود' });
    if (message === 'PO_ALREADY_RECEIVED') return res.status(409).json({ error: 'تم استلام أمر الشراء بالفعل' });
    if (message === 'PO_NOT_RECEIVABLE') return res.status(409).json({ error: 'حالة أمر الشراء لا تسمح بالاستلام' });
    if (message === 'PO_HAS_NO_ITEMS') return res.status(400).json({ error: 'أمر الشراء لا يحتوي على بنود' });
    if (message === 'PO_INVALID_QUANTITY') return res.status(400).json({ error: 'يوجد بند بكمية غير صالحة' });
    if (message === 'PO_MATERIAL_UNAVAILABLE') return res.status(400).json({ error: 'إحدى الخامات غير موجودة أو غير نشطة' });
    if (message === 'PO_WAREHOUSE_MISMATCH') return res.status(400).json({ error: 'مخزن أمر الشراء لا يطابق المخزن المحدد للخامة؛ لم يتم ترحيل أي كمية' });
    console.error('Receive PO failed:', error);
    res.status(500).json({ error: 'تعذر استلام أمر الشراء' });
  }
});

// 11. Reports & Analytics + Excel Import
apiRouter.get('/reports', requireAuth, requirePermission('reports.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const [allProd, allParticipants, allEmps, allMachines, allShifts, allReasons, allBatches, allOrders, allCustomers, allOrderItems, allDesigns, allOrderDesigns, allStories, allCutting, allHolidays, allInventoryTransactions, allPurchaseOrders, allPurchaseOrderItems, allSuppliers, allRawMaterials, allAttendanceRecords, allMaintenanceRecords, allMaintenanceSchedules] = await Promise.all([
      db.select().from(productionEntries),
      db.select().from(productionParticipants),
      db.select().from(employees),
      db.select().from(machines).orderBy(machines.machineNumber),
      db.select().from(shifts).orderBy(shifts.code),
      db.select().from(downtimeReasons),
      db.select().from(importBatches).orderBy(desc(importBatches.id)),
      db.select().from(orders),
      db.select().from(customers),
      db.select().from(orderItems),
      db.select().from(designs),
      db.select().from(orderDesigns),
      db.select().from(orderStories),
      db.select().from(cuttingEntries),
      db.select().from(holidays),
      db.select().from(inventoryTransactions),
      db.select().from(purchaseOrders),
      db.select().from(purchaseOrderItems),
      db.select().from(suppliers),
      db.select().from(rawMaterials),
      db.select().from(attendanceRecords),
      db.select().from(machineMaintenanceRecords).orderBy(desc(machineMaintenanceRecords.reportedAt)).catch((error) => { console.warn('Machine maintenance records are unavailable; continuing reports without maintenance history:', error); return []; }),
      db.select().from(machineMaintenanceSchedules).catch((error) => { console.warn('Preventive maintenance schedules are unavailable; continuing reports without schedule KPIs:', error); return []; }),
    ]);

    // Only approved production contributes to actual performance. Preserve imported historical rows, including rows without a full crew, but never include reversed entries.
    const activeProd = allProd.filter((p) => p.status !== 'reversed' && (p.status === 'approved' || Boolean(p.sourceImportRowId)));
    const prodMap = new Map(activeProd.map((p) => [p.id, p]));
    const empMap = new Map(allEmps.map((e) => [e.id, e]));
    const reasonMap = new Map(allReasons.map((r) => [r.id, r]));
    const machineMap = new Map(allMachines.map((machine) => [machine.id, machine]));
    const maintenanceMachineMap = new Map(allMachines.map((machine) => [machine.id, machine]));
    const maintenanceBreakdowns = allMaintenanceRecords.filter((record) => record.recordType === 'breakdown' && record.status !== 'cancelled');
    const maintenanceResolved = maintenanceBreakdowns.filter((record) => record.status === 'resolved' && record.completedAt);
    const maintenanceOpen = maintenanceBreakdowns.filter((record) => record.status === 'open' || record.status === 'in_progress');
    const maintenanceOverdue = maintenanceOpen.filter((record) => Date.now() - new Date(record.reportedAt).getTime() > 24 * 60 * 60 * 1000);
    const maintenanceMttrMinutes = maintenanceResolved.length
      ? maintenanceResolved.reduce((sum, record) => sum + Math.max(0, (new Date(record.completedAt!).getTime() - new Date(record.reportedAt).getTime()) / 60000), 0) / maintenanceResolved.length
      : 0;
    const maintenanceMachineSummary = allMachines.map((machine) => {
      const rows = maintenanceBreakdowns.filter((record) => record.machineId === machine.id);
      const resolved = rows.filter((record) => record.status === 'resolved' && record.completedAt);
      const elapsedRepairMinutes = resolved.reduce((sum, record) => sum + Math.max(0, (new Date(record.completedAt!).getTime() - new Date(record.reportedAt).getTime()) / 60000), 0);
      const incidents = [...rows].sort((a, b) => new Date(a.reportedAt).getTime() - new Date(b.reportedAt).getTime());
      const betweenIncidentOperatingHours: number[] = [];
      for (let index = 1; index < incidents.length; index += 1) {
        const from = incidents[index - 1].reportedAt;
        const to = incidents[index].reportedAt;
        const hours = activeProd.filter((entry) => entry.machineId === machine.id && new Date(entry.productionDate).getTime() >= new Date(from).setHours(0,0,0,0) && new Date(entry.productionDate).getTime() <= new Date(to).getTime())
          .reduce((sum, entry) => sum + Number(entry.operatingHours || 0), 0);
        if (hours > 0) betweenIncidentOperatingHours.push(hours);
      }
      return {
        machineId: machine.id, machineNumber: machine.machineNumber, breakdownCount: rows.length,
        openCount: rows.filter((record) => record.status === 'open' || record.status === 'in_progress').length,
        resolvedCount: resolved.length,
        downtimeMinutes: rows.reduce((sum, record) => sum + Number(record.downtimeMinutes || 0), 0),
        averageRepairMinutes: resolved.length ? Number((elapsedRepairMinutes / resolved.length).toFixed(1)) : 0,
        averageOperatingHoursBetweenBreakdowns: betweenIncidentOperatingHours.length ? Number((betweenIncidentOperatingHours.reduce((sum, value) => sum + value, 0) / betweenIncidentOperatingHours.length).toFixed(1)) : null,
      };
    });
    const maintenanceCategorySummary = Array.from(maintenanceBreakdowns.reduce((map, record) => {
      const category = record.category || 'other';
      const current = map.get(category) || { category, count: 0, downtimeMinutes: 0 };
      current.count += 1; current.downtimeMinutes += Number(record.downtimeMinutes || 0); map.set(category, current); return map;
    }, new Map<string, { category: string; count: number; downtimeMinutes: number }>()).values()).sort((a, b) => b.count - a.count);
    const maintenanceReportRecords = allMaintenanceRecords.map((record) => ({
      id: record.id, machineId: record.machineId, machineNumber: maintenanceMachineMap.get(record.machineId)?.machineNumber ?? String(record.machineId),
      recordType: record.recordType, category: record.category, status: record.status, reportedAt: record.reportedAt,
      startedAt: record.startedAt, completedAt: record.completedAt, description: record.description,
      actionTaken: record.actionTaken, spareParts: record.spareParts, downtimeMinutes: Number(record.downtimeMinutes || 0),
      repairElapsedMinutes: record.completedAt ? Math.max(0, Number(((new Date(record.completedAt).getTime() - new Date(record.reportedAt).getTime()) / 60000).toFixed(1))) : null,
    }));

    const shiftMap = new Map(allShifts.map((shift) => [shift.id, shift]));
    const getEntryTargetRate = (entry: typeof activeProd[number]) => {
      const configuredMachineRate = Number(machineMap.get(entry.machineId)?.targetBuntPerHour || 0);
      if (configuredMachineRate > 0) return configuredMachineRate;
      const shift = shiftMap.get(entry.shiftId);
      return shift && Number(shift.durationHours) > 0 ? Number(shift.targetBunt) / Number(shift.durationHours) : 0;
    };
    const getEntryTargetSource = (entry: typeof activeProd[number]) => Number(machineMap.get(entry.machineId)?.targetBuntPerHour || 0) > 0 ? 'مستهدف الماكينة بنط/ساعة' : (Number(shiftMap.get(entry.shiftId)?.durationHours || 0) > 0 ? 'مستهدف الوردية حسب ساعات العامل' : 'لا يوجد مستهدف');
    const orderMap = new Map(allOrders.map((order) => [order.id, order]));
    const customerNames = new Map(allCustomers.map((customer) => [customer.id, customer.nameAr]));

    // By Machine
    const byMachine = allMachines.map((m) => {
      const rows = activeProd.filter((p) => p.machineId === m.id);
      const qty = rows.reduce((s, r) => s + Number(r.quantityProduced), 0);
      const hours = rows.reduce((s, r) => s + Number(r.operatingHours), 0);
      const downtimeMin = rows.reduce((s, r) => s + Number(r.downtimeMinutes), 0);
      const squareMeters = rows.reduce((s, r) => s + Number(r.quantityProduced || 0) * Number(r.squareMetersPerBunt || 0), 0);
      const targetQuantity = rows.reduce((sum, row) => sum + getEntryTargetRate(row) * Number(row.operatingHours || 0), 0);
      return {
        machineNumber: m.machineNumber,
        status: m.status,
        entriesCount: rows.length,
        totalQuantity: Number(qty.toFixed(2)),
        targetQuantity: Number(targetQuantity.toFixed(2)),
        efficiency: targetQuantity > 0 ? Number((qty / targetQuantity * 100).toFixed(1)) : 0,
        totalSquareMeters: Number(squareMeters.toFixed(2)),
        operatingHours: Number(hours.toFixed(1)),
        downtimeMinutes: downtimeMin,
      };
    });

    // By Shift (comparing against targets 36, 32, 41)
    const byShift = allShifts.map((sh) => {
      const rows = activeProd.filter((p) => p.shiftId === sh.id);
      const qty = rows.reduce((s, r) => s + Number(r.quantityProduced), 0);
      const squareMeters = rows.reduce((s, r) => s + Number(r.quantityProduced || 0) * Number(r.squareMetersPerBunt || 0), 0);
      const buntTotal = qty;
      const targetQuantity = rows.reduce((sum, row) => sum + getEntryTargetRate(row) * Number(row.operatingHours || 0), 0);
      const avgBuntPerEntry = rows.length > 0 ? buntTotal / rows.length : 0;
      return {
        shiftName: sh.nameAr,
        durationHours: sh.durationHours,
        targetBunt: sh.targetBunt,
        entriesCount: rows.length,
        totalQuantity: Number(qty.toFixed(2)),
        targetQuantity: Number(targetQuantity.toFixed(2)),
        efficiency: targetQuantity > 0 ? Number((buntTotal / targetQuantity * 100).toFixed(1)) : 0,
        totalSquareMeters: Number(squareMeters.toFixed(2)),
        totalBunt: Number(buntTotal.toFixed(2)),
        avgBuntPerShift: Number(avgBuntPerEntry.toFixed(2)),
      };
    });

    // Individual Performance: Bunt per hour (accounting for shift hours, overtime, downtime & machine transfers)
    const workerAgg = new Map<
      number,
      {
        employeeId: number;
        fullName: string;
        roleType: string;
        entriesCount: number;
        machineIds: Set<number>;
        totalHours: number;
        targetQuantity: number;
        overtimeHours: number;
        attributedQuantity: number;
        attributedBunt: number;
        attributedSquareMeters: number;
      }
    >();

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
        machineIds: new Set<number>(),
        totalHours: 0,
        targetQuantity: 0,
        overtimeHours: 0,
        attributedQuantity: 0,
        attributedBunt: 0,
        attributedSquareMeters: 0,
      };
      existing.entriesCount += 1;
      existing.machineIds.add(entry.machineId);
      // The production form records actual operating hours (already excluding stoppage).
      // Downtime is retained as a separate KPI and must not be subtracted from these hours again.
      const netHours = Math.max(0, Number(part.hoursWorked ?? entry.operatingHours ?? 0) + Number(part.overtimeHours || 0));
      existing.totalHours += netHours;
      // Machine-specific target rates take precedence; legacy machines use the shift target rate.
      const targetForEntry = getEntryTargetRate(entry) * netHours;
      existing.targetQuantity += targetForEntry;
      existing.overtimeHours += Number(part.overtimeHours || 0);
      // Each crew member is credited with the full loom output for this entry.
      // Derive it from the production entry, not cached participant attribution fields,
      // which may be stale or incomplete on older imported records.
      const entryBunt = Number(entry.quantityProduced || 0);
      existing.attributedQuantity += entryBunt;
      existing.attributedBunt += entryBunt;
      existing.attributedSquareMeters += entryBunt * Number(entry.squareMetersPerBunt || 0);
      workerAgg.set(emp.id, existing);
    }

    const workerPerformance = Array.from(workerAgg.values())
      .map((w) => ({
        employeeId: w.employeeId,
        fullName: w.fullName,
        roleType: w.roleType,
        entriesCount: w.entriesCount,
        machinesWorkedCount: w.machineIds.size,
        totalHours: Number(w.totalHours.toFixed(2)),
        targetQuantity: Number(w.targetQuantity.toFixed(2)),
        efficiency: w.targetQuantity > 0 ? Number((w.attributedBunt / w.targetQuantity * 100).toFixed(1)) : 0,
        overtimeHours: Number(w.overtimeHours.toFixed(2)),
        attributedQuantity: Number(w.attributedQuantity.toFixed(2)),
        attributedBunt: Number(w.attributedBunt.toFixed(2)),
        attributedSquareMeters: Number(w.attributedSquareMeters.toFixed(2)),
        squareMetersPerHour: w.totalHours > 0 ? Number((w.attributedSquareMeters / w.totalHours).toFixed(3)) : 0,
        buntPerHour: w.totalHours > 0 ? Number((w.attributedBunt / w.totalHours).toFixed(3)) : 0,
        quantityPerHour: w.totalHours > 0 ? Number((w.attributedQuantity / w.totalHours).toFixed(3)) : 0,
      }))
      .sort((a, b) => b.efficiency - a.efficiency || b.buntPerHour - a.buntPerHour);

    // Downtime Breakdown
    const downtimeAgg = new Map<string, { reasonName: string; minutes: number; occurrences: number }>();
    for (const entry of activeProd) {
      if (entry.downtimeMinutes > 0) {
        const name = entry.downtimeReasonId ? reasonMap.get(entry.downtimeReasonId)?.nameAr ?? 'سبب غير محدد' : 'غير محدد';
        const cur = downtimeAgg.get(name) ?? { reasonName: name, minutes: 0, occurrences: 0 };
        cur.minutes += entry.downtimeMinutes;
        cur.occurrences += 1;
        downtimeAgg.set(name, cur);
      }
    }

    // Daily summary
    const dailyAgg = new Map<string, { date: string; entriesCount: number; totalQuantity: number; totalBunt: number; totalSquareMeters: number }>();
    for (const entry of activeProd) {
      const cur = dailyAgg.get(entry.productionDate) ?? { date: entry.productionDate, entriesCount: 0, totalQuantity: 0, totalBunt: 0, totalSquareMeters: 0 };
      cur.entriesCount += 1;
      cur.totalQuantity += Number(entry.quantityProduced);
      cur.totalBunt += Number(entry.quantityProduced || 0);
      cur.totalSquareMeters += Number(entry.squareMetersPerBunt || 0) * Number(entry.quantityProduced || 0);
      dailyAgg.set(entry.productionDate, cur);
    }

    const designMap = new Map(allDesigns.map((design) => [design.id, design]));
    const orderItemsByOrder = new Map<number, typeof allOrderItems>();
    for (const orderItem of allOrderItems) {
      const list = orderItemsByOrder.get(orderItem.orderId) ?? [];
      list.push(orderItem);
      orderItemsByOrder.set(orderItem.orderId, list);
    }
    const orderDesignLinksByItem = new Map<number, typeof allOrderDesigns>();
    const orderDesignLinksByOrder = new Map<number, typeof allOrderDesigns>();
    for (const link of allOrderDesigns) {
      if (link.orderItemId) {
        const list = orderDesignLinksByItem.get(link.orderItemId) ?? [];
        list.push(link);
        orderDesignLinksByItem.set(link.orderItemId, list);
      } else {
        const list = orderDesignLinksByOrder.get(link.orderId) ?? [];
        list.push(link);
        orderDesignLinksByOrder.set(link.orderId, list);
      }
    }
    const storiesByOrderItem = new Map<number, typeof allStories>();
    const storiesByOrder = new Map<number, typeof allStories>();
    for (const story of allStories) {
      if (story.orderItemId) {
        const list = storiesByOrderItem.get(story.orderItemId) ?? [];
        list.push(story);
        storiesByOrderItem.set(story.orderItemId, list);
      } else if (story.orderId) {
        const list = storiesByOrder.get(story.orderId) ?? [];
        list.push(story);
        storiesByOrder.set(story.orderId, list);
      }
    }
    const storyOwnersByMachineFile = new Map<string, Set<string>>();
    for (const story of allStories) {
      const key = story.machineId + '|' + story.fileName.trim().toLocaleLowerCase();
      const owner = story.orderItemId ? 'item:' + story.orderItemId : story.orderId ? 'order:' + story.orderId : 'unassigned:' + story.id;
      const owners = storyOwnersByMachineFile.get(key) ?? new Set<string>();
      owners.add(owner);
      storyOwnersByMachineFile.set(key, owners);
    }
    const ambiguousStoryKeys = new Set(Array.from(storyOwnersByMachineFile.entries()).filter(([, owners]) => owners.size > 1).map(([key]) => key));
    const productionByOrderItem = new Map<number, typeof activeProd>();
    const productionByStoryMachine = new Map<string, typeof activeProd>();
    for (const entry of activeProd) {
      if (entry.orderItemId) {
        const list = productionByOrderItem.get(entry.orderItemId) ?? [];
        list.push(entry);
        productionByOrderItem.set(entry.orderItemId, list);
      }
      if (entry.storyFileName) {
        const key = entry.machineId + '|' + entry.storyFileName.trim().toLocaleLowerCase();
        const list = productionByStoryMachine.get(key) ?? [];
        list.push(entry);
        productionByStoryMachine.set(key, list);
      }
    }
    const machineNumberById = new Map(allMachines.map((machine) => [machine.id, machine.machineNumber]));
    const shiftNameById = new Map(allShifts.map((shift) => [shift.id, shift.nameAr]));
    // Attribute each cutting row to exactly one order item. A reused design on multiple
    // items stays unassigned until size/color can be reconciled; never duplicate its area.
    const storyItemOwners = new Map<number, Set<number>>();
    const storyScheduleOwners = new Map<string, Set<number>>();
    const itemById = new Map(allOrderItems.map((item) => [item.id, item]));
    for (const story of allStories) {
      const owners = new Set<number>();
      if (story.orderItemId) {
        const directItem = itemById.get(Number(story.orderItemId));
        if (directItem && (!story.orderId || directItem.orderId === story.orderId)) owners.add(directItem.id);
      } else if (story.orderId) {
        const orderItemsForStory = orderItemsByOrder.get(story.orderId) ?? [];
        if (story.designId) {
          for (const link of allOrderDesigns) {
            if (link.orderId === story.orderId && link.designId === story.designId && link.orderItemId) owners.add(Number(link.orderItemId));
          }
          if (owners.size === 0 && orderItemsForStory.length === 1) owners.add(orderItemsForStory[0]!.id);
        } else if (orderItemsForStory.length === 1) {
          owners.add(orderItemsForStory[0]!.id);
        }
      }
      storyItemOwners.set(Number(story.id), owners);
      const scheduleKey = JSON.stringify([String(story.storagePath || story.fileName || '').trim(), String(story.sheetName || '').trim()]);
      if (owners.size === 1) {
        const ownerId = [...owners][0]!;
        const existingOwners = storyScheduleOwners.get(scheduleKey) ?? new Set<number>();
        existingOwners.add(ownerId);
        storyScheduleOwners.set(scheduleKey, existingOwners);
      } else if (owners.size > 1) {
        // Mark this worksheet as ambiguous across items; Schedule length must not be counted for either.
        const existingOwners = storyScheduleOwners.get(scheduleKey) ?? new Set<number>();
        for (const ownerId of owners) existingOwners.add(ownerId);
        storyScheduleOwners.set(scheduleKey, existingOwners);
      }
    }
    const orderItemPerformance = allOrderItems.map((item) => {
      const order = orderMap.get(item.orderId);
      const itemDesignLinks = orderDesignLinksByItem.get(item.id) ?? [];
      const orderLevelDesignLinks = orderDesignLinksByOrder.get(item.orderId) ?? [];
      const effectiveDesignLinks = itemDesignLinks.length ? itemDesignLinks : orderLevelDesignLinks;
      const design = effectiveDesignLinks.map((link) => designMap.get(link.designId)).find(Boolean);
      const directStoryRows = storiesByOrderItem.get(item.id) ?? [];
      const orderStoriesForDesign = (storiesByOrder.get(item.orderId) ?? []).filter((story) => {
        const orderItemCount = (orderItemsByOrder.get(item.orderId) ?? []).length;
        if (story.designId) {
          // Prefer an explicit item-level design link; an order-level design on a multi-item order is ambiguous.
          return itemDesignLinks.some((link) => link.designId === story.designId)
            || (orderItemCount === 1 && orderLevelDesignLinks.some((link) => link.designId === story.designId));
        }
        // An order-level story without a design can only be attributed safely when the order has one item.
        return orderItemCount === 1;
      });
      const linkedStoryRows = Array.from(new Map([...directStoryRows, ...orderStoriesForDesign].map((story) => [story.id, story])).values())
        .filter((story) => {
          const owners = storyItemOwners.get(Number(story.id));
          return owners?.size === 1 && owners.has(item.id);
        });
      const linkedStoryKeys = new Set(linkedStoryRows.map((story) => story.machineId + '|' + story.fileName.trim().toLocaleLowerCase()));
      const directProductionRows = productionByOrderItem.get(item.id) ?? [];
      const storyProductionRows = linkedStoryRows.flatMap((story) => productionByStoryMachine.get(story.machineId + '|' + story.fileName.trim().toLocaleLowerCase()) ?? []);
      const productionRowsById = new Map<number, typeof activeProd[number]>();
      for (const entry of [...directProductionRows, ...storyProductionRows]) {
        // Never attribute an explicitly linked production entry to a different order or item.
        if (entry.orderItemId && entry.orderItemId !== item.id) continue;
        if (entry.orderId && entry.orderId !== item.orderId) continue;
        const storyKey = entry.machineId + '|' + entry.storyFileName.trim().toLocaleLowerCase();
        if (!entry.orderItemId && entry.storyFileName && !linkedStoryKeys.has(storyKey)) continue;
        if (!entry.orderItemId && !entry.orderId && entry.storyFileName && ambiguousStoryKeys.has(storyKey)) continue;
        productionRowsById.set(entry.id, entry);
      }
      const productionRows = Array.from(productionRowsById.values());
      const displayedScheduleKeys = new Set<string>();
      const storyMetricsRows = linkedStoryRows.map((story) => {
        const payload = (story.rawPayload || {}) as Record<string, any>;
        const storedSquareMetersValue = payload?.calculation?.squareMeters;
        const storedSquareMeters = storedSquareMetersValue == null || storedSquareMetersValue === ''
          ? null
          : Number(storedSquareMetersValue);
        const parsedSize = payload?.parsedSize || {};
        const sizeCode = String(parsedSize.sizeCode || parseStoryDrawingCode(String(story.drawingCode || '')).sizeCode || '');
        const resolvedSize = resolveStorySize(sizeCode);
        const fallbackSquareMeters = resolvedSize
          ? calculateStoryMetrics(Number(story.adjustedCount || 0), resolvedSize, null).squareMeters
          : null;
        const squareMeters = storedSquareMeters !== null && Number.isFinite(storedSquareMeters) && storedSquareMeters >= 0
          ? storedSquareMeters
          : fallbackSquareMeters;
        const scheduleKey = JSON.stringify([String(story.storagePath || story.fileName || '').trim(), String(story.sheetName || '').trim()]);
        const scheduleOwners = storyScheduleOwners.get(scheduleKey);
        const candidateScheduleLength = Number(payload?.scheduleLength || 0);
        const scheduleLength = scheduleOwners?.size === 1 && scheduleOwners.has(item.id)
          && !displayedScheduleKeys.has(scheduleKey)
          && Number.isFinite(candidateScheduleLength) && candidateScheduleLength > 0
          ? candidateScheduleLength
          : 0;
        if (scheduleLength > 0) displayedScheduleKeys.add(scheduleKey);
        return {
          id: Number(story.id),
          fileName: String(story.fileName || ''),
          sheetName: String(story.sheetName || ''),
          designCode: String(story.designCode || ''),
          colorCode: String(story.colorCode || ''),
          drawingCode: String(story.drawingCode || ''),
          sizeCode,
          scheduleKey,
          linearMeters: resolvedSize?.productType === 'roll'
            ? calculateStoryLinearMeters(Number(story.adjustedCount || 0), Number(resolvedSize.rollLengthM) * 100)
            : null,
          adjustedCount: Number(story.adjustedCount || 0),
          areaCalculated: squareMeters !== null && Number.isFinite(squareMeters) && squareMeters >= 0,
          squareMeters: squareMeters !== null && Number.isFinite(squareMeters) && squareMeters >= 0 ? squareMeters : 0,
          scheduleLength: Number.isFinite(scheduleLength) && scheduleLength > 0 ? scheduleLength : 0,
        };
      });
      const actualBunt = sumUniqueStoryScheduleLengths(storyMetricsRows.map((row) => ({
        storagePath: linkedStoryRows.find((story) => Number(story.id) === row.id)?.storagePath,
        fileName: row.fileName,
        sheetName: row.sheetName,
        scheduleLength: row.scheduleLength,
      })));
      const actualSquareMeters = storyMetricsRows.reduce((sum, row) => sum + row.squareMeters, 0);
      const targetSquareMeters = (Number(item.widthCm || 0) * Number(item.lengthCm || 0) / 10000) * Number(item.orderedQty || 0);
      const storyDesignCodes = [...new Set(linkedStoryRows.map((story) => story.designCode).filter(Boolean))];
      return {
        orderId: item.orderId,
        orderNumber: order?.orderNumber ?? '',
        orderDate: order?.orderDate ?? '',
        customerId: order?.customerId ?? 0,
        customerName: order ? customerNames.get(order.customerId) ?? 'عميل غير معروف' : 'عميل غير معروف',
        itemId: item.id,
        productName: item.productName,
        carpetType: item.carpetType,
        size: Number(item.widthCm) + ' × ' + Number(item.lengthCm) + ' سم',
        colors: item.colors || '',
        designCode: design?.designCode ?? storyDesignCodes.join('، '),
        designName: design?.nameAr ?? '',
        drawingGear: design?.drawingGear || linkedStoryRows.map((story) => story.drawingGear).find(Boolean) || '',
        orderedQuantity: Number(item.orderedQty || 0),
        targetSquareMeters: Number(targetSquareMeters.toFixed(2)),
        actualBunt: Number(actualBunt.toFixed(2)),
        actualSquareMeters: Number(actualSquareMeters.toFixed(2)),
        remainingSquareMeters: Number((targetSquareMeters - actualSquareMeters).toFixed(2)),
        completionPercent: targetSquareMeters > 0 ? Number((actualSquareMeters / targetSquareMeters * 100).toFixed(1)) : 0,
        storyLinked: linkedStoryRows.length > 0,
        cutRowsNeedReview: [...directStoryRows, ...orderStoriesForDesign].filter((story) => {
          const owners = storyItemOwners.get(Number(story.id));
          return owners !== undefined && owners.size > 1 && owners.has(item.id);
        }).length,
        cutRows: storyMetricsRows,
        productionEntries: productionRows.map((entry) => ({ id: entry.id, entryNumber: entry.entryNumber, productionDate: entry.productionDate, machineNumber: machineNumberById.get(entry.machineId) ?? String(entry.machineId), shiftName: shiftNameById.get(entry.shiftId) ?? '', quantityProduced: Number(entry.quantityProduced || 0), storyFileName: entry.storyFileName || '', status: entry.status })),
      };
    });

    // Keep production that cannot be safely attributed to a specific order item visible for reconciliation.
    // Never guess an item from an order-level link or an ambiguous story filename.
    const linkedProductionIds = new Set<number>();
    for (const item of orderItemPerformance) {
      for (const entry of item.productionEntries) linkedProductionIds.add(entry.id);
    }
    const unlinkedProductionEntries = activeProd
      .filter((entry) => !linkedProductionIds.has(entry.id))
      .map((entry) => {
        const linkedOrder = entry.orderId ? orderMap.get(entry.orderId) : undefined;
        const reason = entry.orderItemId
          ? 'رقم بند الطلبية غير موجود أو لا يمكن التحقق من ارتباطه'
          : entry.orderId
            ? 'مرتبط بطلبية، لكن لا يوجد ربط مؤكد ببند محدد'
            : entry.storyFileName
              ? (ambiguousStoryKeys.has(entry.machineId + '|' + entry.storyFileName.trim().toLocaleLowerCase())
                ? 'ملف القصة مكرر ومرتبط بأكثر من بند'
                : 'ملف القصة غير مربوط ببند طلبية بشكل مؤكد')
              : 'لا يوجد ربط بطلبية أو بند أو ملف قصة';
        return {
          id: entry.id,
          entryNumber: entry.entryNumber,
          productionDate: entry.productionDate,
          machineNumber: machineNumberById.get(entry.machineId) ?? String(entry.machineId),
          shiftName: shiftNameById.get(entry.shiftId) ?? '',
          quantityProduced: Number(entry.quantityProduced || 0),
          storyFileName: entry.storyFileName || '',
          orderId: entry.orderId ?? null,
          orderNumber: linkedOrder?.orderNumber ?? '',
          orderItemId: entry.orderItemId ?? null,
          status: entry.status,
          reason,
        };
      });

    const orderDaily = new Map<string, { date: string; ordersCount: number; itemCount: number; orderedQuantity: number }>();
    for (const order of allOrders) {
      const current = orderDaily.get(order.orderDate) ?? { date: order.orderDate, ordersCount: 0, itemCount: 0, orderedQuantity: 0 };
      current.ordersCount += 1;
      const items = allOrderItems.filter((item) => item.orderId === order.id);
      current.itemCount += items.length;
      current.orderedQuantity += items.reduce((sum, item) => sum + Number(item.orderedQty || 0), 0);
      orderDaily.set(order.orderDate, current);
    }

    const designDaily = new Map<string, { date: string; designsCount: number }>();
    for (const design of allDesigns) {
      const date = new Date(design.createdAt).toISOString().slice(0, 10);
      const current = designDaily.get(date) ?? { date, designsCount: 0 };
      current.designsCount += 1;
      designDaily.set(date, current);
    }

    const cuttingDaily = new Map<string, { date: string; entriesCount: number; cutQuantity: number; wasteQuantity: number }>();
    for (const cut of allCutting.filter((row) => row.status !== 'reversed')) {
      const current = cuttingDaily.get(cut.cuttingDate) ?? { date: cut.cuttingDate, entriesCount: 0, cutQuantity: 0, wasteQuantity: 0 };
      current.entriesCount += 1;
      current.cutQuantity += Number(cut.cutQuantity || 0);
      current.wasteQuantity += Number(cut.wasteQuantity || 0);
      cuttingDaily.set(cut.cuttingDate, current);
    }

    const machineDaily = new Map<string, { date: string; machineId: number; machineNumber: string; entriesCount: number; totalQuantity: number; targetQuantity: number; totalSquareMeters: number; operatingHours: number; downtimeMinutes: number }>();
    const machineNames = new Map(allMachines.map((machine) => [machine.id, machine.machineNumber]));
    for (const entry of activeProd) {
      const machineNumber = machineNames.get(entry.machineId) ?? '';
      const key = entry.productionDate + '|' + entry.machineId;
      const entryTarget = getEntryTargetRate(entry) * Number(entry.operatingHours || 0);
      const current = machineDaily.get(key) ?? { date: entry.productionDate, machineId: entry.machineId, machineNumber, entriesCount: 0, totalQuantity: 0, targetQuantity: 0, totalSquareMeters: 0, operatingHours: 0, downtimeMinutes: 0 };
      current.entriesCount += 1;
      current.totalQuantity += Number(entry.quantityProduced || 0);
      current.targetQuantity += entryTarget;
      current.totalSquareMeters += Number(entry.quantityProduced || 0) * Number(entry.squareMetersPerBunt || 0);
      current.operatingHours += Number(entry.operatingHours || 0);
      current.downtimeMinutes += Number(entry.downtimeMinutes || 0);
      machineDaily.set(key, current);
    }

    const shiftDaily = new Map<string, { date: string; shiftId: number; shiftName: string; durationHours: number; targetBunt: number; entriesCount: number; totalQuantity: number; targetQuantity: number; totalBunt: number; totalSquareMeters: number }>();
    const shiftNames = new Map(allShifts.map((shift) => [shift.id, shift.nameAr]));
    for (const entry of activeProd) {
      const key = entry.productionDate + '|' + entry.shiftId;
      const entryTarget = getEntryTargetRate(entry) * Number(entry.operatingHours || 0);
      const shift = shiftMap.get(entry.shiftId);
      const current = shiftDaily.get(key) ?? { date: entry.productionDate, shiftId: entry.shiftId, shiftName: shiftNames.get(entry.shiftId) ?? '', durationHours: Number(shift?.durationHours || 0), targetBunt: Number(shift?.targetBunt || 0), entriesCount: 0, totalQuantity: 0, targetQuantity: 0, totalBunt: 0, totalSquareMeters: 0 };
      current.entriesCount += 1;
      current.totalQuantity += Number(entry.quantityProduced || 0);
      current.targetQuantity += entryTarget;
      current.totalBunt += Number(entry.quantityProduced || 0);
      current.totalSquareMeters += Number(entry.quantityProduced || 0) * Number(entry.squareMetersPerBunt || 0);
      shiftDaily.set(key, current);
    }

    const downtimeEntries = activeProd
      .filter((entry) => Number(entry.downtimeMinutes || 0) > 0)
      .map((entry) => ({
        id: entry.id,
        entryNumber: entry.entryNumber,
        date: entry.productionDate,
        machineId: entry.machineId,
        machineNumber: machineMap.get(entry.machineId)?.machineNumber ?? String(entry.machineId),
        shiftId: entry.shiftId,
        shiftName: shiftMap.get(entry.shiftId)?.nameAr ?? '',
        reasonId: entry.downtimeReasonId ?? null,
        reasonName: entry.downtimeReasonId ? reasonMap.get(entry.downtimeReasonId)?.nameAr ?? 'سبب غير معروف' : 'غير محدد',
        reasonCategory: entry.downtimeReasonId ? reasonMap.get(entry.downtimeReasonId)?.category ?? 'غير مصنف' : 'غير مصنف',
        minutes: Number(entry.downtimeMinutes || 0),
        productionQuantity: Number(entry.quantityProduced || 0),
        notes: String(entry.notes || ''),
      }))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

    const downtimeDaily = new Map<string, { date: string; reasonName: string; minutes: number; occurrences: number }>();
    for (const entry of activeProd.filter((row) => Number(row.downtimeMinutes || 0) > 0)) {
      const reasonName = entry.downtimeReasonId ? reasonMap.get(entry.downtimeReasonId)?.nameAr ?? 'سبب غير محدد' : 'غير محدد';
      const key = entry.productionDate + '|' + reasonName;
      const current = downtimeDaily.get(key) ?? { date: entry.productionDate, reasonName, minutes: 0, occurrences: 0 };
      current.minutes += Number(entry.downtimeMinutes || 0);
      current.occurrences += 1;
      downtimeDaily.set(key, current);
    }

    const workerDailyPerformance = allParticipants.flatMap((part) => {
      const entry = prodMap.get(part.productionEntryId);
      const employee = empMap.get(part.employeeId);
      if (!entry || !employee) return [];
      const hours = Math.max(0, Number(part.hoursWorked ?? entry.operatingHours ?? 0) + Number(part.overtimeHours || 0));
      const targetQuantity = getEntryTargetRate(entry) * hours;
      return [{
        date: entry.productionDate,
        employeeId: employee.id,
        machineId: entry.machineId,
        shiftId: entry.shiftId,
        fullName: employee.fullName,
        roleType: employee.roleType,
        hours: Number(hours.toFixed(2)),
        overtimeHours: Number(part.overtimeHours || 0),
        // One full entry output is credited to every listed crew member.
        quantity: Number(entry.quantityProduced || 0),
        targetQuantity: Number(targetQuantity.toFixed(2)),
        targetSource: getEntryTargetSource(entry),
        bunt: Number(entry.quantityProduced || 0),
        squareMeters: Number((Number(entry.quantityProduced || 0) * Number(entry.squareMetersPerBunt || 0)).toFixed(3)),
      }];
    });

    const buntDaily = new Map<string, { date: string; totalBunt: number }>();
    for (const entry of activeProd) {
      const current = buntDaily.get(entry.productionDate) ?? { date: entry.productionDate, totalBunt: 0 };
      current.totalBunt += Number(entry.quantityProduced || 0);
      buntDaily.set(entry.productionDate, current);
    }

    const inventoryDaily = new Map<string, { date: string; transactionsCount: number; inboundQuantity: number; outboundQuantity: number; returnQuantity: number; reversalQuantity: number; inboundCount: number; outboundCount: number; returnCount: number; reversalCount: number }>();
    for (const tx of allInventoryTransactions) {
      const current = inventoryDaily.get(tx.txDate) ?? { date: tx.txDate, transactionsCount: 0, inboundQuantity: 0, outboundQuantity: 0, returnQuantity: 0, reversalQuantity: 0, inboundCount: 0, outboundCount: 0, returnCount: 0, reversalCount: 0 };
      current.transactionsCount += 1;
      if (tx.txType === 'in') { current.inboundQuantity += Number(tx.quantity || 0); current.inboundCount += 1; }
      else if (tx.txType === 'out') { current.outboundQuantity += Number(tx.quantity || 0); current.outboundCount += 1; }
      else if (tx.txType === 'return') { current.returnQuantity += Number(tx.quantity || 0); current.returnCount += 1; }
      else if (tx.txType === 'reversal') { current.reversalQuantity += Number(tx.quantity || 0); current.reversalCount += 1; }
      inventoryDaily.set(tx.txDate, current);
    }

    const materialBalances = allRawMaterials.map((material) => ({
      id: material.id, sku: material.sku, nameAr: material.nameAr, category: material.category, unit: material.unit,
      currentStock: Number(material.currentStock || 0), minStockLevel: Number(material.minStockLevel || 0),
      isLowStock: material.isActive && Number(material.currentStock || 0) <= Number(material.minStockLevel || 0),
      isActive: material.isActive,
    })).sort((a, b) => Number(b.isLowStock) - Number(a.isLowStock) || a.nameAr.localeCompare(b.nameAr, 'ar'));

    const purchaseDaily = new Map<string, { date: string; ordersCount: number; totalAmount: number; quantityOrdered: number; quantityReceived: number; pendingOrdersCount: number }>();
    const supplierNames = new Map(allSuppliers.map((supplier) => [supplier.id, supplier.nameAr]));
    const purchaseSupplierAgg = new Map<number, { supplierId: number; supplierName: string; ordersCount: number; totalAmount: number; pendingOrdersCount: number }>();
    for (const po of allPurchaseOrders.filter((row) => row.status !== 'cancelled')) {
      const current = purchaseDaily.get(po.orderDate) ?? { date: po.orderDate, ordersCount: 0, totalAmount: 0, quantityOrdered: 0, quantityReceived: 0, pendingOrdersCount: 0 };
      current.ordersCount += 1;
      current.totalAmount += Number(po.totalAmount || 0);
      if (!['received', 'cancelled'].includes(po.status)) current.pendingOrdersCount += 1;
      purchaseDaily.set(po.orderDate, current);
      const supplier = purchaseSupplierAgg.get(po.supplierId) ?? { supplierId: po.supplierId, supplierName: supplierNames.get(po.supplierId) ?? 'مورد غير معروف', ordersCount: 0, totalAmount: 0, pendingOrdersCount: 0 };
      supplier.ordersCount += 1;
      supplier.totalAmount += Number(po.totalAmount || 0);
      if (!['received', 'cancelled'].includes(po.status)) supplier.pendingOrdersCount += 1;
      purchaseSupplierAgg.set(po.supplierId, supplier);
    }
    const purchaseOrderIds = new Set(allPurchaseOrders.filter((row) => row.status !== 'cancelled').map((row) => row.id));
    const purchaseItemsByOrder = new Map<number, typeof allPurchaseOrderItems>();
    for (const item of allPurchaseOrderItems) {
      if (!purchaseOrderIds.has(item.purchaseOrderId)) continue;
      const list = purchaseItemsByOrder.get(item.purchaseOrderId) ?? [];
      list.push(item);
      purchaseItemsByOrder.set(item.purchaseOrderId, list);
    }
    for (const po of allPurchaseOrders.filter((row) => row.status !== 'cancelled')) {
      const current = purchaseDaily.get(po.orderDate);
      if (!current) continue;
      const items = purchaseItemsByOrder.get(po.id) ?? [];
      current.quantityOrdered += items.reduce((sum, item) => sum + Number(item.quantityOrdered || 0), 0);
      current.quantityReceived += items.reduce((sum, item) => sum + Number(item.quantityReceived || 0), 0);
    }
    const purchaseSupplierSummary = Array.from(purchaseSupplierAgg.values()).map((row) => ({ ...row, totalAmount: Number(row.totalAmount.toFixed(2)) })).sort((a, b) => b.totalAmount - a.totalAmount);

    const hrDaily = new Map<string, { date: string; recordsCount: number; presentCount: number; absentCount: number; lateCount: number; leaveCount: number; regularHours: number; overtimeHours: number; employeesCount: number }>();
    for (const record of allAttendanceRecords) {
      const current = hrDaily.get(record.workDate) ?? { date: record.workDate, recordsCount: 0, presentCount: 0, absentCount: 0, lateCount: 0, leaveCount: 0, regularHours: 0, overtimeHours: 0, employeesCount: 0 };
      current.recordsCount += 1;
      if (record.status === 'present') current.presentCount += 1;
      else if (record.status === 'absent') current.absentCount += 1;
      else if (record.status === 'late') current.lateCount += 1;
      else if (record.status === 'leave') current.leaveCount += 1;
      if (['present', 'late'].includes(record.status)) {
        current.regularHours += Number(record.regularHours || 0);
        current.overtimeHours += Number(record.overtimeHours || 0);
      }
      current.employeesCount += 1;
      hrDaily.set(record.workDate, current);
    }
    // Per-employee daily attendance, with production-to-attendance reconciliation.
    // Only approved production entries are used for this comparison; reversed and draft rows are excluded.
    const employeeAttendanceDaily = new Map<string, {
      date: string; employeeId: number; fullName: string; roleType: string;
      attendanceShifts: number; presentCount: number; absentCount: number; lateCount: number; leaveCount: number;
      regularHours: number; overtimeHours: number; productionShifts: number; productionWithoutAttendanceShifts: number;
    }>();
    const employeeAttendanceShiftKeys = new Set<string>();
    const dailyAttendanceKey = (employeeId: number, date: string) => employeeId + '|' + date;
    const attendanceShiftKey = (employeeId: number, date: string, shiftId: number) => employeeId + '|' + date + '|' + shiftId;

    for (const record of allAttendanceRecords) {
      const employee = empMap.get(record.employeeId);
      if (!employee) continue;
      const key = dailyAttendanceKey(record.employeeId, record.workDate);
      const current = employeeAttendanceDaily.get(key) ?? {
        date: record.workDate, employeeId: record.employeeId, fullName: employee.fullName, roleType: employee.roleType,
        attendanceShifts: 0, presentCount: 0, absentCount: 0, lateCount: 0, leaveCount: 0,
        regularHours: 0, overtimeHours: 0, productionShifts: 0, productionWithoutAttendanceShifts: 0,
      };
      if (record.status !== 'off') current.attendanceShifts += 1;
      if (record.status === 'present') {
        current.presentCount += 1;
        current.regularHours += Number(record.regularHours || 0);
        current.overtimeHours += Number(record.overtimeHours || 0);
        employeeAttendanceShiftKeys.add(attendanceShiftKey(record.employeeId, record.workDate, record.shiftId));
      } else if (record.status === 'late') {
        current.lateCount += 1;
        current.regularHours += Number(record.regularHours || 0);
        current.overtimeHours += Number(record.overtimeHours || 0);
        employeeAttendanceShiftKeys.add(attendanceShiftKey(record.employeeId, record.workDate, record.shiftId));
      } else if (record.status === 'absent') current.absentCount += 1;
      else if (record.status === 'leave') current.leaveCount += 1;
      employeeAttendanceDaily.set(key, current);
    }

    const employeeProductionShiftKeys = new Set<string>();
    const employeeProductionWithoutAttendanceKeys = new Set<string>();
    for (const participant of allParticipants) {
      const production = prodMap.get(participant.productionEntryId);
      if (!production || production.status !== 'approved') continue;
      const employee = empMap.get(participant.employeeId);
      if (!employee) continue;
      const shiftKey = attendanceShiftKey(participant.employeeId, production.productionDate, production.shiftId);
      employeeProductionShiftKeys.add(shiftKey);
      if (!employeeAttendanceShiftKeys.has(shiftKey)) employeeProductionWithoutAttendanceKeys.add(shiftKey);
    }

    for (const key of employeeProductionShiftKeys) {
      const [employeeIdText, date] = key.split('|');
      const employeeId = Number(employeeIdText);
      const employee = empMap.get(employeeId);
      if (!employee) continue;
      const dailyKey = dailyAttendanceKey(employeeId, date!);
      const current = employeeAttendanceDaily.get(dailyKey) ?? {
        date: date!, employeeId, fullName: employee.fullName, roleType: employee.roleType,
        attendanceShifts: 0, presentCount: 0, absentCount: 0, lateCount: 0, leaveCount: 0,
        regularHours: 0, overtimeHours: 0, productionShifts: 0, productionWithoutAttendanceShifts: 0,
      };
      current.productionShifts += 1;
      if (employeeProductionWithoutAttendanceKeys.has(key)) current.productionWithoutAttendanceShifts += 1;
      employeeAttendanceDaily.set(dailyKey, current);
    }
    const employeeAttendanceDailySummary = Array.from(employeeAttendanceDaily.values())
      .map((row) => ({
        ...row,
        regularHours: Number(row.regularHours.toFixed(2)),
        overtimeHours: Number(row.overtimeHours.toFixed(2)),
      }))
      .sort((a, b) => b.date.localeCompare(a.date) || a.fullName.localeCompare(b.fullName, 'ar'));

    const employeeStatusAgg = new Map<string, { roleType: string; activeCount: number; inactiveCount: number }>();
    for (const employee of allEmps) {
      const current = employeeStatusAgg.get(employee.roleType) ?? { roleType: employee.roleType, activeCount: 0, inactiveCount: 0 };
      if (employee.isActive) current.activeCount += 1;
      else current.inactiveCount += 1;
      employeeStatusAgg.set(employee.roleType, current);
    }

    res.json({
      byMachine,
      byShift,
      orderItemPerformance,
      unlinkedProductionEntries,
      workerPerformance,
      workerDailyPerformance,
      machineDailySummary: Array.from(machineDaily.values()),
      shiftDailySummary: Array.from(shiftDaily.values()),
      downtimeDailySummary: Array.from(downtimeDaily.values()),
      downtimeEntries,
      downtimeBreakdown: Array.from(downtimeAgg.values()),
      dailySummary: Array.from(dailyAgg.values()).sort((a, b) => b.date.localeCompare(a.date)),
      orderDailySummary: Array.from(orderDaily.values()).sort((a, b) => b.date.localeCompare(a.date)),
      designDailySummary: Array.from(designDaily.values()).sort((a, b) => b.date.localeCompare(a.date)),
      cuttingDailySummary: Array.from(cuttingDaily.values()).sort((a, b) => b.date.localeCompare(a.date)),
      inventoryDailySummary: Array.from(inventoryDaily.values()).map((row) => ({ ...row, inboundQuantity: Number(row.inboundQuantity.toFixed(2)), outboundQuantity: Number(row.outboundQuantity.toFixed(2)), returnQuantity: Number(row.returnQuantity.toFixed(2)), reversalQuantity: Number(row.reversalQuantity.toFixed(2)) })).sort((a, b) => b.date.localeCompare(a.date)),
      materialBalances,
      purchaseDailySummary: Array.from(purchaseDaily.values()).map((row) => ({ ...row, totalAmount: Number(row.totalAmount.toFixed(2)), quantityOrdered: Number(row.quantityOrdered.toFixed(2)), quantityReceived: Number(row.quantityReceived.toFixed(2)) })).sort((a, b) => b.date.localeCompare(a.date)),
      purchaseSupplierSummary,
      hrDailySummary: Array.from(hrDaily.values()).map((row) => ({ ...row, regularHours: Number(row.regularHours.toFixed(2)), overtimeHours: Number(row.overtimeHours.toFixed(2)) })).sort((a, b) => b.date.localeCompare(a.date)),
      employeeAttendanceDailySummary,
      employeeStatusSummary: Array.from(employeeStatusAgg.values()),
      buntDailySummary: Array.from(buntDaily.values()).sort((a, b) => b.date.localeCompare(a.date)),
      holidayDates: allHolidays.filter((holiday) => holiday.isActive).map((holiday) => holiday.holidayDate),
      importBatches: allBatches,
      maintenanceReport: {
        totalBreakdowns: maintenanceBreakdowns.length,
        openBreakdowns: maintenanceOpen.length,
        overdueBreakdowns: maintenanceOverdue.length,
        resolvedBreakdowns: maintenanceResolved.length,
        totalRecordedDowntimeMinutes: maintenanceBreakdowns.reduce((sum, record) => sum + Number(record.downtimeMinutes || 0), 0),
        averageRepairMinutes: Number(maintenanceMttrMinutes.toFixed(1)),
        machineSummary: maintenanceMachineSummary,
        categorySummary: maintenanceCategorySummary,
        records: maintenanceReportRecords,
        preventiveSchedules: {
          active: allMaintenanceSchedules.filter(schedule => schedule.isActive).length,
          overdue: allMaintenanceSchedules.filter(schedule => schedule.isActive && new Date(schedule.nextDueAt).getTime() < Date.now()).length,
          dueWithinSevenDays: allMaintenanceSchedules.filter(schedule => schedule.isActive && new Date(schedule.nextDueAt).getTime() >= Date.now() && new Date(schedule.nextDueAt).getTime() < Date.now() + 7 * 86400000).length,
        },
      },
    });
  } catch (error) {
    console.error('Reports error:', error);
    res.status(500).json({ error: 'تعذر تجهيز التقارير' });
  }
});

apiRouter.get('/imports/:batchId/rows', requireAuth, requirePermission('reports.view'), async (req: AuthRequest, res: Response) => {
  try {
    const batchId = Number(req.params.batchId);
    const rows = await db.select().from(importRows).where(eq(importRows.batchId, batchId)).orderBy(importRows.rowIndex);
    res.json(rows);
  } catch (error) {
    console.error('Fetch import rows failed:', error);
    res.status(500).json({ error: 'تعذر جلب صفوف دفعة الاستيراد' });
  }
});

apiRouter.post('/imports/excel', requireAuth, requirePermission('imports.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { fileName, sheetName, rows } = req.body;
    if (!fileName || !Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'بيانات ملف Excel فارغة أو غير صالحة' });
    }

    // Detect duplicate groups by (rawDate + machineNumber + shiftName) WITHOUT auto-deleting
    const keyCounts = new Map<string, number>();
    const normalizedRows = rows.map((r: Record<string, unknown>, idx: number) => {
      const rawDate = String(r.rawDate || r.date || '').trim();
      const machineNumber = String(r.machineNumber || r.machine || '').trim();
      const shiftName = String(r.shiftName || r.shift || '').trim();
      const parsedQuantity = Number(r.quantity ?? 0);
      const quantity = Number.isFinite(parsedQuantity) && parsedQuantity >= 0 ? parsedQuantity : 0;
      const validationErrors: string[] = [];
      const dateParts = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const dateIsValid = Boolean(dateParts && (() => {
        const year = Number(dateParts[1]);
        const month = Number(dateParts[2]);
        const day = Number(dateParts[3]);
        const parsed = new Date(Date.UTC(year, month - 1, day));
        return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
      })());
      if (!dateIsValid) validationErrors.push('تاريخ غير صالح');
      if (!/^\d+$/.test(machineNumber)) validationErrors.push('رقم ماكينة غير صالح');
      if (!['1', '2', '3', 'الوردية الأولى', 'الوردية الثانية', 'الوردية الثالثة'].includes(shiftName)) validationErrors.push('وردية غير معروفة');
      if (!Number.isFinite(parsedQuantity) || parsedQuantity < 0) validationErrors.push('كمية غير صالحة');
      const key = `${rawDate}|${machineNumber}|${shiftName}`;
      keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
      return {
        rowIndex: idx + 1,
        rawDate,
        machineNumber,
        shiftName,
        weaverNames: String(r.weaverNames || '').trim(),
        assistantNames: String(r.assistantNames || '').trim(),
        quantity,
        validationErrors,
        duplicateGroupKey: key,
        rawPayload: JSON.stringify({ ...r, validationErrors }),
      };
    });

    const duplicateGroupsCount = Array.from(keyCounts.values()).filter((c) => c > 1).length;
    const totalImportedQuantity = normalizedRows.reduce((s, r) => s + r.quantity, 0);
    const hasRowsForReview = normalizedRows.some((r) => r.validationErrors.length > 0);
    const batchNumber = `IMP-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;

    const createdBatch = await db.transaction(async (tx) => {
      const [batch] = await tx
        .insert(importBatches)
        .values({
          batchNumber,
          fileName: String(fileName),
          sheetName: String(sheetName || 'سجل الإنتاج'),
          totalRows: normalizedRows.length,
          validRows: normalizedRows.filter((r) => r.validationErrors.length === 0).length,
          duplicateGroupsCount,
          totalImportedQuantity: Number(totalImportedQuantity.toFixed(2)),
          status: duplicateGroupsCount > 0 || hasRowsForReview ? 'preview' : 'imported',
          importedByUid: req.authContext!.uid,
        })
        .returning();

      const rowsToInsert = normalizedRows.map((r) => {
        const isDup = (keyCounts.get(r.duplicateGroupKey) ?? 0) > 1;
        return {
          batchId: batch!.id,
          rowIndex: r.rowIndex,
          rawDate: r.rawDate,
          machineNumber: r.machineNumber,
          shiftName: r.shiftName,
          weaverNames: r.weaverNames,
          assistantNames: r.assistantNames,
          quantity: r.quantity,
          duplicateGroupKey: r.duplicateGroupKey,
          isDuplicate: isDup,
          reviewStatus: isDup || r.validationErrors.length > 0 ? 'pending_review' : 'accepted',
          rawPayload: r.rawPayload,
        };
      });

      // Insert in chunks to avoid parameter limits on large Excel imports (e.g. 3,807 rows)
      for (let i = 0; i < rowsToInsert.length; i += 250) {
        await tx.insert(importRows).values(rowsToInsert.slice(i, i + 250));
      }

      return batch!;
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'EXCEL_IMPORT',
      tableName: 'import_batches',
      recordId: createdBatch.id,
      summaryAr: `استيراد دفعة Excel (${fileName}): ${normalizedRows.length} صف — ${duplicateGroupsCount} مجموعة مكررة قيد المراجعة`,
      afterData: createdBatch,
    });

    res.status(201).json(createdBatch);
  } catch (error) {
    console.error('Excel import failed:', error);
    res.status(500).json({ error: 'تعذر حفظ دفعة استيراد Excel' });
  }
});

apiRouter.post('/imports/:batchId/commit', requireAuth, requirePermission('imports.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const batchId = Number(req.params.batchId);
    if (!Number.isInteger(batchId) || batchId <= 0) return res.status(400).json({ error: 'رقم دفعة الاستيراد غير صالح' });

    const result = await db.transaction(async (tx) => {
      const [batch] = await tx.select().from(importBatches).where(eq(importBatches.id, batchId));
      if (!batch) throw new Error('دفعة الاستيراد غير موجودة');
      const rows = await tx.select().from(importRows).where(eq(importRows.batchId, batchId)).orderBy(importRows.rowIndex);
      const acceptedRows = rows.filter((row) => row.reviewStatus === 'accepted');
      if (!acceptedRows.length) throw new Error('لا توجد صفوف مقبولة جاهزة للترحيل');
      const [allMachines, allShifts, allEmployees, oldOrders, existingProductionRows] = await Promise.all([
        tx.select().from(machines),
        tx.select().from(shifts),
        tx.select().from(employees),
        tx.select().from(orders).where(eq(orders.orderNumber, 'OLD')),
        tx.select({
          productionDate: productionEntries.productionDate,
          machineId: productionEntries.machineId,
          shiftId: productionEntries.shiftId,
          sourceImportRowId: productionEntries.sourceImportRowId,
          sourceImportPayload: productionEntries.sourceImportPayload,
          quantityProduced: productionEntries.quantityProduced,
          status: productionEntries.status,
        }).from(productionEntries).where(sql`${productionEntries.status} <> 'reversed'`),
      ]);
      const oldOrder = oldOrders[0];
      if (!oldOrder) throw new Error('طلبية OLD غير موجودة؛ أوقفنا الترحيل لحماية سجلات الإنتاج');
      const machineMap = new Map(allMachines.map((m) => [m.machineNumber, m]));
      const shiftMap = new Map<string, typeof allShifts[number]>();
      for (const shift of allShifts) {
        shiftMap.set(shift.code, shift);
        shiftMap.set(shift.nameAr, shift);
        const match = shift.code.match(/(\d+)$/);
        if (match) shiftMap.set(match[1]!, shift);
      }

      // Resolve exact names within the requested role first. A duplicate full name
      // across weaver/assistant roles must never shadow the correct role-specific record.
      const employeeMap = new Map(allEmployees.map((employee) => [
        employee.roleType + ':' + employee.fullName.trim(),
        employee,
      ]));
      const savedAliases = await tx.select().from(employeeNameAliases);
      const employeeAliases = new Map<string, number | null>();
      for (const alias of savedAliases) {
        const key = alias.roleType + ':' + normalizeEmployeeAliasName(alias.normalizedName);
        const previous = employeeAliases.get(key);
        if (previous !== undefined && previous !== alias.employeeId) employeeAliases.set(key, null);
        else employeeAliases.set(key, alias.employeeId);
      }
      const resolveEmployee = (name: string, roleType: 'weaver' | 'assistant') => {
        const exact = employeeMap.get(roleType + ':' + name.trim());
        if (exact) return exact;
        const aliasEmployeeId = employeeAliases.get(roleType + ':' + normalizeEmployeeAliasName(name));
        if (!aliasEmployeeId) return undefined;
        return allEmployees.find((candidate) => candidate.id === aliasEmployeeId && candidate.roleType === roleType);
      };

      const importedIds = new Set(existingProductionRows
        .filter((row) => row.sourceImportRowId !== null)
        .map((row) => Number(row.sourceImportRowId)));
      const existingCounts = new Map<string, { imported: number; manual: number }>();
      const importedFingerprints = new Map<string, Map<string, number>>();

      for (const existing of existingProductionRows) {
        const key = existing.productionDate + '|' + existing.machineId + '|' + existing.shiftId;
        const count = existingCounts.get(key) ?? { imported: 0, manual: 0 };
        if (existing.sourceImportRowId !== null) {
          count.imported += 1;
          const payload = parseProductionImportPayload(existing.sourceImportPayload);
          const existingFingerprint = fingerprintProductionImportRow(
            existing.productionDate,
            existing.machineId,
            existing.shiftId,
            Number(payload.quantity ?? existing.quantityProduced),
            payload.weaverNames,
            payload.assistantNames,
          );
          const byFingerprint = importedFingerprints.get(key) ?? new Map<string, number>();
          byFingerprint.set(existingFingerprint, (byFingerprint.get(existingFingerprint) ?? 0) + 1);
          importedFingerprints.set(key, byFingerprint);
        } else {
          count.manual += 1;
        }
        existingCounts.set(key, count);
      }

      const pending: Array<{ row: typeof rows[number]; machine: typeof allMachines[number]; shift: typeof allShifts[number]; weaverIds: number[]; assistantIds: number[] }> = [];
      const errors: string[] = [];
      const manualOccurrenceCounts = new Map<string, number>();
      let alreadyImported = 0;
      for (const row of rows) {
        const machine = machineMap.get(row.machineNumber);
        const shift = shiftMap.get(row.shiftName);
        const quantity = Number(row.quantity);
        const dateIsValid = /^\d{4}-\d{2}-\d{2}$/.test(row.rawDate);
        if (!dateIsValid || !machine || !shift || !Number.isFinite(quantity) || quantity < 0) {
          if (row.reviewStatus === 'accepted') {
            errors.push('صف ' + row.rowIndex + ': التاريخ أو الماكينة أو الوردية أو الكمية غير صالحة');
          }
          continue;
        }

        const naturalKey = row.rawDate + '|' + machine.id + '|' + shift.id;
        const existing = existingCounts.get(naturalKey) ?? { imported: 0, manual: 0 };
        const rowFingerprint = fingerprintProductionImportRow(
          row.rawDate,
          machine.id,
          shift.id,
          quantity,
          row.weaverNames,
          row.assistantNames,
        );

        // Re-upload idempotency uses the row's actual contents, not just the
        // date/machine/shift key. A corrected quantity or participant list must
        // not be silently mistaken for an already-imported row.
        const matchingFingerprints = importedFingerprints.get(naturalKey);
        const alreadyPresentByContent = matchingFingerprints
          ? consumeMatchingFingerprint(matchingFingerprints, rowFingerprint)
          : false;
        if (importedIds.has(row.id) || alreadyPresentByContent) {
          if (row.reviewStatus === 'accepted') alreadyImported += 1;
          continue;
        }
        if (row.reviewStatus !== 'accepted') continue;

        const manualOccurrence = (manualOccurrenceCounts.get(naturalKey) ?? 0) + 1;
        manualOccurrenceCounts.set(naturalKey, manualOccurrence);
        if (manualOccurrence <= existing.manual) {
          errors.push('صف ' + row.rowIndex + ': يوجد سجل إنتاج يدوي لنفس التاريخ والماكينة والوردية؛ راجعه قبل ترحيل نسخة الملف');
          continue;
        }

        const splitNames = (value: string | null) => Array.from(new Set(
          splitProductionImportNames(value).filter((name) => !isPlaceholderEmployeeName(name))
        ));
        const weaverNames = splitNames(row.weaverNames);
        const assistantNames = splitNames(row.assistantNames);
        const weaverIds: number[] = [];
        const assistantIds: number[] = [];
        for (const name of weaverNames) {
          const employee = resolveEmployee(name, 'weaver');
          if (!employee) errors.push('صف ' + row.rowIndex + ': النساج غير مطابق لقائمة النساجين أو نوعه غير صحيح: ' + name);
          else weaverIds.push(employee.id);
        }
        for (const name of assistantNames) {
          const employee = resolveEmployee(name, 'assistant');
          if (!employee) errors.push('صف ' + row.rowIndex + ': المساعد غير مطابق لقائمة المساعدين أو نوعه غير صحيح: ' + name);
          else assistantIds.push(employee.id);
        }
        pending.push({ row, machine, shift, weaverIds, assistantIds });
      }
      if (errors.length) throw new Error('تعذر ترحيل الدفعة قبل حل الأسماء/البيانات التالية: ' + errors.slice(0, 12).join(' | '));
      let insertedCount = 0;
      for (const item of pending) {
        const { row, machine, shift } = item;
        const entryNumber = 'H-' + row.rawDate.replace(/-/g, '') + '-M' + machine.machineNumber + '-R' + String(row.id).padStart(6, '0');
        const [entry] = await tx.insert(productionEntries).values({
          entryNumber,
          productionDate: row.rawDate,
          machineId: machine.id,
          shiftId: shift.id,
          orderId: oldOrder.id,
          quantityProduced: Number(row.quantity),
          unit: 'بنط',
          operatingHours: Number(shift.durationHours),
          downtimeMinutes: 0,
          status: 'approved',
          isDuplicateCandidate: row.isDuplicate,
          duplicateGroupKey: row.duplicateGroupKey,
          notes: 'مستورد من ' + batch.fileName + ' — الصف ' + row.rowIndex + (item.weaverIds.length ? '' : ' — بدون نساج حسب السجل الأصلي'),
          createdByUid: req.authContext!.uid,
          approvedByUid: req.authContext!.uid,
          approvedAt: new Date(),
          sourceImportRowId: row.id,
          sourceImportPayload: JSON.parse(row.rawPayload || '{}'),
        }).returning();
        const participants = [
          ...item.weaverIds.map((employeeId) => ({ productionEntryId: entry!.id, employeeId, participantRole: 'weaver', hoursWorked: Number(shift.durationHours), overtimeHours: 0, shareRatio: 1, attributedQuantity: Number(row.quantity), attributedBunt: Number(row.quantity), notes: 'ترحيل تاريخي — كامل إنتاج الماكينة يُحتسب لكل مشارك' })),
          ...item.assistantIds.map((employeeId) => ({ productionEntryId: entry!.id, employeeId, participantRole: 'assistant', hoursWorked: Number(shift.durationHours), overtimeHours: 0, shareRatio: 1, attributedQuantity: Number(row.quantity), attributedBunt: Number(row.quantity), notes: 'ترحيل تاريخي — كامل إنتاج الماكينة يُحتسب لكل مشارك' })),
        ];
        if (participants.length) await tx.insert(productionParticipants).values(participants);
        insertedCount += 1;
      }
      const hasUnresolvedReview = rows.some((row) => row.reviewStatus === 'pending_review' || row.reviewStatus === 'flagged');
      await tx.update(importBatches).set({ status: hasUnresolvedReview ? 'preview' : 'reconciled' }).where(eq(importBatches.id, batchId));
      return {
        insertedCount,
        alreadyImported,
        acceptedRows: acceptedRows.length,
        pendingReviewRows: rows.length - acceptedRows.length,
      };
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'COMMIT_IMPORT_BATCH',
      tableName: 'import_batches',
      recordId: batchId,
      summaryAr: 'ترحيل دفعة الإنتاج #' + batchId + ' إلى سجل الإنتاج: ' + result.insertedCount + ' صف',
      afterData: result,
    });
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Commit import batch failed:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'تعذر ترحيل دفعة الاستيراد' });
  }
});

apiRouter.patch('/imports/rows/:id/review', requireAuth, requirePermission('imports.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { reviewStatus } = req.body;
    if (!['accepted', 'flagged', 'pending_review'].includes(reviewStatus)) {
      return res.status(400).json({ error: 'حالة المراجعة غير صالحة' });
    }
    const updated = await db
      .update(importRows)
      .set({ reviewStatus })
      .where(eq(importRows.id, id))
      .returning();

    if (!updated[0]) return res.status(404).json({ error: 'الصف غير موجود' });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'REVIEW_IMPORT_ROW',
      tableName: 'import_rows',
      recordId: id,
      summaryAr: `مراجعة صف الاستيراد #${id} إلى ${reviewStatus}`,
      afterData: updated[0],
    });

    res.json(updated[0]);
  } catch (error) {
    console.error('Review import row failed:', error);
    res.status(500).json({ error: 'تعذر تحديث مراجعة الصف' });
  }
});

// 12. Users, Roles & Audit Logs
apiRouter.get('/users', requireAuth, requirePermission('users.manage'), async (_req: AuthRequest, res: Response) => {
  try {
    const [allProfiles, allRoles, allUserRoles, allPerms, allRolePerms, allUserOverrides] = await Promise.all([
      db.select().from(profiles).orderBy(profiles.id),
      db.select().from(appRoles).orderBy(appRoles.id),
      db.select().from(userRoles),
      db.select().from(permissions).orderBy(permissions.id),
      db.select().from(rolePermissions),
      db.select().from(userPermissionOverrides),
    ]);

    const roleMap = new Map(allRoles.map((r) => [r.id, r]));
    const usersWithRoles = allProfiles.map((p) => {
      const ur = allUserRoles.find((u) => u.profileId === p.id);
      const role = ur ? roleMap.get(ur.roleId) : undefined;
      return {
        ...p,
        roleCode: role?.code ?? 'viewer',
        roleNameAr: role?.nameAr ?? 'مراقب (للقراءة فقط)',
      };
    });

    res.json({
      users: usersWithRoles,
      roles: allRoles,
      permissions: allPerms,
      rolePermissions: allRolePerms,
      userPermissionOverrides: allUserOverrides,
    });
  } catch (error) {
    console.error('Fetch users failed:', error);
    res.status(500).json({ error: 'تعذر جلب المستخدمين والصلاحيات' });
  }
});

apiRouter.patch('/roles/:roleId/permissions/:permissionId', requireAuth, requirePermission('users.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const roleId = Number(req.params.roleId);
    const permissionId = Number(req.params.permissionId);
    const enabled = req.body?.enabled;
    if (!Number.isInteger(roleId) || !Number.isInteger(permissionId) || typeof enabled !== 'boolean') {
      return res.status(400).json({ error: 'بيانات الصلاحية غير صالحة' });
    }
    const [role] = await db.select().from(appRoles).where(eq(appRoles.id, roleId));
    const [permission] = await db.select().from(permissions).where(eq(permissions.id, permissionId));
    if (!role || !permission) return res.status(404).json({ error: 'الدور أو الصلاحية غير موجودة' });
    if (role.code === 'admin') return res.status(403).json({ error: 'صلاحيات مدير النظام الأساسية غير قابلة للتعديل' });
    if (permission.code === 'users.manage') return res.status(403).json({ error: 'إدارة المستخدمين لا يمكن منحها لدور آخر' });

    const [existing] = await db.select().from(rolePermissions).where(and(
      eq(rolePermissions.roleId, roleId),
      eq(rolePermissions.permissionId, permissionId),
    ));
    if (enabled && !existing) {
      await db.insert(rolePermissions).values({ roleId, permissionId });
    } else if (!enabled && existing) {
      await db.delete(rolePermissions).where(eq(rolePermissions.id, existing.id));
    }
    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'UPDATE',
      tableName: 'role_permissions',
      recordId: existing?.id ?? `${roleId}:${permissionId}`,
      summaryAr: `${enabled ? 'منح' : 'إلغاء'} صلاحية "${permission.nameAr}" للدور "${role.nameAr}"`,
      beforeData: { enabled: Boolean(existing) },
      afterData: { enabled },
    });
    res.json({ roleId, permissionId, enabled });
  } catch (error) {
    console.error('Update role permission failed:', error);
    res.status(500).json({ error: 'تعذر تحديث صلاحية الدور' });
  }
});

apiRouter.patch('/users/:profileId/permissions/:permissionId', requireAuth, requirePermission('users.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const profileId = Number(req.params.profileId);
    const permissionId = Number(req.params.permissionId);
    const effect = req.body?.effect;
    const reason = String(req.body?.reason || '');
    if (!Number.isInteger(profileId) || !Number.isInteger(permissionId) || !['allow', 'deny', 'inherit'].includes(effect)) {
      return res.status(400).json({ error: 'بيانات صلاحية المستخدم غير صالحة' });
    }
    const [targetProfile] = await db.select().from(profiles).where(eq(profiles.id, profileId));
    const [permission] = await db.select().from(permissions).where(eq(permissions.id, permissionId));
    if (!targetProfile || !permission) return res.status(404).json({ error: 'المستخدم أو الصلاحية غير موجودة' });
    if (permission.code === 'users.manage') return res.status(403).json({ error: 'إدارة المستخدمين لا يمكن تفويضها لمستخدم آخر' });
    const [targetRole] = await db.select({ code: appRoles.code }).from(userRoles)
      .innerJoin(appRoles, eq(userRoles.roleId, appRoles.id)).where(eq(userRoles.profileId, profileId));
    if (targetRole?.code === 'admin') return res.status(403).json({ error: 'لا يمكن تقييد صلاحيات مدير النظام من هذه الشاشة' });

    const [before] = await db.select().from(userPermissionOverrides).where(and(
      eq(userPermissionOverrides.profileId, profileId),
      eq(userPermissionOverrides.permissionId, permissionId),
    ));
    await db.transaction(async (tx) => {
      await tx.delete(userPermissionOverrides).where(and(
        eq(userPermissionOverrides.profileId, profileId),
        eq(userPermissionOverrides.permissionId, permissionId),
      ));
      if (effect !== 'inherit') {
        await tx.insert(userPermissionOverrides).values({
          profileId, permissionId, effect, reason,
          assignedByUid: req.authContext!.uid,
          updatedAt: new Date(),
        });
      }
    });
    await writeAuditLog({
      actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole,
      action: 'UPDATE_USER_PERMISSION', tableName: 'user_permission_overrides',
      recordId: profileId + ':' + permissionId,
      summaryAr: 'تعديل صلاحية ' + permission.nameAr + ' للمستخدم ' + targetProfile.email,
      beforeData: before || { effect: 'inherit' }, afterData: { effect, reason },
    });
    res.json({ profileId, permissionId, effect, reason });
  } catch (error) {
    console.error('Update user permission failed:', error);
    res.status(500).json({ error: 'تعذر تحديث صلاحية المستخدم' });
  }
});

apiRouter.patch('/users/:profileId', requireAuth, requirePermission('users.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.profileId);
    const [existing] = await db.select().from(profiles).where(eq(profiles.id, id));
    if (!existing) return res.status(404).json({ error: 'المستخدم غير موجود' });
    const { fullName, phone, isActive } = req.body || {};
    if (fullName !== undefined && !String(fullName).trim()) return res.status(400).json({ error: 'اسم المستخدم مطلوب' });
    const [updated] = await db.update(profiles).set({
      fullName: fullName !== undefined ? String(fullName).trim() : existing.fullName,
      phone: phone !== undefined ? String(phone) : existing.phone,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
      updatedAt: new Date(),
    }).where(eq(profiles.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'profiles', recordId: id, summaryAr: 'تعديل بيانات المستخدم ' + existing.email, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update user profile failed:', error);
    res.status(500).json({ error: 'تعذر تحديث بيانات المستخدم' });
  }
});

apiRouter.patch('/roles/:roleId', requireAuth, requirePermission('users.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.roleId);
    const [existing] = await db.select().from(appRoles).where(eq(appRoles.id, id));
    if (!existing) return res.status(404).json({ error: 'الدور غير موجود' });
    const { nameAr, description } = req.body || {};
    if (nameAr !== undefined && !String(nameAr).trim()) return res.status(400).json({ error: 'اسم الدور مطلوب' });
    const [updated] = await db.update(appRoles).set({
      nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
      description: description !== undefined ? String(description) : existing.description,
    }).where(eq(appRoles.id, id)).returning();
    await writeAuditLog({ actorUid: req.authContext!.uid, actorEmail: req.authContext!.email, actorRole: req.authContext!.actualRole, action: 'UPDATE', tableName: 'app_roles', recordId: id, summaryAr: 'تعديل بيانات الدور ' + existing.nameAr, beforeData: existing, afterData: updated });
    res.json(updated);
  } catch (error) {
    console.error('Update role failed:', error);
    res.status(500).json({ error: 'تعذر تحديث بيانات الدور' });
  }
});

apiRouter.patch('/users/:profileId/role', requireAuth, requirePermission('users.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const profileId = Number(req.params.profileId);
    const { roleCode } = req.body as { roleCode: RoleCode };
    const [targetProfile] = await db.select().from(profiles).where(eq(profiles.id, profileId));
    const [targetRole] = await db.select().from(appRoles).where(eq(appRoles.code, roleCode));
    if (!targetProfile || !targetRole) {
      return res.status(400).json({ error: 'المستخدم أو الدور غير موجود' });
    }

    await db.transaction(async (tx) => {
      const existing = await tx.select().from(userRoles).where(eq(userRoles.profileId, profileId));
      if (existing[0]) {
        await tx
          .update(userRoles)
          .set({ roleId: targetRole.id, assignedByUid: req.authContext!.uid, assignedAt: new Date() })
          .where(eq(userRoles.profileId, profileId));
      } else {
        await tx.insert(userRoles).values({
          profileId,
          roleId: targetRole.id,
          assignedByUid: req.authContext!.uid,
        });
      }
    });

    await writeAuditLog({
      actorUid: req.authContext!.uid,
      actorEmail: req.authContext!.email,
      actorRole: req.authContext!.actualRole,
      action: 'ASSIGN_ROLE',
      tableName: 'user_roles',
      recordId: profileId,
      summaryAr: `تعيين دور "${targetRole.nameAr}" للمستخدم ${targetProfile.email}`,
      afterData: { profileId, roleCode },
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Assign role failed:', error);
    res.status(500).json({ error: 'تعذر تحديث دور المستخدم' });
  }
});

apiRouter.get('/audit-logs', requireAuth, requirePermission('audit.view'), async (_req: AuthRequest, res: Response) => {
  try {
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(200);
    res.json(logs);
  } catch (error) {
    console.error('Fetch audit logs failed:', error);
    res.status(500).json({ error: 'تعذر جلب سجل التدقيق' });
  }
});
