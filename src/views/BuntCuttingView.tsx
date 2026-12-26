import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Plus, Trash2, Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';
import { calculateStoryLinearMeters, calculateStoryMetrics, getStoryCutGroupKey, isStoryScheduleLengthLabel, normalizeStoryColorCode, parseStoryDrawingCode, parseStorySourceCount, resolveStorySize, sumUniqueStoryScheduleLengths } from '../server/story-calculations.ts';

interface BuntPayload {
  calculations: Array<{
    id: number;
    calculationNumber: string;
    entryNumber: string;
    productionDate: string;
    orderNumber: string;
    productName: string;
    widthCm: number;
    lengthCm: number;
    densityPicks: number;
    formulaFactor: number;
    quantityProduced: number;
    calculatedBunt: number;
    calculatedSquareMeters: number;
    squareMetersPerBunt: number | null;
    storyFileName: string;
    operatingGear: number | null;
    drawingGear: number | null;
    pickRatio: number | null;
    reedSpec: string;
    status: string;
    reviewNotes: string;
  }>;
  productionEntries: Array<{ id: number; entryNumber: string; productionDate: string; quantityProduced: number; orderItemId: number | null; squareMetersPerBunt: number | null; storyFileName: string; drawingGear: number | null; operatingGear: number | null }>;
  orderItems: Array<{ id: number; productName: string; buntPerUnit: number; widthCm?: number; lengthCm?: number }>;
}

