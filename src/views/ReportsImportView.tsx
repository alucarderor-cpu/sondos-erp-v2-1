import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import { downloadDataImage } from '../lib/exportImage.ts';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

interface ReportsPayload {
  byMachine: Array<{ machineNumber: string; status: string; entriesCount: number; totalQuantity: number; operatingHours: number; downtimeMinutes: number }>;
  byShift: Array<{ shiftName: string; durationHours: number; targetBunt: number; entriesCount: number; totalQuantity: number; totalBunt: number; avgBuntPerShift: number }>;
  workerPerformance: Array<{
    employeeId: number;
    fullName: string;
    roleType: string;
    entriesCount: number;
    machinesWorkedCount: number;
    totalHours: number;
    overtimeHours: number;
    attributedQuantity: number;
    attributedBunt: number;
    buntPerHour: number;
  }>;
  downtimeBreakdown: Array<{ reasonName: string; minutes: number; occurrences: number }>;
  dailySummary: Array<{ date: string; entriesCount: number; totalQuantity: number; totalBunt: number }>;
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
  const [tab, setTab] = useState<'workers' | 'machines' | 'daily' | 'import'>('workers');

  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [batchRows, setBatchRows] = useState<ImportRowItem[]>([]);
  const [importing, setImporting] = useState(false);
  const [reportPeriod, setReportPeriod] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<ReportsPayload>('/api/reports');
      setData(res);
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
        if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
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
    return { from: iso(start), to: iso(end) };
  })();
  const periodRows = (data?.dailySummary || []).filter((row) => row.date >= periodBounds.from && row.date <= periodBounds.to);
  const periodTotals = periodRows.reduce((acc, row) => ({ entries: acc.entries + row.entriesCount, quantity: acc.quantity + row.totalQuantity, bunt: acc.bunt + row.totalBunt }), { entries: 0, quantity: 0, bunt: 0 });
  const periodName = reportPeriod === 'day' ? 'اليومي' : reportPeriod === 'week' ? 'الأسبوعي' : reportPeriod === 'month' ? 'الشهري' : 'السنوي';
  const exportPeriodImage = () => downloadDataImage('تقرير الإنتاج ' + periodName, periodBounds.from + ' — ' + periodBounds.to, [
    { label: 'إجمالي الإنتاج', value: String(periodTotals.quantity) },
    { label: 'إجمالي البنط', value: periodTotals.bunt.toFixed(2) },
    { label: 'عدد السجلات', value: String(periodTotals.entries) },
    ...periodRows.map((row) => ({ label: row.date + ' — ' + row.entriesCount + ' سجل', value: row.totalQuantity + ' إنتاج — ' + row.totalBunt.toFixed(2) + ' بنط' })),
  ], 'production-' + reportPeriod + '-' + reportDate);
  if (loading) return <LoadingRows cols={6} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="التقارير والتحليلات واستيراد Excel"
        subtitle="مؤشر البنط/ساعة مع مراعاة الورديات والإضافي والتوقف والتنقل بين الماكينات · استيراد production.xlsx"
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit text-xs">
        {[
          { k: 'workers', label: 'أداء الأفراد (البنط/ساعة)' },
          { k: 'machines', label: 'الماكينات والورديات والتوقف' },
          { k: 'daily', label: 'التقرير اليومي' },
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

      {tab === 'workers' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 flex items-center justify-between gap-2"><span>يُسجل كامل الإنتاج لكل مشارك حسب قاعدة المصنع، ويُحسب معدل البنط/ساعة من ساعات العمل الفعلية والإضافية.</span><button type="button" onClick={() => downloadDataImage("تقرير كفاءة الناسجين", "ترتيب حسب البنط لكل ساعة", data.workerPerformance.slice(0,30).map((w,i) => ({label:(i+1)+". "+w.fullName,value:w.buntPerHour+" بنط/ساعة — "+w.attributedBunt+" بنط"})), "worker-efficiency-report")} className="inline-flex items-center gap-1 px-3 py-2 border border-teal-600 text-teal-700 rounded-md"><Download className="w-3 h-3"/>تصدير صورة</button></div>
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">الاسم المرجعي</th>
                <th className="py-2.5 px-4">الدور</th>
                <th className="py-2.5 px-4">السجلات / الماكينات</th>
                <th className="py-2.5 px-4">الساعات (الإضافي)</th>
                <th className="py-2.5 px-4">الإنتاج المنسوب</th>
                <th className="py-2.5 px-4">البنط المنسوب</th>
                <th className="py-2.5 px-4">البنط / ساعة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {data.workerPerformance.map((w) => (
                <tr key={w.employeeId} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-semibold">{w.fullName}</td>
                  <td className="py-2.5 px-4">{w.roleType === 'weaver' ? 'نساج' : 'مساعد نساج'}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{w.entriesCount} سجل · {w.machinesWorkedCount} ماكينة</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{w.totalHours}س ({w.overtimeHours}س إضافي)</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{w.attributedQuantity}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{w.attributedBunt}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">{w.buntPerHour}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'machines' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">إنتاج كل ماكينة</h3><button type="button" onClick={() => downloadDataImage("تقرير الماكينات", "الإنتاج والتشغيل والتوقف", data.byMachine.map(m => ({label:"ماكينة "+m.machineNumber,value:m.totalQuantity+" إنتاج — "+m.operatingHours+" ساعة — "+m.downtimeMinutes+" دقيقة توقف"})), "machine-report")} className="text-xs text-teal-700">تصدير صورة</button></div>
            </div>
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                  <th className="py-2 px-4">الماكينة</th>
                  <th className="py-2 px-4">السجلات</th>
                  <th className="py-2 px-4">الإنتاج</th>
                  <th className="py-2 px-4">التشغيل / التوقف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {data.byMachine.map((m) => (
                  <tr key={m.machineNumber}>
                    <td className="py-2 px-4 font-mono tabular-nums font-semibold">{m.machineNumber}</td>
                    <td className="py-2 px-4 font-mono tabular-nums">{m.entriesCount}</td>
                    <td className="py-2 px-4 font-mono tabular-nums font-bold">{m.totalQuantity}</td>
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
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                    <th className="py-2 px-4">الوردية</th>
                    <th className="py-2 px-4">المستهدف</th>
                    <th className="py-2 px-4">متوسط البنط</th>
                    <th className="py-2 px-4">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {data.byShift.map((s) => (
                    <tr key={s.shiftName}>
                      <td className="py-2 px-4 font-medium">{s.shiftName} ({s.durationHours}س)</td>
                      <td className="py-2 px-4 font-mono tabular-nums">{s.targetBunt}</td>
                      <td className="py-2 px-4 font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">{s.avgBuntPerShift}</td>
                      <td className="py-2 px-4 font-mono tabular-nums">{s.totalBunt}</td>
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
                {data.downtimeBreakdown.length === 0 ? (
                  <p className="p-4 text-slate-500">لا توجد توقفات مسجلة.</p>
                ) : (
                  data.downtimeBreakdown.map((d) => (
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
      )}

      {tab === 'daily' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2"><select value={reportPeriod} onChange={(e) => setReportPeriod(e.target.value as typeof reportPeriod)} className="px-3 py-2 border rounded-md bg-transparent text-xs"><option value="day">يومي</option><option value="week">أسبوعي</option><option value="month">شهري</option><option value="year">سنوي</option></select><input type="date" value={reportDate} onChange={(e) => setReportDate(e.target.value)} className="px-3 py-2 border rounded-md bg-transparent text-xs"/><span className="text-xs text-slate-500">{periodBounds.from} — {periodBounds.to}</span><button type="button" onClick={exportPeriodImage} className="mr-auto px-3 py-2 bg-teal-700 text-white rounded-md text-xs">تصدير التقرير صورة</button></div>
            <div className="grid grid-cols-3 gap-3"><div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800"><p className="text-[11px] text-slate-500">الإنتاج</p><strong className="text-xl">{periodTotals.quantity.toLocaleString("en-US")}</strong></div><div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800"><p className="text-[11px] text-slate-500">البنط</p><strong className="text-xl">{periodTotals.bunt.toFixed(2)}</strong></div><div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800"><p className="text-[11px] text-slate-500">السجلات</p><strong className="text-xl">{periodTotals.entries}</strong></div></div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-4">التاريخ</th>
                <th className="py-2.5 px-4">عدد السجلات</th>
                <th className="py-2.5 px-4">إجمالي الإنتاج</th>
                <th className="py-2.5 px-4">إجمالي البنط</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {periodRows.map((d) => (
                <tr key={d.date}>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-medium">{d.date}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{d.entriesCount}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-bold">{d.totalQuantity}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-teal-700 dark:text-teal-400">{d.totalBunt.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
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
                يقرأ ورقة «سجل الإنتاج»، يحافظ على الأسماء مطابقة حرفيًا، ويعزل المجموعات المكررة حسب (التاريخ + الماكينة + الوردية) للمراجعة دون حذف تلقائي.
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
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">الدفعة</th>
                    <th className="py-2.5 px-4">الملف والورقة</th>
                    <th className="py-2.5 px-4">الصفوف</th>
                    <th className="py-2.5 px-4">مجموعات التكرار</th>
                    <th className="py-2.5 px-4">إجمالي الإنتاج</th>
                    <th className="py-2.5 px-4">الحالة</th>
                    <th className="py-2.5 px-4">معاينة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {data.importBatches.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">{b.batchNumber}</td>
                      <td className="py-2.5 px-4">{b.fileName} · <span className="text-slate-500">{b.sheetName}</span></td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">{b.validRows} / {b.totalRows}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">{b.duplicateGroupsCount}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-bold">{b.totalImportedQuantity.toLocaleString('en-US')}</td>
                      <td className="py-2.5 px-4"><StatusLabel status={b.status} /></td>
                      <td className="py-2.5 px-4">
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
                <h3 className="text-sm font-semibold">صفوف الدفعة #{selectedBatchId} (المكررات معلمة للمراجعة)</h3>
                <span className="text-xs text-slate-500 font-mono tabular-nums">{batchRows.length} صف</span>
              </div>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                      <th className="py-2 px-4">#</th>
                      <th className="py-2 px-4">التاريخ · الماكينة · الوردية</th>
                      <th className="py-2 px-4">النساج / المساعد</th>
                      <th className="py-2 px-4">الإنتاج</th>
                      <th className="py-2 px-4">المراجعة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                    {batchRows.slice(0, 100).map((r) => (
                      <tr key={r.id} className={r.isDuplicate ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''}>
                        <td className="py-2 px-4 font-mono tabular-nums">{r.rowIndex}</td>
                        <td className="py-2 px-4 font-mono tabular-nums">
                          {r.rawDate} · {r.machineNumber} · {r.shiftName}
                          {r.isDuplicate && (
                            <span className="mr-2 inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="w-3 h-3" /> تكرار
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-4">{r.weaverNames} {r.assistantNames ? `· ${r.assistantNames}` : ''}</td>
                        <td className="py-2 px-4 font-mono tabular-nums font-semibold">{r.quantity}</td>
                        <td className="py-2 px-4 flex items-center gap-2">
                          <StatusLabel status={r.reviewStatus} />
                          {r.isDuplicate && hasPermission('imports.manage') && (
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
