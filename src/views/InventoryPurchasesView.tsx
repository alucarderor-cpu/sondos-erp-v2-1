import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

interface InventoryPayload {
  warehouses: Array<{ id: number; code: string; nameAr: string; location: string; isActive?: boolean }>;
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
    isActive?: boolean;
  }>;
  transactions: Array<{
    id: number;
    txNumber: string;
    txType: string;
    quantity: number;
    materialId: number;
    warehouseId: number;
    reversalOfId?: number | null;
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
  const [showAddMaterial, setShowAddMaterial] = useState(false);
  const [showAddWarehouse, setShowAddWarehouse] = useState(false);
  const [newMaterial, setNewMaterial] = useState({ sku:'', nameAr:'', category:'خيوط', unit:'كجم', minStockLevel:'50', currentStock:'0', warehouseId:'', unitCost:'0' });
  const [newWarehouse, setNewWarehouse] = useState({ code:'', nameAr:'', location:'' });
  const [materialDrafts, setMaterialDrafts] = useState<Record<number, any>>({});
  const [editingMaterialId, setEditingMaterialId] = useState<number | null>(null);
  const [editingWarehouseId, setEditingWarehouseId] = useState<number | null>(null);
  const [warehouseDrafts, setWarehouseDrafts] = useState<Record<number, any>>({});

  const [materialId, setMaterialId] = useState('');
  const [txType, setTxType] = useState('out');
  const [quantity, setQuantity] = useState(50);
  const [reason, setReason] = useState('');
  const [reversalOfId, setReversalOfId] = useState<number | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<InventoryPayload>('/api/inventory');
      setData(res);
      setMaterialDrafts(Object.fromEntries(res.materials.map(m=>[m.id,{sku:m.sku,nameAr:m.nameAr,category:m.category,unit:m.unit,minStockLevel:Number(m.minStockLevel),warehouseId:m.warehouseId,unitCost:Number(m.unitCost),isActive:m.isActive !== false}])));
      setWarehouseDrafts(Object.fromEntries(res.warehouses.map(w=>[w.id,{code:w.code,nameAr:w.nameAr,location:w.location || '',isActive:w.isActive !== false}])));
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

  const addMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/inventory/materials',{method:'POST',body:JSON.stringify({...newMaterial,minStockLevel:Number(newMaterial.minStockLevel),currentStock:Number(newMaterial.currentStock),warehouseId:Number(newMaterial.warehouseId),unitCost:Number(newMaterial.unitCost)})});
      setShowAddMaterial(false); setNewMaterial({sku:'',nameAr:'',category:'خيوط',unit:'كجم',minStockLevel:'50',currentStock:'0',warehouseId:'',unitCost:'0'}); await load();
    } catch(err){setError(err instanceof Error?err.message:'تعذر إضافة الخامة');}
  };
  const addWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await apiFetch('/api/inventory/warehouses',{method:'POST',body:JSON.stringify(newWarehouse)}); setShowAddWarehouse(false); setNewWarehouse({code:'',nameAr:'',location:''}); await load(); }
    catch(err){setError(err instanceof Error?err.message:'تعذر إضافة المخزن');}
  };
  const saveMaterial = async (id:number) => {
    try { await apiFetch(`/api/inventory/materials/${id}`,{method:'PATCH',body:JSON.stringify(materialDrafts[id])}); setEditingMaterialId(null); await load(); }
    catch(err){setError(err instanceof Error?err.message:'تعذر تعديل الخامة');}
  };
  const saveWarehouse = async (id:number) => {
    try { await apiFetch(`/api/inventory/warehouses/${id}`,{method:'PATCH',body:JSON.stringify(warehouseDrafts[id])}); setEditingWarehouseId(null); await load(); }
    catch(err){setError(err instanceof Error?err.message:'تعذر تعديل المخزن');}
  };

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
          reversalOfId,
        }),
      });
      setShowTx(false);
      setReason('');
      setReversalOfId(null);
      setTxType('out');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل حركة المخزون');
    }
  };

  if (loading) return <LoadingRows cols={6} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  const reversedTransactionIds = new Set(data.transactions.map((tx) => tx.reversalOfId).filter((id): id is number => typeof id === 'number' && Number.isInteger(id)));

  return (
    <div className="space-y-6">
      <PageHeader
        title="الخامات والمخزون"
        subtitle="إدارة بيانات الخامات والمخازن وأرصدة المخزون"
        action={<div className="flex flex-wrap gap-2">
          {hasPermission('inventory.manage') && <><button type="button" onClick={()=>setShowAddWarehouse(v=>!v)} className="px-3 py-2 text-xs bg-slate-700 text-white rounded-lg">إضافة مخزن</button><button type="button" onClick={()=>setShowAddMaterial(v=>!v)} className="px-3 py-2 text-xs bg-teal-700 text-white rounded-lg">إضافة خامة</button></>}
          {hasPermission('inventory.create') && <button type="button" onClick={()=>setShowTx(!showTx)} className="px-3 py-2 text-xs bg-teal-700 text-white rounded-lg">تسجيل حركة مخزون</button>}
        </div>}
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {showAddWarehouse && <form onSubmit={addWarehouse} className="p-4 bg-white dark:bg-slate-900 border rounded-lg grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
        <input required placeholder="كود المخزن" value={newWarehouse.code} onChange={e=>setNewWarehouse(v=>({...v,code:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input required placeholder="اسم المخزن" value={newWarehouse.nameAr} onChange={e=>setNewWarehouse(v=>({...v,nameAr:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input placeholder="الموقع" value={newWarehouse.location} onChange={e=>setNewWarehouse(v=>({...v,location:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <button className="px-3 py-2 bg-teal-700 text-white rounded">حفظ المخزن</button>
      </form>}
      {showAddMaterial && <form onSubmit={addMaterial} className="p-4 bg-white dark:bg-slate-900 border rounded-lg grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
        <input placeholder="كود الخامة" value={newMaterial.sku} onChange={e=>setNewMaterial(v=>({...v,sku:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input required placeholder="اسم الخامة" value={newMaterial.nameAr} onChange={e=>setNewMaterial(v=>({...v,nameAr:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input placeholder="التصنيف" value={newMaterial.category} onChange={e=>setNewMaterial(v=>({...v,category:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input placeholder="الوحدة" value={newMaterial.unit} onChange={e=>setNewMaterial(v=>({...v,unit:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input type="number" min="0" placeholder="حد إعادة الطلب" value={newMaterial.minStockLevel} onChange={e=>setNewMaterial(v=>({...v,minStockLevel:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input type="number" min="0" placeholder="الرصيد الافتتاحي" value={newMaterial.currentStock} onChange={e=>setNewMaterial(v=>({...v,currentStock:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <select required value={newMaterial.warehouseId} onChange={e=>setNewMaterial(v=>({...v,warehouseId:e.target.value}))} className="p-2 border rounded bg-transparent"><option value="">اختر المخزن</option>{data.warehouses.map(w=><option key={w.id} value={w.id}>{w.nameAr}</option>)}</select>
        <input type="number" min="0" step="any" placeholder="تكلفة الوحدة" value={newMaterial.unitCost} onChange={e=>setNewMaterial(v=>({...v,unitCost:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <button className="md:col-span-4 px-3 py-2 bg-teal-700 text-white rounded">حفظ الخامة</button>
      </form>}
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
            {reversalOfId ? <div className="px-3 py-2 border rounded-md bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">عكس الحركة رقم {data.transactions.find((tx) => tx.id === reversalOfId)?.txNumber || reversalOfId}</div> : <select value={txType} onChange={(e) => { setTxType(e.target.value); setReversalOfId(null); }} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
              <option value="in">إضافة وارد</option>
              <option value="out">صرف للتشغيل</option>
              <option value="return">مرتجع للمخزن</option>
            </select>}
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الكمية</label>
            <input type="number" step="0.1" min={0.1} required disabled={Boolean(reversalOfId)} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono disabled:opacity-60" />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">السبب / المرجع</label>
            <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: صرف ماكينة 101" className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" />
          </div>
          <div className="md:col-span-5 flex justify-end gap-2">
            <button type="button" onClick={() => { setShowTx(false); setReversalOfId(null); setTxType('out'); }} className="px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer">إلغاء</button>
            <button type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md font-semibold cursor-pointer">تنفيذ الحركة</button>
          </div>
        </form>
      )}

      {hasPermission('inventory.manage') && <section className="bg-white dark:bg-slate-900 border rounded-lg overflow-hidden"><div className="px-5 py-3 border-b font-semibold text-sm">إدارة المخازن</div>{data.warehouses.map(w=><div key={w.id} className="p-3 border-b flex flex-wrap items-center gap-2 text-xs">{editingWarehouseId===w.id?<><input value={warehouseDrafts[w.id]?.code ?? w.code} onChange={e=>setWarehouseDrafts(v=>({...v,[w.id]:{...v[w.id],code:e.target.value}}))} className="w-24 p-2 border rounded bg-transparent"/><input value={warehouseDrafts[w.id]?.nameAr ?? w.nameAr} onChange={e=>setWarehouseDrafts(v=>({...v,[w.id]:{...v[w.id],nameAr:e.target.value}}))} className="flex-1 min-w-32 p-2 border rounded bg-transparent"/><input value={warehouseDrafts[w.id]?.location ?? w.location} onChange={e=>setWarehouseDrafts(v=>({...v,[w.id]:{...v[w.id],location:e.target.value}}))} className="flex-1 min-w-32 p-2 border rounded bg-transparent" placeholder="الموقع"/><label><input type="checkbox" checked={warehouseDrafts[w.id]?.isActive ?? true} onChange={e=>setWarehouseDrafts(v=>({...v,[w.id]:{...v[w.id],isActive:e.target.checked}}))}/> نشط</label><button type="button" onClick={()=>saveWarehouse(w.id)} className="px-3 py-2 bg-teal-700 text-white rounded">حفظ</button><button type="button" onClick={()=>{const w0=data.warehouses.find(item=>item.id===w.id)!;setWarehouseDrafts(v=>({...v,[w.id]:{code:w0.code,nameAr:w0.nameAr,location:w0.location || '',isActive:w0.isActive !== false}}));setEditingWarehouseId(null);}} className="px-3 py-2 border rounded">إلغاء</button></>:<><div className="flex-1"><strong>{w.nameAr}</strong><span className="mr-2 text-slate-500">{w.code} · {w.location || 'بدون موقع'}</span><span className="mr-2">{w.isActive===false?'موقوف':'نشط'}</span></div><button type="button" onClick={()=>{setWarehouseDrafts(v=>({...v,[w.id]:{code:w.code,nameAr:w.nameAr,location:w.location || '',isActive:w.isActive !== false}}));setEditingWarehouseId(w.id);}} className="px-3 py-2 border border-teal-600 text-teal-700 rounded">تعديل</button></>}</div>)}</section>}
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
              {hasPermission('inventory.manage') && <th className="py-2.5 px-4">تعديل البيانات</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.materials.map((m) => {
              const low = m.currentStock <= m.minStockLevel;
              return (
                <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  {editingMaterialId===m.id ? <>
                    <td className="py-2.5 px-2 font-mono"><input value={materialDrafts[m.id]?.sku ?? m.sku} onChange={e=>setMaterialDrafts(v=>({...v,[m.id]:{...v[m.id],sku:e.target.value}}))} className="w-24 p-1 border rounded bg-transparent"/></td>
                    <td className="py-2.5 px-2 font-medium"><div className="flex flex-col gap-1"><input value={materialDrafts[m.id]?.nameAr ?? m.nameAr} onChange={e=>setMaterialDrafts(v=>({...v,[m.id]:{...v[m.id],nameAr:e.target.value}}))} className="min-w-32 p-1 border rounded bg-transparent"/><input value={materialDrafts[m.id]?.category ?? m.category} onChange={e=>setMaterialDrafts(v=>({...v,[m.id]:{...v[m.id],category:e.target.value}}))} className="min-w-28 p-1 border rounded bg-transparent text-slate-500" placeholder="التصنيف"/><input value={materialDrafts[m.id]?.unit ?? m.unit} onChange={e=>setMaterialDrafts(v=>({...v,[m.id]:{...v[m.id],unit:e.target.value}}))} className="w-20 p-1 border rounded bg-transparent" placeholder="الوحدة"/></div></td>
                    <td className="py-2.5 px-2"><select value={materialDrafts[m.id]?.warehouseId ?? m.warehouseId} onChange={e=>setMaterialDrafts(v=>({...v,[m.id]:{...v[m.id],warehouseId:Number(e.target.value)}}))} className="max-w-32 p-1 border rounded bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">{data.warehouses.map(w=><option key={w.id} value={w.id}>{w.nameAr}</option>)}</select></td>
                    <td className="py-2.5 px-4 font-mono tabular-nums font-bold">{m.currentStock} {m.unit}</td>
                    <td className="py-2.5 px-2"><div className="flex flex-col gap-1"><input type="number" min="0" value={materialDrafts[m.id]?.minStockLevel ?? m.minStockLevel} onChange={e=>setMaterialDrafts(v=>({...v,[m.id]:{...v[m.id],minStockLevel:Number(e.target.value)}}))} className="w-20 p-1 border rounded bg-transparent"/><input type="number" min="0" step="any" value={materialDrafts[m.id]?.unitCost ?? m.unitCost} onChange={e=>setMaterialDrafts(v=>({...v,[m.id]:{...v[m.id],unitCost:Number(e.target.value)}}))} className="w-20 p-1 border rounded bg-transparent" title="تكلفة الوحدة"/></div></td>
                    <td className="py-2.5 px-4"><span className={`text-xs font-medium ${low ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>{low ? 'تحت الحد الأدنى' : 'متوفر'}</span></td>
                    <td className="py-2 px-2"><div className="flex flex-col gap-1"><label className="flex items-center gap-1"><input type="checkbox" checked={materialDrafts[m.id]?.isActive ?? true} onChange={e=>setMaterialDrafts(v=>({...v,[m.id]:{...v[m.id],isActive:e.target.checked}}))}/> نشطة</label><button type="button" onClick={()=>saveMaterial(m.id)} className="px-2 py-1 bg-teal-700 text-white rounded">حفظ</button><button type="button" onClick={()=>{setMaterialDrafts(v=>({...v,[m.id]:{sku:m.sku,nameAr:m.nameAr,category:m.category,unit:m.unit,minStockLevel:Number(m.minStockLevel),warehouseId:m.warehouseId,unitCost:Number(m.unitCost),isActive:m.isActive !== false}}));setEditingMaterialId(null);}} className="px-2 py-1 border rounded">إلغاء</button></div></td>
                  </> : <>
                    <td className="py-2.5 px-2 font-mono">{m.sku}</td><td className="py-2.5 px-2 font-medium"><div>{m.nameAr}</div><div className="text-[10px] text-slate-500">{m.category} · {m.unit}</div></td><td className="py-2.5 px-2 text-slate-600 dark:text-slate-400">{m.warehouseName}</td><td className="py-2.5 px-4 font-mono tabular-nums font-bold">{m.currentStock} {m.unit}</td><td className="py-2.5 px-2 font-mono tabular-nums text-slate-500"><div>{m.minStockLevel}</div><div className="text-[10px]">تكلفة الوحدة: {m.unitCost}</div></td><td className="py-2.5 px-4"><span className={`text-xs font-medium ${low ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>{low ? 'تحت الحد الأدنى' : 'متوفر'}</span></td>{hasPermission('inventory.manage') && <td className="py-2 px-2"><button type="button" onClick={()=>{setMaterialDrafts(v=>({...v,[m.id]:{sku:m.sku,nameAr:m.nameAr,category:m.category,unit:m.unit,minStockLevel:Number(m.minStockLevel),warehouseId:m.warehouseId,unitCost:Number(m.unitCost),isActive:m.isActive !== false}}));setEditingMaterialId(m.id);}} className="px-2 py-1 border border-teal-600 text-teal-700 rounded">تعديل</button></td>}
                  </>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <FinishedGoodsView />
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
              <th className="py-2.5 px-4">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.transactions.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-4 font-mono tabular-nums">{t.txNumber}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{t.txDate}</td>
                <td className="py-2.5 px-4 font-medium">
                  {t.txType === 'in' ? 'إضافة وارد' : t.txType === 'out' ? 'صرف' : t.txType === 'return' ? 'مرتجع' : 'عكس حركة'}
                </td>
                <td className="py-2.5 px-4">{t.materialName}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">{t.quantity} {t.materialUnit}</td>
                <td className="py-2.5 px-4 text-slate-500">{t.reason}</td>
                <td className="py-2.5 px-4">{hasPermission('inventory.manage') && ['in','out','return'].includes(t.txType) && !reversedTransactionIds.has(t.id) && <button type="button" onClick={()=>{setMaterialId(String(t.materialId));setTxType('reversal');setQuantity(Number(t.quantity));setReason('عكس الحركة '+t.txNumber);setReversalOfId(t.id);setShowTx(true);}} className="px-2 py-1 border border-amber-600 text-amber-700 dark:text-amber-300 rounded">عكس الحركة</button>}{t.reversalOfId && <span className="text-[10px] text-slate-500">عكس #{t.reversalOfId}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}


function FinishedGoodsView() {
  const { hasPermission } = useAuth();
  const [data,setData]=useState<any>(null), [loading,setLoading]=useState(true), [error,setError]=useState<string|null>(null);
  const [show,setShow]=useState(false);
  const [form,setForm]=useState({warehouseId:'',designId:'',customerId:'',productType:'carpet',color:'',widthCm:'400',lengthCm:'200',rollLengthM:'25',quantity:'1',notes:''});
  const [move,setMove]=useState({lotId:'',txType:'out',quantity:'1',reason:''});
  const [transfer,setTransfer]=useState({lotId:'',targetWarehouseId:'',quantity:'1'});
  const [backfillPreview,setBackfillPreview]=useState<any>(null);
  const [backfillLoading,setBackfillLoading]=useState(false);
  const [backfillError,setBackfillError]=useState<string|null>(null);
  const loadBackfillPreview=async()=>{
    try{
      setBackfillLoading(true);setBackfillError(null);
      const preview=await apiFetch<any>('/api/stories/inventory-backfill/preview');
      setBackfillPreview(preview);
    }catch(e){setBackfillError(e instanceof Error?e.message:'تعذر تحميل معاينة ترحيل القصات');}
    finally{setBackfillLoading(false);}
  };
  const load=async()=>{try{setLoading(true);setError(null);const d=await apiFetch<any>('/api/inventory/finished-goods');setData(d);if(d.warehouses[0]&&!form.warehouseId)setForm(p=>({...p,warehouseId:String(d.warehouses[0].id)}));if(d.warehouses[0]&&!transfer.targetWarehouseId)setTransfer(p=>({...p,targetWarehouseId:String(d.warehouses[0].id)}));}catch(e){setError(e instanceof Error?e.message:'تعذر تحميل مخزن السجاد');}finally{setLoading(false);}};
  useEffect(()=>{load();},[]);
  const submit=async(e:React.FormEvent)=>{e.preventDefault();try{await apiFetch('/api/inventory/finished-goods',{method:'POST',body:JSON.stringify({...form,warehouseId:Number(form.warehouseId),designId:form.designId?Number(form.designId):null,customerId:form.customerId?Number(form.customerId):null,widthCm:Number(form.widthCm),lengthCm:form.productType==='carpet'?Number(form.lengthCm):null,rollLengthM:form.productType==='roll'?Number(form.rollLengthM):null,quantity:Number(form.quantity)})});setShow(false);await load();}catch(e){setError(e instanceof Error?e.message:'تعذر حفظ الدفعة');}};
  const saveMove=async(e:React.FormEvent)=>{e.preventDefault();try{await apiFetch('/api/inventory/finished-goods/'+move.lotId+'/transactions',{method:'POST',body:JSON.stringify({...move,quantity:Number(move.quantity)})});setMove(p=>({...p,lotId:''}));await load();}catch(e){setError(e instanceof Error?e.message:'تعذر تسجيل الحركة');}};
  const saveTransfer=async(e:React.FormEvent)=>{e.preventDefault();try{await apiFetch('/api/inventory/finished-goods/'+transfer.lotId+'/transfer',{method:'POST',body:JSON.stringify({...transfer,targetWarehouseId:Number(transfer.targetWarehouseId),quantity:Number(transfer.quantity)})});setTransfer(p=>({...p,lotId:''}));await load();}catch(e){setError(e instanceof Error?e.message:'تعذر التحويل');}};
  if(loading)return <div className="mt-8"><LoadingRows cols={8}/></div>;
  if(!data)return <div className="mt-8"><ErrorBanner message={error||'تعذر تحميل المخزون'} onRetry={load}/></div>;
  const carpets=data.lots.filter((x:any)=>x.productType==='carpet'), rolls=data.lots.filter((x:any)=>x.productType==='roll');
  const stockByProduct = (() => {
    const groups = new Map<string, any>();
    for (const lot of data.lots.filter((x:any)=>x.isActive !== false && Number(x.quantity || 0) > 0)) {
      const designKey = String(lot.designCode || lot.designName || String(lot.notes || '').match(/كود التصميم:\s*([^؛\s]+)/)?.[1] || lot.designId || 'بدون تصميم').trim().toLowerCase();
      const key = [lot.warehouseId, lot.customerId ?? '', designKey, lot.productType, String(lot.color || '').trim().toLowerCase(), Number(lot.widthCm || 0), Number(lot.lengthCm || 0), Number(lot.rollLengthM || 0)].join('|');
      const current = groups.get(key) || { ...lot, quantity: 0, squareMeters: 0, lotCount: 0 };
      current.quantity += Number(lot.quantity || 0);
      current.squareMeters += Number(lot.squareMeters || 0);
      current.lotCount += 1;
      groups.set(key, current);
    }
    return [...groups.values()].sort((a:any,b:any) => String(a.designCode || a.designName || '').localeCompare(String(b.designCode || b.designName || ''), 'ar'));
  })();
  return <section className="mt-8 space-y-4">
    <PageHeader title="مخزن السجاد والمنتج التام" subtitle="رصيد السجاد والرولات حسب التصميم والعميل والمقاس واللون وطول الرول" action={<div className="flex flex-wrap gap-2">
      {hasPermission('inventory.view')&&<button type="button" onClick={loadBackfillPreview} disabled={backfillLoading} className="px-3 py-2 text-xs border border-indigo-600 text-indigo-700 dark:text-indigo-300 rounded-lg disabled:opacity-50">{backfillLoading?'جاري إعداد المعاينة…':'معاينة القصات القديمة'}</button>}
      {hasPermission('inventory.manage')&&<button type="button" onClick={()=>setShow(!show)} className="px-3 py-2 text-xs bg-teal-700 text-white rounded-lg">{show?'إلغاء':'إضافة رصيد'}</button>}
    </div>}/>
    {backfillError&&<ErrorBanner message={backfillError} onRetry={loadBackfillPreview}/>}
    {backfillPreview&&<div className="border border-indigo-200 dark:border-indigo-900 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="text-sm font-semibold">معاينة ترحيل القصات القديمة</h3><p className="text-[11px] text-slate-600 dark:text-slate-400">قراءة فقط — لا يتم إضافة أي كمية للمخزن من هذه الشاشة، والمعاينة لا تنفذ الترحيل.</p></div>
        <span className="text-[10px] px-2 py-1 rounded bg-white dark:bg-slate-900 border">تاريخ المعاينة: {new Date().toLocaleString('ar-EG')}</span>
      </div>
      <div className={`p-3 rounded-lg border text-xs ${backfillPreview.warehouse?.exists && backfillPreview.warehouse?.isActive ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20 dark:border-emerald-900' : 'border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-900'}`}>
        <b>المخزن المستهدف: WH-CARPET</b>
        <span className="mr-2">{backfillPreview.warehouse?.exists ? (backfillPreview.warehouse?.isActive ? `موجود ونشط — ${backfillPreview.warehouse?.name || ''}` : 'موجود لكنه غير نشط') : 'غير موجود في قاعدة البيانات'}</span>
        <p className="mt-1">{backfillPreview.warehouseReady ? 'المخزن جاهز من ناحية الحالة، والأرقام التالية تخص الصفوف الصالحة حسابيًا فقط.' : 'تنبيه: لا يمكن اعتبار المخزن جاهزًا للاستلام؛ يجب تفعيل/إنشاء مخزن WH-CARPET أولًا.'}</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border"><span className="text-slate-500">إجمالي صفوف القصات</span><b className="block text-lg">{backfillPreview.totalStoryRows}</b></div>
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border"><span className="text-slate-500">مستلمة سابقًا</span><b className="block text-lg">{backfillPreview.alreadyReceivedRows}</b></div>
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border"><span className="text-slate-500">غير مستلمة (قبل فحص الصلاحية)</span><b className="block text-lg">{backfillPreview.pendingRows}</b></div>
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border"><span className="text-slate-500">صالحة حسابيًا</span><b className="block text-lg">{backfillPreview.eligibleRows ?? backfillPreview.eligible?.rows ?? 0}</b></div>
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border"><span className="text-slate-500">المساحة الصالحة</span><b className="block text-lg">{Number(backfillPreview.eligible?.squareMeters||0).toLocaleString('en-US',{maximumFractionDigits:2})} م²</b></div>
      </div>
      <div className="flex flex-wrap gap-4 text-xs"><span>الكمية: <b>{Number(backfillPreview.eligible?.quantity||0).toLocaleString('en-US')}</b></span><span>صفوف مستبعدة: <b>{backfillPreview.skippedCount ?? backfillPreview.skippedRows?.length ?? 0}</b></span><span>حالات عدم تطابق: <b>{backfillPreview.inconsistentCount ?? backfillPreview.inconsistentRows?.length ?? 0}</b></span><span>مجموعات المنتجات: <b>{backfillPreview.groups?.length||0}</b></span></div>
      {((backfillPreview.skippedRows?.length||0)>0||(backfillPreview.inconsistentRows?.length||0)>0)&&<div className="p-3 rounded-lg border border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs space-y-2">
        <b>صفوف تحتاج مراجعة قبل أي ترحيل</b>
        {backfillPreview.skippedRows?.map((x:any)=><p key={'skip-'+x.id}>صف #{x.id} — {x.fileName} / السطر {x.sourceRow}: {x.reason}</p>)}
        {backfillPreview.inconsistentRows?.map((x:any)=><p key={'issue-'+x.id}>صف #{x.id} — {x.fileName} / السطر {x.sourceRow}: {x.issue}</p>)}
      </div>}
      <div className="overflow-x-auto rounded-lg border bg-white dark:bg-slate-900">
        <table className="w-full min-w-[850px] text-right text-xs">
          <thead className="bg-slate-100 dark:bg-slate-800"><tr>{['الطلبية','النوع','التصميم','اللون','المقاس','عدد الصفوف','الكمية','المساحة م²'].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead>
          <tbody>{backfillPreview.groups?.length?backfillPreview.groups.map((x:any,i:number)=><tr key={[x.orderId??(x.batchId?'batch:'+x.batchId:'legacy'),x.productType,x.designCode,x.colorCode,x.sizeCode].join('|')} className="border-t dark:border-slate-800"><td className="p-2">{x.orderId!=null?x.orderId:(x.batchId?('دفعة رفع: '+x.batchId):'قصات قديمة غير مرتبطة')}</td><td className="p-2">{x.productType==='carpet'?'سجاد':'رول'}</td><td className="p-2 font-mono">{x.designCode||'—'}</td><td className="p-2">{x.colorName||x.colorCode||'—'}</td><td className="p-2">{x.sizeCode}</td><td className="p-2">{x.rows}</td><td className="p-2 font-semibold">{x.quantity}</td><td className="p-2">{Number(x.squareMeters||0).toLocaleString('en-US',{maximumFractionDigits:2})}</td></tr>):<tr><td colSpan={8} className="p-4 text-center text-slate-500">لا توجد مجموعات صالحة للترحيل</td></tr>}</tbody>
        </table>
      </div>
      <div className="flex justify-end"><button type="button" onClick={()=>setBackfillPreview(null)} className="px-3 py-2 text-xs border rounded-lg">إغلاق المعاينة</button></div>
    </div>}
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
      <div className="p-3 rounded-lg border bg-white dark:bg-slate-900"><div className="text-slate-500">إجمالي قطع السجاد</div><b className="block text-xl">{carpets.reduce((n:number,x:any)=>n+Number(x.quantity||0),0).toLocaleString('en-US')}</b></div>
      <div className="p-3 rounded-lg border bg-white dark:bg-slate-900"><div className="text-slate-500">إجمالي الرولات</div><b className="block text-xl">{rolls.reduce((n:number,x:any)=>n+Number(x.quantity||0),0).toLocaleString('en-US')}</b></div>
      <div className="p-3 rounded-lg border bg-white dark:bg-slate-900"><div className="text-slate-500">إجمالي الأمتار المربعة</div><b className="block text-xl">{data.lots.reduce((n:number,x:any)=>n+Number(x.squareMeters||0),0).toLocaleString('en-US',{maximumFractionDigits:2})} م²</b></div>
      
    </div>
    {error&&<ErrorBanner message={error} onRetry={load}/>}
    {show&&<form onSubmit={submit} className="p-4 border rounded-xl bg-white dark:bg-slate-900 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
      <select value={form.productType} onChange={e=>setForm(p=>({...p,productType:e.target.value}))} className="p-2 border rounded bg-transparent"><option value="carpet">سجاد</option><option value="roll">رول</option></select>
      <select required value={form.warehouseId} onChange={e=>setForm(p=>({...p,warehouseId:e.target.value}))} className="p-2 border rounded bg-transparent"><option value="">المخزن</option>{data.warehouses.map((x:any)=><option key={x.id} value={x.id}>{x.nameAr}</option>)}</select>
      <select value={form.designId} onChange={e=>{const d=data.designs.find((x:any)=>String(x.id)===e.target.value);setForm(p=>({...p,designId:e.target.value,customerId:d?.linkedCustomerId?String(d.linkedCustomerId):p.customerId}));}} className="p-2 border rounded bg-transparent"><option value="">بدون تصميم</option>{data.designs.map((x:any)=><option key={x.id} value={x.id}>{x.designCode} — {x.nameAr}</option>)}</select>
      <select value={form.customerId} onChange={e=>setForm(p=>({...p,customerId:e.target.value}))} className="p-2 border rounded bg-transparent"><option value="">غير مخصص لعميل</option>{data.customers.map((x:any)=><option key={x.id} value={x.id}>{x.nameAr}</option>)}</select>
      <input type="number" min="1" step="0.01" required placeholder="العرض سم" value={form.widthCm} onChange={e=>setForm(p=>({...p,widthCm:e.target.value}))} className="p-2 border rounded bg-transparent"/>
      {form.productType==='carpet'?<input type="number" min="1" step="0.01" required placeholder="الطول سم" value={form.lengthCm} onChange={e=>setForm(p=>({...p,lengthCm:e.target.value}))} className="p-2 border rounded bg-transparent"/>:<input type="number" min="0.01" step="0.01" required placeholder="طول الرول بالمتر" value={form.rollLengthM} onChange={e=>setForm(p=>({...p,rollLengthM:e.target.value}))} className="p-2 border rounded bg-transparent"/>}
      <input placeholder="اللون" value={form.color} onChange={e=>setForm(p=>({...p,color:e.target.value}))} className="p-2 border rounded bg-transparent"/>
      <input type="number" min="0" step="1" required placeholder="الكمية" value={form.quantity} onChange={e=>setForm(p=>({...p,quantity:e.target.value}))} className="p-2 border rounded bg-transparent"/>
      <input placeholder="ملاحظات" value={form.notes} onChange={e=>setForm(p=>({...p,notes:e.target.value}))} className="p-2 border rounded bg-transparent md:col-span-2"/>
      <p className="md:col-span-4 text-slate-500">كل دفعة رولات تكون بطول موحد؛ الأطوال المختلفة تسجل في دفعات منفصلة.</p>
      <button className="md:col-span-4 p-2 bg-teal-700 text-white rounded">حفظ الدفعة</button>
    </form>}
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
      <div className="p-3 border rounded-lg bg-white dark:bg-slate-900">دفعات المخزون <b className="block text-xl">{data.lots.length}</b></div>
      <div className="p-3 border rounded-lg bg-white dark:bg-slate-900">قطع السجاد <b className="block text-xl">{carpets.reduce((n:number,x:any)=>n+x.quantity,0)}</b></div>
      <div className="p-3 border rounded-lg bg-white dark:bg-slate-900">الرولات <b className="block text-xl">{rolls.reduce((n:number,x:any)=>n+x.quantity,0)}</b></div>
      <div className="p-3 border rounded-lg bg-white dark:bg-slate-900">أمتار الرول <b className="block text-xl">{rolls.reduce((n:number,x:any)=>n+x.quantity*Number(x.rollLengthM||0),0).toLocaleString('en-US')}</b></div>
    </div>
    <div className="overflow-x-auto border rounded-xl bg-white dark:bg-slate-900">
      <div className="px-4 py-3 border-b dark:border-slate-800"><h3 className="text-sm font-semibold">الرصيد المتاح حسب المنتج</h3><p className="text-[11px] text-slate-500 mt-1">تجميع تلقائي للدفعات المتطابقة حسب التصميم واللون والمقاس والعميل والمخزن؛ الكمية تشمل كل الدفعات النشطة.</p></div>
      <table className="w-full min-w-[850px] text-right text-xs">
        <thead className="bg-slate-100 dark:bg-slate-800"><tr>{['النوع','التصميم','العميل','المقاس / الطول','اللون','المخزن','الرصيد المتاح','المساحة م²','عدد الدفعات'].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead>
        <tbody>{stockByProduct.length===0?<tr><td colSpan={9} className="p-5 text-center text-slate-500">لا يوجد رصيد منتج تام متاح حاليًا</td></tr>:stockByProduct.map((x:any)=><tr key={[x.warehouseId,x.customerId,x.designCode||x.designName||x.notes,x.productType,x.color,x.widthCm,x.lengthCm,x.rollLengthM].join('-')} className="border-t dark:border-slate-800"><td className="p-3">{x.productType==='carpet'?'سجاد':'رول'}</td><td className="p-3">{x.designCode||'—'} {x.designName||''}</td><td className="p-3">{x.customerName||'غير مخصص'}</td><td className="p-3">{x.widthCm} سم × {x.productType==='carpet'?x.lengthCm+' سم':x.rollLengthM+' م'}</td><td className="p-3">{x.color||'—'}</td><td className="p-3">{x.warehouseName}</td><td className="p-3 font-bold">{x.quantity} {x.unit}</td><td className="p-3 font-mono">{Number(x.squareMeters||0).toLocaleString('en-US',{maximumFractionDigits:2})}</td><td className="p-3">{x.lotCount}</td></tr>)}</tbody>
      </table>
    </div>
    <div className="overflow-x-auto border rounded-xl bg-white dark:bg-slate-900"><table className="w-full min-w-[950px] text-right text-xs"><thead className="bg-slate-100 dark:bg-slate-800"><tr>{['رقم الدفعة','النوع','الطلبية','التصميم','العميل','المقاس / الطول','اللون','المخزن','الرصيد','الأمتار م²','إجراء'].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{data.lots.map((x:any)=><tr key={x.id} className="border-t dark:border-slate-800"><td className="p-3 font-mono">{x.lotNumber}</td><td className="p-3">{x.productType==='carpet'?'سجاد':'رول'}</td><td className="p-3 font-mono">{x.orderNumber||'—'}</td><td className="p-3">{x.designCode||'—'} {x.designName}</td><td className="p-3">{x.customerName}</td><td className="p-3">{x.widthCm} سم × {x.productType==='carpet'?x.lengthCm+' سم':x.rollLengthM+' م'}</td><td className="p-3">{x.color||'—'}</td><td className="p-3">{x.warehouseName}</td><td className="p-3 font-bold">{x.quantity} {x.unit}</td><td className="p-3 font-mono">{Number(x.squareMeters||0).toLocaleString('en-US',{maximumFractionDigits:2})}</td><td className="p-3 flex gap-1">{hasPermission('inventory.create')&&<button onClick={()=>setMove(p=>({...p,lotId:String(x.id)}))} className="px-2 py-1 rounded bg-slate-700 text-white">حركة</button>}{hasPermission('inventory.manage')&&data.warehouses.length>1&&<button onClick={()=>setTransfer(p=>({...p,lotId:String(x.id)}))} className="px-2 py-1 rounded bg-indigo-700 text-white">تحويل</button>}</td></tr>)}</tbody></table></div>
    <div className="overflow-x-auto border rounded-xl bg-white dark:bg-slate-900">
      <div className="px-4 py-3 border-b dark:border-slate-800"><h3 className="text-sm font-semibold">آخر 100 حركة مخزون</h3><p className="text-[11px] text-slate-500 mt-1">سجل الإضافة والصرف والتسوية والتحويل بين المخازن</p></div>
      <table className="w-full min-w-[760px] text-right text-xs">
        <thead className="bg-slate-100 dark:bg-slate-800"><tr>{['التاريخ','رقم الحركة','رقم الدفعة','نوع الحركة','الكمية','السبب'].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead>
        <tbody>{data.transactions.length===0?<tr><td colSpan={6} className="p-5 text-center text-slate-500">لا توجد حركات مسجلة حتى الآن</td></tr>:data.transactions.map((x:any)=><tr key={x.id} className="border-t dark:border-slate-800"><td className="p-3">{x.txDate}</td><td className="p-3 font-mono">{x.txNumber}</td><td className="p-3 font-mono">{x.lotNumber}</td><td className="p-3">{({in:'إضافة',out:'صرف',adjustment:'تسوية',transfer_in:'تحويل وارد',transfer_out:'تحويل صادر'} as Record<string,string>)[x.txType]||x.txType}</td><td className="p-3 font-bold">{x.quantity}</td><td className="p-3">{x.reason||'—'}</td></tr>)}</tbody>
      </table>
    </div>
    {move.lotId&&<form onSubmit={saveMove} className="p-3 border rounded-lg flex flex-wrap gap-2 items-center text-xs"><b>حركة دفعة</b><select value={move.txType} onChange={e=>setMove(p=>({...p,txType:e.target.value}))} className="p-2 border rounded bg-transparent"><option value="in">إضافة</option><option value="out">صرف</option><option value="adjustment">تسوية الرصيد</option></select><input type="number" min="1" value={move.quantity} onChange={e=>setMove(p=>({...p,quantity:e.target.value}))} className="p-2 border rounded w-24 bg-transparent"/><input placeholder="سبب الحركة" value={move.reason} onChange={e=>setMove(p=>({...p,reason:e.target.value}))} className="p-2 border rounded bg-transparent flex-1"/><button className="p-2 bg-teal-700 text-white rounded">حفظ</button><button type="button" onClick={()=>setMove(p=>({...p,lotId:''}))} className="p-2 border rounded">إلغاء</button></form>}
    {transfer.lotId&&<form onSubmit={saveTransfer} className="p-3 border rounded-lg flex flex-wrap gap-2 items-center text-xs"><b>تحويل دفعة</b><select value={transfer.targetWarehouseId} onChange={e=>setTransfer(p=>({...p,targetWarehouseId:e.target.value}))} className="p-2 border rounded bg-transparent">{data.warehouses.filter((w:any)=>String(w.id)!==String(data.lots.find((x:any)=>String(x.id)===transfer.lotId)?.warehouseId)).map((w:any)=><option key={w.id} value={w.id}>{w.nameAr}</option>)}</select><input type="number" min="1" value={transfer.quantity} onChange={e=>setTransfer(p=>({...p,quantity:e.target.value}))} className="p-2 border rounded w-24 bg-transparent"/><button className="p-2 bg-indigo-700 text-white rounded">تحويل</button><button type="button" onClick={()=>setTransfer(p=>({...p,lotId:''}))} className="p-2 border rounded">إلغاء</button></form>}
  </section>;
}

interface PurchasesPayload {
  suppliers: Array<{ id: number; code: string; nameAr: string; contactPerson: string; phone: string; email?: string; address?: string; isActive?: boolean }>;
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
  const [showSupplier, setShowSupplier] = useState(false);
  const [newSupplier, setNewSupplier] = useState({nameAr:'',contactPerson:'',phone:'',email:'',address:''});
  const [supplierDrafts,setSupplierDrafts]=useState<Record<number,any>>({});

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
      setSupplierDrafts(Object.fromEntries(res.suppliers.map(s=>[s.id,{nameAr:s.nameAr,contactPerson:s.contactPerson || '',phone:s.phone || '',email:s.email || '',address:s.address || '',isActive:s.isActive !== false}])));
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

  const createSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await apiFetch('/api/purchases/suppliers',{method:'POST',body:JSON.stringify(newSupplier)}); setNewSupplier({nameAr:'',contactPerson:'',phone:'',email:'',address:''}); setShowSupplier(false); await load(); }
    catch(err){setError(err instanceof Error?err.message:'تعذر إضافة المورد');}
  };
  const saveSupplier = async (id:number) => {
    try { await apiFetch(`/api/purchases/suppliers/${id}`,{method:'PATCH',body:JSON.stringify(supplierDrafts[id])}); await load(); }
    catch(err){setError(err instanceof Error?err.message:'تعذر تعديل المورد');}
  };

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
        subtitle="إدارة الموردين وأوامر شراء الخامات"
        action={<div className="flex gap-2">{hasPermission('purchases.manage') && <button type="button" onClick={()=>setShowSupplier(v=>!v)} className="px-3 py-2 text-xs bg-slate-700 text-white rounded-lg">{showSupplier?'إلغاء':'إضافة مورد'}</button>}{hasPermission('purchases.create') && <button type="button" onClick={()=>setShowPO(v=>!v)} className="px-3 py-2 text-xs bg-teal-700 text-white rounded-lg">أمر شراء جديد</button>}</div>}
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {showSupplier && <form onSubmit={createSupplier} className="p-4 bg-white dark:bg-slate-900 border rounded-lg grid grid-cols-1 md:grid-cols-5 gap-2 text-xs">
        <input required placeholder="اسم المورد" value={newSupplier.nameAr} onChange={e=>setNewSupplier(v=>({...v,nameAr:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input placeholder="مسؤول التواصل" value={newSupplier.contactPerson} onChange={e=>setNewSupplier(v=>({...v,contactPerson:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input placeholder="الهاتف" value={newSupplier.phone} onChange={e=>setNewSupplier(v=>({...v,phone:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input placeholder="البريد الإلكتروني" value={newSupplier.email} onChange={e=>setNewSupplier(v=>({...v,email:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <input placeholder="العنوان" value={newSupplier.address} onChange={e=>setNewSupplier(v=>({...v,address:e.target.value}))} className="p-2 border rounded bg-transparent"/>
        <button className="md:col-span-5 px-3 py-2 bg-teal-700 text-white rounded">حفظ المورد</button>
      </form>}
      {hasPermission('purchases.manage') && <section className="bg-white dark:bg-slate-900 border rounded-lg overflow-hidden"><div className="px-5 py-3 border-b font-semibold text-sm">دليل الموردين</div>{data.suppliers.map(s=><div key={s.id} className="p-3 border-b grid grid-cols-1 md:grid-cols-6 gap-2 text-xs"><input value={supplierDrafts[s.id]?.nameAr ?? s.nameAr} onChange={e=>setSupplierDrafts(v=>({...v,[s.id]:{...v[s.id],nameAr:e.target.value}}))} className="p-2 border rounded bg-transparent"/><input value={supplierDrafts[s.id]?.contactPerson ?? s.contactPerson} onChange={e=>setSupplierDrafts(v=>({...v,[s.id]:{...v[s.id],contactPerson:e.target.value}}))} placeholder="مسؤول التواصل" className="p-2 border rounded bg-transparent"/><input value={supplierDrafts[s.id]?.phone ?? s.phone} onChange={e=>setSupplierDrafts(v=>({...v,[s.id]:{...v[s.id],phone:e.target.value}}))} placeholder="الهاتف" className="p-2 border rounded bg-transparent"/><input value={supplierDrafts[s.id]?.email ?? s.email ?? ''} onChange={e=>setSupplierDrafts(v=>({...v,[s.id]:{...v[s.id],email:e.target.value}}))} placeholder="البريد" className="p-2 border rounded bg-transparent"/><input value={supplierDrafts[s.id]?.address ?? s.address ?? ''} onChange={e=>setSupplierDrafts(v=>({...v,[s.id]:{...v[s.id],address:e.target.value}}))} placeholder="العنوان" className="p-2 border rounded bg-transparent"/><div className="flex items-center gap-2"><label><input type="checkbox" checked={supplierDrafts[s.id]?.isActive ?? true} onChange={e=>setSupplierDrafts(v=>({...v,[s.id]:{...v[s.id],isActive:e.target.checked}}))}/> نشط</label><button type="button" onClick={()=>saveSupplier(s.id)} className="px-3 py-2 bg-teal-700 text-white rounded">حفظ</button></div></div>)}</section>}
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