export function BuntView() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<BuntPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [productionEntryId, setProductionEntryId] = useState('');
  const [orderItemId, setOrderItemId] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<BuntPayload>('/api/bunt');
      setData(res);
      if (res.productionEntries[0] && !productionEntryId) {
        setProductionEntryId(String(res.productionEntries[0].id));
        if (res.productionEntries[0].orderItemId) {
          setOrderItemId(String(res.productionEntries[0].orderItemId));
        }
      }
      if (res.orderItems[0] && !orderItemId) {
        setOrderItemId(String(res.orderItems[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل حسابات البنط');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectedProduction = data?.productionEntries.find(row => String(row.id) === productionEntryId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/bunt', {
        method: 'POST',
        body: JSON.stringify({
          productionEntryId: Number(productionEntryId),
          orderItemId: Number(orderItemId),
          reviewNotes,
        }),
      });
      setShowAdd(false);
      setReviewNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء حساب البنط');
    }
  };

  const handleAction = async (id: number, action: 'review' | 'approve') => {
    try {
      setError(null);
      await apiFetch(`/api/bunt/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تنفيذ الإجراء');
    }
  };

  if (loading) return <LoadingRows cols={6} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="حسابات البنط"
        subtitle="عرض السجلات التاريخية فقط. حسابات البنط متوقفة مؤقتًا، وسيتم إعادة تصميمها لاحقًا لتعمل مع تسجيل القصات وليس تسجيل الإنتاج."
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs items-end"
        >
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">سجل الإنتاج</label>
            <select
              value={productionEntryId}
              onChange={(e) => setProductionEntryId(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              {data.productionEntries.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.entryNumber} ({p.productionDate} · {p.quantityProduced} بنط)
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2 rounded-lg border p-3 bg-slate-50 dark:bg-slate-800">
            {selectedProduction?.squareMetersPerBunt ? (
              <div className="text-teal-800 dark:text-teal-300">القصة: {selectedProduction.storyFileName} · المسنن التشغيلي {selectedProduction.operatingGear} · مسنن الرسم {selectedProduction.drawingGear}<div className="mt-1 font-semibold">المساحة المحسوبة: {(selectedProduction.quantityProduced * selectedProduction.squareMetersPerBunt).toFixed(2)} م²</div></div>
            ) : <div className="text-amber-700 dark:text-amber-400">سجل الإنتاج المختار غير مرتبط بملف قصة؛ سيتم حفظ البنط فقط دون إظهار مساحة غير مؤكدة.</div>}
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">بند الطلبية (المعادلة)</label>
            <select
              value={orderItemId}
              onChange={(e) => setOrderItemId(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              {data.orderItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.productName} — {it.widthCm}×{it.lengthCm} سم
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">ملاحظات المراجعة</label>
            <input
              type="text"
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md font-semibold cursor-pointer">
              احسب واحفظ
            </button>
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer">
              إلغاء
            </button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">رقم الحساب</th>
                <th className="py-2.5 px-4">سجل الإنتاج والطلبية</th>
                <th className="py-2.5 px-4">بيانات بند الطلبية</th>
                <th className="py-2.5 px-4">بنط الإنتاج</th>
                <th className="py-2.5 px-4">إجمالي البنط</th>
                <th className="py-2.5 px-4">المساحة م²</th>
                <th className="py-2.5 px-4">معامل م²/بنط</th>
                <th className="py-2.5 px-4">الحالة</th>
                <th className="py-2.5 px-4">اعتماد الدالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {data.calculations.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono tabular-nums font-semibold">{b.calculationNumber}</td>
                  <td className="py-3 px-4">
                    <div className="font-mono tabular-nums">{b.entryNumber} · {b.orderNumber}</div>
                    <div className="text-[11px] text-slate-500">{b.productName}</div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                    {b.widthCm}×{b.lengthCm} سم · كثافة {b.densityPicks}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">{b.quantityProduced}</td>
                  <td className="py-3 px-4 font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
                    {b.calculatedBunt}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">{b.calculatedSquareMeters > 0 ? b.calculatedSquareMeters.toFixed(2) : '—'}</td>
                  <td className="py-3 px-4 font-mono tabular-nums">{b.squareMetersPerBunt ? b.squareMetersPerBunt.toFixed(4) : '—'}</td>
                  <td className="py-3 px-4">
                    <StatusLabel status={b.status} />
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      {false && b.status === 'draft' && hasPermission('bunt.review') && (
                        <button
                          type="button"
                          onClick={() => handleAction(b.id, 'review')}
                          className="px-2.5 py-1 text-[11px] font-medium bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer whitespace-nowrap"
                        >
                          مراجعة
                        </button>
                      )}
                      {false && b.status === 'reviewed' && hasPermission('bunt.approve') && (
                        <button
                          type="button"
                          onClick={() => handleAction(b.id, 'approve')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>اعتماد نهائي</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface CuttingPayload {
  entries: Array<{
    id: number;
    cuttingNumber: string;
    cuttingDate: string;
    orderId: number;
    orderItemId: number;
    receivedInFinishedGoods?: boolean;
    orderNumber: string;
    productName: string;
    operatorName: string;
    cutQuantity: number;
    wasteQuantity: number;
    unit: string;
    status: string;
    notes: string;
  }>;
  orders: Array<{ id: number; orderNumber: string; items: Array<{ id: number; productName: string; unit: string; carpetType?: string; widthCm?: number; lengthCm?: number; designs?: Array<{ id: number; designCode: string; nameAr: string; colors: string; linkedCustomerId: number | null; status: string }> }> }>;
  operators: Array<{ id: number; fullName: string; roleType: string }>;
}

interface StoryRecord {
  id: number;
  fileName: string;
  storagePath: string;
  sheetName: string;
  storyName: string;
  machineNumber: string;
  orderNumber: string;
  orderId: number | null;
  designName: string;
  drawingCode: string;
  designCode: string;
  colorCode: string;
  sizeCode: string;
  rollWidthCm: number | null;
  rollLengthCm: number | null;
  colorName: string;
  operatingGear: number | null;
  drawingGear: number | null;
  pickRatio: number | null;
  sourceCount: number;
  adjustedCount: number;
  cmValue: number;
  picksValue: number;
  cutbar1: number;
  cutbar2: number;
  sourceRow: number;
  scheduleLength?: number | null;
  status: string;
  createdAt: string;
  calculation?: { squareMeters?: number | null; weightValue?: number | null; weightKg?: number | null; weightKey?: string; calculationStatus?: string } | null;
  receivedInFinishedGoods?: boolean;
  rawPayload?: { uploadBatchId?: string; [key: string]: unknown };
}

interface StoriesPayload {
  stories: StoryRecord[];
  machines: Array<{ id: number; machineNumber: string; nameAr: string; pickRatio: number | null }>;
  orders: Array<{ id: number; orderNumber: string; customerId: number }>;
  colorCodes: Array<{ code: string; nameAr: string }>;
}

interface ParsedStoryRow {
  sourceRow: number;
  sheetName: string;
  drawingCode: string;
  sizeCode: string;
  rollWidthCm: number | null;
  rollLengthCm: number | null;
  count: number;
  cm: number;
  picks: number;
  cutbar1: number;
  cutbar2: number;
  scheduleLength: number | null;
}

export function CuttingView() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<StoriesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingFileIndex, setPendingFileIndex] = useState(0);
  const [pendingBatchId, setPendingBatchId] = useState('');
  const [isStoryDragOver, setIsStoryDragOver] = useState(false);
  const [sheetName, setSheetName] = useState('');
  const [storyName, setStoryName] = useState('');
  const [scheduleName, setScheduleName] = useState('');
  const [receivingStoryId, setReceivingStoryId] = useState<number | null>(null);
  const [deletingStoryFile, setDeletingStoryFile] = useState<string | null>(null);
  const [retryingStorageCleanup, setRetryingStorageCleanup] = useState(false);
  const [machineNumber, setMachineNumber] = useState('');
  const [operatingGear, setOperatingGear] = useState(0);
  const [countMultiplier, setCountMultiplier] = useState(2);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [previewRows, setPreviewRows] = useState<ParsedStoryRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState('');
  const [cuttingData, setCuttingData] = useState<CuttingPayload | null>(null);
  const [cuttingForm, setCuttingForm] = useState({ cuttingDate: new Date().toISOString().slice(0, 10), orderId: '', orderItemId: '', operatorEmployeeId: '', cutQuantity: '1', wasteQuantity: '0', notes: '' });
  const [savingCut, setSavingCut] = useState(false);
  const [receivingCutId, setReceivingCutId] = useState<number | null>(null);
  const [receiveRollLengthM, setReceiveRollLengthM] = useState('');
  const [receiveDesignId, setReceiveDesignId] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [stories, cutting] = await Promise.all([
        apiFetch<StoriesPayload>('/api/stories'),
        apiFetch<CuttingPayload>('/api/cutting'),
      ]);
      setData(stories);
      setCuttingData(cutting);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل قصات الطلبيات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const parseStoryFile = async (selected: File) => {
    try {
      setError(null);
      setNotice('');
      if (!/\.(xlsx|xlsm|xls)$/i.test(selected.name)) throw new Error('ارفع ملف قصة بصيغة XLS أو XLSX أو XLSM');
      if (selected.size > 20 * 1024 * 1024) throw new Error('حجم الملف أكبر من 20 ميجابايت');
      const baseName = selected.name.replace(/\.(xlsx|xlsm|xls)$/i, '').trim();
      // Read the machine prefix and final gear tokens from the right, preserving underscores inside story names.
      const nameParts = baseName.split('_');
      if (nameParts.length < 3 || !/^s\d+$/i.test(nameParts[0])) throw new Error('اسم الملف غير مطابق للنمط المتوقع: s102_harir010_53_5');
      const machine = nameParts[0].slice(1);
      const last = nameParts[nameParts.length - 1];
      const previous = nameParts[nameParts.length - 2];
      const hasSplitDecimal = /^\d+$/.test(previous) && /^\d+$/.test(last);
      const gearText = hasSplitDecimal ? previous + '.' + last : last.replace(',', '.');
      const storyParts = nameParts.slice(1, hasSplitDecimal ? -2 : -1);
      const story = storyParts.join('_');
      const gear = Number(gearText);
      if (!story || !Number.isFinite(gear) || gear <= 0) throw new Error('المسنن التشغيلي في اسم الملف غير صالح');
      if (!Number.isFinite(gear) || gear <= 0) throw new Error('المسنن التشغيلي في اسم الملف غير صالح');
      const buffer = await selected.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
      if (!workbook.SheetNames.length) throw new Error('ملف القصة لا يحتوي على أوراق بيانات');

      const parseNumeric = (value: unknown): number => {
        if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
        const normalized = String(value ?? '').replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/\s/g, '').replace(',', '.');
        return normalized === '' ? 0 : Number(normalized);
      };
      const readSchedule = (worksheet: XLSX.WorkSheet): string => {
        for (let r = 0; r < Math.min(worksheet['!ref'] ? XLSX.utils.decode_range(worksheet['!ref']).e.r + 1 : 0, 15); r++) {
          for (let c = 0; c < 10; c++) {
            const value = String(worksheet[XLSX.utils.encode_cell({ r, c })]?.v ?? '').trim();
            if (value.toLowerCase() === 'schedule') {
              const adjacent = String(worksheet[XLSX.utils.encode_cell({ r, c: c + 1 })]?.v ?? '').trim();
              if (adjacent) return adjacent;
            }
          }
        }
        return String(worksheet['C2']?.v ?? '').trim();
      };

      const readScheduleLength = (worksheet: XLSX.WorkSheet): number | null => {
        const range = worksheet['!ref'] ? XLSX.utils.decode_range(worksheet['!ref']) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
        const readPositive = (cell: XLSX.CellObject | undefined): number | null => {
          if (!cell) return null;
          const values = [cell.v, cell.w];
          for (const value of values) {
            if (value === undefined || value === null || String(value).trim() === '') continue;
            const parsed = parseNumeric(value);
            if (Number.isFinite(parsed) && parsed > 0) return parsed;
          }
          return null;
        };
        const normalizedLabel = (value: unknown) => String(value ?? '').toLowerCase()
          .replace(/[_-]+/g, ' ').replace(/[:=]/g, '').replace(/\s+/g, ' ').trim();
        const readCandidates = (r: number, c: number): number | null => {
          // Schedule length is a row-level metadata field. Never search below the
          // label: adjacent metadata rows can contain Path lengths or the separate
          // "Schedule length in mm." value and must not be mistaken for this field.
          for (let offset = 1; offset <= 3; offset++) {
            const candidate = worksheet[XLSX.utils.encode_cell({ r, c: c + offset })];
            if (!candidate) continue;
            const parsed = readPositive(candidate);
            if (parsed != null) return parsed;
            // A different non-empty text label means the Schedule length value
            // was not found in the expected adjacent metadata cells.
            if (typeof candidate.v === 'string' && candidate.v.trim()) return null;
          }
          return null;
        };

        for (let r = range.s.r; r <= range.e.r; r++) {
          for (let c = range.s.c; c <= range.e.c; c++) {
            const raw = worksheet[XLSX.utils.encode_cell({ r, c })];
            const label = normalizedLabel(raw?.v ?? raw?.w);
            const inline = String(raw?.v ?? raw?.w ?? '').trim().match(/^schedule\s*length(?:\s*\([^)]*\))?\s*[:=]\s*(-?[\d٠-٩۰-۹]+(?:[.,][\d٠-٩۰-۹]+)?)$/i);
            if (inline) {
              const parsed = parseNumeric(inline[1]);
              if (Number.isFinite(parsed) && parsed > 0) return parsed;
            }
            if (isStoryScheduleLengthLabel(label)) {
              const found = readCandidates(r, c);
              if (found != null) return found;
            }
            // Some machine workbooks split the heading into two adjacent cells.
            if (label === 'schedule') {
              const nextLabel = normalizedLabel(worksheet[XLSX.utils.encode_cell({ r, c: c + 1 })]?.v);
              if (/^length(?:\s*\([^)]*\))?$/.test(nextLabel)) {
                const found = readCandidates(r, c + 1);
                if (found != null) return found;
              }
            }
          }
        }
        return null;
      };

      const allRows: ParsedStoryRow[] = [];
      const schedules: string[] = [];
      const processedSheets: string[] = [];
      const skippedSheets: string[] = [];
      for (const currentSheetName of workbook.SheetNames) {
        const worksheet = workbook.Sheets[currentSheetName];
        if (!worksheet) continue;
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: '' });
        let headerIndex = -1;
        let epIndex = -1;
        let countIndex = -1;
        let cmIndex = -1;
        let picksIndex = -1;
        let cutbarIndexes: number[] = [];
        for (let r = 0; r < Math.min(matrix.length, 20); r++) {
          const headers = (matrix[r] || []).map(value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ''));
          const ep = headers.findIndex(value => value === 'ep');
          const count = headers.findIndex(value => value === 'count');
          if (ep >= 0 && count >= 0) {
            headerIndex = r;
            epIndex = ep;
            countIndex = count;
            cmIndex = headers.findIndex(value => value === 'cm');
            picksIndex = headers.findIndex(value => value === 'picks' || value === 'pick');
            cutbarIndexes = headers.map((value, index) => /cutbar/.test(value) ? index : -1).filter(index => index >= 0);
            break;
          }
        }
        if (headerIndex < 0) {
          skippedSheets.push(currentSheetName);
          continue;
        }
        const sheetSchedule = readSchedule(worksheet);
        if (sheetSchedule) schedules.push(sheetSchedule);
        const sheetScheduleLength = readScheduleLength(worksheet);
        let sheetRows = 0;
        for (let r = headerIndex + 1; r < matrix.length; r++) {
          const cells = matrix[r] || [];
          const epValue = String(cells[epIndex] ?? '').trim();
          const countValue = cells[countIndex];
          if (!epValue && (countValue === '' || countValue == null)) continue;
          if (epValue === 'ملخص الأمتار المربعة والأعداد الفعلية للوجهين') break;
          if (!epValue) {
            throw new Error('يوجد صف به Count بدون كود EP في الشيت "' + currentSheetName + '" عند الصف ' + (r + 1));
          }
          if (countValue === '' || countValue == null || String(countValue).trim() === '') {
            throw new Error('خانة Count فارغة لكود EP "' + epValue + '" في الشيت "' + currentSheetName + '" عند الصف ' + (r + 1));
          }
          const parsed = parseStoryDrawingCode(epValue, data?.colorCodes.map(item => item.code) ?? []);
          if (!parsed.isValid) {
            throw new Error('قيمة EP غير معروفة في الشيت "' + currentSheetName + '" عند الصف ' + (r + 1) + ': ' + epValue);
          }
          const cutbarValues = cutbarIndexes.map(index => parseNumeric(cells[index]));
          const row: ParsedStoryRow = {
            sourceRow: r + 1,
            sheetName: currentSheetName,
            drawingCode: parsed.drawingCode,
            sizeCode: parsed.sizeCode,
            rollWidthCm: parsed.rollWidthCm,
            rollLengthCm: parsed.rollLengthCm,
            count: parseStorySourceCount(countValue),
            cm: cmIndex >= 0 ? parseNumeric(cells[cmIndex]) : 0,
            picks: picksIndex >= 0 ? parseNumeric(cells[picksIndex]) : 0,
            cutbar1: cutbarValues[0] ?? 0,
            cutbar2: cutbarValues[1] ?? 0,
            scheduleLength: sheetScheduleLength,
          };
          if (!Number.isSafeInteger(row.count) || row.count < 0) {
            throw new Error('قيمة Count يجب أن تكون عدد قطع صحيحًا غير سالب في الشيت "' + currentSheetName + '" عند الصف ' + (r + 1));
          }
          if (![row.cm, row.picks, row.cutbar1, row.cutbar2].every(Number.isFinite)) {
            throw new Error('يوجد قياس أو قيمة غير رقمية في الشيت "' + currentSheetName + '" عند الصف ' + (r + 1));
          }
          allRows.push(row);
          sheetRows++;
        }
        if (sheetRows) processedSheets.push(currentSheetName);
      }
      if (!allRows.length) {
        throw new Error(skippedSheets.length === workbook.SheetNames.length
          ? 'لم أجد عناوين EP وCount في أول 20 صفًا بأي شيت من الملف'
          : 'لم أجد صفوف تصميمات صالحة أسفل عناوين EP وCount');
      }
      const uniqueSchedules = [...new Set(schedules)];
      if (uniqueSchedules.length > 1) {
        throw new Error('الملف يحتوي على أكثر من Schedule بين الشيتات. تم إيقاف الاستيراد حتى لا نطبق مسنن أو جدول وزن واحد على قصص مختلفة.');
      }
      const workbookScheduleName = uniqueSchedules[0] || '';
      setNotice('تمت قراءة ' + allRows.length + ' صف من ' + processedSheets.length + ' شيت' + (skippedSheets.length ? '، وتم تجاهل ' + skippedSheets.length + ' شيت بدون عناوين EP وCount' : '') + '.');
      setFile(selected);
      setSheetName(processedSheets.join(', '));
      setStoryName(story);
      setScheduleName(workbookScheduleName);
      setMachineNumber(machine);
      setOperatingGear(gear);
      setPreviewRows(allRows);
      if (!data?.machines.some(item => item.machineNumber === machine)) {
        setError('الماكينة ' + machine + ' غير موجودة في تعريفات الماكينات. أضفها أو راجع رقم النول في اسم الملف.');
      }
      return { file: selected, sheetName: processedSheets.join(', '), storyName: story, scheduleName: workbookScheduleName, machineNumber: machine, operatingGear: gear, previewRows: allRows };
    } catch (err) {
      setFile(null);
      setPreviewRows([]);
      setError(err instanceof Error ? err.message : 'تعذر قراءة ملف القصة');
      return null;
    }
  };

  type ParsedStoryFile = NonNullable<Awaited<ReturnType<typeof parseStoryFile>>>;
  const handleImport = async (parsedFile?: ParsedStoryFile, fileIndex = pendingFileIndex) => {
    const activeFile = parsedFile?.file ?? file;
    const activeRows = parsedFile?.previewRows ?? previewRows;
    const activeSheetName = parsedFile?.sheetName ?? sheetName;
    const activeStoryName = parsedFile?.storyName ?? storyName;
    const activeScheduleName = parsedFile?.scheduleName ?? scheduleName;
    const activeMachineNumber = parsedFile?.machineNumber ?? machineNumber;
    const activeOperatingGear = parsedFile?.operatingGear ?? operatingGear;
    if (!activeFile || !activeRows.length) return;
    const machine = data?.machines.find(item => item.machineNumber === activeMachineNumber);
    if (!machine) { setError('الماكينة غير معرفة في النظام'); return; }
    if (!machine.pickRatio || machine.pickRatio <= 0) { setError('سجل نسبة الطرح للماكينة أولًا من صفحة الماكينات والورديات'); return; }
    let uploadedStoragePath: string | null = null;
    try {
      setImporting(true);
      setError(null);
      const extension = activeFile.name.split('.').pop()?.toLowerCase();
      const mimeType = extension === 'xls' ? 'application/octet-stream' : activeFile.type || (extension === 'xlsm' ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      const upload = await apiFetch<{ storagePath: string; signedUrl: string }>('/api/storage/story-upload-url', {
        method: 'POST',
        body: JSON.stringify({ fileName: activeFile.name, mimeType, fileSize: activeFile.size }),
      });
      // Track the unique key before PUT: even a lost/failed upload response can
      // leave an object behind, and the abort endpoint safely handles absent keys.
      uploadedStoragePath = upload.storagePath;
      const uploaded = await fetch(upload.signedUrl, { method: 'PUT', headers: { 'Content-Type': mimeType }, body: activeFile });
      if (!uploaded.ok) {
        const detail = await uploaded.text().catch(() => '');
        throw new Error('فشل رفع ملف القصة (' + uploaded.status + '). ' + detail.slice(0, 180));
      }
      const result = await apiFetch<{ importedRows: number; drawingGear: number }>('/api/stories/import', {
        method: 'POST',
        body: JSON.stringify({
          fileName: activeFile.name,
          mimeType,
          storagePath: upload.storagePath,
          sheetName: activeSheetName,
          storyName: activeStoryName,
          scheduleName: activeScheduleName,
          machineNumber: activeMachineNumber,
          operatingGear: activeOperatingGear,
          countMultiplier,
          uploadBatchId: pendingBatchId || null,
          orderId: selectedOrderId ? Number(selectedOrderId) : null,
          rows: activeRows,
        }),
      });
      uploadedStoragePath = null; // The import now owns the storage object.
      setNotice('تم استيراد ' + result.importedRows + ' تصميم من القصة ' + activeStoryName + ' — مسنن الرسم المحسوب ' + result.drawingGear);
      setFile(null);
      setPreviewRows([]);
      const nextFileIndex = fileIndex + 1;
      if (pendingFiles.length > 0 && nextFileIndex < pendingFiles.length) {
        setPendingFileIndex(nextFileIndex);
        // Keep the selected order for the rest of this upload batch so rows
        // from different files share the same order-scoped merge identity.
        await load();
        const nextParsedFile = await parseStoryFile(pendingFiles[nextFileIndex]);
        if (!nextParsedFile) return;
        await handleImport(nextParsedFile, nextFileIndex);
        return;
      }
      setPendingFiles([]);
      setPendingFileIndex(0);
      setPendingBatchId('');
      setStoryName('');
      setScheduleName('');
      setMachineNumber('');
      setOperatingGear(0);
      setCountMultiplier(2);
      setSelectedOrderId('');
      await load();
    } catch (err) {
      const importMessage = err instanceof Error ? err.message : 'تعذر استيراد ملف القصة';
      if (uploadedStoragePath) {
        try {
          const cleanup = await apiFetch<{ deleted: boolean; skipped?: boolean; cleanupPending?: boolean }>(
            '/api/stories/upload-abort',
            { method: 'POST', body: JSON.stringify({ storagePath: uploadedStoragePath, fileName: activeFile.name }) },
          );
          if (cleanup.cleanupPending) {
            setError(importMessage + ' — تم تسجيل ملف الرفع لمهمة تنظيف تلقائية؛ أعد محاولة تنظيف الملفات المعلقة لاحقًا.');
          } else if (cleanup.skipped) {
            setError(importMessage + ' — لم نحذف الملف لأن النظام وجد أنه مرتبط بسجلات أو سبق التعامل معه.');
          } else {
            setError(importMessage + ' — تم تنظيف الملف المرفوع غير المستورد.');
          }
        } catch (cleanupError) {
          const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : 'تعذر تأكيد تنظيف ملف الرفع';
          setError(importMessage + ' — وتعذر تأكيد تنظيف الملف المرفوع: ' + cleanupMessage);
        }
      } else {
        setError(importMessage);
      }
    } finally {
      setImporting(false);
    }
  };

  const selectedCuttingOrder = cuttingData?.orders.find(order => String(order.id) === cuttingForm.orderId);
  const selectedCuttingItem = selectedCuttingOrder?.items.find(item => String(item.id) === cuttingForm.orderItemId);
  const createCuttingEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cuttingForm.orderId || !cuttingForm.orderItemId) { setError('اختر الطلبية وبندها قبل تسجيل القص'); return; }
    const quantity = Number(cuttingForm.cutQuantity);
    if (!Number.isInteger(quantity) || quantity <= 0) { setError('كمية القص يجب أن تكون عددًا صحيحًا موجبًا حتى يمكن استلامها كوحدات مخزون'); return; }
    try {
      setSavingCut(true);
      setError(null);
      const item = selectedCuttingItem;
      const unit = /رول|roll/i.test(item?.carpetType || '') || /رول|roll/i.test(item?.unit || '') ? 'رول' : 'قطعة';
      await apiFetch('/api/cutting', { method: 'POST', body: JSON.stringify({
        cuttingDate: cuttingForm.cuttingDate,
        orderId: Number(cuttingForm.orderId),
        orderItemId: Number(cuttingForm.orderItemId),
        operatorEmployeeId: cuttingForm.operatorEmployeeId ? Number(cuttingForm.operatorEmployeeId) : null,
        cutQuantity: quantity,
        wasteQuantity: Number(cuttingForm.wasteQuantity || 0),
        unit,
        notes: cuttingForm.notes,
      }) });
      setCuttingForm(p => ({ ...p, cutQuantity: '1', wasteQuantity: '0', notes: '' }));
      setNotice('تم تسجيل عملية القص. يمكنك استلامها إلى مخزن المنتج التام بعد مراجعة بياناتها.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل عملية القص');
    } finally {
      setSavingCut(false);
    }
  };

  const receiveCutting = async (id: number, isRoll: boolean) => {
    if (isRoll && !(Number(receiveRollLengthM) > 0)) { setError('أدخل طول الرول بالمتر قبل الاستلام'); return; }
    try {
      setReceivingCutId(id);
      setError(null);
      await apiFetch('/api/inventory/finished-goods/from-cutting/' + id, {
        method: 'POST',
        body: JSON.stringify({
          ...(isRoll ? { rollLengthM: Number(receiveRollLengthM) } : {}),
          ...(receiveDesignId ? { designId: Number(receiveDesignId) } : {}),
        }),
      });
      setReceivingCutId(null);
      setReceiveRollLengthM('');
      setReceiveDesignId('');
      setNotice('تم استلام ناتج القص في مخزن المنتج التام وتسجيل حركة المخزون.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر استلام ناتج القص للمخزن');
    } finally {
      setReceivingCutId(null);
    }
  };

  const linkStoryFile = async (storagePath: string, orderId: number) => {
    try {
      setError(null);
      await apiFetch('/api/stories/file/link-order', {
        method: 'PATCH',
        body: JSON.stringify({ storagePath, orderId }),
      });
      setNotice('تم ربط ملف القصة بالطلبية، وسيظهر ملخصه ضمن بيانات الطلبية بعد التحديث.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر ربط ملف القصة بالطلبية');
    }
  };

  const receiveStoryRow = async (story: StoryRecord) => {
    try {
      setReceivingStoryId(story.id);
      setError(null);
      await apiFetch('/api/stories/' + story.id + '/receive', { method: 'POST', body: JSON.stringify({}) });
      setNotice('تم ترحيل صف القصة إلى مخزن السجاد وتسجيل حركة المخزون.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر ترحيل صف القصة إلى المخزن');
    } finally {
      setReceivingStoryId(null);
    }
  };

  const downloadOriginal = async (story: StoryRecord) => {
    const downloadTab = window.open('about:blank', '_blank');
    if (!downloadTab) {
      setError('اسمح بالنوافذ المنبثقة لتنزيل ملف القصة الأصلي.');
      return;
    }
    try {
      const result = await apiFetch<{ url: string }>('/api/stories/' + story.id + '/download');
      if (!result.url) throw new Error('لم يتم إنشاء رابط تنزيل صالح للملف الأصلي');
      downloadTab.location.href = result.url;
    } catch (err) {
      downloadTab.close();
      setError(err instanceof Error ? err.message : 'تعذر تنزيل الملف الأصلي');
    }
  };

  const deleteStoryFile = async (story: StoryRecord) => {
    if (!hasPermission('cutting.manage')) return;
    const label = story.storyName || story.fileName;
    if (!window.confirm('تأكيد حذف ملف القصة بالكامل؟\n' + label + '\nسيتم حذف كل صفوف هذا الملف، ولن يُسمح بالحذف إذا تم ترحيل أي صف منه إلى مخزن السجاد.')) return;
    try {
      setDeletingStoryFile(story.storagePath);
      setError(null);
      const result = await apiFetch<{ deletedRows: number; storageDeleted: boolean }>(
        '/api/stories/file?storagePath=' + encodeURIComponent(story.storagePath),
        { method: 'DELETE' },
      );
      setNotice(result.storageDeleted
        ? 'تم حذف ملف القصة وكل صفوفه (' + result.deletedRows + ' صف).'
        : 'تم حذف سجلات القصة وحُفظت مهمة تنظيف الملف؛ استخدم زر إعادة محاولة حذف الملفات المعلقة.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف ملف القصة');
    } finally {
      setDeletingStoryFile(null);
    }
  };

  const retryStoryStorageCleanup = async () => {
    if (!hasPermission('cutting.manage')) return;
    try {
      setRetryingStorageCleanup(true);
      setError(null);
      const result = await apiFetch<{ attempted: number; deleted: number; skipped: number; remainingInBatch: number }>(
        '/api/stories/storage-cleanup/retry',
        { method: 'POST', body: JSON.stringify({}) },
      );
      setNotice(result.attempted === 0
        ? 'لا توجد ملفات معلقة تحتاج إلى تنظيف.'
        : 'إعادة المحاولة: تم حذف ' + result.deleted + ' ملف، والمتبقي ' + result.remainingInBatch + '، والمتجاوز مؤقتًا ' + result.skipped + '.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذرت إعادة محاولة حذف الملفات المعلقة');
    } finally {
      setRetryingStorageCleanup(false);
    }
  };

  const filtered = (data?.stories ?? []).filter(row =>
    [row.fileName, row.storyName, row.machineNumber, row.orderNumber, row.designCode, row.colorCode].join(' ').toLowerCase().includes(search.toLowerCase())
  );
  const machine = data?.machines.find(item => item.machineNumber === machineNumber);
  const previewMetrics = previewRows.map(row => {
    const size = resolveStorySize(row.sizeCode);
    const adjustedCount = row.count * countMultiplier;
    const squareMeters = size ? calculateStoryMetrics(adjustedCount, size, null).squareMeters : 0;
    const linearMeters = size?.productType === 'roll'
      ? calculateStoryLinearMeters(adjustedCount, size.rollLengthM! * 100) ?? 0
      : 0;
    return { ...row, adjustedCount, squareMeters, linearMeters };
  });
  const adjustedTotal = previewMetrics.reduce((sum, row) => sum + row.adjustedCount, 0);
  const previewSquareMeters = previewMetrics.reduce((sum, row) => sum + row.squareMeters, 0);
  const previewLinearMeters = previewMetrics.reduce((sum, row) => sum + row.linearMeters, 0);
  const previewBuntTotal = sumUniqueStoryScheduleLengths(previewRows.map(row => ({
    fileName: file?.name || '',
    sheetName: row.sheetName,
    scheduleLength: row.scheduleLength,
  })));
  const linkedCount = (data?.stories ?? []).filter(row => row.status === 'linked').length;
  const totalStorySquareMeters = (data?.stories ?? []).reduce((sum, row) => sum + Number(row.calculation?.squareMeters || 0), 0);
  const totalStoryRollLinearMeters = (data?.stories ?? []).reduce((sum, row) => sum + (calculateStoryLinearMeters(Number(row.adjustedCount || 0), row.rollLengthCm) ?? 0), 0);
  const storyBuntTotal = sumUniqueStoryScheduleLengths(data?.stories ?? []);
  const storySummaries = (() => {
    const summaries = new Map<string, { key: string; fileName: string; storagePath: string; storyName: string; orderNumber: string; machineNumber: string; sourceCount: number; adjustedCount: number; squareMeters: number; linearMeters: number; weightValues: Set<number>; sheetLengths: Map<string, number>; rows: StoryRecord[] }>();
    for (const row of filtered) {
      const key = row.storagePath || row.fileName || String(row.id);
      let summary = summaries.get(key);
      if (!summary) {
        summary = { key, fileName: row.fileName, storagePath: row.storagePath, storyName: row.storyName, orderNumber: row.orderNumber, machineNumber: row.machineNumber, sourceCount: 0, adjustedCount: 0, squareMeters: 0, linearMeters: 0, weightValues: new Set<number>(), sheetLengths: new Map<string, number>(), rows: [] };
        summaries.set(key, summary);
      }
      summary.sourceCount += Number(row.sourceCount || 0);
      summary.rows.push(row);
      summary.adjustedCount += Number(row.adjustedCount || 0);
      summary.squareMeters += Number(row.calculation?.squareMeters || 0);
      summary.linearMeters += calculateStoryLinearMeters(Number(row.adjustedCount || 0), row.rollLengthCm) ?? 0;
      if (row.calculation?.weightValue != null) summary.weightValues.add(Number(row.calculation.weightValue));
      if (row.scheduleLength != null && Number.isFinite(Number(row.scheduleLength)) && !summary.sheetLengths.has(row.sheetName)) summary.sheetLengths.set(row.sheetName, Number(row.scheduleLength));
    }
    return [...summaries.values()].map(summary => ({ ...summary, scheduleLength: sumUniqueStoryScheduleLengths(summary.rows) }));
  })();

  const groupedStories = (() => {
    const groups = new Map<string, { key: string; fileName: string; fileNames: Set<string>; storyName: string; orderNumber: string; machineNumber: string; designCode: string; colorCode: string; colorName: string; sizeCode: string; sourceCount: number; adjustedCount: number; squareMeters: number; linearMeters: number; weightValues: Set<number>; rows: StoryRecord[] }>();
    for (const row of filtered) {
      const knownColors = data?.colorCodes.map(item => item.code) ?? [];
      const normalizedColorCode = normalizeStoryColorCode(row.colorCode, knownColors);
      const key = getStoryCutGroupKey({ orderId: row.orderId, storagePath: row.storagePath, fileName: row.fileName, batchId: row.rawPayload?.uploadBatchId, designCode: row.designCode || row.drawingCode, colorCode: normalizedColorCode, sizeCode: row.sizeCode });
      let group = groups.get(key);
      if (!group) {
        group = { key, fileName: row.fileName, fileNames: new Set<string>(), storyName: row.storyName, orderNumber: row.orderNumber, machineNumber: row.machineNumber, designCode: row.designCode || row.drawingCode, colorCode: normalizedColorCode, colorName: row.colorName, sizeCode: row.sizeCode, sourceCount: 0, adjustedCount: 0, squareMeters: 0, linearMeters: 0, weightValues: new Set<number>(), rows: [] };
        groups.set(key, group);
      }
      group.fileNames.add(row.fileName);
      group.sourceCount += Number(row.sourceCount || 0);
      group.adjustedCount += Number(row.adjustedCount || 0);
      group.squareMeters += Number(row.calculation?.squareMeters || 0);
      group.linearMeters += calculateStoryLinearMeters(Number(row.adjustedCount || 0), row.rollLengthCm) ?? 0;
      if (row.calculation?.weightValue != null) group.weightValues.add(Number(row.calculation.weightValue));
      group.rows.push(row);
    }
    return [...groups.values()];
  })();

  if (loading) return <LoadingRows cols={9} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="قصات الطلبيات"
        subtitle="استيراد ملفات القصص الناتجة من Weave Link، وربط كل قصة بالنول والطلبية والتصميم مع الاحتفاظ بالملف الأصلي."
        action={<div className="flex flex-wrap items-center gap-2">
          {hasPermission('cutting.manage') && <button type="button" disabled={retryingStorageCleanup} onClick={() => void retryStoryStorageCleanup()} className="px-3 py-2 text-xs border border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300 rounded-lg disabled:opacity-50">{retryingStorageCleanup ? 'جارٍ تنظيف الملفات...' : 'إعادة محاولة حذف الملفات المعلقة'}</button>}
          <button type="button" onClick={load} className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">تحديث السجلات</button>
        </div>}
      />
      {error && <ErrorBanner message={error} onRetry={load} />}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-900 p-3 text-xs text-emerald-800 dark:text-emerald-300">{notice}</div>}

      {hasPermission('cutting.create') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-teal-700" />
            <div><h2 className="text-sm font-semibold">استيراد قصة من Weave Link</h2><p className="text-[11px] text-slate-500">اسم الملف يحدد رقم النول واسم القصة والمسنن التشغيلي، والكمية المعدلة = العدد الأصلي × معامل قابل للتعديل (الافتراضي 2).</p></div>
          </div>
          <label
            onDragEnter={e => { e.preventDefault(); e.stopPropagation(); setIsStoryDragOver(true); }}
            onDragOver={e => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setIsStoryDragOver(true); }}
            onDragLeave={e => { e.preventDefault(); e.stopPropagation(); if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsStoryDragOver(false); }}
            onDrop={e => {
              e.preventDefault(); e.stopPropagation(); setIsStoryDragOver(false);
              const selected = Array.from(e.dataTransfer.files ?? []).filter(item => /\.(xlsx|xlsm|xls)$/i.test(item.name));
              if (!selected.length) { setError('اسحب ملفات XLS أو XLSX أو XLSM فقط'); return; }
              setPendingFiles(selected); setPendingFileIndex(0);
              setPendingBatchId(selected.length > 1 ? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) : '');
              setSelectedOrderId(''); void parseStoryFile(selected[0]);
              if (selected.length > 1) setNotice('تم إسقاط ' + selected.length + ' ملفات. تم تجهيزها كدفعة رفع.');
            }}
            className={'block border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-colors ' + (isStoryDragOver ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/30' : 'border-slate-300 dark:border-slate-700 hover:border-teal-600')}
          >
            <Upload className="w-6 h-6 mx-auto mb-2 text-teal-700" />
            <span className="text-xs font-semibold">{file ? file.name : 'اسحب الملفات هنا أو اضغط لاختيار ملف أو عدة ملفات XLSX أو XLSM'}</span>
            <input type="file" multiple accept=".xlsx,.xlsm,.xls" className="hidden" onChange={e => {
              const selected = Array.from(e.target.files ?? []);
              if (selected.length) {
                setPendingFiles(selected); setPendingFileIndex(0);
                setPendingBatchId(selected.length > 1 ? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) : '');
                setSelectedOrderId(''); void parseStoryFile(selected[0]);
                if (selected.length > 1) setNotice('تم اختيار ' + selected.length + ' ملفات. راجع الطلبية ومعامل العدد مرة واحدة، ثم اعتمد الدفعة وسيتم استيراد باقي الملفات تلقائيًا بعد التحقق من كل ملف.');
              }
              e.currentTarget.value = '';
            }} />
          </label>
          {pendingFiles.length > 0 && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 dark:bg-sky-950/20 dark:border-sky-900 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>دفعة الرفع: الملف {Math.min(pendingFileIndex + 1, pendingFiles.length)} من {pendingFiles.length} — {pendingFiles[pendingFileIndex]?.name || 'اكتملت الدفعة'}</span>
              <button type="button" disabled={importing} onClick={() => {
                const nextIndex = pendingFileIndex + 1;
                if (nextIndex < pendingFiles.length) {
                  setPendingFileIndex(nextIndex);
                  void parseStoryFile(pendingFiles[nextIndex]);
                } else {
                  setPendingFiles([]);
                  setPendingFileIndex(0);
                  setPendingBatchId('');
                  setFile(null);
                  setPreviewRows([]);
                  setNotice('انتهت ملفات الدفعة المحددة.');
                }
              }} className="px-2 py-1 border rounded disabled:opacity-50">تخطي الملف الحالي</button>
              <button type="button" disabled={importing} onClick={() => { setPendingFiles([]); setPendingFileIndex(0); setPendingBatchId(''); setFile(null); setPreviewRows([]); setNotice('تم إلغاء بقية ملفات الدفعة.'); }} className="px-2 py-1 border rounded disabled:opacity-50">إلغاء بقية الدفعة</button>
            </div>
          )}
          {previewRows.length > 0 && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3"><div className="text-slate-500">اسم القصة</div><strong>{storyName}</strong></div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3"><div className="text-slate-500">النول</div><strong>{machineNumber}</strong></div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3"><div className="text-slate-500">المسنن التشغيلي</div><strong>{operatingGear}</strong></div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3"><div className="text-slate-500">نسبة الطرح</div><strong>{machine?.pickRatio ?? 'غير مسجلة'}</strong></div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3"><div className="text-slate-500">مسنن الرسم الناتج</div><strong>{machine?.pickRatio ? (operatingGear + machine.pickRatio).toFixed(2) : '—'}</strong></div>
              </div>
              <div className="text-xs rounded-lg bg-slate-50 dark:bg-slate-800 p-3">Schedule من الملف: <strong className="font-mono">{scheduleName || 'غير موجود — لن يتم اعتماد الوزن'}</strong></div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="text-xs space-y-1">ربط بالطلبية (اختياري)
                  <select value={selectedOrderId} onChange={e => setSelectedOrderId(e.target.value)} className="w-full px-3 py-2 border rounded-md bg-transparent">
                    <option value="">اتركها غير مربوطة الآن</option>
                    {data.orders.map(order => <option key={order.id} value={order.id}>{order.orderNumber}</option>)}
                  </select>
                </label>
                <div className="text-xs space-y-1"><span>معامل العدد (الافتراضي 2)</span><input type="number" min="1" max="10" step="1" value={countMultiplier} onChange={e => setCountMultiplier(e.target.value === "" ? 2 : Math.max(1, Math.min(10, Math.floor(Number(e.target.value) || 1))))} className="w-full px-3 py-2 border rounded-md bg-transparent"/><div className="text-[11px] text-slate-500">{previewRows.length} تصميم — العدد بعد المعامل: <strong>{adjustedTotal.toLocaleString('en-US')}</strong></div><div className="text-[11px] text-slate-500">إجمالي المساحة: <strong>{previewSquareMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })} م²</strong></div><div className="text-[11px] text-slate-500">إجمالي المتر الطولي للرولات: <strong>{previewLinearMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })} م ط</strong></div></div>
                <div className="text-xs space-y-1"><span>إجمالي البنط من Schedule length</span><div className="px-3 py-2 border rounded-md bg-slate-50 dark:bg-slate-800"><strong>{previewRows.some(row => row.scheduleLength != null) ? previewBuntTotal.toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'غير موجود في الملف'}</strong></div></div>
              </div>
              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full min-w-[850px] text-right text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800"><tr>{['السطر','كود الرسم','كود اللون','معنى اللون','المقاس','العدد الأصلي','العدد بعد المعامل','المساحة م²','المتر الطولي','CM','Picks','Cutbar 1','Cutbar 2'].map(label => <th key={label} className="p-2 border-b">{label}</th>)}</tr></thead>
                  <tbody>{previewMetrics.map(row => {
                    const parsed = parseStoryDrawingCode(row.drawingCode, data?.colorCodes.map(item => item.code) ?? []);
                    const colorCode = parsed.colorCode;
                    const sizeCode = parsed.sizeCode || '—';
                    return <tr key={row.sheetName + "-" + row.sourceRow} className="border-t">
                      <td className="p-2">{row.sourceRow}</td><td className="p-2 font-mono">{row.drawingCode}</td>
                      <td className="p-2 font-mono">{colorCode || '—'}</td><td className="p-2">{data.colorCodes.find(item => normalizeStoryColorCode(item.code, data.colorCodes.map(color => color.code)) === colorCode)?.nameAr || <span className="text-amber-700 font-semibold">كود غير معرف</span>}</td><td className="p-2 font-mono">{sizeCode}</td><td className="p-2">{row.count}</td><td className="p-2 font-semibold">{row.count * countMultiplier}</td>
                      <td className="p-2 font-semibold">{row.squareMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })}</td><td className="p-2">{row.linearMeters > 0 ? row.linearMeters.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'}</td><td className="p-2">{row.cm}</td><td className="p-2">{row.picks}</td><td className="p-2">{row.cutbar1}</td><td className="p-2">{row.cutbar2}</td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => { setFile(null); setPreviewRows([]); if (pendingFiles.length) { setPendingFiles([]); setPendingFileIndex(0); setPendingBatchId(''); } }} className="px-3 py-2 border rounded-md text-xs">إلغاء</button>
                <button type="button" disabled={importing || !machine?.pickRatio} onClick={() => void handleImport()} className="px-4 py-2 bg-teal-700 disabled:opacity-50 text-white rounded-md text-xs font-semibold">{importing ? 'جارٍ استيراد الدفعة...' : (pendingFiles.length > 1 ? 'اعتماد واستيراد الدفعة (' + pendingFiles.length + ' ملفات)' : 'اعتماد واستيراد القصة')}</button>
              </div>
            </>
          )}
        </section>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="text-sm font-semibold">سجل عمليات القص والمنتج التام</h2><p className="text-[11px] text-slate-500">تسجيل عدد القطع أو الرولات الناتجة، ثم استلامها للمخزن بعد اكتمال القص.</p></div>
          <span className="text-[11px] text-slate-500">{cuttingData?.entries.length || 0} عملية</span>
        </div>
        {hasPermission('cutting.create') && cuttingData && (
          <form onSubmit={createCuttingEntry} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end text-xs border rounded-lg p-3 dark:border-slate-700">
            <label className="space-y-1">تاريخ القص<input type="date" required value={cuttingForm.cuttingDate} onChange={e => setCuttingForm(p => ({ ...p, cuttingDate: e.target.value }))} className="w-full p-2 border rounded bg-transparent"/></label>
            <label className="space-y-1">الطلبية<select required value={cuttingForm.orderId} onChange={e => { const order = cuttingData.orders.find(x => String(x.id) === e.target.value); setCuttingForm(p => ({ ...p, orderId: e.target.value, orderItemId: order?.items[0] ? String(order.items[0].id) : '' })); }} className="w-full p-2 border rounded bg-transparent"><option value="">اختر الطلبية</option>{cuttingData.orders.map(o => <option key={o.id} value={o.id}>{o.orderNumber}</option>)}</select></label>
            <label className="space-y-1">بند الطلبية<select required value={cuttingForm.orderItemId} onChange={e => setCuttingForm(p => ({ ...p, orderItemId: e.target.value }))} className="w-full p-2 border rounded bg-transparent"><option value="">اختر البند</option>{(selectedCuttingOrder?.items || []).map(i => <option key={i.id} value={i.id}>{i.productName} · {i.widthCm || '—'}×{i.lengthCm || '—'} سم</option>)}</select></label>
            <label className="space-y-1">مسؤول القص<select required value={cuttingForm.operatorEmployeeId} onChange={e => setCuttingForm(p => ({ ...p, operatorEmployeeId: e.target.value }))} className="w-full p-2 border rounded bg-transparent"><option value="">اختر مسؤول القص</option>{cuttingData.operators.map(o => <option key={o.id} value={o.id}>{o.fullName}</option>)}</select></label>
            <label className="space-y-1">الكمية الناتجة<input type="number" min="1" step="1" required value={cuttingForm.cutQuantity} onChange={e => setCuttingForm(p => ({ ...p, cutQuantity: e.target.value }))} className="w-full p-2 border rounded bg-transparent"/></label>
            <label className="space-y-1">الهالك<input type="number" min="0" step="0.01" value={cuttingForm.wasteQuantity} onChange={e => setCuttingForm(p => ({ ...p, wasteQuantity: e.target.value }))} className="w-full p-2 border rounded bg-transparent"/></label>
            <label className="space-y-1 md:col-span-2">ملاحظات<input value={cuttingForm.notes} onChange={e => setCuttingForm(p => ({ ...p, notes: e.target.value }))} className="w-full p-2 border rounded bg-transparent"/></label>
            <button disabled={savingCut || !cuttingForm.orderId || !cuttingForm.orderItemId} className="p-2 bg-teal-700 disabled:opacity-50 text-white rounded font-semibold">{savingCut ? 'جارٍ الحفظ...' : 'تسجيل عملية القص'}</button>
          </form>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[950px] text-right text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800"><tr>{['رقم العملية','التاريخ','الطلبية','البند','مسؤول القص','الكمية','الهالك','الحالة','استلام المخزن'].map(x => <th key={x} className="p-3 border-b dark:border-slate-700">{x}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(cuttingData?.entries || []).map(entry => {
                const order = cuttingData?.orders.find(o => o.id === entry.orderId);
                const item = order?.items.find(i => i.id === entry.orderItemId);
                const isRoll = /رول|roll/i.test(item?.carpetType || '') || /رول|roll/i.test(entry.unit || '');
                const alreadyReceived = entry.receivedInFinishedGoods === true;
                return <tr key={entry.id}>
                  <td className="p-3 font-mono">{entry.cuttingNumber}</td><td className="p-3">{entry.cuttingDate}</td><td className="p-3">{entry.orderNumber}</td><td className="p-3">{entry.productName}</td><td className="p-3">{entry.operatorName || '—'}</td><td className="p-3 font-semibold">{entry.cutQuantity} {entry.unit}</td><td className="p-3">{entry.wasteQuantity}</td><td className="p-3">{entry.status === 'completed' ? 'مكتمل' : entry.status === 'reversed' ? 'معكوس' : 'مسجل'}</td>
                  <td className="p-3">
                    {alreadyReceived ? <span className="text-emerald-700 dark:text-emerald-400 font-semibold">تم الاستلام</span> : entry.status === 'completed' && hasPermission('inventory.create') ? (
                      receivingCutId === entry.id ? <div className="flex flex-col gap-2 min-w-48">
                        {isRoll && <input type="number" min="0.01" step="0.01" placeholder="طول الرول بالمتر" value={receiveRollLengthM} onChange={e => setReceiveRollLengthM(e.target.value)} className="w-full p-1.5 border rounded bg-transparent"/>}
                        {(item?.designs?.length || 0) > 0 && <select value={receiveDesignId} onChange={e => setReceiveDesignId(e.target.value)} className="w-full p-1.5 border rounded bg-transparent"><option value="">اختر التصميم</option>{item!.designs!.map(d => <option key={d.id} value={d.id}>{d.designCode} · {d.nameAr}</option>)}</select>}
                        <div className="flex items-center gap-2"><button type="button" disabled={(item?.designs?.length || 0) > 1 && !receiveDesignId} onClick={() => receiveCutting(entry.id, isRoll)} className="px-2 py-1 bg-emerald-700 disabled:opacity-50 text-white rounded">تأكيد الاستلام</button><button type="button" onClick={() => { setReceivingCutId(null); setReceiveRollLengthM(''); setReceiveDesignId(''); }} className="px-2 py-1 border rounded">إلغاء</button></div>
                      </div> : <button type="button" onClick={() => { setReceivingCutId(entry.id); setReceiveRollLengthM(''); setReceiveDesignId(''); }} className="px-2.5 py-1 bg-emerald-700 text-white rounded">استلام للمخزن</button>
                    ) : <span className="text-slate-400">غير متاح</span>}
                  </td>
                </tr>;
              })}
              {!(cuttingData?.entries.length) && <tr><td colSpan={9} className="p-6 text-center text-slate-500">لا توجد عمليات قص مسجلة حتى الآن.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
        <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">عدد سجلات القصات</div><strong className="text-lg">{data.stories.length}</strong></div>
        <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">قصات مرتبطة بطلبية</div><strong className="text-lg">{linkedCount}</strong></div>
        <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">قصات غير مربوطة</div><strong className="text-lg">{data.stories.length - linkedCount}</strong></div>
        <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">إجمالي العدد بعد المعامل</div><strong className="text-lg">{data.stories.reduce((sum, row) => sum + Number(row.adjustedCount || 0), 0).toLocaleString('en-US')}</strong></div>
        <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">إجمالي الأمتار المربعة</div><strong className="text-lg">{totalStorySquareMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })} م²</strong></div>
        <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">إجمالي المتر الطولي للرولات</div><strong className="text-lg">{totalStoryRollLinearMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })} م ط</strong></div>
        <div className="bg-white dark:bg-slate-900 border rounded-lg p-3"><div className="text-slate-500">إجمالي البنط (Schedule length)</div><strong className="text-lg">{storyBuntTotal.toLocaleString('en-US', { maximumFractionDigits: 2 })}</strong></div>
      </section>

      {storySummaries.length > 0 && (
        <section className="space-y-3">
          <div><h2 className="text-sm font-semibold">ملخص كل ملف مرفوع</h2><p className="text-[11px] text-slate-500">هذا الجزء يعرض الملفات منفصلة لإتاحة حذف كل ملف وحده؛ التجميع الفعلي حسب التصميم واللون والمقاس موجود في الجدول التالي.</p></div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {storySummaries.map(story => <div key={story.key} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-semibold text-sm">{story.storyName || story.fileName}</div><div className="text-[11px] text-slate-500">{story.fileName} · نول {story.machineNumber}</div></div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] rounded bg-slate-100 dark:bg-slate-800 px-2 py-1">{story.orderNumber || 'غير مربوطة'}</span>
                  {hasPermission('cutting.manage') && <button type="button" disabled={deletingStoryFile === story.storagePath} onClick={() => void deleteStoryFile(story.rows[0]!)} className="inline-flex items-center gap-1 rounded-md border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"><Trash2 className="h-3.5 w-3.5" />{deletingStoryFile === story.storagePath ? 'جارٍ الحذف...' : 'حذف القصة'}</button>}
                </div>
              </div>
              {story.rows.every(row => row.orderId == null) && hasPermission('cutting.manage') && (
                <label className="block text-xs space-y-1">
                  ربط القصة بطلبية موجودة
                  <select defaultValue="" onChange={e => { const orderId = Number(e.target.value); if (orderId > 0) void linkStoryFile(story.storagePath, orderId); }} className="w-full px-3 py-2 border rounded-md bg-transparent">
                    <option value="">اختر الطلبية...</option>
                    {(data?.orders || []).map(order => <option key={order.id} value={order.id}>{order.orderNumber}</option>)}
                  </select>
                </label>
              )}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2"><div className="text-slate-500">العدد الأصلي</div><strong>{story.sourceCount.toLocaleString('en-US')}</strong></div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2"><div className="text-slate-500">العدد الفعلي بعد المعامل</div><strong>{story.adjustedCount.toLocaleString('en-US')}</strong></div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2"><div className="text-slate-500">المتر المربع</div><strong>{story.squareMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })} م²</strong></div>
                {story.linearMeters > 0 && <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2"><div className="text-slate-500">المتر الطولي للرولات</div><strong>{story.linearMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })} م ط</strong></div>}
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2"><div className="text-slate-500">إجمالي البنط</div><strong>{story.sheetLengths.size ? story.scheduleLength.toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'غير مسجل'}</strong></div>
              </div>
              <div className="text-xs"><span className="text-slate-500">قيمة الوزن بالجدول: </span><strong>{story.weightValues.size ? [...story.weightValues].sort((a,b) => a-b).join(' / ') : 'غير مسجلة'}</strong></div>
            </div>)}
          </div>
        </section>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div><h2 className="text-sm font-semibold">القصات المجمعة حسب التصميم واللون والمقاس</h2><p className="text-[11px] text-slate-500">كل صف يجمع الكميات من الملفات المتطابقة داخل نفس الطلبية أو دفعة الرفع، مع الاحتفاظ بروابط الملفات الأصلية.</p></div>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="بحث بالقصة أو النول أو التصميم أو الطلبية" className="px-3 py-2 border rounded-md bg-transparent text-xs md:w-80" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1200px] text-right text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800"><tr>{['ملف القصة','الطلبية','النول','كود التصميم','اللون','المقاس','عدد Count','العدد الفعلي بعد المعامل','الأمتار م²','الأمتار الطولية للرولات','قيمة الوزن بالجدول','عدد الصفوف','الملف'].map(label => <th key={label} className="p-3 border-b">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {groupedStories.map(group => <tr key={group.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="p-3"><div className="font-semibold">{group.storyName}</div><div className="text-[10px] text-slate-500">{[...group.fileNames].join('، ')}</div></td>
                <td className="p-3">{group.orderNumber || <span className="text-amber-700">غير مربوطة</span>}</td>
                <td className="p-3">{group.machineNumber}</td>
                <td className="p-3 font-mono">{group.designCode}</td>
                <td className="p-3">{group.colorName || group.colorCode || '—'}</td>
                <td className="p-3 font-mono">{group.sizeCode || '—'}</td>
                <td className="p-3">{group.sourceCount.toLocaleString('en-US')}</td>
                <td className="p-3 font-semibold">{group.adjustedCount.toLocaleString('en-US')}</td>
                <td className="p-3 font-mono">{group.squareMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })}</td>
                <td className="p-3 font-mono">{group.linearMeters > 0 ? group.linearMeters.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' م ط' : '—'}</td>
                <td className="p-3 font-mono">{group.weightValues.size === 1 ? [...group.weightValues][0].toLocaleString('en-US') : group.weightValues.size ? 'قيم متعددة' : 'غير مسجل بالجدول'}</td>
                <td className="p-3">{group.rows.length}</td>
                <td className="p-3 flex flex-col gap-1">
                  {[...new Map(group.rows.map(row => [row.storagePath || row.fileName, row])).values()].map(sourceFile => (
                    <button key={sourceFile.storagePath || sourceFile.fileName} type="button" onClick={() => downloadOriginal(sourceFile)} className="inline-flex items-center gap-1 text-teal-700 text-right">
                      <Download className="w-3.5 h-3.5" /> تنزيل {sourceFile.fileName}
                    </button>
                  ))}
                  {group.rows.filter(row => !row.receivedInFinishedGoods && hasPermission('inventory.create') && row.orderNumber).map(row => <button key={row.id} type="button" disabled={receivingStoryId === row.id} onClick={() => void receiveStoryRow(row)} className="text-xs px-2 py-1 rounded border border-teal-600 text-teal-700 disabled:opacity-50">{receivingStoryId === row.id ? 'جارٍ الترحيل...' : 'ترحيل صف ' + row.sourceRow}</button>)}
                  {group.rows.every(row => row.receivedInFinishedGoods) && <span className="text-emerald-700 font-semibold">تم الترحيل للمخزن</span>}
                </td>
              </tr>)}
              {!filtered.length && <tr><td colSpan={13} className="p-8 text-center text-slate-500">لا توجد قصات مسجلة حتى الآن.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
