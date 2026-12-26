import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, CheckCircle2, Download } from 'lucide-react';
import { downloadDataImage, downloadWorkbook, printWorkbookReport } from '../lib/exportImage.ts';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';
import { normalizeStoryColorCode, normalizeStoryDesignCode, resolveStorySize } from '../server/story-calculations.ts';

interface ReportsPayload {
  byMachine: Array<{ machineNumber: string; status: string; entriesCount: number; totalQuantity: number; targetQuantity: number; efficiency: number; totalSquareMeters: number; operatingHours: number; downtimeMinutes: number }>;
  byShift: Array<{ shiftName: string; durationHours: number; targetBunt: number; entriesCount: number; totalQuantity: number; targetQuantity: number; efficiency: number; totalSquareMeters: number; totalBunt: number; avgBuntPerShift: number }>;
  orderItemPerformance: Array<{ orderId: number; orderNumber: string; orderDate: string; customerId: number; customerName: string; itemId: number; productName: string; carpetType: string; size: string; colors: string; designCode: string; designName: string; drawingGear: string; orderedQuantity: number; targetSquareMeters: number; actualBunt: number; actualSquareMeters: number; remainingSquareMeters: number; completionPercent: number; storyLinked: boolean; cutRowsNeedReview: number; cutRows: Array<{ id: number; fileName: string; sheetName: string; designCode: string; colorCode: string; drawingCode: string; sizeCode: string; scheduleKey: string; linearMeters: number | null; adjustedCount: number; areaCalculated: boolean; squareMeters: number; scheduleLength: number }>; productionEntries: Array<{ id: number; entryNumber: string; productionDate: string; machineNumber: string; shiftName: string; quantityProduced: number; storyFileName: string; status: string }> }>;
  unlinkedProductionEntries: Array<{ id: number; entryNumber: string; productionDate: string; machineNumber: string; shiftName: string; quantityProduced: number; storyFileName: string; orderId: number | null; orderNumber: string; orderItemId: number | null; status: string; reason: string }>;
  workerPerformance: Array<{
    employeeId: number;
    fullName: string;
    roleType: string;
    entriesCount: number;
    machinesWorkedCount: number;
    totalHours: number;
    targetQuantity: number;
    efficiency: number;
    overtimeHours: number;
    attributedQuantity: number;
    attributedBunt: number;
    attributedSquareMeters: number;
    squareMetersPerHour: number;
    buntPerHour: number;
    quantityPerHour: number;
  }>;
  workerDailyPerformance: Array<{ date: string; employeeId: number; machineId: number; shiftId: number; fullName: string; roleType: string; hours: number; overtimeHours: number; quantity: number; targetQuantity: number; targetSource: string; bunt: number; squareMeters: number }>;
  machineDailySummary: Array<{ date: string; machineId: number; machineNumber: string; entriesCount: number; totalQuantity: number; targetQuantity: number; totalSquareMeters: number; operatingHours: number; downtimeMinutes: number }>;
  shiftDailySummary: Array<{ date: string; shiftId: number; shiftName: string; durationHours: number; targetBunt: number; entriesCount: number; totalQuantity: number; targetQuantity: number; totalBunt: number; totalSquareMeters: number }>;
  downtimeDailySummary: Array<{ date: string; reasonName: string; minutes: number; occurrences: number }>;
  orderDailySummary: Array<{ date: string; ordersCount: number; itemCount: number; orderedQuantity: number }>;
  designDailySummary: Array<{ date: string; designsCount: number }>;
  cuttingDailySummary: Array<{ date: string; entriesCount: number; cutQuantity: number; wasteQuantity: number }>;
  buntDailySummary: Array<{ date: string; totalBunt: number }>;
  inventoryDailySummary: Array<{ date: string; transactionsCount: number; inboundQuantity: number; outboundQuantity: number; returnQuantity: number; reversalQuantity: number; inboundCount: number; outboundCount: number; returnCount: number; reversalCount: number }>;
  materialBalances: Array<{ id: number; sku: string; nameAr: string; category: string; unit: string; currentStock: number; minStockLevel: number; isLowStock: boolean; isActive: boolean }>;
  purchaseDailySummary: Array<{ date: string; ordersCount: number; totalAmount: number; quantityOrdered: number; quantityReceived: number; pendingOrdersCount: number }>;
  purchaseSupplierSummary: Array<{ supplierId: number; supplierName: string; ordersCount: number; totalAmount: number; pendingOrdersCount: number }>;
  hrDailySummary: Array<{ date: string; recordsCount: number; presentCount: number; absentCount: number; lateCount: number; leaveCount: number; regularHours: number; overtimeHours: number; employeesCount: number }>;
  employeeAttendanceDailySummary: Array<{
    date: string; employeeId: number; fullName: string; roleType: string;
    attendanceShifts: number; presentCount: number; absentCount: number; lateCount: number; leaveCount: number;
    regularHours: number; overtimeHours: number; productionShifts: number; productionWithoutAttendanceShifts: number;
  }>;
  employeeStatusSummary: Array<{ roleType: string; activeCount: number; inactiveCount: number }>;
  holidayDates: string[];
  downtimeBreakdown: Array<{ reasonName: string; minutes: number; occurrences: number }>;
  downtimeEntries: Array<{ id: number; entryNumber: string; date: string; machineId: number; machineNumber: string; shiftId: number; shiftName: string; reasonId: number | null; reasonName: string; reasonCategory: string; minutes: number; productionQuantity: number; notes: string }>;
  maintenanceReport: {
    totalBreakdowns: number; openBreakdowns: number; overdueBreakdowns: number; resolvedBreakdowns: number;
    totalRecordedDowntimeMinutes: number; averageRepairMinutes: number;
    machineSummary: Array<{ machineId:number; machineNumber:string; breakdownCount:number; openCount:number; resolvedCount:number; downtimeMinutes:number; averageRepairMinutes:number; averageOperatingHoursBetweenBreakdowns:number|null }>;
    categorySummary: Array<{ category:string; count:number; downtimeMinutes:number }>;
    records: Array<{ id:number; machineId:number; machineNumber:string; recordType:string; category:string; status:string; reportedAt:string; startedAt:string|null; completedAt:string|null; description:string; actionTaken:string; spareParts:string; downtimeMinutes:number; repairElapsedMinutes:number|null }>;
    preventiveSchedules: { active:number; overdue:number; dueWithinSevenDays:number };
  };

  dailySummary: Array<{ date: string; entriesCount: number; totalQuantity: number; totalBunt: number; totalSquareMeters: number }>;
  importBatches: Array<{
    id: number;
    batchNumber: string;
    fileName: string;
    sheetName: string;
    totalRows: number;
    validRows: number;
    duplicateGroupsCount: number;
    totalImportedQuantity: number;
    status: string;
  }>;
}

interface ImportRowItem {
  id: number;
  rowIndex: number;
  rawDate: string;
  machineNumber: string;
  shiftName: string;
  weaverNames: string;
  assistantNames: string;
  quantity: number;
  duplicateGroupKey: string;
  isDuplicate: boolean;
  reviewStatus: string;
}

