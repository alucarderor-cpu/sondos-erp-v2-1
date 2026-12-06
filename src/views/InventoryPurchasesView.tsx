import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

interface InventoryPayload {
  warehouses: Array<{ id: number; code: string; nameAr: string; location: string }>;
  materials: Array<{
    id: number;
    sku: string;
    nameAr: string;
    category: string;
    unit: string;
    minStockLevel: number;
    currentStock: number;
    warehouseId: number;
    warehouseName: string;
    unitCost: number;
  }>;
  transactions: Array<{
    id: number;
    txNumber: string;
    txType: string;
    quantity: number;
    materialName: string;
    materialUnit: string;
    warehouseName: string;
    reason: string;
    txDate: string;
  }>;
}

export function InventoryView() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<InventoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTx, setShowTx] = useState(false);

  const [materialId, setMaterialId] = useState('');
  const [txType, setTxType] = useState('out');
  const [quantity, setQuantity] = useState(50);
  const [reason, setReason] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<InventoryPayload>('/api/inventory');
      setData(res);
      if (res.materials[0] && !materialId) setMaterialId(String(res.materials[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المخزون');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const mat = data?.materials.find((m) => String(m.id) === materialId);
    if (!mat) return;
    try {
      await apiFetch('/api/inventory/transactions', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: mat.warehouseId,
          materialId: mat.id,
          txType,
          quantity: Number(quantity),
          reason,
        }),
      });
      setShowTx(false);
      setReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل حركة المخزون');
    }
  };

  if (loading) return <LoadingRows cols={6} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="الخامات والمخزون"
        subtitle="إدارة المخازن وأرصدة الغزل واللاتكس عبر دفتر حركات غير قابل للحذف (إضافة · صرف · مرتجع · عكس)"
        action={
          hasPermission('inventory.create') && (
            <button
              type="button"
              onClick={() => setShowTx(!showTx)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل حركة مخزون</span>
            </button>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {showTx && (
        <form onSubmit={handleTx} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid grid-cols-1 md:grid-cols-5 gap-4 text-xs items-end">
          <div className="md:col-span-2">
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الخامة</label>
            <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
              {data.materials.map((m) => (
                <option key={m.id} value={m.id}>{m.nameAr} (الرصيد: {m.currentStock} {m.unit})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">نوع الحركة</label>
            <select value={txType} onChange={(e) => setTxType(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
              <option value="in">إضافة وارد</option>
              <option value="out">صرف للتشغيل</option>
              <option value="return">مرتجع للمخزن</option>
              <option value="reversal">حركة عكسية</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الكمية</label>
            <input type="number" step="0.1" min={0.1} required value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono" />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">السبب / المرجع</label>
            <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: صرف ماكينة 101" className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" />
          </div>
          <div className="md:col-span-5 flex justify-end gap-2">
            <button type="button" onClick={() => setShowTx(false)} className="px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer">إلغاء</button>
            <button type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md font-semibold cursor-pointer">تنفيذ الحركة</button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">أرصدة الخامات الحالية</h2>
        </div>
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4">الكود</th>
              <th className="py-2.5 px-4">الخامة</th>
              <th className="py-2.5 px-4">المخزن</th>
              <th className="py-2.5 px-4">الرصيد الحالي</th>
              <th className="py-2.5 px-4">الحد الأدنى</th>
              <th className="py-2.5 px-4">حالة التوفر</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.materials.map((m) => {
              const low = m.currentStock <= m.minStockLevel;
              return (
                <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono tabular-nums">{m.sku}</td>
                  <td className="py-2.5 px-4 font-medium">{m.nameAr} · <span className="text-slate-400">{m.category}</span></td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{m.warehouseName}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-bold">{m.currentStock} {m.unit}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{m.minStockLevel} {m.unit}</td>
                  <td className="py-2.5 px-4">
                    <span className={`text-xs font-medium ${low ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {low ? 'تحت الحد الأدنى' : 'متوفر'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">سجل حركات المخزون</h2>
        </div>
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4">رقم الحركة</th>
              <th className="py-2.5 px-4">التاريخ</th>
              <th className="py-2.5 px-4">النوع</th>
              <th className="py-2.5 px-4">الخامة</th>
              <th className="py-2.5 px-4">الكمية</th>
              <th className="py-2.5 px-4">السبب</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.transactions.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-4 font-mono tabular-nums">{t.txNumber}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{t.txDate}</td>
                <td className="py-2.5 px-4 font-medium">
                  {t.txType === 'in' ? 'إضافة وارد' : t.txType === 'out' ? 'صرف' : t.txType === 'return' ? 'مرتجع' : 'حركة عكسية'}
                </td>
                <td className="py-2.5 px-4">{t.materialName}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">{t.quantity} {t.materialUnit}</td>
                <td className="py-2.5 px-4 text-slate-500">{t.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface PurchasesPayload {
  suppliers: Array<{ id: number; code: string; nameAr: string; contactPerson: string; phone: string }>;
  materials: Array<{ id: number; nameAr: string; unit: string; unitCost: number }>;
  warehouses: Array<{ id: number; nameAr: string }>;
  purchaseOrders: Array<{
    id: number;
    poNumber: string;
    supplierName: string;
    warehouseName: string;
    orderDate: string;
    expectedDate: string;
    status: string;
    totalAmount: number;
    items: Array<{ id: number; materialName: string; quantityOrdered: number; unitCost: number }>;
  }>;
}

export function PurchasesView() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<PurchasesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPO, setShowPO] = useState(false);

  const [supplierId, setSupplierId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [qty, setQty] = useState(500);
  const [unitCost, setUnitCost] = useState(95);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<PurchasesPayload>('/api/purchases');
      setData(res);
      if (res.suppliers[0] && !supplierId) setSupplierId(String(res.suppliers[0].id));
      if (res.warehouses[0] && !warehouseId) setWarehouseId(String(res.warehouses[0].id));
      if (res.materials[0] && !materialId) setMaterialId(String(res.materials[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المشتريات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createPO = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/purchases/orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: Number(supplierId),
          warehouseId: Number(warehouseId),
          items: [{ materialId: Number(materialId), quantityOrdered: Number(qty), unitCost: Number(unitCost) }],
        }),
      });
      setShowPO(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء أمر الشراء');
    }
  };

  const receivePO = async (id: number) => {
    try {
      await apiFetch(`/api/purchases/orders/${id}/receive`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر استلام أمر الشراء');
    }
  };

  if (loading) return <LoadingRows cols={6} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="المشتريات والموردون"
        subtitle="أوامر شراء الخامات مع الترحيل التلقائي إلى المخزون عند الاستلام"
        action={
          hasPermission('purchases.create') && (
            <button
              type="button"
              onClick={() => setShowPO(!showPO)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>أمر شراء جديد</span>
            </button>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {showPO && (
        <form onSubmit={createPO} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid grid-cols-1 md:grid-cols-5 gap-4 text-xs items-end">
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">المورد</label>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
              {data.suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.nameAr}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">المخزن المستلم</label>
            <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
              {data.warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.nameAr}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الخامة</label>
            <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
              {data.materials.map((m) => (
                <option key={m.id} value={m.id}>{m.nameAr}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الكمية والسعر</label>
            <div className="flex gap-2">
              <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="w-1/2 px-2 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono" />
              <input type="number" min={1} value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value))} className="w-1/2 px-2 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono" />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md font-semibold cursor-pointer">حفظ</button>
            <button type="button" onClick={() => setShowPO(false)} className="px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer">إلغاء</button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4">أمر الشراء</th>
              <th className="py-2.5 px-4">المورد والمخزن</th>
              <th className="py-2.5 px-4">الأصناف</th>
              <th className="py-2.5 px-4">الإجمالي</th>
              <th className="py-2.5 px-4">الحالة</th>
              <th className="py-2.5 px-4">الاستلام</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.purchaseOrders.map((po) => (
              <tr key={po.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">
                  {po.poNumber}
                  <div className="text-[11px] text-slate-400">{po.orderDate}</div>
                </td>
                <td className="py-2.5 px-4">
                  <div className="font-medium">{po.supplierName}</div>
                  <div className="text-[11px] text-slate-500">{po.warehouseName}</div>
                </td>
                <td className="py-2.5 px-4">
                  {po.items.map((it) => (
                    <div key={it.id} className="font-mono tabular-nums text-[11px]">
                      {it.materialName} · {it.quantityOrdered} × {it.unitCost}
                    </div>
                  ))}
                </td>
                <td className="py-2.5 px-4 font-mono tabular-nums font-bold">{po.totalAmount.toLocaleString('en-US')}</td>
                <td className="py-2.5 px-4"><StatusLabel status={po.status} /></td>
                <td className="py-2.5 px-4">
                  {po.status === 'ordered' && hasPermission('purchases.manage') && (
                    <button
                      type="button"
                      onClick={() => receivePO(po.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>استلام للمخزن</span>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
