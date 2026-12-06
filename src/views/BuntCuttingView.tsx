import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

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
    status: string;
    reviewNotes: string;
  }>;
  productionEntries: Array<{ id: number; entryNumber: string; productionDate: string; quantityProduced: number; orderItemId: number | null }>;
  orderItems: Array<{ id: number; productName: string; buntPerUnit: number }>;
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
        subtitle="حساب البنط وفق معادلة كل طلبية (العرض × الطول × الكثافة × المعامل) بدورة مراجعة واعتماد محمية"
        action={
          hasPermission('bunt.create') && (
            <button
              type="button"
              onClick={() => setShowAdd(!showAdd)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>حساب بنط جديد</span>
            </button>
          )
        }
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
                  {p.entryNumber} ({p.productionDate} · {p.quantityProduced})
                </option>
              ))}
            </select>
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
                  {it.productName} ({it.buntPerUnit})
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
                <th className="py-2.5 px-4">تفاصيل المعادلة</th>
                <th className="py-2.5 px-4">الكمية × المعامل</th>
                <th className="py-2.5 px-4">إجمالي البنط</th>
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
                    {b.widthCm}×{b.lengthCm} سم · كثافة {b.densityPicks} · معامل {b.formulaFactor}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">{b.quantityProduced}</td>
                  <td className="py-3 px-4 font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
                    {b.calculatedBunt}
                  </td>
                  <td className="py-3 px-4">
                    <StatusLabel status={b.status} />
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      {b.status === 'draft' && hasPermission('bunt.review') && (
                        <button
                          type="button"
                          onClick={() => handleAction(b.id, 'review')}
                          className="px-2.5 py-1 text-[11px] font-medium bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer whitespace-nowrap"
                        >
                          مراجعة
                        </button>
                      )}
                      {b.status === 'reviewed' && hasPermission('bunt.approve') && (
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
    orderNumber: string;
    productName: string;
    operatorName: string;
    cutQuantity: number;
    wasteQuantity: number;
    unit: string;
    status: string;
    notes: string;
  }>;
  orders: Array<{ id: number; orderNumber: string; items: Array<{ id: number; productName: string; unit: string }> }>;
  operators: Array<{ id: number; fullName: string; roleType: string }>;
}

export function CuttingView() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<CuttingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const [cuttingDate, setCuttingDate] = useState(new Date().toISOString().slice(0, 10));
  const [orderId, setOrderId] = useState('');
  const [orderItemId, setOrderItemId] = useState('');
  const [operatorEmployeeId, setOperatorEmployeeId] = useState('');
  const [cutQuantity, setCutQuantity] = useState(10);
  const [wasteQuantity, setWasteQuantity] = useState(0);
  const [notes, setNotes] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<CuttingPayload>('/api/cutting');
      setData(res);
      if (res.orders[0] && !orderId) {
        setOrderId(String(res.orders[0].id));
        if (res.orders[0].items[0]) setOrderItemId(String(res.orders[0].items[0].id));
      }
      if (res.operators[0] && !operatorEmployeeId) {
        const cutter = res.operators.find((o) => o.roleType === 'cutter') ?? res.operators[0];
        setOperatorEmployeeId(String(cutter.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل سجلات القص');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectedOrder = data?.orders.find((o) => String(o.id) === orderId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/cutting', {
        method: 'POST',
        body: JSON.stringify({
          cuttingDate,
          orderId: Number(orderId),
          orderItemId: Number(orderItemId),
          operatorEmployeeId: operatorEmployeeId ? Number(operatorEmployeeId) : null,
          cutQuantity: Number(cutQuantity),
          wasteQuantity: Number(wasteQuantity),
          notes,
        }),
      });
      setShowAdd(false);
      setNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل القص');
    }
  };

  if (loading) return <LoadingRows cols={6} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="وحدة القص المستقلة"
        subtitle="تسجيل عمليات القص والفاقد بشكل منفصل عن النسج بواسطة موظف القص"
        action={
          hasPermission('cutting.create') && (
            <button
              type="button"
              onClick={() => setShowAdd(!showAdd)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل عملية قص</span>
            </button>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {showAdd && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs"
        >
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">تاريخ القص</label>
            <input
              type="date"
              value={cuttingDate}
              onChange={(e) => setCuttingDate(e.target.value)}
              required
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الطلبية</label>
            <select
              value={orderId}
              onChange={(e) => {
                setOrderId(e.target.value);
                const ord = data.orders.find((o) => String(o.id) === e.target.value);
                setOrderItemId(ord?.items[0] ? String(ord.items[0].id) : '');
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              {data.orders.map((o) => (
                <option key={o.id} value={o.id}>{o.orderNumber}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">بند الطلبية</label>
            <select
              value={orderItemId}
              onChange={(e) => setOrderItemId(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              {(selectedOrder?.items ?? []).map((it) => (
                <option key={it.id} value={it.id}>{it.productName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">فني القص</label>
            <select
              value={operatorEmployeeId}
              onChange={(e) => setOperatorEmployeeId(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              {data.operators.map((op) => (
                <option key={op.id} value={op.id}>{op.fullName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الكمية المقصوصة</label>
            <input
              type="number"
              step="0.1"
              min={0.1}
              value={cutQuantity}
              onChange={(e) => setCutQuantity(Number(e.target.value))}
              required
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الهالك / الفاقد</label>
            <input
              type="number"
              step="0.1"
              min={0}
              value={wasteQuantity}
              onChange={(e) => setWasteQuantity(Number(e.target.value))}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-slate-600 dark:text-slate-400 mb-1">ملاحظات</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            />
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md font-semibold cursor-pointer">
              حفظ العملية
            </button>
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer">
              إلغاء
            </button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4">رقم العملية</th>
              <th className="py-2.5 px-4">التاريخ</th>
              <th className="py-2.5 px-4">الطلبية والصنف</th>
              <th className="py-2.5 px-4">فني القص</th>
              <th className="py-2.5 px-4">الكمية المقصوصة</th>
              <th className="py-2.5 px-4">الهالك</th>
              <th className="py-2.5 px-4">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.entries.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">{c.cuttingNumber}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{c.cuttingDate}</td>
                <td className="py-2.5 px-4">
                  <span className="font-mono">{c.orderNumber}</span> · {c.productName}
                </td>
                <td className="py-2.5 px-4 font-medium">{c.operatorName || '—'}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">{c.cutQuantity} {c.unit}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums text-amber-700 dark:text-amber-400">{c.wasteQuantity}</td>
                <td className="py-2.5 px-4"><StatusLabel status={c.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