export function ReportsImportView() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<ReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'workers' | 'machines' | 'downtime' | 'maintenance' | 'daily' | 'orders' | 'inventory' | 'purchases' | 'hr' | 'import'>('workers');

  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [batchRows, setBatchRows] = useState<ImportRowItem[]>([]);
  const [importing, setImporting] = useState(false);
  const [reportPeriod, setReportPeriod] = useState<'day' | 'week' | 'month' | 'year' | 'custom'>('month');
  const [reportDate, setReportDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [customReportFrom, setCustomReportFrom] = useState(new Date().toLocaleDateString('en-CA'));
  const [customReportTo, setCustomReportTo] = useState(new Date().toLocaleDateString('en-CA'));
  const [workerMachineFilter, setWorkerMachineFilter] = useState('all');
  const [orderCustomerFilter, setOrderCustomerFilter] = useState('all');
  const [workerShiftFilter, setWorkerShiftFilter] = useState('all');
  const [expandedOrderItemId, setExpandedOrderItemId] = useState<number | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<ReportsPayload>('/api/reports');
      setData(res);
      if (res.dailySummary[0]?.date) setReportDate(res.dailySummary[0].date);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل التقارير');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const loadBatchRows = async (batchId: number) => {
    try {
      setSelectedBatchId(batchId);
      const rows = await apiFetch<ImportRowItem[]>(`/api/imports/${batchId}/rows`);
      setBatchRows(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر جلب صفوف الدفعة');
    }
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setImporting(true);
      setError(null);
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
      const preferredSheet = workbook.SheetNames.includes('سجل الإنتاج') ? 'سجل الإنتاج' : workbook.SheetNames[0]!;
      const sheet = workbook.Sheets[preferredSheet]!;
      // The factory workbook has a title in row 1 and the actual column headers in row 2.
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { range: 1, defval: '', raw: true });

      const toIsoDate = (value: unknown): string => {
        if (value instanceof Date && !Number.isNaN(value.getTime())) return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
        if (typeof value === 'number' && Number.isFinite(value)) {
          const parsed = XLSX.SSF.parse_date_code(value);
          if (parsed) return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
        }
        const raw = String(value ?? '').trim();
        if (/^\d{4}-\d{1,2}-\d{1,2}/.test(raw)) {
          const [year, month, day] = raw.slice(0, 10).split('-');
          return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
        }
        const dmy = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
        if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
        return '';
      };

      const mapped = json.map((row) => {
        const assistantNames = [
          row['المساعد الأول'] ?? row['المساعد'] ?? row['المساعدين'] ?? row['Assistant'],
          row['المساعد الثاني'] ?? row['Assistant 2'],
        ].map((name) => String(name ?? '').trim()).filter(Boolean);
        return {
          rawDate: toIsoDate(row['التاريخ'] ?? row['Date'] ?? row['date']),
          machineNumber: String(row['الماكينة'] ?? row['رقم الماكينة'] ?? row['Machine'] ?? row['machine'] ?? '').trim(),
          shiftName: String(row['الوردية'] ?? row['Shift'] ?? row['shift'] ?? '').trim(),
          weaverNames: String(row['النساج'] ?? row['النساجين'] ?? row['Weaver'] ?? '').trim(),
          assistantNames: [...new Set(assistantNames)].join('، '),
          quantity: Number(row['الإنتاج'] ?? row['الكمية'] ?? row['Quantity'] ?? row['quantity'] ?? 0) || 0,
        };
      }).filter((row) => row.rawDate || row.machineNumber || row.shiftName || row.weaverNames || row.assistantNames || row.quantity !== 0);

      const batch = await apiFetch<{ id: number }>('/api/imports/excel', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, sheetName: preferredSheet, rows: mapped }),
      });

      await load();
      await loadBatchRows(batch.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر قراءة أو استيراد ملف Excel');
    } finally {
      setImporting(false);
    }
  };

  const handleCommitBatch = async () => {
    if (selectedBatchId === null || !window.confirm('سيتم ترحيل كل الصفوف المقبولة فقط إلى سجل الإنتاج وربطها بطلبية OLD. الصفوف ذات الأسماء غير المطابقة ستوقف العملية دون ترحيل جزئي. هل تريد المتابعة؟')) return;
    try {
      setImporting(true);
      setError(null);
      await apiFetch('/api/imports/' + selectedBatchId + '/commit', { method: 'POST' });
      await load();
      await loadBatchRows(selectedBatchId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر ترحيل صفوف الدفعة إلى الإنتاج');
    } finally {
      setImporting(false);
    }
  };

  const handleReviewRow = async (rowId: number, reviewStatus: 'accepted' | 'flagged') => {
    try {
      await apiFetch(`/api/imports/rows/${rowId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ reviewStatus }),
      });
      if (selectedBatchId) await loadBatchRows(selectedBatchId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث المراجعة');
    }
  };

  const periodBounds = (() => {
    const anchor = new Date(reportDate + 'T00:00:00');
    const start = new Date(anchor);
    const end = new Date(anchor);
    if (reportPeriod === 'week') { const offset = (anchor.getDay() + 6) % 7; start.setDate(anchor.getDate() - offset); end.setDate(start.getDate() + 6); }
    else if (reportPeriod === 'month') { start.setDate(1); end.setMonth(anchor.getMonth() + 1, 0); }
    else if (reportPeriod === 'year') { start.setMonth(0, 1); end.setMonth(11, 31); }
    const iso = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return reportPeriod === 'custom' ? { from: customReportFrom, to: customReportTo } : { from: iso(start), to: iso(end) };
  })();
  const previousPeriodBounds = (() => {
    const currentStart = new Date(periodBounds.from + 'T00:00:00');
    const previousEnd = new Date(currentStart);
    previousEnd.setDate(previousEnd.getDate() - 1);
    const previousStart = new Date(previousEnd);
    if (reportPeriod === 'week') previousStart.setDate(previousStart.getDate() - 6);
    else if (reportPeriod === 'month') previousStart.setDate(1);
    else if (reportPeriod === 'year') previousStart.setMonth(0, 1);
    else if (reportPeriod === 'custom') {
      const rangeDays = Math.max(1, Math.round((new Date(periodBounds.to + 'T00:00:00').getTime() - currentStart.getTime()) / 86400000) + 1);
      previousStart.setDate(previousEnd.getDate() - rangeDays + 1);
    }
    const iso = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return { from: iso(previousStart), to: iso(previousEnd) };
  })();
  const periodRows = (data?.dailySummary || []).filter((row) => row.date >= periodBounds.from && row.date <= periodBounds.to);
  const periodTotals = periodRows.reduce((acc, row) => ({ entries: acc.entries + row.entriesCount, quantity: acc.quantity + row.totalQuantity, squareMeters: acc.squareMeters + row.totalSquareMeters }), { entries: 0, quantity: 0, squareMeters: 0 });
  const previousPeriodRows = (data?.dailySummary || []).filter((row) => row.date >= previousPeriodBounds.from && row.date <= previousPeriodBounds.to);
  const previousPeriodTotals = previousPeriodRows.reduce((acc, row) => ({ entries: acc.entries + row.entriesCount, quantity: acc.quantity + row.totalQuantity, squareMeters: acc.squareMeters + row.totalSquareMeters }), { entries: 0, quantity: 0, squareMeters: 0 });
  const productionChangePercent = previousPeriodTotals.quantity > 0 ? Number(((periodTotals.quantity - previousPeriodTotals.quantity) / previousPeriodTotals.quantity * 100).toFixed(1)) : null;
  const periodName = reportPeriod === 'day' ? 'اليومي' : reportPeriod === 'week' ? 'الأسبوعي' : reportPeriod === 'month' ? 'الشهري' : reportPeriod === 'year' ? 'السنوي' : 'الفترة المخصصة';
  const inPeriod = (date: string) => periodBounds.from <= periodBounds.to && date >= periodBounds.from && date <= periodBounds.to;
  const periodOrders = (data?.orderDailySummary || []).filter((row) => inPeriod(row.date));
  const periodDesigns = (data?.designDailySummary || []).filter((row) => inPeriod(row.date));
  const periodCutting = (data?.cuttingDailySummary || []).filter((row) => inPeriod(row.date));
  const periodMachines = (data?.machineDailySummary || []).filter((row) => inPeriod(row.date));
  const periodShifts = (data?.shiftDailySummary || []).filter((row) => inPeriod(row.date));
  const periodDowntime = (data?.downtimeDailySummary || []).filter((row) => inPeriod(row.date));
  const periodInventory = (data?.inventoryDailySummary || []).filter((row) => inPeriod(row.date));
  const periodPurchases = (data?.purchaseDailySummary || []).filter((row) => inPeriod(row.date));
  const periodHr = (data?.hrDailySummary || []).filter((row) => inPeriod(row.date));
  const periodEmployeeAttendance = (() => {
    const grouped = new Map<number, {
      employeeId: number; fullName: string; roleType: string; days: Set<string>;
      attendanceShifts: number; presentCount: number; absentCount: number; lateCount: number; leaveCount: number;
      regularHours: number; overtimeHours: number; productionShifts: number; productionWithoutAttendanceShifts: number;
    }>();
    for (const row of (data?.employeeAttendanceDailySummary || []).filter((item) => inPeriod(item.date))) {
      const current = grouped.get(row.employeeId) || {
        employeeId: row.employeeId, fullName: row.fullName, roleType: row.roleType, days: new Set<string>(),
        attendanceShifts: 0, presentCount: 0, absentCount: 0, lateCount: 0, leaveCount: 0,
        regularHours: 0, overtimeHours: 0, productionShifts: 0, productionWithoutAttendanceShifts: 0,
      };
      if (row.presentCount + row.lateCount > 0) current.days.add(row.date);
      current.attendanceShifts += row.attendanceShifts;
      current.presentCount += row.presentCount; current.absentCount += row.absentCount;
      current.lateCount += row.lateCount; current.leaveCount += row.leaveCount;
      current.regularHours += row.regularHours; current.overtimeHours += row.overtimeHours;
      current.productionShifts += row.productionShifts;
      current.productionWithoutAttendanceShifts += row.productionWithoutAttendanceShifts;
      grouped.set(row.employeeId, current);
    }
    return Array.from(grouped.values()).map((row) => ({
      ...row, attendanceDays: row.days.size, days: undefined,
      regularHours: Number(row.regularHours.toFixed(2)), overtimeHours: Number(row.overtimeHours.toFixed(2)),
    })).sort((a, b) => b.productionWithoutAttendanceShifts - a.productionWithoutAttendanceShifts || b.attendanceDays - a.attendanceDays || a.fullName.localeCompare(b.fullName, 'ar'));
  })();
  const inventoryTotals = periodInventory.reduce((sum, row) => ({ transactions: sum.transactions + row.transactionsCount, inbound: sum.inbound + row.inboundQuantity, outbound: sum.outbound + row.outboundQuantity, returned: sum.returned + row.returnQuantity, reversed: sum.reversed + row.reversalQuantity }), { transactions: 0, inbound: 0, outbound: 0, returned: 0, reversed: 0 });
  const purchaseTotals = periodPurchases.reduce((sum, row) => ({ orders: sum.orders + row.ordersCount, amount: sum.amount + row.totalAmount, ordered: sum.ordered + row.quantityOrdered, received: sum.received + row.quantityReceived, pending: sum.pending + row.pendingOrdersCount }), { orders: 0, amount: 0, ordered: 0, received: 0, pending: 0 });
  const hrTotals = periodHr.reduce((sum, row) => ({ records: sum.records + row.recordsCount, present: sum.present + row.presentCount, absent: sum.absent + row.absentCount, late: sum.late + row.lateCount, leave: sum.leave + row.leaveCount, regular: sum.regular + row.regularHours, overtime: sum.overtime + row.overtimeHours }), { records: 0, present: 0, absent: 0, late: 0, leave: 0, regular: 0, overtime: 0 });
  const periodBunt = (data?.buntDailySummary || []).filter((row) => inPeriod(row.date)).reduce((sum, row) => sum + row.totalBunt, 0);
  const periodHolidayCount = (data?.holidayDates || []).filter(inPeriod).length;
  const periodWorkerPerformance = (() => {
    const grouped = new Map<number, { employeeId: number; fullName: string; roleType: string; entriesCount: number; machineIds: Set<number>; totalHours: number; overtimeHours: number; quantity: number; targetQuantity: number; targetSources: Set<string>; bunt: number; squareMeters: number }>();
    for (const row of (data?.workerDailyPerformance || []).filter((item) => inPeriod(item.date) && (workerMachineFilter === 'all' || String(item.machineId) === workerMachineFilter) && (workerShiftFilter === 'all' || String(item.shiftId) === workerShiftFilter))) {
      const current = grouped.get(row.employeeId) || { employeeId: row.employeeId, fullName: row.fullName, roleType: row.roleType, entriesCount: 0, machineIds: new Set<number>(), totalHours: 0, overtimeHours: 0, quantity: 0, targetQuantity: 0, targetSources: new Set<string>(), bunt: 0, squareMeters: 0 };
      current.entriesCount += 1; current.machineIds.add(row.machineId); current.totalHours += row.hours; current.overtimeHours += row.overtimeHours; current.quantity += row.quantity; current.targetQuantity += row.targetQuantity; current.targetSources.add(row.targetSource); current.bunt += row.bunt; current.squareMeters += row.squareMeters; grouped.set(row.employeeId, current);
    }
    return Array.from(grouped.values()).map((row) => ({ ...row, machinesWorkedCount: row.machineIds.size, totalHours: Number(row.totalHours.toFixed(2)), overtimeHours: Number(row.overtimeHours.toFixed(2)), attributedQuantity: Number(row.quantity.toFixed(2)), attributedBunt: Number(row.bunt.toFixed(2)), attributedSquareMeters: Number(row.squareMeters.toFixed(2)), squareMetersPerHour: row.totalHours > 0 ? Number((row.squareMeters / row.totalHours).toFixed(3)) : 0, targetQuantity: Number(row.targetQuantity.toFixed(2)), targetSource: Array.from(row.targetSources).join(' / '), efficiency: row.targetQuantity > 0 ? Number((row.bunt / row.targetQuantity * 100).toFixed(1)) : 0, quantityPerHour: row.totalHours > 0 ? Number((row.quantity / row.totalHours).toFixed(3)) : 0, buntPerHour: row.totalHours > 0 ? Number((row.bunt / row.totalHours).toFixed(3)) : 0 })).sort((a, b) => Number(b.targetQuantity > 0 && b.totalHours > 0) - Number(a.targetQuantity > 0 && a.totalHours > 0) || b.efficiency - a.efficiency || b.buntPerHour - a.buntPerHour);
  })();
  const periodWeavers = periodWorkerPerformance.filter((w) => w.roleType === 'weaver');
  const periodAssistants = periodWorkerPerformance.filter((w) => w.roleType === 'assistant');
  const previousWorkerStats = (() => {
    const grouped = new Map<number, { employeeId: number; fullName: string; roleType: string; bunt: number; target: number }>();
    for (const row of (data?.workerDailyPerformance || []).filter((item) => item.date >= previousPeriodBounds.from && item.date <= previousPeriodBounds.to && (workerMachineFilter === 'all' || String(item.machineId) === workerMachineFilter) && (workerShiftFilter === 'all' || String(item.shiftId) === workerShiftFilter))) {
      const current = grouped.get(row.employeeId) || { employeeId: row.employeeId, fullName: row.fullName, roleType: row.roleType, bunt: 0, target: 0 };
      current.bunt += row.bunt;
      current.target += row.targetQuantity;
      grouped.set(row.employeeId, current);
    }
    return grouped;
  })();
  const decliningWorkers = periodWorkerPerformance.map((worker) => {
    const previous = previousWorkerStats.get(worker.employeeId);
    const previousEfficiency = previous && previous.target > 0 ? Number((previous.bunt / previous.target * 100).toFixed(1)) : null;
    return { ...worker, previousEfficiency, change: previousEfficiency === null ? null : Number((worker.efficiency - previousEfficiency).toFixed(1)) };
  }).filter((worker) => worker.change !== null && worker.change < 0).sort((a, b) => (a.change ?? 0) - (b.change ?? 0)).slice(0, 10);
  const top10Weavers = periodWeavers.filter((w) => w.totalHours > 0 && w.targetQuantity > 0).slice(0, 10);
  const top10Assistants = periodAssistants.filter((w) => w.totalHours > 0 && w.targetQuantity > 0).slice(0, 10);
  const exportWorkerWorkbook = (title: string, rows: typeof periodWorkerPerformance, suffix: string) => downloadWorkbook(
    title,
    'الفترة: ' + periodBounds.from + ' إلى ' + periodBounds.to + ' — الكفاءة = البنط الفعلي ÷ المستهدف المحسوب لساعات العمل الفعلية والإضافي.',
    [{ name: 'أداء العاملين', rows: rows.map((w, i) => ({
      'الترتيب': i + 1, 'اسم العامل': w.fullName, 'الوظيفة': w.roleType === 'weaver' ? 'ناسج' : 'مساعد',
      'عدد الورديات': w.entriesCount, 'عدد الماكينات': w.machinesWorkedCount, 'ساعات العمل': w.totalHours,
      'ساعات إضافية': w.overtimeHours, 'البنط الفعلي': w.attributedBunt, 'البنط المستهدف': w.targetQuantity,
      'الكفاءة %': w.efficiency, 'المساحة م²': w.attributedSquareMeters, 'بنط/ساعة': w.buntPerHour,
      'مصدر المستهدف': w.targetSource
    })) }],
    'workers-' + suffix + '-' + reportPeriod + '-' + reportDate
  );
  const periodMachineSummary = Array.from(periodMachines.reduce((map, row) => { const current = map.get(row.machineNumber) || { machineNumber: row.machineNumber, entriesCount: 0, totalQuantity: 0, targetQuantity: 0, totalSquareMeters: 0, operatingHours: 0, downtimeMinutes: 0 }; current.entriesCount += row.entriesCount; current.totalQuantity += row.totalQuantity; current.targetQuantity += row.targetQuantity; current.totalSquareMeters += row.totalSquareMeters; current.operatingHours += row.operatingHours; current.downtimeMinutes += row.downtimeMinutes; map.set(row.machineNumber, current); return map; }, new Map<string, { machineNumber: string; entriesCount: number; totalQuantity: number; targetQuantity: number; totalSquareMeters: number; operatingHours: number; downtimeMinutes: number }>()).values()).map((row) => ({ ...row, efficiency: row.targetQuantity > 0 ? Number((row.totalQuantity / row.targetQuantity * 100).toFixed(1)) : 0 }));
  const periodShiftSummary = Array.from(periodShifts.reduce((map, row) => { const current = map.get(row.shiftName) || { shiftName: row.shiftName, durationHours: row.durationHours, targetBunt: row.targetBunt, entriesCount: 0, totalQuantity: 0, targetQuantity: 0, totalBunt: 0, totalSquareMeters: 0 }; current.entriesCount += row.entriesCount; current.totalQuantity += row.totalQuantity; current.targetQuantity += row.targetQuantity; current.totalBunt += row.totalBunt; current.totalSquareMeters += row.totalSquareMeters; map.set(row.shiftName, current); return map; }, new Map<string, { shiftName: string; durationHours: number; targetBunt: number; entriesCount: number; totalQuantity: number; targetQuantity: number; totalBunt: number; totalSquareMeters: number }>()).values()).map((row) => ({ ...row, efficiency: row.targetQuantity > 0 ? Number((row.totalBunt / row.targetQuantity * 100).toFixed(1)) : 0 }));
  const periodDowntimeSummary = Array.from(periodDowntime.reduce((map, row) => { const current = map.get(row.reasonName) || { reasonName: row.reasonName, minutes: 0, occurrences: 0 }; current.minutes += row.minutes; current.occurrences += row.occurrences; map.set(row.reasonName, current); return map; }, new Map<string, { reasonName: string; minutes: number; occurrences: number }>()).values());
  const filteredOrderItemPerformance = (data?.orderItemPerformance || []).filter((row) => inPeriod(row.orderDate) && (orderCustomerFilter === 'all' || String(row.customerId) === orderCustomerFilter));
  const groupedCutRowsForItem = (rows: typeof filteredOrderItemPerformance[number]['cutRows']) => {
    type CutGroup = { key: string; designCode: string; colorCode: string; sizeCode: string; adjustedCount: number; squareMeters: number; linearMeters: number; areaCalculated: boolean; scheduleLength: number; scheduleNeedsReview: boolean; sourceRows: number; fileNames: Set<string> };
    const groups = new Map<string, CutGroup>();
    const worksheetGroups = new Map<string, Set<string>>();
    const identityOf = (cut: typeof rows[number]) => {
      const designCode = normalizeStoryDesignCode(cut.designCode || cut.drawingCode);
      const colorCode = normalizeStoryColorCode(cut.colorCode);
      const rawSizeCode = String(cut.sizeCode || '').trim().toLowerCase().replace(/[×*]/g, 'x').replace(/\s+/g, '');
      const sizeCode = resolveStorySize(rawSizeCode)?.code || rawSizeCode;
      return { designCode, colorCode, sizeCode, key: JSON.stringify([designCode, colorCode, sizeCode]) };
    };
    for (const cut of rows) {
      const identity = identityOf(cut);
      const group = groups.get(identity.key) || { key: identity.key, designCode: cut.designCode || cut.drawingCode, colorCode: identity.colorCode, sizeCode: identity.sizeCode, adjustedCount: 0, squareMeters: 0, linearMeters: 0, areaCalculated: true, scheduleLength: 0, scheduleNeedsReview: false, sourceRows: 0, fileNames: new Set<string>() };
      group.adjustedCount += Number(cut.adjustedCount || 0);
      group.squareMeters += Number(cut.squareMeters || 0);
      group.linearMeters += Number(cut.linearMeters || 0);
      group.areaCalculated = group.areaCalculated && cut.areaCalculated;
      group.sourceRows += 1;
      group.fileNames.add(cut.fileName);
      groups.set(identity.key, group);
      const worksheetKey = cut.scheduleKey || JSON.stringify([cut.fileName, cut.sheetName]);
      const owners = worksheetGroups.get(worksheetKey) || new Set<string>();
      owners.add(identity.key);
      worksheetGroups.set(worksheetKey, owners);
    }
    const scheduleByGroup = new Map<string, Map<string, number>>();
    const scheduleByWorksheet = new Map<string, number>();
    for (const cut of rows) {
      const identity = identityOf(cut);
      const worksheetKey = cut.scheduleKey || JSON.stringify([cut.fileName, cut.sheetName]);
      if (Number(cut.scheduleLength) > 0 && !scheduleByWorksheet.has(worksheetKey)) scheduleByWorksheet.set(worksheetKey, Number(cut.scheduleLength));
      if (Number(cut.scheduleLength) > 0) {
        const values = scheduleByGroup.get(identity.key) || new Map<string, number>();
        values.set(worksheetKey, Number(cut.scheduleLength));
        scheduleByGroup.set(identity.key, values);
      }
    }
    for (const [key, group] of groups) {
      for (const [worksheetKey, owners] of worksheetGroups) {
        if (owners.has(key) && owners.size > 1 && (scheduleByWorksheet.get(worksheetKey) || 0) > 0) group.scheduleNeedsReview = true;
      }
      if (!group.scheduleNeedsReview) group.scheduleLength = Array.from(scheduleByGroup.get(key)?.values() || []).reduce((sum, value) => sum + value, 0);
    }
    return Array.from(groups.values()).sort((a, b) => a.designCode.localeCompare(b.designCode) || a.colorCode.localeCompare(b.colorCode) || a.sizeCode.localeCompare(b.sizeCode));
  };
  const unlinkedProductionInPeriod = (data?.unlinkedProductionEntries || []).filter((row) => inPeriod(row.productionDate));
  const unlinkedProductionQuantity = unlinkedProductionInPeriod.reduce((sum, row) => sum + row.quantityProduced, 0);
  const machineDesignPerformance = (() => {
    const grouped = new Map<string, { machineNumber: string; designCode: string; drawingGear: string; colors: string; entriesCount: number; totalBunt: number; orderItems: Set<number> }>();
    for (const item of data?.orderItemPerformance || []) {
      for (const entry of item.productionEntries) {
        if (!inPeriod(entry.productionDate)) continue;
        const designCode = item.designCode || item.productName;
        const drawingGear = item.drawingGear || 'غير محدد';
        const colors = item.colors || 'غير محدد';
        const key = [entry.machineNumber, designCode, drawingGear, colors].join('|');
        const current = grouped.get(key) || { machineNumber: entry.machineNumber, designCode, drawingGear, colors, entriesCount: 0, totalBunt: 0, orderItems: new Set<number>() };
        current.entriesCount += 1;
        current.totalBunt += entry.quantityProduced;
        current.orderItems.add(item.itemId);
        grouped.set(key, current);
      }
    }
    return Array.from(grouped.values()).map(row => ({ ...row, orderItemsCount: row.orderItems.size })).sort((a, b) => b.totalBunt - a.totalBunt);
  })();
  const orderItemTotals = filteredOrderItemPerformance.reduce((acc, row) => ({ target: acc.target + row.targetSquareMeters, actual: acc.actual + row.actualSquareMeters, remaining: acc.remaining + row.remainingSquareMeters }), { target: 0, actual: 0, remaining: 0 });
  const exportOrderItemWorkbook = () => downloadWorkbook(
    'مقارنة مساحة الطلبيات بالإنتاج', 'مقارنة المطلوب والمنفذ والمتبقي حسب الطلبية والتصميم واللون والمقاس.',
    [
      { name: 'مقارنة البنود', rows: filteredOrderItemPerformance.map(row => ({
        'العميل': row.customerName, 'رقم الطلبية': row.orderNumber, 'التصميم': row.designCode || row.productName, 'اسم التصميم': row.designName, 'مسنن الرسم': row.drawingGear,
        'اللون': row.colors, 'المقاس': row.size, 'الكمية المطلوبة': row.orderedQuantity,
        'المساحة المطلوبة م²': row.targetSquareMeters, 'بنط القصات (Schedule length)': row.actualBunt,
        'المساحة المحسوبة من القصات م²': row.actualSquareMeters, 'المتبقي م²': row.remainingSquareMeters,
        'نسبة الإنجاز %': row.completionPercent, 'عدد صفوف القصات': row.cutRows.length, 'صفوف قصات تحتاج توزيع': row.cutRowsNeedReview, 'عدد سجلات الإنتاج للمتابعة': row.productionEntries.length
      })) },
      { name: 'ملخص القصات المدمجة', rows: filteredOrderItemPerformance.flatMap(row => groupedCutRowsForItem(row.cutRows).map(group => ({
        'العميل': row.customerName, 'رقم الطلبية': row.orderNumber, 'بند الطلبية': row.itemId, 'التصميم': group.designCode,
        'اللون': group.colorCode, 'المقاس': group.sizeCode, 'إجمالي العدد': group.adjustedCount,
        'المساحة م²': group.areaCalculated ? Number(group.squareMeters.toFixed(2)) : 'غير مكتملة — يوجد مقاس غير معروف',
        'المتر الطولي': Number(group.linearMeters.toFixed(2)),
        'Schedule length (بنط)': group.scheduleNeedsReview ? 'غير موزع بين تصميمات الورقة' : Number(group.scheduleLength.toFixed(2)),
        'عدد صفوف المصدر': group.sourceRows, 'الملفات': Array.from(group.fileNames).join('، ')
      }))) },
      { name: 'صفوف القص الأصلية', rows: filteredOrderItemPerformance.flatMap(row => row.cutRows.map(cut => ({
        'العميل': row.customerName, 'رقم الطلبية': row.orderNumber, 'بند الطلبية': row.itemId, 'الملف': cut.fileName, 'الورقة': cut.sheetName,
        'التصميم': cut.designCode, 'اللون': cut.colorCode, 'المقاس': cut.sizeCode, 'كود القصة': cut.drawingCode,
        'العدد بعد المعامل': cut.adjustedCount, 'المساحة م²': cut.areaCalculated ? cut.squareMeters : 'غير محسوبة — المقاس غير معروف',
        'المتر الطولي': cut.linearMeters ?? '—', 'Schedule length (بنط)': cut.scheduleLength
      }))) },
      { name: 'سجلات الإنتاج (للمتابعة فقط)', rows: filteredOrderItemPerformance.flatMap(row => row.productionEntries.map(entry => ({
        'العميل': row.customerName, 'رقم الطلبية': row.orderNumber, 'بند الطلبية': row.itemId, 'التصميم': row.designCode || row.productName,
        'رقم سجل الإنتاج': entry.entryNumber, 'التاريخ': entry.productionDate, 'الماكينة': entry.machineNumber, 'الوردية': entry.shiftName,
        'البنط': entry.quantityProduced, 'ملف القصة': entry.storyFileName, 'الحالة': entry.status === 'approved' ? 'معتمد' : 'مستورد تاريخي'
      }))) }
      ,{ name: 'إنتاج يحتاج ربط', rows: unlinkedProductionInPeriod.map(row => ({
        'رقم سجل الإنتاج': row.entryNumber, 'التاريخ': row.productionDate, 'الماكينة': row.machineNumber, 'الوردية': row.shiftName,
        'البنط': row.quantityProduced, 'رقم الطلبية': row.orderNumber, 'رقم البند': row.orderItemId ?? '', 'ملف القصة': row.storyFileName, 'سبب عدم الربط': row.reason
      })) }
    ],
    'order-item-area-comparison'
  );
  const periodOrderTotals = periodOrders.reduce((acc, row) => ({ count: acc.count + row.ordersCount, items: acc.items + row.itemCount, quantity: acc.quantity + row.orderedQuantity }), { count: 0, items: 0, quantity: 0 });
  const periodDesignCount = periodDesigns.reduce((sum, row) => sum + row.designsCount, 0);
  const periodCutTotals = periodCutting.reduce((acc, row) => ({ entries: acc.entries + row.entriesCount, cut: acc.cut + row.cutQuantity, waste: acc.waste + row.wasteQuantity }), { entries: 0, cut: 0, waste: 0 });
  const exportPeriodImage = () => downloadDataImage(
    'تقرير الإنتاج ' + periodName,
    'الفترة: ' + periodBounds.from + ' إلى ' + periodBounds.to,
    [
      { label: 'إجمالي الإنتاج (بنط)', value: String(periodTotals.quantity) },
      { label: 'إجمالي المساحة م²', value: periodTotals.squareMeters.toFixed(2) },
      { label: 'عدد سجلات الإنتاج', value: String(periodTotals.entries) },
      ...periodRows.map(row => ({ label: row.date, value: 'سجلات: ' + row.entriesCount + ' · إنتاج: ' + row.totalQuantity + ' · بنط: ' + row.totalBunt + ' · مساحة: ' + row.totalSquareMeters.toFixed(2) })),
    ],
    'production-' + reportPeriod + '-' + reportDate
  );
  const exportPeriodWorkbook = () => downloadWorkbook(
    'تقرير الإنتاج ' + periodName, 'الفترة: ' + periodBounds.from + ' إلى ' + periodBounds.to,
    [
      { name: 'ملخص الفترة', rows: [
        { 'المؤشر': 'إجمالي الإنتاج (بنط)', 'القيمة': periodTotals.quantity },
        { 'المؤشر': 'إجمالي المساحة م²', 'القيمة': periodTotals.squareMeters },
        { 'المؤشر': 'عدد سجلات الإنتاج', 'القيمة': periodTotals.entries },
        { 'المؤشر': 'عدد الطلبيات', 'القيمة': periodOrderTotals.count },
        { 'المؤشر': 'عدد بنود الطلبيات', 'القيمة': periodOrderTotals.items },
        { 'المؤشر': 'كمية الطلبيات', 'القيمة': periodOrderTotals.quantity },
        { 'المؤشر': 'عدد التصميمات', 'القيمة': periodDesignCount },
        { 'المؤشر': 'كمية القص', 'القيمة': periodCutTotals.cut },
        { 'المؤشر': 'الهالك', 'القيمة': periodCutTotals.waste },
        { 'المؤشر': 'أيام العطلات الرسمية', 'القيمة': periodHolidayCount }
      ]},
      { name: 'الإنتاج اليومي', rows: periodRows.map(row => ({ 'التاريخ': row.date, 'عدد السجلات': row.entriesCount, 'إجمالي الإنتاج (بنط)': row.totalBunt, 'المساحة م²': row.totalSquareMeters })) }
    ],
    'production-' + reportPeriod + '-' + reportDate
  );
  const periodMaintenanceRecords = (data?.maintenanceReport?.records || []).filter((row) => inPeriod(row.reportedAt.slice(0, 10)));
  const periodMaintenanceBreakdowns = periodMaintenanceRecords.filter(row => row.recordType === 'breakdown' && row.status !== 'cancelled');
  const maintenanceOpenCount = periodMaintenanceBreakdowns.filter(row => row.status === 'open' || row.status === 'in_progress').length;
  const maintenanceOverdueCount = periodMaintenanceBreakdowns.filter(row => (row.status === 'open' || row.status === 'in_progress') && Date.now() - new Date(row.reportedAt).getTime() > 24 * 60 * 60 * 1000).length;
  const maintenanceResolvedRows = periodMaintenanceBreakdowns.filter(row => row.status === 'resolved' && row.repairElapsedMinutes !== null);
  const maintenanceAvgRepair = maintenanceResolvedRows.length ? maintenanceResolvedRows.reduce((sum,row)=>sum + Number(row.repairElapsedMinutes || 0),0) / maintenanceResolvedRows.length : 0;
  const periodMaintenanceByMachine = Array.from(periodMaintenanceBreakdowns.reduce((map,row)=>{
    const cur=map.get(row.machineNumber)||{machineNumber:row.machineNumber,count:0,open:0,minutes:0,repairMinutes:0,resolved:0};
    cur.count++; if(row.status==='open'||row.status==='in_progress')cur.open++; cur.minutes+=row.downtimeMinutes;
    if(row.status==='resolved'&&row.repairElapsedMinutes!==null){cur.resolved++;cur.repairMinutes+=row.repairElapsedMinutes;}
    map.set(row.machineNumber,cur);return map;
  },new Map<string,{machineNumber:string;count:number;open:number;minutes:number;repairMinutes:number;resolved:number}>()).values()).sort((a,b)=>b.minutes-a.minutes);
  const periodMaintenanceCategories = Array.from(periodMaintenanceBreakdowns.reduce((map,row)=>{
    const category=row.category||'other';const cur=map.get(category)||{category,count:0,minutes:0};cur.count++;cur.minutes+=row.downtimeMinutes;map.set(category,cur);return map;
  },new Map<string,{category:string;count:number;minutes:number}>()).values()).sort((a,b)=>b.count-a.count);
  const exportMaintenanceWorkbook = () => downloadWorkbook('تقرير الأعطال والصيانة','الفترة: '+periodBounds.from+' إلى '+periodBounds.to,[
    {name:'ملخص الماكينات',rows:periodMaintenanceByMachine.map(row=>({'الماكينة':row.machineNumber,'عدد الأعطال':row.count,'الأعطال المفتوحة':row.open,'زمن التوقف بالدقائق':row.minutes,'متوسط زمن الإصلاح بالدقائق':row.resolved?Number((row.repairMinutes/row.resolved).toFixed(1)):0}))},
    {name:'سجل الصيانة',rows:periodMaintenanceRecords.map(row=>({'التاريخ':new Date(row.reportedAt).toLocaleString('ar-EG'),'الماكينة':row.machineNumber,'النوع':row.recordType,'التصنيف':row.category,'الحالة':row.status,'الوصف':row.description,'الإجراء':row.actionTaken,'قطع الغيار':row.spareParts,'التوقف بالدقائق':row.downtimeMinutes,'زمن الإصلاح بالدقائق':row.repairElapsedMinutes??''}))},
    {name:'تصنيف الأعطال',rows:periodMaintenanceCategories.map(row=>({'التصنيف':row.category,'عدد البلاغات':row.count,'زمن التوقف بالدقائق':row.minutes}))}
  ],'maintenance-'+reportPeriod+'-'+reportDate);
  const periodDowntimeEntries = (data?.downtimeEntries || []).filter((row) => inPeriod(row.date));
  const downtimeTotalMinutes = periodDowntimeEntries.reduce((sum, row) => sum + row.minutes, 0);
  const periodDowntimeReasonSummary = Array.from(periodDowntimeEntries.reduce((map, row) => {
    const current = map.get(row.reasonName) || { reasonName: row.reasonName, minutes: 0, occurrences: 0 };
    current.minutes += row.minutes; current.occurrences += 1; map.set(row.reasonName, current); return map;
  }, new Map<string, { reasonName: string; minutes: number; occurrences: number }>()).values()).sort((a, b) => b.minutes - a.minutes);
  const downtimeMachineSummary = Array.from(periodDowntimeEntries.reduce((map, row) => {
    const current = map.get(row.machineNumber) || { machineNumber: row.machineNumber, minutes: 0, occurrences: 0 };
    current.minutes += row.minutes; current.occurrences += 1; map.set(row.machineNumber, current); return map;
  }, new Map<string, { machineNumber: string; minutes: number; occurrences: number }>()).values()).sort((a, b) => b.minutes - a.minutes);
  const exportDowntimeWorkbook = () => downloadWorkbook(
    'تقرير الأعطال والتوقفات', 'الفترة: ' + periodBounds.from + ' إلى ' + periodBounds.to,
    [
      { name: 'ملخص الماكينات', rows: downtimeMachineSummary.map(row => ({ 'الماكينة': row.machineNumber, 'عدد مرات التوقف': row.occurrences, 'إجمالي التوقف بالدقائق': row.minutes, 'إجمالي التوقف بالساعات': Number((row.minutes / 60).toFixed(2)) })) },
      { name: 'سجل الأعطال', rows: periodDowntimeEntries.map(row => ({ 'التاريخ': row.date, 'رقم السجل': row.entryNumber, 'الماكينة': row.machineNumber, 'الوردية': row.shiftName, 'سبب العطل': row.reasonName, 'التصنيف': row.reasonCategory, 'مدة التوقف بالدقائق': row.minutes, 'الإنتاج المسجل (بنط)': row.productionQuantity, 'ملاحظات': row.notes })) },
      { name: 'الأسباب', rows: periodDowntimeReasonSummary.map(row => ({ 'سبب التوقف': row.reasonName, 'عدد مرات التوقف': row.occurrences, 'إجمالي الدقائق': row.minutes })) }
    ],
    'downtime-' + reportPeriod + '-' + reportDate
  );
  const exportMachineWorkbook = () => downloadWorkbook(
    'تقرير أداء الماكينات', 'الفترة: ' + periodBounds.from + ' إلى ' + periodBounds.to,
    [
      { name: 'الماكينات', rows: periodMachineSummary.map(m => ({ 'الماكينة': m.machineNumber, 'عدد السجلات': m.entriesCount, 'الإنتاج': m.totalQuantity, 'المستهدف المحسوب': m.targetQuantity, 'الكفاءة %': m.efficiency, 'المساحة م²': m.totalSquareMeters, 'ساعات التشغيل': m.operatingHours, 'التوقف بالدقائق': m.downtimeMinutes })) },
      { name: 'الورديات', rows: periodShiftSummary.map(s => ({ 'الوردية': s.shiftName, 'مدة الوردية': s.durationHours, 'المستهدف المرجعي للوردية': s.targetBunt, 'المستهدف حسب ساعات التشغيل': s.targetQuantity, 'الكفاءة %': s.efficiency, 'عدد السجلات': s.entriesCount, 'متوسط البنط': s.entriesCount ? s.totalBunt / s.entriesCount : 0, 'إجمالي البنط': s.totalBunt, 'المساحة م²': s.totalSquareMeters })) },
      { name: 'أسباب التوقف', rows: periodDowntimeSummary.map(d => ({ 'سبب التوقف': d.reasonName, 'الدقائق': d.minutes, 'عدد مرات التكرار': d.occurrences })) },
      { name: 'التصميم والمسنن واللون', rows: machineDesignPerformance.map(row => ({ 'الماكينة': row.machineNumber, 'التصميم': row.designCode, 'مسنن الرسم': row.drawingGear, 'اللون': row.colors, 'عدد سجلات الإنتاج': row.entriesCount, 'عدد بنود الطلبيات': row.orderItemsCount, 'إجمالي البنط': row.totalBunt })) }
    ],
    'machines-' + reportPeriod + '-' + reportDate
  );
  const printCurrentReport = () => {
    const periodLabel = 'الفترة: ' + periodBounds.from + ' إلى ' + periodBounds.to;
    const sheets = tab === 'workers'
      ? [
          { name: 'أفضل النساجين', rows: top10Weavers.map((w,i)=>({'الترتيب':i+1,'الاسم':w.fullName,'الورديات':w.entriesCount,'ساعات العمل':w.totalHours,'البنط':w.attributedBunt,'المستهدف':w.targetQuantity,'الكفاءة %':w.efficiency})) },
          { name: 'أفضل المساعدين', rows: top10Assistants.map((w,i)=>({'الترتيب':i+1,'الاسم':w.fullName,'الورديات':w.entriesCount,'ساعات العمل':w.totalHours,'البنط':w.attributedBunt,'المستهدف':w.targetQuantity,'الكفاءة %':w.efficiency})) },
          { name: 'كل العاملين', rows: periodWorkerPerformance.map(w=>({'الاسم':w.fullName,'الوظيفة':w.roleType==='weaver'?'ناسج':'مساعد','الورديات':w.entriesCount,'ساعات العمل':w.totalHours,'البنط':w.attributedBunt,'المستهدف':w.targetQuantity,'الكفاءة %':w.efficiency})) }
        ]
      : tab === 'machines'
      ? [
          { name: 'الإنتاج حسب الماكينة', rows: periodMachineSummary.map(m=>({'الماكينة':m.machineNumber,'عدد الورديات':m.entriesCount,'إجمالي الإنتاج':m.totalQuantity,'المستهدف':m.targetQuantity,'الكفاءة %':m.efficiency,'المساحة م²':m.totalSquareMeters,'ساعات التشغيل':m.operatingHours,'التوقف بالدقائق':m.downtimeMinutes})) },
          { name: 'الإنتاج حسب الوردية', rows: periodShiftSummary.map(s=>({'الوردية':s.shiftName,'عدد السجلات':s.entriesCount,'البنط':s.totalBunt,'المستهدف':s.targetQuantity,'الكفاءة %':s.efficiency,'المساحة م²':s.totalSquareMeters})) },
          { name: 'التصميم والمسنن واللون', rows: machineDesignPerformance.map(x=>({'الماكينة':x.machineNumber,'التصميم':x.designCode,'مسنن الرسم':x.drawingGear,'اللون':x.colors,'البنط':x.totalBunt})) }
        ]
      : tab === 'downtime'
      ? [
          { name: 'ملخص الماكينات', rows: downtimeMachineSummary.map(x=>({'الماكينة':x.machineNumber,'مرات التوقف':x.occurrences,'الدقائق':x.minutes})) },
          { name: 'سجل التوقفات', rows: periodDowntimeEntries.map(x=>({'التاريخ':x.date,'الماكينة':x.machineNumber,'الوردية':x.shiftName,'السبب':x.reasonName,'الدقائق':x.minutes,'الإنتاج بنط':x.productionQuantity,'ملاحظات':x.notes})) },
          { name: 'أسباب التوقف', rows: periodDowntimeReasonSummary.map(x=>({'السبب':x.reasonName,'المرات':x.occurrences,'الدقائق':x.minutes})) }
        ]
      : tab === 'maintenance'
      ? [
          { name: 'ملخص الماكينات', rows: periodMaintenanceByMachine.map(x=>({'الماكينة':x.machineNumber,'الأعطال':x.count,'المفتوحة':x.open,'التوقف بالدقائق':x.minutes,'متوسط الإصلاح':x.resolved?Number((x.repairMinutes/x.resolved).toFixed(1)):0})) },
          { name: 'سجل الصيانة', rows: periodMaintenanceRecords.map(x=>({'التاريخ':x.reportedAt,'الماكينة':x.machineNumber,'النوع':x.recordType,'التصنيف':x.category,'الحالة':x.status,'الوصف':x.description,'الإجراء':x.actionTaken,'قطع الغيار':x.spareParts,'التوقف بالدقائق':x.downtimeMinutes})) }
        ]
      : tab === 'daily'
      ? [
          { name: 'ملخص الإنتاج', rows: [{ 'إجمالي الإنتاج':periodTotals.quantity,'إجمالي البنط':periodBunt,'المساحة م²':periodTotals.squareMeters,'سجلات الإنتاج':periodTotals.entries,'الطلبيات':periodOrderTotals.count,'بنود الطلبيات':periodOrderTotals.items,'التصميمات':periodDesignCount,'كمية القص':periodCutTotals.cut,'الهالك':periodCutTotals.waste }] },
          { name: 'الإنتاج اليومي', rows: periodRows.map(x=>({'التاريخ':x.date,'السجلات':x.entriesCount,'الإنتاج':x.totalQuantity,'البنط':x.totalBunt,'المساحة م²':x.totalSquareMeters})) }
        ]
      : tab === 'orders'
      ? [
          { name: 'مقارنة بنود الطلبيات', rows: filteredOrderItemPerformance.map(x=>({'العميل':x.customerName,'الطلبية':x.orderNumber,'التصميم':x.designCode||x.productName,'اللون':x.colors,'المقاس':x.size,'الكمية المطلوبة':x.orderedQuantity,'المساحة المطلوبة':x.targetSquareMeters,'البنط المنتج':x.actualBunt,'المساحة المنتجة':x.actualSquareMeters,'المتبقي':x.remainingSquareMeters,'الإنجاز %':x.completionPercent})) },
          { name: 'إنتاج غير مربوط', rows: unlinkedProductionInPeriod.map(x=>({'السجل':x.entryNumber,'التاريخ':x.productionDate,'الماكينة':x.machineNumber,'البنط':x.quantityProduced,'سبب عدم الربط':x.reason})) }
        ]
      : tab === 'inventory'
      ? [
          { name: 'حركة المخزون اليومية', rows: periodInventory.map(x=>({'التاريخ':x.date,'عدد الحركات':x.transactionsCount,'الوارد':x.inboundQuantity,'المنصرف':x.outboundQuantity,'المرتجع':x.returnQuantity,'المعكوس':x.reversalQuantity})) },
          { name: 'أرصدة الخامات', rows: (data?.materialBalances||[]).map(x=>({'الكود':x.sku,'الخامة':x.nameAr,'التصنيف':x.category,'الرصيد':x.currentStock,'حد الأمان':x.minStockLevel,'الوحدة':x.unit,'الحالة':x.isLowStock?'منخفض':'طبيعي'})) }
        ]
      : tab === 'purchases'
      ? [
          { name: 'المشتريات اليومية', rows: periodPurchases.map(x=>({'التاريخ':x.date,'الأوامر':x.ordersCount,'القيمة':x.totalAmount,'المطلوب':x.quantityOrdered,'المستلم':x.quantityReceived,'المفتوح':x.pendingOrdersCount})) },
          { name: 'الموردون', rows: (data?.purchaseSupplierSummary||[]).map(x=>({'المورد':x.supplierName,'الأوامر':x.ordersCount,'القيمة':x.totalAmount,'المفتوح':x.pendingOrdersCount})) }
        ]
      : tab === 'hr'
      ? [
          { name: 'الحضور اليومي', rows: periodHr.map(x=>({'التاريخ':x.date,'السجلات':x.recordsCount,'حضور':x.presentCount,'غياب':x.absentCount,'تأخير':x.lateCount,'إجازات':x.leaveCount,'ساعات العمل':x.regularHours,'إضافي':x.overtimeHours})) },
          { name: 'حالة الموظفين', rows: (data?.employeeStatusSummary||[]).map(x=>({'الفئة':x.roleType,'نشط':x.activeCount,'غير نشط':x.inactiveCount})) }
        ]
      : [{ name: 'البيانات', rows: [] }];
    const titles: Record<string,string> = { workers:'تقرير أداء العاملين',machines:'تقرير أداء الماكينات',downtime:'تقرير التوقفات',maintenance:'تقرير الصيانة',daily:'تقرير الإنتاج اليومي',orders:'تقرير الطلبيات والإنتاج',inventory:'تقرير المخزون',purchases:'تقرير المشتريات',hr:'تقرير الموارد البشرية' };
    printWorkbookReport(titles[tab] || 'تقرير المصنع', periodLabel, sheets);
  };

  if (loading) return <LoadingRows cols={6} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="التقارير والتحليلات واستيراد Excel"
        subtitle="الكفاءة = البنط الفعلي ÷ المستهدف المحسوب لساعات العمل والإضافي؛ التوقف يُعرض منفصلًا ولا يُخصم مرتين. تشمل التقارير السجلات المعتمدة والسجلات التاريخية المستوردة حتى لو كان طاقمها غير مكتمل، وتستبعد السجلات المعكوسة والمسودات غير المستوردة."
        action={<button type="button" onClick={printCurrentReport} className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"><Download className="w-3.5 h-3.5"/>تصدير التقرير المنسق / PDF</button>}
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit text-xs">
        {[
          { k: 'workers', label: 'كفاءة الأفراد' },
          { k: 'machines', label: 'الماكينات والورديات والتوقف' },
          { k: 'downtime', label: 'تقارير الأعطال والتوقفات' },
          { k: 'maintenance', label: 'الصيانة ومؤشرات الأعطال' },
          { k: 'daily', label: 'تقارير الإنتاج والطلبيات والقص' },
          { k: 'orders', label: 'مقارنة الطلبية بالإنتاج' },
          { k: 'inventory', label: 'المخزون والخامات' },
          { k: 'purchases', label: 'المشتريات والموردون' },
          { k: 'hr', label: 'الحضور والموارد البشرية' },
          { k: 'import', label: 'استيراد ومراجعة Excel' },
        ].map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setTab(t.k as typeof tab)}
            className={`px-3 py-1.5 rounded-md font-medium cursor-pointer whitespace-nowrap ${
              tab === t.k ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab !== 'import' && <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold">الفترة:</span>
        <select value={reportPeriod} onChange={(e) => setReportPeriod(e.target.value as typeof reportPeriod)} className="px-3 py-2 border rounded-md bg-transparent text-xs"><option value="day">يومي</option><option value="week">أسبوعي</option><option value="month">شهري</option><option value="year">سنوي</option><option value="custom">فترة مخصصة</option></select>
        {reportPeriod === 'custom' ? <><input aria-label="من تاريخ التقرير" type="date" value={customReportFrom} max={customReportTo} onChange={(e) => setCustomReportFrom(e.target.value)} className="px-3 py-2 border rounded-md bg-transparent text-xs"/><input aria-label="إلى تاريخ التقرير" type="date" value={customReportTo} min={customReportFrom} onChange={(e) => setCustomReportTo(e.target.value)} className="px-3 py-2 border rounded-md bg-transparent text-xs"/></> : <input type="date" value={reportDate} onChange={(e) => setReportDate(e.target.value)} className="px-3 py-2 border rounded-md bg-transparent text-xs"/>}
        <span className="text-xs text-slate-500">{periodBounds.from} — {periodBounds.to}</span>
        <button type="button" onClick={exportPeriodWorkbook} className="mr-auto px-3 py-2 bg-teal-700 text-white rounded-md text-xs">تصدير ملخص الفترة Excel</button>
      </div>}

      {tab === 'workers' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold">تصفية أداء العمالة:</span>
            <select aria-label="تصفية حسب الماكينة" value={workerMachineFilter} onChange={(e) => setWorkerMachineFilter(e.target.value)} className="px-3 py-2 border rounded-md bg-transparent text-xs"><option value="all">كل الماكينات</option>{Array.from(new Map((data?.machineDailySummary || []).map((row) => [row.machineId, row.machineNumber])).entries()).map(([id, number]) => <option key={id} value={String(id)}>ماكينة {number}</option>)}</select>
            <select aria-label="تصفية حسب الوردية" value={workerShiftFilter} onChange={(e) => setWorkerShiftFilter(e.target.value)} className="px-3 py-2 border rounded-md bg-transparent text-xs"><option value="all">كل الورديات</option>{Array.from(new Map((data?.shiftDailySummary || []).map((row) => [row.shiftId, row.shiftName])).entries()).map(([id, name]) => <option key={id} value={String(id)}>{name}</option>)}</select>
            {(workerMachineFilter !== 'all' || workerShiftFilter !== 'all') && <button type="button" onClick={() => { setWorkerMachineFilter('all'); setWorkerShiftFilter('all'); }} className="text-xs text-teal-700 dark:text-teal-400 hover:underline">مسح الفلاتر</button>}
            <span className="text-[11px] text-slate-500 mr-auto">تؤثر الفلاتر على ترتيب وتقارير النساجين والمساعدين فقط.</span>
          </div>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div><h3 className="text-sm font-semibold">أفضل 10 نساجين حسب الكفاءة — {periodName}</h3><p className="text-[11px] text-slate-500 mt-1">الترتيب بنسبة البنط الفعلي إلى المستهدف المحسوب على ساعات العامل الفعلية والإضافي. كل فرد في طاقم الوردية يُنسب إليه كامل إنتاج الماكينة، ولا يُخصم التوقف مرتين. لا يدخل الترتيب من لا يملك ساعات ومستهدفًا صالحًا.</p></div>
              <button type="button" onClick={() => exportWorkerWorkbook('أفضل 10 نساجين ' + periodName, top10Weavers, 'top10-weavers')} className="inline-flex items-center gap-1 px-3 py-2 border border-teal-600 text-teal-700 rounded-md text-xs"><Download className="w-3 h-3"/>تصدير Excel للنساجين</button>
            </div>
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-sm border-collapse"><thead><tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500"><th className="px-4 py-3 whitespace-nowrap">الترتيب</th><th className="px-4 py-3 whitespace-nowrap">النساج</th><th className="px-4 py-3 whitespace-nowrap">إجمالي البنط</th><th className="px-4 py-3 whitespace-nowrap">المساحة م²</th><th className="px-4 py-3 whitespace-nowrap">المستهدف</th><th className="px-4 py-3 whitespace-nowrap">ساعات العمل</th><th className="px-4 py-3 whitespace-nowrap">الكفاءة</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">{top10Weavers.map((w,i)=><tr key={w.employeeId}><td className="py-2.5 px-4 font-mono">{i+1}</td><td className="py-2.5 px-4 font-semibold">{w.fullName}</td><td className="py-2.5 px-4 font-mono">{w.attributedBunt}</td><td className="py-2.5 px-4 font-mono">{w.attributedSquareMeters.toFixed(2)}</td><td className="py-2.5 px-4 font-mono">{w.targetQuantity}<div className="text-[9px] text-slate-500">{w.targetSource}</div></td><td className="py-2.5 px-4 font-mono">{w.totalHours}</td><td className="py-2.5 px-4 font-mono font-bold text-teal-700">{w.efficiency}%</td></tr>)}{top10Weavers.length===0&&<tr><td colSpan={7} className="p-4 text-center text-slate-500">لا توجد سجلات إنتاج للنساجين في الفترة المحددة.</td></tr>}</tbody></table></div>
          </section>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">تقرير جميع النساجين — {periodName}</h3><p className="text-[11px] text-slate-500 mt-1">كل النساجين الذين لديهم إنتاج في الفترة المختارة، مرتبين بالكفاءة.</p></div><button type="button" onClick={() => exportWorkerWorkbook('تقرير جميع النساجين ' + periodName, periodWeavers, 'all-weavers')} className="inline-flex items-center gap-1 px-3 py-2 border rounded-md text-xs"><Download className="w-3 h-3"/>تصدير Excel</button></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-sm border-collapse"><thead><tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500"><th className="px-4 py-3 whitespace-nowrap">النساج</th><th className="px-4 py-3 whitespace-nowrap">عدد الورديات</th><th className="px-4 py-3 whitespace-nowrap">الإنتاج</th><th className="px-4 py-3 whitespace-nowrap">المساحة م²</th><th className="px-4 py-3 whitespace-nowrap">المستهدف</th><th className="px-4 py-3 whitespace-nowrap">الساعات</th><th className="px-4 py-3 whitespace-nowrap">الكفاءة</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">{periodWeavers.map(w=><tr key={w.employeeId}><td className="py-2.5 px-4 font-semibold">{w.fullName}</td><td className="py-2.5 px-4 font-mono">{w.entriesCount}</td><td className="py-2.5 px-4 font-mono">{w.attributedBunt}</td><td className="py-2.5 px-4 font-mono">{w.attributedSquareMeters.toFixed(2)}</td><td className="py-2.5 px-4 font-mono">{w.targetQuantity}<div className="text-[9px] text-slate-500">{w.targetSource}</div></td><td className="py-2.5 px-4 font-mono">{w.totalHours}</td><td className="py-2.5 px-4 font-mono font-bold text-teal-700">{w.efficiency}%</td></tr>)}{periodWeavers.length===0&&<tr><td colSpan={7} className="p-4 text-center text-slate-500">لا توجد سجلات للنساجين في الفترة المحددة.</td></tr>}</tbody></table></div>
          </section>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div><h3 className="text-sm font-semibold">أفضل 10 مساعدين حسب الكفاءة — {periodName}</h3><p className="text-[11px] text-slate-500 mt-1">ترتيب مستقل للمساعدين حسب البنط المنسوب إلى ساعات العمل والمستهدف المرجعي.</p></div>
              <button type="button" onClick={() => exportWorkerWorkbook('أفضل 10 مساعدين ' + periodName, top10Assistants, 'top10-assistants')} className="inline-flex items-center gap-1 px-3 py-2 border border-teal-600 text-teal-700 rounded-md text-xs"><Download className="w-3 h-3"/>تصدير أفضل 10</button>
            </div>
            <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-right text-sm border-collapse"><thead><tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500"><th className="px-4 py-3 whitespace-nowrap">الترتيب</th><th className="px-4 py-3 whitespace-nowrap">المساعد</th><th className="px-4 py-3 whitespace-nowrap">البنط المنسوب</th><th className="px-4 py-3 whitespace-nowrap">المستهدف</th><th className="px-4 py-3 whitespace-nowrap">الساعات</th><th className="px-4 py-3 whitespace-nowrap">الكفاءة</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">{top10Assistants.map((w,i)=><tr key={w.employeeId}><td className="py-2.5 px-4 font-mono">{i+1}</td><td className="py-2.5 px-4 font-semibold">{w.fullName}</td><td className="py-2.5 px-4 font-mono">{w.attributedBunt}</td><td className="py-2.5 px-4 font-mono">{w.targetQuantity}</td><td className="py-2.5 px-4 font-mono">{w.totalHours}</td><td className="py-2.5 px-4 font-mono font-bold text-teal-700 dark:text-teal-400">{w.efficiency}%</td></tr>)}{top10Assistants.length===0&&<tr><td colSpan={6} className="p-4 text-center text-slate-500">لا توجد بيانات كافية لترتيب المساعدين في الفترة المحددة.</td></tr>}</tbody></table></div>
          </section>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">تقرير المساعدين — {periodName}</h3><p className="text-[11px] text-slate-500 mt-1">قائمة مستقلة للمساعدين، دون خلطها بترتيب النساجين.</p></div><button type="button" onClick={() => exportWorkerWorkbook('تقرير المساعدين ' + periodName, periodAssistants, 'assistants')} className="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 rounded-md text-xs"><Download className="w-3 h-3"/>تصدير Excel للمساعدين</button></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-right text-sm border-collapse"><thead><tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500"><th className="px-4 py-3 whitespace-nowrap">المساعد</th><th className="px-4 py-3 whitespace-nowrap">السجلات</th><th className="px-4 py-3 whitespace-nowrap">الإنتاج المنسوب</th><th className="px-4 py-3 whitespace-nowrap">المستهدف</th><th className="px-4 py-3 whitespace-nowrap">ساعات العمل</th><th className="px-4 py-3 whitespace-nowrap">الكفاءة</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">{periodAssistants.map(w=><tr key={w.employeeId}><td className="py-2.5 px-4 font-semibold">{w.fullName}</td><td className="py-2.5 px-4 font-mono">{w.entriesCount}</td><td className="py-2.5 px-4 font-mono">{w.attributedQuantity}</td><td className="py-2.5 px-4 font-mono">{w.targetQuantity}<div className="text-[9px] text-slate-500">{w.targetSource}</div></td><td className="py-2.5 px-4 font-mono">{w.totalHours}</td><td className="py-2.5 px-4 font-mono">{w.efficiency}%</td></tr>)}{periodAssistants.length===0&&<tr><td colSpan={6} className="p-4 text-center text-slate-500">لا توجد سجلات للمساعدين في الفترة المحددة.</td></tr>}</tbody></table></div>
          </section>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800"><h3 className="text-sm font-semibold">الأفراد الذين انخفضت كفاءتهم مقارنة بالفترة السابقة</h3><p className="text-[11px] text-slate-500 mt-1">مقارنة نسبة البنط الفعلي إلى المستهدف المحسوب لكل عامل في فترتين متتاليتين، مع تطبيق فلاتر الماكينة والوردية الحالية.</p></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-xs"><thead><tr className="border-b text-slate-500"><th className="p-3">العامل</th><th className="p-3">الفئة</th><th className="p-3">كفاءة الفترة الحالية</th><th className="p-3">كفاءة الفترة السابقة</th><th className="p-3">التغير</th></tr></thead><tbody className="divide-y">{decliningWorkers.map(worker=><tr key={worker.employeeId}><td className="p-3 font-semibold">{worker.fullName}</td><td className="p-3">{worker.roleType==='weaver'?'نساج':'مساعد'}</td><td className="p-3 font-mono">{worker.efficiency}%</td><td className="p-3 font-mono">{worker.previousEfficiency}%</td><td className="p-3 font-mono font-bold text-red-700 dark:text-red-400">{worker.change}%</td></tr>)}{decliningWorkers.length===0&&<tr><td colSpan={5} className="p-5 text-center text-slate-500">لا توجد حالات انخفاض قابلة للمقارنة في الفترتين المحددتين.</td></tr>}</tbody></table></div>
          </section>
        </div>
      )}

      {tab === 'maintenance' && (
        <section className="space-y-5">
          <div className="grid grid-cols-2 xl:grid-cols-8 gap-3">
            <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4"><p className="text-xs text-slate-500">إجمالي الأعطال</p><strong className="text-2xl">{periodMaintenanceBreakdowns.length}</strong></div>
            <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4"><p className="text-xs text-slate-500">أعطال مفتوحة</p><strong className="text-2xl">{maintenanceOpenCount}</strong></div>
            <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4"><p className="text-xs text-slate-500">متأخرة أكثر من 24 ساعة</p><strong className="text-2xl text-rose-600">{maintenanceOverdueCount}</strong></div>
            <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4"><p className="text-xs text-slate-500">تم إصلاحها</p><strong className="text-2xl text-emerald-600">{maintenanceResolvedRows.length}</strong></div>
            <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4"><p className="text-xs text-slate-500">متوسط زمن الإصلاح (MTTR)</p><strong className="text-2xl">{maintenanceAvgRepair.toFixed(0)} <span className="text-sm">دقيقة</span></strong></div>
            <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4"><p className="text-xs text-slate-500">خطط وقائية نشطة</p><strong className="text-2xl">{data?.maintenanceReport.preventiveSchedules.active ?? 0}</strong></div>
            <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4"><p className="text-xs text-slate-500">خطط وقائية متأخرة</p><strong className="text-2xl text-rose-600">{data?.maintenanceReport.preventiveSchedules.overdue ?? 0}</strong></div>
            <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4"><p className="text-xs text-slate-500">مستحقة خلال 7 أيام</p><strong className="text-2xl text-amber-600">{data?.maintenanceReport.preventiveSchedules.dueWithinSevenDays ?? 0}</strong></div>
          </div>
          <div className="flex justify-end"><button type="button" onClick={exportMaintenanceWorkbook} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white"><Download className="h-4 w-4"/>تصدير تقرير الصيانة Excel</button></div>
          <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b dark:border-slate-800"><h3 className="font-semibold text-sm">تحليل الأعطال حسب الماكينة</h3><p className="text-xs text-slate-500 mt-1">متوسط زمن الإصلاح محسوب من وقت البلاغ حتى وقت إتمام الإصلاح. زمن التوقف المسجل مؤشر منفصل.</p></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-right text-xs"><thead><tr className="text-slate-500 border-b dark:border-slate-800"><th className="p-3">الماكينة</th><th className="p-3">عدد الأعطال</th><th className="p-3">مفتوحة</th><th className="p-3">تم إصلاحها</th><th className="p-3">زمن التوقف (دقيقة)</th><th className="p-3">متوسط الإصلاح (دقيقة)</th><th className="p-3">MTBF تاريخي تقريبي (ساعة تشغيل)</th></tr></thead><tbody className="divide-y dark:divide-slate-800">{periodMaintenanceByMachine.map(row=>{const source=data?.maintenanceReport.machineSummary.find(m=>m.machineNumber===row.machineNumber);return <tr key={row.machineNumber}><td className="p-3 font-semibold">{row.machineNumber}</td><td className="p-3">{row.count}</td><td className="p-3">{row.open}</td><td className="p-3">{row.resolved}</td><td className="p-3">{row.minutes.toLocaleString('en-US')}</td><td className="p-3">{row.resolved?(row.repairMinutes/row.resolved).toFixed(1):'—'}</td><td className="p-3">{source?.averageOperatingHoursBetweenBreakdowns ?? '—'}</td></tr>})}{!periodMaintenanceByMachine.length&&<tr><td colSpan={7} className="p-6 text-center text-slate-500">لا توجد بلاغات أعطال في الفترة المحددة.</td></tr>}</tbody></table></div>
          </div>
          <div className="rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b dark:border-slate-800"><h3 className="font-semibold text-sm">سجل الأعطال والصيانة</h3></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-right text-xs"><thead><tr className="text-slate-500 border-b dark:border-slate-800"><th className="p-3">التاريخ</th><th className="p-3">الماكينة</th><th className="p-3">النوع</th><th className="p-3">التصنيف</th><th className="p-3">الحالة</th><th className="p-3">الوصف</th><th className="p-3">الإجراء</th><th className="p-3">قطع الغيار</th><th className="p-3">التوقف</th><th className="p-3">زمن الإصلاح</th></tr></thead><tbody className="divide-y dark:divide-slate-800">{periodMaintenanceRecords.map(row=><tr key={row.id}><td className="p-3 whitespace-nowrap">{new Date(row.reportedAt).toLocaleString('ar-EG')}</td><td className="p-3 font-semibold">{row.machineNumber}</td><td className="p-3">{row.recordType==='breakdown'?'عطل':row.recordType==='preventive'?'وقائية':'فحص'}</td><td className="p-3">{row.category}</td><td className="p-3">{({open:'جديد',in_progress:'قيد الإصلاح',resolved:'تم الإصلاح',cancelled:'ملغي'} as Record<string,string>)[row.status]||row.status}</td><td className="p-3 whitespace-normal min-w-[170px]">{row.description}</td><td className="p-3 whitespace-normal">{row.actionTaken||'—'}</td><td className="p-3 whitespace-normal">{row.spareParts||'—'}</td><td className="p-3">{row.downtimeMinutes}</td><td className="p-3">{row.repairElapsedMinutes===null?'—':row.repairElapsedMinutes.toFixed(0)+' د'}</td></tr>)}{!periodMaintenanceRecords.length&&<tr><td colSpan={10} className="p-6 text-center text-slate-500">لا توجد سجلات صيانة في الفترة المحددة.</td></tr>}</tbody></table></div>
          </div>
          <p className="text-[11px] text-slate-500">تنبيه منهجي: MTBF المعروض تاريخي تقريبي محسوب من ساعات التشغيل المسجلة بين بلاغات الأعطال المسجلة على مستوى تاريخ الماكينة، وليس مقصورًا على الفترة المختارة. لا يمثل قياسًا نهائيًا قبل اكتمال تسجيل كل الأعطال. الأعطال التي لم تسجل لها أوقات إصلاح لا تدخل في MTTR.</p>
        </section>
      )}

      {tab === 'downtime' && (
        <section className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"><p className="text-xs text-slate-500">إجمالي وقت التوقف</p><strong className="text-2xl font-bold">{(downtimeTotalMinutes / 60).toFixed(1)} ساعة</strong><p className="text-xs text-slate-500 mt-1">{downtimeTotalMinutes.toLocaleString('en-US')} دقيقة</p></div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"><p className="text-xs text-slate-500">عدد مرات التوقف المسجلة</p><strong className="text-2xl font-bold">{periodDowntimeEntries.length}</strong></div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"><p className="text-xs text-slate-500">الماكينات المتأثرة</p><strong className="text-2xl font-bold">{downtimeMachineSummary.length}</strong></div>
          </div>
          <div className="flex justify-end"><button type="button" onClick={exportDowntimeWorkbook} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"><Download className="h-4 w-4"/>تصدير تقرير الأعطال Excel</button></div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800"><h3 className="text-sm font-semibold">تحليل التوقف حسب الماكينة</h3><p className="text-xs text-slate-500 mt-1">ترتيب تنازلي حسب إجمالي وقت التوقف خلال الفترة المحددة.</p></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-right text-xs"><thead><tr className="text-slate-500 border-b dark:border-slate-800"><th className="p-3">الماكينة</th><th className="p-3">مرات التوقف</th><th className="p-3">الدقائق</th><th className="p-3">الساعات</th></tr></thead><tbody className="divide-y dark:divide-slate-800">{downtimeMachineSummary.map(row=><tr key={row.machineNumber}><td className="p-3 font-semibold">{row.machineNumber}</td><td className="p-3">{row.occurrences}</td><td className="p-3">{row.minutes.toLocaleString('en-US')}</td><td className="p-3 font-semibold">{(row.minutes/60).toFixed(2)}</td></tr>)}{!downtimeMachineSummary.length&&<tr><td colSpan={4} className="p-6 text-center text-slate-500">لا توجد توقفات مسجلة في الفترة المحددة.</td></tr>}</tbody></table></div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800"><h3 className="text-sm font-semibold">سجل الأعطال والتوقفات التفصيلي</h3><p className="text-xs text-slate-500 mt-1">المصدر: سجلات الإنتاج التي تحتوي على مدة توقف مسجلة؛ لا يتم إنشاء أعطال افتراضية.</p></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-right text-xs"><thead><tr className="text-slate-500 border-b dark:border-slate-800"><th className="p-3">التاريخ</th><th className="p-3">رقم السجل</th><th className="p-3">الماكينة</th><th className="p-3">الوردية</th><th className="p-3">سبب التوقف</th><th className="p-3">التصنيف</th><th className="p-3">المدة</th><th className="p-3">الإنتاج (بنط)</th><th className="p-3">ملاحظات</th></tr></thead><tbody className="divide-y dark:divide-slate-800">{periodDowntimeEntries.map(row=><tr key={row.id}><td className="p-3 font-mono">{row.date}</td><td className="p-3 font-mono">{row.entryNumber}</td><td className="p-3 font-semibold">{row.machineNumber}</td><td className="p-3">{row.shiftName||'—'}</td><td className="p-3">{row.reasonName}</td><td className="p-3">{row.reasonCategory}</td><td className="p-3 font-semibold">{row.minutes} دقيقة</td><td className="p-3">{row.productionQuantity.toLocaleString('en-US')}</td><td className="p-3 max-w-[260px] whitespace-normal">{row.notes||'—'}</td></tr>)}{!periodDowntimeEntries.length&&<tr><td colSpan={9} className="p-6 text-center text-slate-500">لا توجد سجلات أعطال أو توقفات في الفترة المحددة.</td></tr>}</tbody></table></div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b dark:border-slate-800"><h3 className="text-sm font-semibold">أسباب التوقف المسجلة</h3></div>
            <div className="overflow-x-auto"><table className="w-full text-right text-xs"><thead><tr className="text-slate-500 border-b dark:border-slate-800"><th className="p-3">السبب</th><th className="p-3">مرات الحدوث</th><th className="p-3">إجمالي الدقائق</th></tr></thead><tbody className="divide-y dark:divide-slate-800">{periodDowntimeReasonSummary.map((row,i)=><tr key={i}><td className="p-3">{row.reasonName}</td><td className="p-3">{row.occurrences}</td><td className="p-3">{row.minutes.toLocaleString('en-US')}</td></tr>)}{!periodDowntimeReasonSummary.length&&<tr><td colSpan={3} className="p-5 text-center text-slate-500">لا توجد أسباب توقف مسجلة في الفترة المحددة.</td></tr>}</tbody></table></div>
          </div>
        </section>
      )}

      {tab === 'machines' && (
        <>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">إنتاج كل ماكينة</h3><p className="mt-1 text-xs text-slate-500">ملخص الإنتاج وساعات التشغيل والتوقف خلال الفترة المحددة</p></div><button type="button" onClick={exportMachineWorkbook} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"><Download className="h-4 w-4"/>تصدير Excel للماكينات والورديات</button></div>
            </div>
            <table className="w-full min-w-[680px] text-right text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                  <th className="px-4 py-3 whitespace-nowrap">الماكينة</th>
                  <th className="px-4 py-3 whitespace-nowrap">السجلات</th>
                  <th className="px-4 py-3 whitespace-nowrap">الإنتاج</th>
                  <th className="px-4 py-3 whitespace-nowrap">المستهدف</th>
                  <th className="px-4 py-3 whitespace-nowrap">الكفاءة</th>
                  <th className="px-4 py-3 whitespace-nowrap">التشغيل / التوقف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {periodMachineSummary.map((m) => (
                  <tr key={m.machineNumber}>
                    <td className="py-2 px-4 font-mono tabular-nums font-semibold">{m.machineNumber}</td>
                    <td className="py-2 px-4 font-mono tabular-nums">{m.entriesCount}</td>
                    <td className="py-2 px-4 font-mono tabular-nums font-bold">{m.totalQuantity}</td>
                    <td className="py-2 px-4 font-mono tabular-nums">{m.targetQuantity.toFixed(1)}</td>
                    <td className="py-2 px-4 font-mono tabular-nums font-bold">{m.efficiency}%</td>
                    <td className="py-2 px-4 font-mono tabular-nums text-slate-500">{m.operatingHours}س · {m.downtimeMinutes}د</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold">مقارنة الورديات بالمستهدف</h3>
              </div>
              <table className="w-full min-w-[680px] text-right text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                    <th className="px-4 py-3 whitespace-nowrap">الوردية</th>
                    <th className="px-4 py-3 whitespace-nowrap">المستهدف</th>
                    <th className="px-4 py-3 whitespace-nowrap">متوسط البنط</th>
                    <th className="px-4 py-3 whitespace-nowrap">الإجمالي</th>
                    <th className="px-4 py-3 whitespace-nowrap">المستهدف</th>
                    <th className="px-4 py-3 whitespace-nowrap">الكفاءة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {periodShiftSummary.map((s) => (
                    <tr key={s.shiftName}>
                      <td className="py-2 px-4 font-medium">{s.shiftName} ({s.durationHours}س)</td>
                      <td className="py-2 px-4 font-mono tabular-nums">{s.targetBunt}</td>
                      <td className="py-2 px-4 font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">{s.entriesCount ? (s.totalBunt / s.entriesCount).toFixed(2) : '0'}</td>
                      <td className="py-2 px-4 font-mono tabular-nums">{s.totalBunt}</td>
                      <td className="py-2 px-4 font-mono tabular-nums">{s.targetQuantity.toFixed(1)}</td>
                      <td className="py-2 px-4 font-mono tabular-nums font-bold">{s.efficiency}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold">تحليل أسباب التوقف</h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {periodDowntimeSummary.length === 0 ? (
                  <p className="p-4 text-slate-500">لا توجد توقفات مسجلة.</p>
                ) : (
                  periodDowntimeSummary.map((d) => (
                    <div key={d.reasonName} className="px-4 py-2.5 flex justify-between">
                      <span>{d.reasonName}</span>
                      <span className="font-mono tabular-nums">{d.minutes} دقيقة ({d.occurrences} مرات)</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800"><h3 className="text-sm font-semibold">أداء الماكينات حسب التصميم والمسنن واللون</h3><p className="mt-1 text-[11px] text-slate-500">التجميع مبني على سجلات الإنتاج المرتبطة ببنود الطلبيات داخل الفترة المحددة فقط.</p></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-right text-xs"><thead className="bg-slate-50 dark:bg-slate-800"><tr><th className="p-3">الماكينة</th><th className="p-3">التصميم</th><th className="p-3">مسنن الرسم</th><th className="p-3">اللون</th><th className="p-3">سجلات الإنتاج</th><th className="p-3">عدد البنود</th><th className="p-3">إجمالي البنط</th></tr></thead><tbody className="divide-y dark:divide-slate-800">{machineDesignPerformance.map((row)=><tr key={row.machineNumber+'|'+row.designCode+'|'+row.drawingGear+'|'+row.colors}><td className="p-3 font-mono font-semibold">{row.machineNumber}</td><td className="p-3">{row.designCode}</td><td className="p-3">{row.drawingGear}</td><td className="p-3">{row.colors}</td><td className="p-3">{row.entriesCount}</td><td className="p-3">{row.orderItemsCount}</td><td className="p-3 font-mono font-semibold text-teal-700">{row.totalBunt.toLocaleString('en-US')}</td></tr>)}{machineDesignPerformance.length===0&&<tr><td colSpan={7} className="p-6 text-center text-slate-500">لا توجد سجلات إنتاج مرتبطة بتصميمات وطلبيات في الفترة المحددة.</td></tr>}</tbody></table></div>
        </section>
        </>
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h3 className="text-sm font-semibold">مقارنة مساحة كل بند مطلوب بالقصات المسجلة</h3><p className="text-[11px] text-slate-500">المساحة المنفذة وبنط القصات محسوبان من صفوف ملفات القص المرتبطة بالتصميم والطلبية. سجلات الإنتاج اليدوية مستقلة ولا تدخل في هذه المقارنة. فلتر الفترة يحدد تاريخ إنشاء الطلبية.</p></div>
            <div className="flex flex-wrap items-center gap-2"><select aria-label="تصفية حسب العميل" value={orderCustomerFilter} onChange={(e) => setOrderCustomerFilter(e.target.value)} className="px-3 py-2 border rounded-md bg-transparent text-xs"><option value="all">كل العملاء</option>{Array.from(new Map((data?.orderItemPerformance || []).map((row) => [row.customerId, row.customerName])).entries()).map(([id, name]) => <option key={id} value={String(id)}>{name}</option>)}</select><button type="button" onClick={exportOrderItemWorkbook} className="inline-flex items-center gap-2 px-3 py-2 border rounded-md text-xs"><Download className="w-3.5 h-3.5" />تصدير المقارنة</button></div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">المساحة المطلوبة</div><strong className="text-lg">{orderItemTotals.target.toFixed(2)} م²</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">المساحة المحسوبة من القصات</div><strong className="text-lg text-teal-700">{orderItemTotals.actual.toFixed(2)} م²</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">المتبقي حسب البنود</div><strong className="text-lg">{orderItemTotals.remaining.toFixed(2)} م²</strong></div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto"><table className="w-full min-w-[1600px] text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800"><tr>{['العميل','الطلبية','التصميم','مسنن الرسم','اللون','المقاس','الكمية','المطلوب م²','بنط القصات','المساحة من القصات م²','المتبقي م²','نسبة الإنجاز','ربط القصات'].map(x => <th key={x} className="p-3 border-b">{x}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{filteredOrderItemPerformance.map(row => <React.Fragment key={row.itemId}>
                <tr className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60" onClick={() => setExpandedOrderItemId(current => current === row.itemId ? null : row.itemId)}>
                  <td className="p-3">{row.customerName}</td><td className="p-3 font-mono">{row.orderNumber}</td><td className="p-3">{row.designCode || row.productName}{row.designName ? ' — ' + row.designName : ''}</td><td className="p-3">{row.drawingGear || '—'}</td><td className="p-3">{row.colors || '—'}</td><td className="p-3">{row.size}</td><td className="p-3">{row.orderedQuantity}</td>
                  <td className="p-3 font-mono">{row.targetSquareMeters.toFixed(2)}</td><td className="p-3 font-mono">{row.actualBunt.toFixed(2)}</td><td className="p-3 font-mono font-semibold text-teal-700">{row.actualSquareMeters.toFixed(2)}</td><td className="p-3 font-mono">{row.remainingSquareMeters.toFixed(2)}</td><td className="p-3">{row.completionPercent.toFixed(1)}%</td><td className="p-3"><span className={row.cutRowsNeedReview > 0 ? 'text-amber-700' : row.storyLinked ? 'text-emerald-700' : 'text-amber-700'}>{row.cutRowsNeedReview > 0 ? 'قصات تحتاج توزيع' : row.storyLinked ? 'مرتبطة' : 'لا توجد قصات'}</span><span className="block text-[10px] text-slate-500 mt-1">{row.cutRows.length} صف محسوب · {row.cutRowsNeedReview} صف غير محسوب للمراجعة · {row.productionEntries.length} سجل إنتاج للمتابعة</span></td>
                </tr>
                {expandedOrderItemId === row.itemId && <tr><td colSpan={13} className="p-0 bg-slate-50/80 dark:bg-slate-950/50"><div className="p-4 space-y-4"><section className="space-y-2"><div className="text-xs font-semibold">صفوف القصات التي دخلت في حساب المساحة وبنط القصات</div>{row.cutRowsNeedReview > 0 && <p className="text-[11px] text-amber-700">يوجد {row.cutRowsNeedReview} صف قص مرتبط بتصميم مستخدم في أكثر من بند. لم نوزعه تلقائيًا حتى لا تتكرر المساحة أو البنط على أكثر من بند.</p>}{row.cutRows.length ? <div className="space-y-3"><div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-right text-[11px]"><thead><tr className="text-slate-500 border-b dark:border-slate-800"><th className="p-2">التصميم</th><th className="p-2">اللون</th><th className="p-2">المقاس</th><th className="p-2">إجمالي العدد</th><th className="p-2">المساحة م²</th><th className="p-2">المتر الطولي</th><th className="p-2">Schedule length</th><th className="p-2">صفوف المصدر</th><th className="p-2">الملفات</th></tr></thead><tbody>{groupedCutRowsForItem(row.cutRows).map(group=><tr key={group.key} className="border-b last:border-0 dark:border-slate-800"><td className="p-2">{group.designCode || '—'}</td><td className="p-2 font-mono">{group.colorCode || '—'}</td><td className="p-2 font-mono">{group.sizeCode || '—'}</td><td className="p-2 font-mono font-semibold">{group.adjustedCount.toLocaleString('en-US')}</td><td className="p-2 font-mono">{group.areaCalculated ? group.squareMeters.toFixed(2) : <span className="text-amber-700">جزئي — مقاس غير معروف</span>}</td><td className="p-2 font-mono">{group.linearMeters > 0 ? group.linearMeters.toFixed(2) : '—'}</td><td className="p-2 font-mono">{group.scheduleNeedsReview ? <span className="text-amber-700">غير موزع بين تصميمات الورقة</span> : group.scheduleLength > 0 ? group.scheduleLength.toFixed(2) : '—'}</td><td className="p-2">{group.sourceRows}</td><td className="p-2">{Array.from(group.fileNames).join('، ')}</td></tr>)}</tbody></table></div><details className="text-[11px]"><summary className="cursor-pointer text-slate-500">عرض صفوف القص الأصلية ({row.cutRows.length})</summary><div className="overflow-x-auto mt-2"><table className="w-full min-w-[900px] text-right"><thead><tr className="text-slate-500 border-b dark:border-slate-800"><th className="p-2">الملف</th><th className="p-2">الورقة</th><th className="p-2">كود القصة</th><th className="p-2">العدد</th><th className="p-2">المساحة م²</th><th className="p-2">Schedule length</th></tr></thead><tbody>{row.cutRows.map(cut=><tr key={cut.id} className="border-b last:border-0 dark:border-slate-800"><td className="p-2">{cut.fileName}</td><td className="p-2">{cut.sheetName || '—'}</td><td className="p-2 font-mono">{cut.drawingCode}</td><td className="p-2 font-mono">{cut.adjustedCount.toLocaleString('en-US')}</td><td className="p-2 font-mono">{cut.areaCalculated ? cut.squareMeters.toFixed(2) : <span className="text-amber-700">غير محسوبة</span>}</td><td className="p-2 font-mono">{cut.scheduleLength ? cut.scheduleLength.toFixed(2) : '—'}</td></tr>)}</tbody></table></div></details></div> : <p className="text-xs text-slate-500">لا توجد صفوف قص مرتبطة بهذا البند حتى الآن.</p>}</section><section className="space-y-2"><div className="text-xs font-semibold">سجلات الإنتاج اليدوية (للمتابعة فقط — لا تدخل في حساب القصات)</div>{row.productionEntries.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-[11px]"><thead><tr className="text-slate-500 border-b dark:border-slate-800"><th className="p-2">رقم السجل</th><th className="p-2">التاريخ</th><th className="p-2">الماكينة</th><th className="p-2">الوردية</th><th className="p-2">بنط الإنتاج</th><th className="p-2">القصة المرجعية</th><th className="p-2">الحالة</th></tr></thead><tbody>{row.productionEntries.map(entry=><tr key={entry.id} className="border-b last:border-0 dark:border-slate-800"><td className="p-2 font-mono">{entry.entryNumber}</td><td className="p-2 font-mono">{entry.productionDate}</td><td className="p-2">{entry.machineNumber}</td><td className="p-2">{entry.shiftName || '—'}</td><td className="p-2 font-mono font-semibold">{entry.quantityProduced.toLocaleString('en-US')}</td><td className="p-2">{entry.storyFileName || '—'}</td><td className="p-2">{entry.status === 'approved' ? 'معتمد' : 'مستورد تاريخي'}</td></tr>)}</tbody></table></div> : <p className="text-xs text-slate-500">لا توجد سجلات إنتاج مرتبطة بهذا البند.</p>}</section></div></td></tr>}
              </React.Fragment>)}{!filteredOrderItemPerformance.length && <tr><td colSpan={13} className="p-8 text-center text-slate-500">لا توجد بنود طلبيات للمقارنة.</td></tr>}</tbody>
            </table></div>
          </div>
          <section className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-900 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-amber-200 dark:border-amber-900 flex flex-wrap items-center justify-between gap-3">
              <div><h3 className="text-sm font-semibold">سجلات إنتاج تحتاج ربطًا ببنود الطلبيات</h3><p className="mt-1 text-[11px] text-slate-500">السجلات دي لم يتم توزيعها على بند طلبية بشكل مؤكد؛ لم نربطها تلقائيًا حتى لا تظهر كميات على عميل أو تصميم غلط.</p></div>
              <div className="text-left"><strong className="text-lg">{unlinkedProductionInPeriod.length.toLocaleString('en-US')} سجل</strong><p className="text-[11px] text-slate-500">{unlinkedProductionQuantity.toLocaleString('en-US')} بنط</p></div>
            </div>
            <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800"><tr>{['رقم السجل','التاريخ','الماكينة','الوردية','البنط','الطلبية','ملف القصة','سبب عدم الربط'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
              <tbody className="divide-y dark:divide-slate-800">{unlinkedProductionInPeriod.map(row => <tr key={row.id}>
                <td className="p-3 font-mono">{row.entryNumber}</td><td className="p-3 font-mono">{row.productionDate}</td><td className="p-3">{row.machineNumber}</td><td className="p-3">{row.shiftName || '—'}</td><td className="p-3 font-mono font-semibold">{row.quantityProduced.toLocaleString('en-US')}</td><td className="p-3">{row.orderNumber || (row.orderId ? '#' + row.orderId : '—')}</td><td className="p-3">{row.storyFileName || '—'}</td><td className="p-3 text-amber-700 dark:text-amber-400">{row.reason}</td>
              </tr>)}{!unlinkedProductionInPeriod.length && <tr><td colSpan={8} className="p-6 text-center text-slate-500">لا توجد سجلات إنتاج غير موزعة في الفترة المحددة.</td></tr>}</tbody>
            </table></div>
          </section>
        </div>
      )}

      {tab === 'daily' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">الإنتاج مقارنة بالفترة السابقة</p><strong className="text-xl">{periodTotals.quantity.toLocaleString('en-US')} بنط</strong><p className="text-[11px] text-slate-500">{previousPeriodBounds.from} إلى {previousPeriodBounds.to}: {previousPeriodTotals.quantity.toLocaleString('en-US')} بنط</p><p className={'text-[11px] font-semibold mt-1 ' + (productionChangePercent === null ? 'text-slate-500' : productionChangePercent >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400')}>{productionChangePercent === null ? 'لا توجد فترة سابقة للمقارنة' : (productionChangePercent > 0 ? '+' : '') + productionChangePercent + '% عن الفترة السابقة'}</p></div>
          <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">الطلبيات</p><strong className="text-xl">{periodOrderTotals.count}</strong><p className="text-[11px] text-slate-500">{periodOrderTotals.items} بند · {periodOrderTotals.quantity} وحدة</p></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">التصميمات</p><strong className="text-xl">{periodDesignCount}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">القص</p><strong className="text-xl">{periodCutTotals.cut}</strong><p className="text-[11px] text-slate-500">هالك {periodCutTotals.waste} · {periodCutTotals.entries} سجل</p></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">العطلات الرسمية</p><strong className="text-xl">{periodHolidayCount}</strong></div>
          </div>
          
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800"><div><h3 className="text-sm font-semibold">تفاصيل الإنتاج اليومية</h3><p className="mt-1 text-xs text-slate-500">تفصيل كل يوم داخل الفترة المختارة</p></div><button type="button" onClick={exportPeriodImage} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"><Download className="h-4 w-4"/>تصدير التقرير</button></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                <th className="px-4 py-3 whitespace-nowrap">التاريخ</th>
                <th className="px-4 py-3 whitespace-nowrap">عدد السجلات</th>
                <th className="px-4 py-3 whitespace-nowrap">إجمالي الإنتاج (بنط)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {periodRows.map((d) => (
                <tr key={d.date}>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-medium">{d.date}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{d.entriesCount}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">{d.totalBunt.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">عدد الحركات</p><strong className="text-xl">{inventoryTotals.transactions}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">الوارد</p><strong className="text-xl text-emerald-700 dark:text-emerald-400">{inventoryTotals.inbound.toLocaleString('en-US')}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">المنصرف</p><strong className="text-xl">{inventoryTotals.outbound.toLocaleString('en-US')}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">المرتجع</p><strong className="text-xl">{inventoryTotals.returned.toLocaleString('en-US')}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">الحركات المعكوسة</p><strong className="text-xl">{inventoryTotals.reversed.toLocaleString('en-US')}</strong></div>
          </div>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">حركة المخزون حسب التاريخ</h3><p className="text-[11px] text-slate-500 mt-1">الحركات المعكوسة تظهر منفصلة ولا تدخل ضمن الوارد أو المنصرف حتى لا يتكرر احتساب أثرها.</p></div><button type="button" onClick={() => downloadWorkbook('تقرير حركة المخزون', periodBounds.from + ' إلى ' + periodBounds.to, [{name:'الحركات اليومية',rows:periodInventory.map(row=>({'التاريخ':row.date,'عدد الحركات':row.transactionsCount,'الوارد':row.inboundQuantity,'المنصرف':row.outboundQuantity,'المرتجع':row.returnQuantity,'المعكوس':row.reversalQuantity}))},{name:'أرصدة الخامات',rows:(data?.materialBalances||[]).map(row=>({'كود الصنف':row.sku,'الخامة':row.nameAr,'التصنيف':row.category,'الرصيد الحالي':row.currentStock,'حد الأمان':row.minStockLevel,'الوحدة':row.unit,'الحالة':row.isLowStock?'منخفض':'طبيعي'}))}], 'inventory-report-' + reportDate)} className="px-3 py-2 bg-teal-700 text-white rounded-md text-xs">تصدير Excel</button></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-xs"><thead><tr className="border-b text-slate-500"><th className="p-3">التاريخ</th><th className="p-3">عدد الحركات</th><th className="p-3">الوارد</th><th className="p-3">المنصرف</th><th className="p-3">المرتجع</th><th className="p-3">المعكوس</th></tr></thead><tbody className="divide-y">{periodInventory.map(row=><tr key={row.date}><td className="p-3 font-mono">{row.date}</td><td className="p-3">{row.transactionsCount}</td><td className="p-3">{row.inboundQuantity}</td><td className="p-3">{row.outboundQuantity}</td><td className="p-3">{row.returnQuantity}</td><td className="p-3">{row.reversalQuantity}</td></tr>)}{periodInventory.length===0&&<tr><td colSpan={6} className="p-5 text-center text-slate-500">لا توجد حركات مخزون في الفترة المحددة.</td></tr>}</tbody></table></div>
          </section>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"><div className="px-5 py-3 border-b"><h3 className="text-sm font-semibold">أرصدة الخامات الحالية</h3><p className="text-[11px] text-slate-500 mt-1">الرصيد الحالي من بطاقة الصنف، ولا يتغير بتغيير فترة التقرير.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-xs"><thead><tr className="border-b text-slate-500"><th className="p-3">الكود</th><th className="p-3">الخامة</th><th className="p-3">التصنيف</th><th className="p-3">الرصيد</th><th className="p-3">حد الأمان</th><th className="p-3">الحالة</th></tr></thead><tbody className="divide-y">{(data?.materialBalances||[]).filter(row=>row.isActive).map(row=><tr key={row.id} className={row.isLowStock?'bg-red-50/60 dark:bg-red-950/20':''}><td className="p-3 font-mono">{row.sku}</td><td className="p-3 font-semibold">{row.nameAr}</td><td className="p-3">{row.category}</td><td className="p-3">{row.currentStock} {row.unit}</td><td className="p-3">{row.minStockLevel} {row.unit}</td><td className="p-3">{row.isLowStock?'يحتاج إعادة طلب':'طبيعي'}</td></tr>)}</tbody></table></div></section>
        </div>
      )}

      {tab === 'purchases' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">أوامر الشراء</p><strong className="text-xl">{purchaseTotals.orders}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">القيمة الإجمالية</p><strong className="text-xl">{purchaseTotals.amount.toLocaleString('en-US')}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">الكميات المطلوبة</p><strong className="text-xl">{purchaseTotals.ordered.toLocaleString('en-US')}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">الكميات المستلمة</p><strong className="text-xl text-emerald-700 dark:text-emerald-400">{purchaseTotals.received.toLocaleString('en-US')}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">أوامر مفتوحة</p><strong className="text-xl">{purchaseTotals.pending}</strong></div>
          </div>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"><div className="px-5 py-3 border-b flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">ملخص المشتريات اليومي</h3><button type="button" onClick={() => downloadWorkbook('تقرير المشتريات', periodBounds.from + ' إلى ' + periodBounds.to, [{name:'ملخص يومي',rows:periodPurchases.map(row=>({'التاريخ':row.date,'الأوامر':row.ordersCount,'القيمة':row.totalAmount,'المطلوب':row.quantityOrdered,'المستلم':row.quantityReceived,'المفتوح':row.pendingOrdersCount}))},{name:'الموردون',rows:(data?.purchaseSupplierSummary||[]).map(row=>({'المورد':row.supplierName,'أوامر الشراء':row.ordersCount,'القيمة':row.totalAmount,'الأوامر المفتوحة':row.pendingOrdersCount}))}], 'purchases-report-' + reportDate)} className="px-3 py-2 bg-teal-700 text-white rounded-md text-xs">تصدير Excel</button></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-xs"><thead><tr className="border-b text-slate-500"><th className="p-3">التاريخ</th><th className="p-3">الأوامر</th><th className="p-3">القيمة</th><th className="p-3">المطلوب</th><th className="p-3">المستلم</th><th className="p-3">المفتوح</th></tr></thead><tbody className="divide-y">{periodPurchases.map(row=><tr key={row.date}><td className="p-3 font-mono">{row.date}</td><td className="p-3">{row.ordersCount}</td><td className="p-3">{row.totalAmount}</td><td className="p-3">{row.quantityOrdered}</td><td className="p-3">{row.quantityReceived}</td><td className="p-3">{row.pendingOrdersCount}</td></tr>)}{periodPurchases.length===0&&<tr><td colSpan={6} className="p-5 text-center text-slate-500">لا توجد مشتريات في الفترة المحددة.</td></tr>}</tbody></table></div></section>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"><div className="px-5 py-3 border-b"><h3 className="text-sm font-semibold">ملخص الموردين</h3><p className="text-[11px] text-slate-500 mt-1">القيم تراكمية لجميع أوامر الشراء غير الملغاة.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-right text-xs"><thead><tr className="border-b text-slate-500"><th className="p-3">المورد</th><th className="p-3">أوامر الشراء</th><th className="p-3">القيمة</th><th className="p-3">أوامر مفتوحة</th></tr></thead><tbody className="divide-y">{(data?.purchaseSupplierSummary||[]).map(row=><tr key={row.supplierId}><td className="p-3 font-semibold">{row.supplierName}</td><td className="p-3">{row.ordersCount}</td><td className="p-3">{row.totalAmount}</td><td className="p-3">{row.pendingOrdersCount}</td></tr>)}</tbody></table></div></section>
        </div>
      )}

      {tab === 'hr' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">سجلات الحضور</p><strong className="text-xl">{hrTotals.records}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">حضور فعلي</p><strong className="text-xl text-emerald-700 dark:text-emerald-400">{hrTotals.present}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">غياب</p><strong className="text-xl text-red-700 dark:text-red-400">{hrTotals.absent}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">تأخير</p><strong className="text-xl text-amber-700 dark:text-amber-400">{hrTotals.late}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">إجازات</p><strong className="text-xl">{hrTotals.leave}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">ساعات عمل</p><strong className="text-xl">{hrTotals.regular.toFixed(1)}</strong></div>
            <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><p className="text-[11px] text-slate-500">ساعات إضافية</p><strong className="text-xl">{hrTotals.overtime.toFixed(1)}</strong></div>
          </div>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"><div className="px-5 py-3 border-b flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">الحضور والانصراف حسب اليوم</h3><button type="button" onClick={() => downloadWorkbook('تقرير الموارد البشرية', periodBounds.from + ' إلى ' + periodBounds.to, [{name:'الحضور اليومي',rows:periodHr.map(row=>({'التاريخ':row.date,'السجلات':row.recordsCount,'حضور':row.presentCount,'غياب':row.absentCount,'تأخير':row.lateCount,'إجازة':row.leaveCount,'ساعات العمل':row.regularHours,'الإضافي':row.overtimeHours}))},{name:'ملخص حضور الموظفين',rows:periodEmployeeAttendance.map(row=>({'الموظف':row.fullName,'أيام الحضور':row.attendanceDays,'ورديات الحضور':row.presentCount+row.lateCount,'غياب':row.absentCount,'تأخير':row.lateCount,'ساعات العمل':row.regularHours,'إضافي':row.overtimeHours,'ورديات الإنتاج':row.productionShifts,'إنتاج دون حضور':row.productionWithoutAttendanceShifts}))},{name:'حالة الموظفين',rows:(data?.employeeStatusSummary||[]).map(row=>({'الفئة':row.roleType,'نشط':row.activeCount,'غير نشط':row.inactiveCount}))}], 'hr-report-' + reportDate)} className="px-3 py-2 bg-teal-700 text-white rounded-md text-xs">تصدير Excel</button></div><div className="overflow-x-auto"><table className="w-full min-w-[820px] text-right text-xs"><thead><tr className="border-b text-slate-500"><th className="p-3">التاريخ</th><th className="p-3">السجلات</th><th className="p-3">حضور</th><th className="p-3">غياب</th><th className="p-3">تأخير</th><th className="p-3">إجازة</th><th className="p-3">ساعات العمل</th><th className="p-3">إضافي</th></tr></thead><tbody className="divide-y">{periodHr.map(row=><tr key={row.date}><td className="p-3 font-mono">{row.date}</td><td className="p-3">{row.recordsCount}</td><td className="p-3">{row.presentCount}</td><td className="p-3">{row.absentCount}</td><td className="p-3">{row.lateCount}</td><td className="p-3">{row.leaveCount}</td><td className="p-3">{row.regularHours}</td><td className="p-3">{row.overtimeHours}</td></tr>)}{periodHr.length===0&&<tr><td colSpan={8} className="p-5 text-center text-slate-500">لا توجد سجلات حضور في الفترة المحددة.</td></tr>}</tbody></table></div></section>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b"><h3 className="text-sm font-semibold">ملخص الحضور والإنتاج لكل موظف</h3><p className="text-[11px] text-slate-500 mt-1">المقارنة داخل الفترة المحددة؛ تُحتسب وردية الإنتاج فقط إذا كان لها حضور فعلي (حاضر أو متأخر)، ولا تُحتسب السجلات المعكوسة أو المسودات.</p></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[1120px] text-right text-xs">
              <thead><tr className="border-b text-slate-500"><th className="p-3">الموظف</th><th className="p-3">أيام الحضور</th><th className="p-3">ورديات حضور</th><th className="p-3">غياب</th><th className="p-3">تأخير</th><th className="p-3">ساعات أساسية</th><th className="p-3">إضافي</th><th className="p-3">ورديات إنتاج</th><th className="p-3">إنتاج دون حضور</th></tr></thead>
              <tbody className="divide-y">{periodEmployeeAttendance.map(row=><tr key={row.employeeId} className={row.productionWithoutAttendanceShifts>0?'bg-amber-50/60 dark:bg-amber-950/20':''}>
                <td className="p-3 font-semibold">{row.fullName}<div className="text-[10px] text-slate-500">{row.roleType==='weaver'?'نساج':row.roleType==='assistant'?'مساعد':row.roleType}</div></td>
                <td className="p-3">{row.attendanceDays}</td><td className="p-3">{row.presentCount+row.lateCount}</td><td className="p-3">{row.absentCount}</td><td className="p-3">{row.lateCount}</td><td className="p-3">{row.regularHours}</td><td className="p-3">{row.overtimeHours}</td><td className="p-3">{row.productionShifts}</td><td className="p-3 font-semibold">{row.productionWithoutAttendanceShifts}</td>
              </tr>)}{periodEmployeeAttendance.length===0&&<tr><td colSpan={9} className="p-5 text-center text-slate-500">لا توجد بيانات حضور أو إنتاج للموظفين في الفترة المحددة.</td></tr>}</tbody>
            </table></div>
          </section>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"><div className="px-5 py-3 border-b"><h3 className="text-sm font-semibold">حالة العمالة النشطة والتاريخية</h3><p className="text-[11px] text-slate-500 mt-1">الموظفون غير النشطين يظلون محفوظين لأغراض التاريخ والتقارير.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-right text-xs"><thead><tr className="border-b text-slate-500"><th className="p-3">الفئة</th><th className="p-3">نشط</th><th className="p-3">غير نشط</th></tr></thead><tbody className="divide-y">{(data?.employeeStatusSummary||[]).map(row=><tr key={row.roleType}><td className="p-3 font-semibold">{row.roleType==='weaver'?'نساج':row.roleType==='assistant'?'مساعد':row.roleType==='cutter'?'عامل قص':row.roleType==='supervisor'?'مشرف':row.roleType==='technician'?'فني':row.roleType}</td><td className="p-3">{row.activeCount}</td><td className="p-3">{row.inactiveCount}</td></tr>)}</tbody></table></div></section>
        </div>
      )}

      {tab === 'import' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                استيراد ملف الإنتاج المرجعي (production.xlsx)
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                يقرأ ورقة «سجل الإنتاج» ويحافظ على الأسماء مطابقة حرفيًا، مع استمرار فحص سلامة الاستيراد داخليًا.
              </p>
            </div>
            {hasPermission('imports.manage') && (
              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-4 h-4" />
                <span>{importing ? 'جارٍ قراءة الملف...' : 'رفع ملف Excel (.xlsx)'}</span>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelFile} className="hidden" disabled={importing} />
              </label>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">دفعات الاستيراد (Import Batches)</h3>
            </div>
            {data.importBatches.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">لم يتم رفع ملفات Excel بعد.</p>
            ) : (
              <table className="w-full min-w-[680px] text-right text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                    <th className="px-4 py-3 whitespace-nowrap">الدفعة</th>
                    <th className="px-4 py-3 whitespace-nowrap">الملف والورقة</th>
                    <th className="px-4 py-3 whitespace-nowrap">الصفوف</th>
                    <th className="px-4 py-3 whitespace-nowrap">إجمالي الإنتاج</th>
                    <th className="px-4 py-3 whitespace-nowrap">الحالة</th>
                    <th className="px-4 py-3 whitespace-nowrap">معاينة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {data.importBatches.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">{b.batchNumber}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{b.fileName} · <span className="text-slate-500">{b.sheetName}</span></td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">{b.validRows} / {b.totalRows}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-bold">{b.totalImportedQuantity.toLocaleString('en-US')}</td>
                      <td className="px-4 py-3 whitespace-nowrap"><StatusLabel status={b.status} /></td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button type="button" onClick={() => loadBatchRows(b.id)} className="text-teal-700 dark:text-teal-400 hover:underline cursor-pointer">
                          عرض الصفوف
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {selectedBatchId !== null && batchRows.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div><h3 className="text-sm font-semibold">صفوف الدفعة #{selectedBatchId}</h3><span className="text-xs text-slate-500">المقبول: {batchRows.filter(row => row.reviewStatus === 'accepted').length} · قيد المراجعة: {batchRows.filter(row => row.reviewStatus !== 'accepted').length}</span></div>
                <div className="flex items-center gap-3"><span className="text-xs text-slate-500 font-mono tabular-nums">{batchRows.length} صف</span>{hasPermission('imports.manage') && <button type="button" disabled={importing || batchRows.every(row => row.reviewStatus !== 'accepted')} onClick={handleCommitBatch} className="px-3 py-2 text-xs bg-teal-700 text-white rounded-md disabled:opacity-50">{importing ? 'جارٍ الترحيل...' : 'ترحيل الصفوف المقبولة للإنتاج'}</button>}</div>
              </div>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full min-w-[680px] text-right text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                      <th className="px-4 py-3 whitespace-nowrap">#</th>
                      <th className="px-4 py-3 whitespace-nowrap">التاريخ · الماكينة · الوردية</th>
                      <th className="px-4 py-3 whitespace-nowrap">النساج / المساعد</th>
                      <th className="px-4 py-3 whitespace-nowrap">الإنتاج</th>
                      <th className="px-4 py-3 whitespace-nowrap">المراجعة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                    {batchRows.slice(0, 100).map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 px-4 font-mono tabular-nums">{r.rowIndex}</td>
                        <td className="py-2 px-4 font-mono tabular-nums">
                          {r.rawDate} · {r.machineNumber} · {r.shiftName}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{r.weaverNames} {r.assistantNames ? `· ${r.assistantNames}` : ''}</td>
                        <td className="py-2 px-4 font-mono tabular-nums font-semibold">{r.quantity}</td>
                        <td className="py-2 px-4 flex items-center gap-2">
                          <StatusLabel status={r.reviewStatus} />
                          {r.reviewStatus !== 'accepted' && hasPermission('imports.manage') && (
                            <button
                              type="button"
                              onClick={() => handleReviewRow(r.id, r.reviewStatus === 'accepted' ? 'flagged' : 'accepted')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{r.reviewStatus === 'accepted' ? 'تعليم' : 'اعتماد'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
