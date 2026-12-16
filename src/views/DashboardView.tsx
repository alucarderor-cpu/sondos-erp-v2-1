import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { ErrorBanner, KpiTile, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

interface DashboardData {
  kpis: {
    totalProduced: number;
    totalApprovedBunt: number;
    activeMachinesCount: number;
    inactiveMachinesCount: number;
    maintenanceMachinesCount: number;
    totalMachinesCount: number;
    pendingApprovalCount: number;
    approvedProdCount: number;
    duplicateFlaggedCount: number;
    activeOrdersCount: number;
    lowStockCount: number;
    overdueOrdersCount: number;
  };
  latestProductionDay: { date: string; entriesCount: number; totalQuantity: number; machineCount: number; totalDowntimeMinutes: number };
  latestOrders: Array<{ id: number; orderNumber: string; customerName: string; orderDate: string; dueDate: string; status: string; items: Array<{ productName: string; orderedQty: number; unit: string; colors: string }> }>;
  productionTrend: Array<{ date: string; quantity: number }>;
  machines: Array<{ id: number; machineNumber: string; nameAr: string; status: string; model: string }>;
  shifts: Array<{ id: number; nameAr: string; durationHours: number; targetBunt: number; startTime: string; endTime: string }>;
  recentProduction: Array<{ id: number; entryNumber: string; productionDate: string; quantityProduced: number; unit: string; status: string; isDuplicateCandidate: boolean }>;
  lowStockMaterials: Array<{ id: number; sku: string; nameAr: string; currentStock: number; minStockLevel: number; unit: string }>;
  recentAudit: Array<{ id: number; actorEmail: string; action: string; summaryAr: string; createdAt: string }>;
  dailySummary: Array<{ date: string; entriesCount: number; totalQuantity: number; approvedQuantity: number; targetQuantity: number; completeCrewCount: number; incompleteCrewCount: number }>;
  overdueOrders: Array<{ id: number; orderNumber: string; customerName: string; dueDate: string; status: string }>;
}

export function DashboardView({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<'day' | 'yesterday' | '7d' | '30d' | 'month' | 'year' | 'custom'>('7d');
  const [customFrom, setCustomFrom] = useState(new Date().toLocaleDateString('en-CA'));
  const [customTo, setCustomTo] = useState(new Date().toLocaleDateString('en-CA'));
  const [dismissedAlertFingerprint, setDismissedAlertFingerprint] = useState(() => window.localStorage.getItem('sondos-dashboard-dismissed-alerts') || '');

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل لوحة التحكم');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingRows cols={4} />;
  if (error || !data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  const { kpis } = data;
  const today = new Date();
  const anchorDate = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  const anchor = new Date(anchorDate + 'T00:00:00');
  const periodStart = new Date(anchor);
  let periodFrom = anchorDate;
  let periodTo = anchorDate;
  if (period === 'yesterday') { periodStart.setDate(anchor.getDate() - 1); periodFrom = periodStart.getFullYear() + '-' + String(periodStart.getMonth() + 1).padStart(2, '0') + '-' + String(periodStart.getDate()).padStart(2, '0'); periodTo = periodFrom; }
  else if (period === '7d') { periodStart.setDate(anchor.getDate() - 6); periodFrom = periodStart.getFullYear() + '-' + String(periodStart.getMonth() + 1).padStart(2, '0') + '-' + String(periodStart.getDate()).padStart(2, '0'); }
  else if (period === '30d') { periodStart.setDate(anchor.getDate() - 29); periodFrom = periodStart.getFullYear() + '-' + String(periodStart.getMonth() + 1).padStart(2, '0') + '-' + String(periodStart.getDate()).padStart(2, '0'); }
  else if (period === 'month') { periodStart.setDate(1); periodFrom = periodStart.getFullYear() + '-' + String(periodStart.getMonth() + 1).padStart(2, '0') + '-01'; }
  else if (period === 'year') { periodStart.setMonth(0, 1); periodFrom = periodStart.getFullYear() + '-01-01'; }
  else if (period === 'custom') { periodFrom = customFrom; periodTo = customTo; }
  const validPeriod = periodFrom <= periodTo;
  const periodRows = validPeriod ? data.dailySummary.filter((row) => row.date >= periodFrom && row.date <= periodTo) : [];
  const periodTotals = periodRows.reduce((sum, row) => ({
    quantity: sum.quantity + row.totalQuantity,
    approved: sum.approved + row.approvedQuantity,
    target: sum.target + row.targetQuantity,
    entries: sum.entries + row.entriesCount,
    completeCrews: sum.completeCrews + row.completeCrewCount,
    incompleteCrews: sum.incompleteCrews + row.incompleteCrewCount,
  }), { quantity: 0, approved: 0, target: 0, entries: 0, completeCrews: 0, incompleteCrews: 0 });
  const chartRows = (() => {
    if (period === 'year') {
      const grouped = new Map<string, { quantity: number; targetQuantity: number }>();
      for (const row of periodRows) {
        const month = row.date.slice(0, 7);
        const current = grouped.get(month) || { quantity: 0, targetQuantity: 0 };
        current.quantity += row.totalQuantity;
        current.targetQuantity += row.targetQuantity;
        grouped.set(month, current);
      }
      return Array.from(grouped, ([date, values]) => ({ date, quantity: values.quantity, targetQuantity: values.targetQuantity }));
    }
    return periodRows.slice(-31).map((row) => ({ date: row.date, quantity: row.totalQuantity, targetQuantity: row.targetQuantity }));
  })();
  const chartMax = Math.max(1, ...chartRows.flatMap((row) => [row.quantity, row.targetQuantity]));
  const targetAchievement = periodTotals.target > 0 ? Number((periodTotals.quantity / periodTotals.target * 100).toFixed(1)) : null;
  const periodLabel = period === 'day' ? 'اليوم' : period === 'yesterday' ? 'أمس' : period === '7d' ? 'آخر 7 أيام' : period === '30d' ? 'آخر 30 يومًا' : period === 'month' ? 'هذا الشهر' : period === 'year' ? 'هذه السنة' : 'فترة مخصصة';
  const alertFingerprint = [kpis.pendingApprovalCount, kpis.duplicateFlaggedCount, kpis.lowStockCount, kpis.overdueOrdersCount, periodTotals.incompleteCrews, data.overdueOrders.map((order) => order.id).sort((a, b) => a - b).join(',')].join('|');
  const alertsDismissed = dismissedAlertFingerprint === alertFingerprint;

  return (
    <div className="space-y-6">
      <PageHeader
        title="لوحة التحكم الرئيسية"
        subtitle="ملخص التشغيل الفوري لمصنع السندس للسجاد والموكيت"
        action={
          <div className="flex flex-wrap items-center gap-2">
          <select aria-label="فترة لوحة التحكم" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            <option value="day">اليوم</option><option value="yesterday">أمس</option><option value="7d">آخر 7 أيام</option><option value="30d">آخر 30 يومًا</option><option value="month">هذا الشهر</option><option value="year">هذه السنة</option><option value="custom">فترة مخصصة</option>
          </select>
          {period === 'custom' && <><input aria-label="من تاريخ" type="date" value={customFrom} max={customTo} onChange={(e) => setCustomFrom(e.target.value)} className="px-2 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"/><input aria-label="إلى تاريخ" type="date" value={customTo} min={customFrom} onChange={(e) => setCustomTo(e.target.value)} className="px-2 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"/></>}
          <button
            type="button"
            onClick={load}
            className="px-4 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            تحديث المؤشرات
          </button>
          </div>
        }
      />

      {!validPeriod && <div className="text-xs text-red-700 dark:text-red-400">تاريخ البداية يجب أن يكون قبل تاريخ النهاية.</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          label={'إنتاج الفترة — ' + periodLabel + ' (بنط)'}
          value={periodTotals.quantity.toLocaleString('en-US')}
          meta={'الإجمالي التاريخي ' + kpis.totalProduced.toLocaleString('en-US') + ' · ' + periodTotals.entries + ' سجل بالفترة'}
          tone="default"
          onClick={() => onNavigate('reports')}
        />
        <KpiTile
          label="الإنتاج المعتمد في الفترة (بنط)"
          value={periodTotals.approved.toLocaleString('en-US')}
          meta={'إجمالي المعتمد تاريخيًا ' + kpis.totalApprovedBunt.toLocaleString('en-US')}
          tone="success"
          onClick={() => onNavigate('production')}
        />
        <KpiTile
          label="الماكينات النشطة"
          value={`${kpis.activeMachinesCount} / ${kpis.totalMachinesCount}`}
          meta={`متوقفة: ${kpis.inactiveMachinesCount} · صيانة: ${kpis.maintenanceMachinesCount}`}
          tone="default"
          onClick={() => onNavigate('machines')}
        />
        <KpiTile
          label="الطلبيات قيد التنفيذ"
          value={kpis.activeOrdersCount.toLocaleString('en-US')}
          meta={`منها ${kpis.overdueOrdersCount} طلبية متأخرة عن موعد التسليم`}
          tone={kpis.overdueOrdersCount > 0 ? 'warning' : 'default'}
          onClick={() => onNavigate('orders')}
        />
        <KpiTile
          label="سجلات بانتظار الاعتماد والمراجعة"
          value={kpis.pendingApprovalCount}
          meta={`${kpis.duplicateFlaggedCount} تنبيه تكرار · ${kpis.lowStockCount} خامات منخفضة`}
          tone={kpis.pendingApprovalCount > 0 || kpis.lowStockCount > 0 ? 'warning' : 'success'}
          onClick={() => onNavigate('production')}
        />

        <KpiTile
          label="تحقيق مستهدف الفترة"
          value={targetAchievement === null ? '—' : targetAchievement + '%'}
          meta={'الإنتاج ' + periodTotals.quantity.toLocaleString('en-US') + ' من مستهدف ' + periodTotals.target.toLocaleString('en-US') + ' بنط'}
          tone={targetAchievement === null ? 'default' : targetAchievement >= 100 ? 'success' : targetAchievement >= 80 ? 'warning' : 'danger'}
          onClick={() => onNavigate('reports')}
        />
        <KpiTile
          label="سجلات ورديات بطاقم مكتمل"
          value={periodTotals.completeCrews.toLocaleString('en-US')}
          meta="نساج واحد + مساعدان نشطون"
          tone="success"
          onClick={() => onNavigate('production')}
        />
        <KpiTile
          label="سجلات ورديات بطاقم ناقص"
          value={periodTotals.incompleteCrews.toLocaleString('en-US')}
          meta="تحتاج مراجعة الطاقم أو البيانات التاريخية"
          tone={periodTotals.incompleteCrews > 0 ? 'warning' : 'success'}
          onClick={() => onNavigate('production')}
        />      </div>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3"><div><h2 className="text-sm font-semibold">التنبيهات التي تحتاج متابعة</h2><p className="text-[11px] text-slate-500 mt-1">حالات تشغيلية مستخرجة من سجلات النظام الحالية — المسح يخفي العرض الحالي فقط ولا يحذف بيانات التشغيل.</p></div><div className="flex items-center gap-3"><span className="text-xs font-semibold text-amber-700 dark:text-amber-400">{kpis.pendingApprovalCount + kpis.duplicateFlaggedCount + kpis.lowStockCount + kpis.overdueOrdersCount + periodTotals.incompleteCrews} حالة</span><button type="button" disabled={alertsDismissed || (kpis.pendingApprovalCount + kpis.duplicateFlaggedCount + kpis.lowStockCount + kpis.overdueOrdersCount + periodTotals.incompleteCrews === 0)} onClick={() => { window.localStorage.setItem('sondos-dashboard-dismissed-alerts', alertFingerprint); setDismissedAlertFingerprint(alertFingerprint); }} className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed">{alertsDismissed ? 'تم مسح التنبيهات الحالية' : 'مسح التنبيهات'}</button></div></div>
        {alertsDismissed ? <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-500">تم إخفاء التنبيهات الحالية. ستظهر أي تنبيهات جديدة أو تغيّرات في الحالات تلقائيًا بعد تحديث البيانات.</div> : <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button type="button" onClick={() => onNavigate('production')} className="text-right rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:border-amber-400"><p className="text-[11px] text-slate-500">إنتاج بانتظار الاعتماد</p><p className="text-xl font-bold mt-1">{kpis.pendingApprovalCount}</p><p className="text-[10px] text-teal-700 dark:text-teal-400 mt-1">فتح سجل الإنتاج ←</p></button>
          <button type="button" onClick={() => onNavigate('production')} className="text-right rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:border-amber-400"><p className="text-[11px] text-slate-500">سجلات مرشحة للتكرار</p><p className="text-xl font-bold mt-1">{kpis.duplicateFlaggedCount}</p><p className="text-[10px] text-teal-700 dark:text-teal-400 mt-1">مراجعة السجلات ←</p></button>
          <button type="button" onClick={() => onNavigate('inventory')} className="text-right rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:border-red-400"><p className="text-[11px] text-slate-500">خامات عند حد الأمان أو أقل</p><p className="text-xl font-bold mt-1">{kpis.lowStockCount}</p><p className="text-[10px] text-teal-700 dark:text-teal-400 mt-1">فتح المخزون ←</p></button>
          <button type="button" onClick={() => onNavigate('orders')} className="text-right rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:border-red-400"><p className="text-[11px] text-slate-500">طلبيات متأخرة</p><p className="text-xl font-bold mt-1">{kpis.overdueOrdersCount}</p><p className="text-[10px] text-teal-700 dark:text-teal-400 mt-1">فتح الطلبيات ←</p></button>
          <button type="button" onClick={() => onNavigate('production')} className="text-right rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:border-amber-400"><p className="text-[11px] text-slate-500">سجلات بطاقم ناقص في الفترة</p><p className="text-xl font-bold mt-1">{periodTotals.incompleteCrews}</p><p className="text-[10px] text-teal-700 dark:text-teal-400 mt-1">مراجعة سجل الإنتاج ←</p></button>
        </div>
        {data.overdueOrders.length > 0 && <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-3"><p className="text-xs font-semibold mb-2">الطلبيات المتأخرة للمتابعة</p><div className="space-y-2">{data.overdueOrders.map((order) => <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="font-semibold">{order.orderNumber} · {order.customerName}</span><span className="text-red-700 dark:text-red-400">موعد التسليم: {order.dueDate}</span></div>)}</div></div>}
        </>}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-xs text-slate-500">آخر يوم إنتاج مسجل</p><p className="text-lg font-bold mt-1">{data.latestProductionDay.date || 'لا توجد سجلات'}</p></div>
            <span className="rounded-full bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200 px-3 py-1 text-xs">تحديث مباشر</span>
          </div>
          <div className="grid grid-cols-3 gap-3 mt-4">
            <div><p className="text-[11px] text-slate-500">الإنتاج (بنط)</p><p className="text-xl font-bold tabular-nums">{data.latestProductionDay.totalQuantity.toLocaleString('en-US')}</p></div>
            <div><p className="text-[11px] text-slate-500">سجلات</p><p className="text-xl font-bold tabular-nums">{data.latestProductionDay.entriesCount}</p></div>
            <div><p className="text-[11px] text-slate-500">ماكينات</p><p className="text-xl font-bold tabular-nums">{data.latestProductionDay.machineCount}</p></div>
          </div>
          <p className="text-[11px] text-slate-500 mt-3">سجل إنتاج على {data.latestProductionDay.machineCount} ماكينة من إجمالي {data.machines.length} · إجمالي التوقف: {data.latestProductionDay.totalDowntimeMinutes} دقيقة</p>
        </section>
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3"><h2 className="text-sm font-semibold">آخر الطلبيات المسجلة</h2><button type="button" onClick={() => onNavigate('orders')} className="text-xs text-teal-700 dark:text-teal-400 hover:underline">عرض الكل</button></div>
          {data.latestOrders.length ? <div className="space-y-3">{data.latestOrders.map((order) => <div key={order.id} className="border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0"><div className="flex items-center justify-between gap-2"><strong className="font-mono text-xs">{order.orderNumber}</strong><span className="text-[11px] text-slate-500">{order.orderDate}</span></div><p className="text-xs mt-1">{order.customerName}</p><p className="text-[11px] text-slate-500 mt-1">{order.items.map((item) => item.productName + ' (' + item.orderedQty + ' ' + item.unit + ')').join(' · ')}</p></div>)}</div> : <p className="text-xs text-slate-500">لا توجد طلبيات مسجلة بعد.</p>}
        </section>
      </div>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex items-center justify-between gap-3 mb-4"><div><h2 className="text-sm font-semibold">حركة الإنتاج — {periodLabel}</h2><p className="text-[11px] text-slate-500 mt-1">إجمالي الإنتاج المسجل خلال الفترة المحددة</p></div><span className="text-[11px] text-slate-500">محدث من سجل الإنتاج</span></div>
        <div className="flex items-center gap-4 text-[10px] text-slate-500 mb-2"><span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-teal-600"/>الإنتاج الفعلي</span><span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-slate-400"/>المستهدف</span></div>
        {chartRows.length ? <div className="grid gap-2 items-end h-36" style={{gridTemplateColumns: 'repeat(' + chartRows.length + ', minmax(0, 1fr))'}}>
          {chartRows.map((day) => { const actualHeight = Math.max(day.quantity > 0 ? 3 : 0, day.quantity / chartMax * 100); const targetHeight = Math.max(day.targetQuantity > 0 ? 3 : 0, day.targetQuantity / chartMax * 100); return <div key={day.date} title={day.date + ': فعلي ' + day.quantity.toLocaleString('en-US') + ' · مستهدف ' + day.targetQuantity.toLocaleString('en-US')} className="h-full flex flex-col justify-end items-center gap-2 min-w-0"><span className="text-[10px] font-semibold tabular-nums">{day.quantity.toLocaleString('en-US')}</span><div className="w-full flex items-end gap-0.5 h-full"><div className="w-1/2 rounded-t-sm bg-teal-600/85" style={{height: actualHeight + '%'}}/><div className="w-1/2 rounded-t-sm bg-slate-400/80" style={{height: targetHeight + '%'}}/></div><span className="text-[9px] text-slate-500">{day.date.slice(5)}</span></div>; })}
        </div> : <p className="text-xs text-slate-500">لا توجد بيانات إنتاج لعرض الرسم البياني في هذه الفترة.</p>}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              حالة ماكينات النسج (101 – 110)
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('machines')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              إدارة الماكينات
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">رقم الماكينة</th>
                  <th className="py-2.5 px-4">الاسم والطراز</th>
                  <th className="py-2.5 px-4">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {data.machines.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {m.machineNumber}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                      {m.nameAr} <span className="text-slate-400 mx-1">·</span> {m.model}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusLabel status={m.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                الورديات والمستهدفات المرجعية
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {data.shifts.map((s) => (
                <div key={s.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{s.nameAr}</div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {s.startTime} – {s.endTime} · {s.durationHours} ساعات
                    </div>
                  </div>
                  <div className="text-left">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">المستهدف</div>
                    <div className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400 text-sm">
                      {s.targetBunt} بنط
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                تنبيهات الحد الأدنى للخامات
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                المخزون
              </button>
            </div>
            {data.lowStockMaterials.length === 0 ? (
              <p className="p-5 text-xs text-slate-500 dark:text-slate-400">
                جميع أرصدة الخامات أعلى من حد الأمان.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {data.lowStockMaterials.map((mat) => (
                  <div key={mat.id} className="px-5 py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">{mat.nameAr}</div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {mat.sku} · الحد الأدنى {mat.minStockLevel} {mat.unit}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums font-bold text-red-700 dark:text-red-400">
                      {mat.currentStock} {mat.unit}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            أحدث سجلات الإنتاج والنشاط
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('production')}
            className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap"
          >
            فتح سجل الإنتاج
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">رقم السجل</th>
                <th className="py-2.5 px-4">التاريخ</th>
                <th className="py-2.5 px-4">الكمية</th>
                <th className="py-2.5 px-4">الحالة</th>
                <th className="py-2.5 px-4">ملاحظة المراجعة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {data.recentProduction.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono tabular-nums font-medium">{p.entryNumber}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">{p.productionDate}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">
                    {p.quantityProduced} {p.unit}
                  </td>
                  <td className="py-2.5 px-4">
                    <StatusLabel status={p.status} />
                  </td>
                  <td className="py-2.5 px-4 text-amber-700 dark:text-amber-400">
                    {p.isDuplicateCandidate ? 'تكرار محتمل (تاريخ + ماكينة + وردية)' : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
