import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { ErrorBanner, KpiTile, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

interface DashboardData {
  kpis: {
    totalProduced: number;
    totalApprovedBunt: number;
    activeMachinesCount: number;
    totalMachinesCount: number;
    pendingApprovalCount: number;
    approvedProdCount: number;
    duplicateFlaggedCount: number;
    activeOrdersCount: number;
    lowStockCount: number;
  };
  machines: Array<{ id: number; machineNumber: string; nameAr: string; status: string; model: string }>;
  shifts: Array<{ id: number; nameAr: string; durationHours: number; targetBunt: number; startTime: string; endTime: string }>;
  recentProduction: Array<{ id: number; entryNumber: string; productionDate: string; quantityProduced: number; unit: string; status: string; isDuplicateCandidate: boolean }>;
  lowStockMaterials: Array<{ id: number; sku: string; nameAr: string; currentStock: number; minStockLevel: number; unit: string }>;
  recentAudit: Array<{ id: number; actorEmail: string; action: string; summaryAr: string; createdAt: string }>;
}

export function DashboardView({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="لوحة التحكم الرئيسية"
        subtitle="ملخص التشغيل الفوري لمصنع السندس للسجاد والموكيت"
        action={
          <button
            type="button"
            onClick={load}
            className="px-4 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            تحديث المؤشرات
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          label="إجمالي الإنتاج المسجل"
          value={kpis.totalProduced.toLocaleString('en-US')}
          meta={`${kpis.approvedProdCount} سجل معتمد · ${kpis.activeOrdersCount} طلبيات نشطة`}
          tone="default"
        />
        <KpiTile
          label="إجمالي البنط المعتمد"
          value={kpis.totalApprovedBunt.toLocaleString('en-US')}
          meta="محسوب وفق معادلة كل طلبية"
          tone="success"
        />
        <KpiTile
          label="الماكينات النشطة (101–110)"
          value={`${kpis.activeMachinesCount} / ${kpis.totalMachinesCount}`}
          meta="101–105 نشطة · 106–110 متوقفة"
          tone="default"
        />
        <KpiTile
          label="سجلات بانتظار الاعتماد والمراجعة"
          value={kpis.pendingApprovalCount}
          meta={`${kpis.duplicateFlaggedCount} تنبيه تكرار · ${kpis.lowStockCount} خامات منخفضة`}
          tone={kpis.pendingApprovalCount > 0 || kpis.lowStockCount > 0 ? 'warning' : 'success'}
        />
      </div>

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
