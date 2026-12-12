import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { downloadDataImage } from '../lib/exportImage.ts';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { EmptyState, ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

const ROLL_WIDTH_PRESETS = [60, 80, 100, 120, 150, 40, 50, 70, 90, 110, 130, 140, 160, 180, 200, 240, 300, 320, 350, 400];
const DESIGN_COLOR_PRESETS = ['بيج * بيج', 'بيج * رصاصي', 'بيج * تركواز', 'بيج * كحلي', 'بيج * احمر', 'بيج * بني', 'رصاصي * رصاصي', 'رصاصي * كحلي', 'رصاصي * تركواز', 'ذهبي * بني', 'ذهبي * رصاصي', 'رصاصي * مكس', 'بيج * ميكس'];
const splitDesignColors = (value: string) => value.split('||').map((color) => color.trim()).filter(Boolean);
const CARPET_SIZE_PRESETS = ['140x200', '160x220', '200x280', '240x325', '260x360', '133x190', '80x160', '80x240', '100x190', '100x290', '40x60', '50x80', '60x90', '60x120', '70x140', '80x120', '80x150', '80x200', '90x150', '100x150', '100x200', '120x170', '120x180', '120x200', '140x220', '150x200', '160x230', '170x240', '180x250', '200x300', '200x400', '240x340', '250x350', '300x400', '300x500', '400x600'];

interface CustomerRow {
  id: number;
  code: string;
  nameAr: string;
  phone: string;
  email: string;
  address: string;
  isActive: boolean;
  notes: string;
}

interface DesignRow {
  id: number;
  designCode: string;
  nameAr: string;
  description: string;
  colors: string;
  drawingGear?: string;
  previewPath: string;
  fileName: string;
  mimeType: string;
  linkedCustomerId?: number | null;
}

interface OrderItemRow {
  id: number;
  itemCode: string;
  productName: string;
  carpetType: string;
  widthCm: number;
  lengthCm: number;
  densityPicks: number;
  customFormulaFactor: number;
  customFormulaLabel: string;
  colors: string;
  orderedQty: number;
  unit: string;
  buntPerUnit: number;
  design?: DesignRow | null;
  notes?: string;
}

interface AdditionalOrderItemDraft {
  productName: string;
  carpetType: string;
  widthCm: number;
  lengthCm: number;
  densityPicks: number;
  customFormulaFactor: number;
  orderedQty: number;
  unit: string;
  designId: number | null;
  colors: string;
}

interface DefinitionRow {
  id: number;
  category: string;
  code: string;
  nameAr: string;
  isActive: boolean;
}

interface OrderRow {
  id: number;
  orderNumber: string;
  customerId: number;
  customerName: string;
  orderDate: string;
  dueDate: string;
  status: string;
  notes: string;
  items: OrderItemRow[];
}

export function OrdersView() {
  const { hasPermission } = useAuth();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: number; nameAr: string; code: string }>>([]);
  const [designs, setDesigns] = useState<DesignRow[]>([]);
  const [definitions, setDefinitions] = useState<DefinitionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderRow | null>(null);
  const [editCustomerId, setEditCustomerId] = useState('');
  const [editOrderDate, setEditOrderDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editingItem, setEditingItem] = useState<{ orderId: number; item: OrderItemRow } | null>(null);
  const [itemDraft, setItemDraft] = useState({ productName: '', carpetType: 'سجاد', widthCm: 200, lengthCm: 300, densityPicks: 48, customFormulaFactor: 0.0005, orderedQty: 2, unit: 'قطعة', notes: '', colors: '', designId: '' });
  const [savingItem, setSavingItem] = useState(false);
  const startEditingItem = (orderId: number, item: OrderItemRow) => { setEditingItem({ orderId, item }); setItemDraft({ productName: item.productName, carpetType: item.carpetType, widthCm: item.widthCm, lengthCm: item.lengthCm, densityPicks: item.densityPicks, customFormulaFactor: item.customFormulaFactor, orderedQty: item.orderedQty, unit: item.unit, notes: item.notes || '', colors: item.colors || '', designId: item.design ? String(item.design.id) : '' }); };
  const saveOrderItem = async (e: React.FormEvent) => { e.preventDefault(); if (!editingItem) return; try { setSavingItem(true); await apiFetch('/api/orders/' + editingItem.orderId + '/items/' + editingItem.item.id, { method: 'PATCH', body: JSON.stringify({ ...itemDraft, designId: itemDraft.designId ? Number(itemDraft.designId) : null }) }); setEditingItem(null); await load(); } catch (err) { setError(err instanceof Error ? err.message : 'تعذر تعديل بند الطلبية'); } finally { setSavingItem(false); } };
  const rollWidths = definitions.filter(row => row.category === 'roll_size').map(row => Number(row.code)).filter(Number.isFinite);
  const carpetSizes = definitions.filter(row => row.category === 'carpet_size').map(row => row.code);
  const colorPresets = definitions.filter(row => row.category === 'color').map(row => row.nameAr);
  const availableRollWidths = rollWidths.length ? rollWidths : ROLL_WIDTH_PRESETS;
  const availableCarpetSizes = carpetSizes.length ? carpetSizes : CARPET_SIZE_PRESETS;
  const availableColors = colorPresets.length ? colorPresets : DESIGN_COLOR_PRESETS;
  const colorsForDesign = (designId: string | number | null | undefined) => {
    const design = designs.find((row) => row.id === Number(designId));
    const designColors = splitDesignColors(design?.colors || '');
    return designColors.length ? designColors : availableColors;
  };

  const areaPerUnitM2 = (item: OrderItemRow | AdditionalOrderItemDraft) => Number(((Number(item.widthCm) * Number(item.lengthCm)) / 10000).toFixed(4));
  const totalOrderAreaM2 = (order: OrderRow) => order.items.reduce((sum, item) => sum + areaPerUnitM2(item) * Number(item.orderedQty || 0), 0);

  const exportOrderImage = (order: OrderRow) => {
    const rows = [
      { label: 'العميل', value: order.customerName },
      { label: 'رقم الطلبية', value: order.orderNumber },
      { label: 'تاريخ الطلب', value: order.orderDate },
      { label: 'موعد التسليم', value: order.dueDate || 'غير محدد' },
      ...order.items.flatMap((item, index) => [
        { label: 'الصنف ' + (index + 1), value: item.productName + ' — ' + item.carpetType },
        { label: 'المقاس والكمية', value: item.widthCm + ' × ' + item.lengthCm + ' سم — ' + item.orderedQty + ' ' + item.unit },
        { label: 'المساحة لكل وحدة', value: areaPerUnitM2(item).toFixed(2) + ' م²' },
        { label: 'إجمالي مساحة البند', value: (areaPerUnitM2(item) * item.orderedQty).toFixed(2) + ' م²' },
        { label: 'الألوان', value: item.colors || 'غير محددة' },
        { label: 'التصميم', value: item.design ? item.design.designCode + ' — ' + item.design.nameAr : 'بدون تصميم', imageUrl: item.design?.previewPath?.startsWith('http') ? item.design.previewPath : undefined },
        { label: 'المساحة لكل وحدة', value: areaPerUnitM2(item).toFixed(2) + ' م²' },
      ]),
      { label: 'إجمالي مساحة الطلبية', value: totalOrderAreaM2(order).toFixed(2) + ' م²' },
      { label: 'إجمالي عدد الوحدات', value: String(order.items.reduce((sum, item) => sum + Number(item.orderedQty || 0), 0)) },
      { label: 'ملاحظات', value: order.notes || '—' },
      { label: 'حالة الطلبية', value: order.status },
    ];
    downloadDataImage('تأكيد طلبية مصنع السندس', 'يرجى مراجعة التفاصيل والألوان والمقاسات قبل الاعتماد', rows, order.orderNumber + '-confirmation');
  };

  const deleteOrderItem = async (orderId: number, item: OrderItemRow) => { if (!window.confirm('تأكيد حذف البند ' + item.productName + '؟ لن يتم الحذف إذا كان مرتبطًا بإنتاج أو قص أو حساب بنط.')) return; try { await apiFetch('/api/orders/' + orderId + '/items/' + item.id, { method: 'DELETE' }); await load(); } catch (err) { setError(err instanceof Error ? err.message : 'تعذر حذف بند الطلبية'); } };

  const deleteOrder = async (order: OrderRow) => {
    if (!window.confirm('تأكيد حذف الطلبية ' + order.orderNumber + '؟ لن يتم الحذف إذا كان مرتبطًا بإنتاج أو قص أو حساب بنط، وسيظل سجل العمليات محفوظًا.')) return;
    try { await apiFetch('/api/orders/' + order.id, { method: 'DELETE' }); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'تعذر حذف الطلبية'); }
  };

  const startEditingOrder = (order: OrderRow) => {
    setEditingOrder(order);
    setEditCustomerId(String(order.customerId));
    setEditOrderDate(order.orderDate);
    setEditDueDate(order.dueDate || '');
    setEditNotes(order.notes || '');
  };

  const saveOrderHeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    try {
      setSavingEdit(true);
      await apiFetch(`/api/orders/${editingOrder.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          customerId: Number(editCustomerId),
          orderDate: editOrderDate,
          dueDate: editDueDate,
          notes: editNotes,
        }),
      });
      setEditingOrder(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعديل الطلبية');
    } finally {
      setSavingEdit(false);
    }
  };

  const [customerId, setCustomerId] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [productName, setProductName] = useState('');
  const [carpetType, setCarpetType] = useState('سجاد');
  const [widthCm, setWidthCm] = useState(200);
  const [lengthCm, setLengthCm] = useState(300);
  const [densityPicks, setDensityPicks] = useState(48);
  const [factor, setFactor] = useState(0.0005);
  const [orderedQty, setOrderedQty] = useState(100);
  const [unit, setUnit] = useState('قطعة');
  const [designId, setDesignId] = useState('');
  const [colors, setColors] = useState('');
  const [additionalItems, setAdditionalItems] = useState<AdditionalOrderItemDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const updateAdditionalItem = (index: number, patch: Partial<AdditionalOrderItemDraft>) => {
    setAdditionalItems((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  };

  const addAdditionalItem = () => {
    setAdditionalItems((current) => [...current, {
      productName: '',
      carpetType: 'سجاد',
      widthCm: 200,
      lengthCm: 300,
      densityPicks: 48,
      customFormulaFactor: 0.0005,
      orderedQty: 2,
      unit: 'قطعة',
      designId: null,
      colors: '',
    }]);
  };

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [res, designRows, definitionRows] = await Promise.all([
        apiFetch<{ orders: OrderRow[]; customers: Array<{ id: number; nameAr: string; code: string }> }>('/api/orders'),
        apiFetch<DesignRow[]>('/api/designs'),
        apiFetch<DefinitionRow[]>('/api/definitions'),
      ]);
      setOrders(res.orders);
      setCustomers(res.customers);
      setDesigns(designRows);
      setDefinitions(definitionRows.filter(row => row.isActive));
      if (res.customers[0] && !customerId) setCustomerId(String(res.customers[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الطلبيات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const previewAreaM2 = Number(((widthCm * lengthCm) / 10000).toFixed(4));
  const previewOrderTotalQuantity = orderedQty + additionalItems.reduce((sum, item) => sum + Number(item.orderedQty || 0), 0);
  const previewOrderTotalAreaM2 = previewAreaM2 * orderedQty + additionalItems.reduce((sum, item) => sum + (Number(item.widthCm || 0) * Number(item.lengthCm || 0) / 10000) * Number(item.orderedQty || 0), 0);


  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const quantities = [orderedQty, ...additionalItems.map(item => item.orderedQty)];
    if (quantities.some(q => !Number.isInteger(q) || q < 2 || q % 2 !== 0)) { setError('كمية كل مقاس ولون يجب أن تكون عددًا صحيحًا موجبًا وزوجيًا (2، 4، 6...)'); return; }
    try {
      setSaving(true);
      await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerId: Number(customerId),
          orderDate,
          dueDate,
          notes,
          items: [
            {
              productName,
              carpetType,
              widthCm,
              lengthCm,
              densityPicks,
              customFormulaFactor: factor,
              orderedQty,
              unit,
              designId: designId ? Number(designId) : null,
              colors,
            },
            ...additionalItems.map((item) => ({ ...item, designId: item.designId || null })),
          ],
        }),
      });
      setShowCreate(false);
      setProductName('');
      setColors('');
      setDesignId('');
      setAdditionalItems([]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الطلبية');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (orderId: number, status: string) => {
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الحالة');
    }
  };

  const filtered = orders.filter(
    (o) =>
      o.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
      o.customerName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="الطلبيات وبنود المقاسات والتصميمات"
        subtitle="لكل طلبية وبند معادلة بنط مخصصة حسب العرض والطول والكثافة"
        action={
          hasPermission('orders.create') && (
            <button
              type="button"
              onClick={() => setShowCreate(!showCreate)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>طلبية جديدة</span>
            </button>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {editingOrder && (
        <form onSubmit={saveOrderHeader} className="bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-800 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold">تعديل بيانات الطلبية {editingOrder.orderNumber}</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div><label className="block mb-1 text-slate-600 dark:text-slate-400">العميل</label><select required value={editCustomerId} onChange={(e) => setEditCustomerId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.nameAr}</option>)}</select></div>
            <div><label className="block mb-1 text-slate-600 dark:text-slate-400">تاريخ الطلبية</label><input type="date" required value={editOrderDate} onChange={(e) => setEditOrderDate(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" /></div>
            <div><label className="block mb-1 text-slate-600 dark:text-slate-400">تاريخ التسليم</label><input type="date" value={editDueDate} onChange={(e) => setEditDueDate(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" /></div>
            <div><label className="block mb-1 text-slate-600 dark:text-slate-400">ملاحظات</label><input value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" /></div>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingOrder(null)} className="px-3 py-2 border rounded-md">إلغاء</button><button disabled={savingEdit} type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md">{savingEdit ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</button></div>
          <p className="text-[11px] text-amber-700 dark:text-amber-400">التعديل هنا لبيانات الطلبية الأساسية فقط؛ بنودها المرتبطة بسجلات التشغيل لا يتم تغييرها من هذه الشاشة.</p>
        </form>
      )}

      {editingItem && (
        <form onSubmit={saveOrderItem} className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold">تعديل البند {editingItem.item.itemCode} — {editingItem.item.productName}</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <label>اسم الصنف<input required value={itemDraft.productName} onChange={e => setItemDraft(p => ({...p, productName:e.target.value}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            <label>النوع<select value={itemDraft.carpetType} onChange={e => setItemDraft(p => ({...p, carpetType:e.target.value, widthCm:e.target.value==='رول'?100:200, lengthCm:e.target.value==='رول'?2500:300}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"><option>سجاد</option><option>رول</option><option>مشاية</option></select></label>
            {itemDraft.carpetType === 'رول' ? <>
              <label>عرض الرول<select value={itemDraft.widthCm} onChange={e=>setItemDraft(p=>({...p,widthCm:Number(e.target.value)}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent">{availableRollWidths.map(v=><option key={v} value={v}>عرض {Number(v/100).toLocaleString('en-US')} متر</option>)}</select></label>
              <label>طول الرول (متر)<input type="number" min="1" step="0.5" required value={itemDraft.lengthCm/100} onChange={e=>setItemDraft(p=>({...p,lengthCm:Number(e.target.value)*100}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            </> : <label className="md:col-span-2">مقاس السجاد<select value={itemDraft.widthCm+'x'+itemDraft.lengthCm} onChange={e=>{const [w,l]=e.target.value.split('x').map(Number);setItemDraft(p=>({...p,widthCm:w,lengthCm:l}));}} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent">{availableCarpetSizes.map(v=><option key={v} value={v}>{v.replace('x',' × ')} سم</option>)}</select></label>}
            <label>الكثافة<input type="number" min="1" required value={itemDraft.densityPicks} onChange={e => setItemDraft(p => ({...p, densityPicks:Number(e.target.value)}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            <label>معامل المعادلة<input type="number" min="0.000001" step="any" required value={itemDraft.customFormulaFactor} onChange={e => setItemDraft(p => ({...p, customFormulaFactor:Number(e.target.value)}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            <label>الكمية<input type="number" min="2" step="2" required value={itemDraft.orderedQty} onChange={e => setItemDraft(p => ({...p, orderedQty:Number(e.target.value)}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            <label>الوحدة<select value={itemDraft.unit} onChange={e => setItemDraft(p => ({...p, unit:e.target.value}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"><option value="قطعة">قطعة</option><option value="متر">متر</option></select></label>
            <label className="md:col-span-2">التصميم<select value={itemDraft.designId} onChange={e => setItemDraft(p => ({...p, designId:e.target.value, colors:''}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"><option value="">بدون تصميم</option>{designs.filter(d => !d.linkedCustomerId || d.linkedCustomerId === Number(editingItem ? orders.find(o => o.id === editingItem.orderId)?.customerId : customerId)).map(d => <option key={d.id} value={d.id}>{d.designCode} — {d.nameAr}</option>)}</select></label>
            <label className="md:col-span-2">لون الطلبية<select required value={itemDraft.colors} onChange={e=>setItemDraft(p=>({...p,colors:e.target.value}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"><option value="">اختر اللون</option>{Array.from(new Set([...colorsForDesign(itemDraft.designId), ...(itemDraft.colors && !colorsForDesign(itemDraft.designId).includes(itemDraft.colors) ? [itemDraft.colors] : [])])).map(color=><option key={color} value={color}>{color}</option>)}</select><span className="text-[10px] text-slate-500">{itemDraft.designId?'اختر لونًا من ألوان التصميم.':'اختر اللون من القائمة الثابتة.'}</span></label>
            <label className="md:col-span-2">ملاحظات<input value={itemDraft.notes} onChange={e => setItemDraft(p => ({...p, notes:e.target.value}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingItem(null)} className="px-3 py-2 border rounded-md">إلغاء</button><button disabled={savingItem} type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md">{savingItem ? 'جارٍ الحفظ...' : 'حفظ البند'}</button></div>
          <p className="text-[11px] text-amber-700">لو البند مرتبط بإنتاج أو قص أو حساب بنط، الخادم سيرفض التعديل حفاظًا على السجلات.</p>
        </form>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreateOrder}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            إنشاء طلبية جديدة — بيانات العميل وبنود التصنيع
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">العميل</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                required
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">تاريخ الطلبية</label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                required
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">تاريخ التسليم المتوقع</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">ملاحظات</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات التشغيل..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div className="md:col-span-2">
              <label className="block text-slate-600 dark:text-slate-400 mb-1">اسم الصنف / التصميم</label>
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                required
                placeholder="مثال: سجاد كلاسيك 200×300"
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-slate-600 dark:text-slate-400 mb-1">تصميم البند من مكتبة التصميمات</label>
              <select value={designId} onChange={(e) => { setDesignId(e.target.value); setColors(''); }} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                <option value="">بدون تصميم مرتبط</option>
                {designs.filter((d) => !d.linkedCustomerId || d.linkedCustomerId === Number(customerId)).map((d) => <option key={d.id} value={d.id}>{d.designCode} — {d.nameAr}</option>)}
              </select>
              {designId && designs.find((d) => String(d.id) === designId)?.previewPath?.startsWith('http') && <img src={designs.find((d) => String(d.id) === designId)!.previewPath} alt="معاينة التصميم" className="mt-2 h-28 max-w-full rounded-md border object-contain bg-white" />}
              {designId && !designs.find((d) => String(d.id) === designId)?.previewPath?.startsWith('http') && <p className="mt-1 text-[11px] text-amber-700">التصميم مرتبط، لكن معاينة الملف الخاص تحتاج رابط عرض آمن.</p>}
              {!designs.length && <p className="mt-1 text-[11px] text-slate-500">مكتبة التصميمات لا تحتوي على تصميمات نشطة حاليًا.</p>}
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">النوع</label>
              <select
                value={carpetType}
                onChange={(e) => { const type=e.target.value; setCarpetType(type); if(type==='رول'){setWidthCm(100);setLengthCm(2500);} else {setWidthCm(200);setLengthCm(300);} }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                <option value="سجاد">سجاد</option>
                <option value="رول">رول</option>
                <option value="مشاية">مشاية</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">لون الطلبية</label>
              <select required value={colors} onChange={e=>setColors(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"><option value="">اختر اللون</option>{Array.from(new Set([...colorsForDesign(designId), ...(colors && !colorsForDesign(designId).includes(colors) ? [colors] : [])])).map(color=><option key={color} value={color}>{color}</option>)}</select>
              {designId && <p className="mt-1 text-[10px] text-slate-500">اختر لونًا واحدًا من ألوان التصميم؛ ويمكن تكرار التصميم في بند آخر بلون ومقاس مختلفين.</p>}
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">الكمية والوحدة</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={orderedQty}
                  onChange={(e) => setOrderedQty(Number(e.target.value))}
                  min={2}
                  step={2}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
                />
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="px-2 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                >
                  <option value="قطعة">قطعة</option>
                  <option value="متر">متر</option>
                </select>
              </div>
            </div>
            {carpetType === 'رول' ? <>
              <div><label className="block text-slate-600 dark:text-slate-400 mb-1">عرض الرول (متر)</label><select value={widthCm} onChange={e=>setWidthCm(Number(e.target.value))} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">{availableRollWidths.map(v=><option key={v} value={v}>عرض {Number(v/100).toLocaleString('en-US')} متر</option>)}</select></div>
              <div><label className="block text-slate-600 dark:text-slate-400 mb-1">طول الرول (متر) — الافتراضي 25</label><input type="number" min="1" step="0.5" value={lengthCm/100} onChange={e=>setLengthCm(Number(e.target.value)*100)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"/></div>
            </> : <div className="md:col-span-2"><label className="block text-slate-600 dark:text-slate-400 mb-1">مقاس السجاد</label><select value={widthCm+'x'+lengthCm} onChange={e=>{const [w,l]=e.target.value.split('x').map(Number);setWidthCm(w);setLengthCm(l);}} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">{availableCarpetSizes.map(v=><option key={v} value={v}>{v.replace('x',' × ')} سم</option>)}</select></div>}
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">الكثافة (فتلة/بيك)</label>
              <input
                type="number"
                value={densityPicks}
                onChange={(e) => setDensityPicks(Number(e.target.value))}
                min={1}
                required
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">معامل المعادلة المخصص</label>
              <input
                type="number"
                step="0.00001"
                value={factor}
                onChange={(e) => setFactor(Number(e.target.value))}
                min={0.00001}
                required
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
              />
            </div>
          </div>

          <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/20 p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div><div className="text-slate-500">مقاس البند الأول</div><strong className="font-mono">{carpetType === 'رول' ? (widthCm / 100).toFixed(2) + ' × ' + (lengthCm / 100).toFixed(2) + ' متر' : widthCm + ' × ' + lengthCm + ' سم'}</strong></div>
            <div><div className="text-slate-500">مساحة الوحدة</div><strong className="font-mono">{previewAreaM2.toFixed(2)} م²</strong></div>
            <div><div className="text-slate-500">إجمالي مساحة البند الأول</div><strong className="font-mono">{(previewAreaM2 * orderedQty).toFixed(2)} م²</strong></div>
          </div>
          {additionalItems.map((item, index) => (
            <div key={index} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-slate-800 dark:text-slate-200">بند إضافي رقم {index + 2}</h4>
                <button type="button" onClick={() => setAdditionalItems((current) => current.filter((_, i) => i !== index))} className="text-xs text-red-600 hover:text-red-700">حذف البند</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div className="md:col-span-2">
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">اسم الصنف / التصميم</label>
                  <input required value={item.productName} onChange={(e) => updateAdditionalItem(index, { productName: e.target.value })} placeholder="اسم الصنف" className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">تصميم البند</label>
                  <select value={item.designId || ''} onChange={(e) => updateAdditionalItem(index, { designId: e.target.value ? Number(e.target.value) : null, colors: '' })} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                    <option value="">بدون تصميم مرتبط</option>
                    {designs.map((d) => <option key={d.id} value={d.id}>{d.designCode} — {d.nameAr}</option>)}
                  </select>
                  {item.designId && designs.find((d) => d.id === item.designId)?.previewPath?.startsWith('http') && <img src={designs.find((d) => d.id === item.designId)!.previewPath} alt="معاينة التصميم" className="mt-2 h-24 max-w-full rounded-md border object-contain bg-white" />}
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">النوع</label>
                  <select value={item.carpetType} onChange={(e) => updateAdditionalItem(index, { carpetType: e.target.value, widthCm:e.target.value==='رول'?100:200, lengthCm:e.target.value==='رول'?2500:300 })} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                    <option value="سجاد">سجاد</option><option value="رول">رول</option><option value="مشاية">مشاية</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="block text-slate-600 dark:text-slate-400 mb-1">الكمية</label><input type="number" min="2" step="2" required value={item.orderedQty} onChange={(e) => updateAdditionalItem(index, { orderedQty: Number(e.target.value) })} className="w-full px-2 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" /></div>
                  <div><label className="block text-slate-600 dark:text-slate-400 mb-1">الوحدة</label><select value={item.unit} onChange={(e) => updateAdditionalItem(index, { unit: e.target.value })} className="w-full px-2 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"><option value="قطعة">قطعة</option><option value="متر">متر</option></select></div>
                </div>
                {item.carpetType === 'رول' ? <>
                  <div><label className="block text-slate-600 dark:text-slate-400 mb-1">عرض الرول (متر)</label><select value={item.widthCm} onChange={e=>updateAdditionalItem(index,{widthCm:Number(e.target.value)})} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">{availableRollWidths.map(v=><option key={v} value={v}>عرض {Number(v/100).toLocaleString('en-US')} متر</option>)}</select></div>
                  <div><label className="block text-slate-600 dark:text-slate-400 mb-1">طول الرول (متر)</label><input type="number" min="1" step="0.5" value={item.lengthCm/100} onChange={e=>updateAdditionalItem(index,{lengthCm:Number(e.target.value)*100})} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" /></div>
                </> : <div className="md:col-span-2"><label className="block text-slate-600 dark:text-slate-400 mb-1">مقاس السجاد</label><select value={item.widthCm+'x'+item.lengthCm} onChange={e=>{const [w,l]=e.target.value.split('x').map(Number);updateAdditionalItem(index,{widthCm:w,lengthCm:l});}} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">{availableCarpetSizes.map(v=><option key={v} value={v}>{v.replace('x',' × ')} سم</option>)}</select></div>}
                <div><label className="block text-slate-600 dark:text-slate-400 mb-1">الكثافة (فتلة/بيك)</label><input type="number" min="1" required value={item.densityPicks} onChange={(e) => updateAdditionalItem(index, { densityPicks: Number(e.target.value) })} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" /></div>
                <div><label className="block text-slate-600 dark:text-slate-400 mb-1">معامل المعادلة</label><input type="number" min="0.00001" step="0.00001" required value={item.customFormulaFactor} onChange={(e) => updateAdditionalItem(index, { customFormulaFactor: Number(e.target.value) })} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" /></div>
                <div className="md:col-span-2"><label className="block text-slate-600 dark:text-slate-400 mb-1">لون الطلبية</label><select required value={item.colors} onChange={e=>updateAdditionalItem(index,{colors:e.target.value})} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"><option value="">اختر اللون</option>{Array.from(new Set([...colorsForDesign(item.designId), ...(item.colors && !colorsForDesign(item.designId).includes(item.colors) ? [item.colors] : [])])).map(color=><option key={color} value={color}>{color}</option>)}</select></div>
              </div>
              <div className="rounded-md bg-slate-50 dark:bg-slate-800 p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                <div><span className="text-slate-500">المقاس: </span><strong>{item.carpetType === 'رول' ? (item.widthCm / 100).toFixed(2) + ' × ' + (item.lengthCm / 100).toFixed(2) + ' متر' : item.widthCm + ' × ' + item.lengthCm + ' سم'}</strong></div>
                <div><span className="text-slate-500">مساحة الوحدة: </span><strong>{(item.widthCm * item.lengthCm / 10000).toFixed(2)} م²</strong></div>
                <div><span className="text-slate-500">إجمالي مساحة البند: </span><strong>{(item.widthCm * item.lengthCm / 10000 * item.orderedQty).toFixed(2)} م²</strong></div>
              </div>
            </div>
          ))}
          <div className="flex justify-start">
            <button type="button" onClick={addAdditionalItem} className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border border-dashed border-teal-600 text-teal-700 dark:text-teal-400 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/30">
              <Plus className="w-4 h-4" /> إضافة بند آخر للطلبية
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3"><div className="text-slate-500">إجمالي الكميات في الطلبية</div><strong className="text-lg font-mono">{previewOrderTotalQuantity.toLocaleString('en-US')}</strong></div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3"><div className="text-slate-500">إجمالي المساحة المطلوبة</div><strong className="text-lg font-mono text-teal-700 dark:text-teal-400">{previewOrderTotalAreaM2.toFixed(2)} م²</strong><div className="text-[10px] text-slate-500">مساحة البند الرئيسي للوحدة: {previewAreaM2.toFixed(2)} م²</div></div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3"><div className="text-slate-500">عدد بنود الطلبية</div><strong className="text-lg font-mono">{1 + additionalItems.length}</strong><div className="text-[10px] text-slate-500">كل بند له تصميمه ولونه ومقاسه وكمية مستقلة</div></div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer"
              >
                {saving ? 'جارٍ الحفظ...' : 'حفظ الطلبية'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between gap-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث برقم الطلبية أو اسم العميل..."
          className="w-full max-w-sm px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
        />
      </div>

      {loading ? (
        <LoadingRows cols={5} />
      ) : filtered.length === 0 ? (
        <EmptyState title="لا توجد طلبيات مطابقة" description="أضف طلبية جديدة لبدء ربط الإنتاج وحسابات البنط." />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">رقم الطلبية</th>
                  <th className="py-2.5 px-4">العميل</th>
                  <th className="py-2.5 px-4">التاريخ والتسليم</th>
                  <th className="py-2.5 px-4">بنود الطلبية والمقاسات</th>
                  <th className="py-2.5 px-4">الحالة</th>
                <th className="py-2.5 px-4">إجراءات</th>
                  {hasPermission('orders.update') && <th className="py-2.5 px-4">تعديل</th>}
                  {hasPermission('orders.manage') && <th className="py-2.5 px-4">تحويل المرحلة</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 align-top">
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold">{o.orderNumber}</td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{o.customerName}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <div>{o.orderDate}</div>
                      {o.dueDate && <div className="text-[11px]">تسليم: {o.dueDate}</div>}
                    </td>
                    <td className="py-3 px-4 space-y-1">
                      {o.items.map((it) => (
                        <div key={it.id} className="text-slate-700 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800 last:border-0 pb-2 mb-2">
                          <span className="font-medium">{it.productName}</span>
                          {it.design && <div className="mt-1 flex items-center gap-2 text-[11px] text-indigo-700 dark:text-indigo-300"><span>التصميم: {it.design.designCode} — {it.design.nameAr}</span>{it.design.previewPath?.startsWith('http') && <button type="button" onClick={() => window.open(it.design!.previewPath, '_blank', 'noopener,noreferrer')} title="فتح التصميم بالحجم الكامل" className="shrink-0"><img src={it.design.previewPath} alt={it.design.nameAr} className="h-14 w-14 rounded border object-contain bg-white hover:ring-2 hover:ring-teal-600" /><span className="block text-[9px] text-teal-700">تكبير</span></button>}</div>}
                          {it.colors && <div className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-300">اللون: {it.colors}</div>}
                          {it.design?.drawingGear && <div className="mt-1 text-[11px] text-slate-500">مسنن الرسم: {it.design.drawingGear}</div>}
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="font-mono tabular-nums">{it.orderedQty} {it.unit}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-300">{(areaPerUnitM2(it) * it.orderedQty).toFixed(2)} م²</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold">
                            {areaPerUnitM2(it).toFixed(2)} م²/وحدة
                          </span>
                          {hasPermission('orders.update') && !['delivered', 'cancelled'].includes(o.status) && <div className="mt-1 flex gap-2"><button type="button" onClick={() => startEditingItem(o.id, it)} className="text-[11px] text-teal-700 hover:underline">تعديل البند</button><button type="button" onClick={() => deleteOrderItem(o.id, it)} className="text-[11px] text-rose-700 hover:underline">حذف البند</button></div>}<div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {it.widthCm}×{it.lengthCm} سم · كثافة {it.densityPicks} · معامل {it.customFormulaFactor}
                          </div>
                        </div>
                      ))}
                      <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 font-semibold text-teal-800 dark:text-teal-300">
                        إجمالي مساحة الطلبية: {totalOrderAreaM2(o).toFixed(2)} م²
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={o.status} />
                      <button type="button" onClick={() => exportOrderImage(o)} className="mt-2 block px-2.5 py-1.5 border border-teal-600 text-teal-700 dark:text-teal-400 rounded-md text-[11px] whitespace-nowrap">تصدير تأكيد الطلبية صورة</button>
                      {hasPermission('orders.manage') && o.status !== 'delivered' && <button type="button" onClick={() => deleteOrder(o)} className="mt-2 block px-2.5 py-1.5 border border-rose-300 text-rose-700 rounded-md text-[11px] whitespace-nowrap">حذف الطلبية</button>}
                    </td>
                    {hasPermission('orders.update') && (
                      <td className="py-3 px-4">
                        <button type="button" disabled={['delivered', 'cancelled'].includes(o.status)} onClick={() => startEditingOrder(o)} className="px-3 py-1.5 border border-teal-600 text-teal-700 dark:text-teal-400 rounded-md disabled:opacity-40 disabled:cursor-not-allowed">تعديل البيانات</button>
                      </td>
                    )}
                    {hasPermission('orders.manage') && (
                      <td className="py-3 px-4">
                        <select
                          value={o.status}
                          onChange={(e) => handleStatusChange(o.id, e.target.value)}
                          className="px-2 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                        >
                          <option value="draft">مسودة</option>
                          <option value="confirmed">مؤكدة</option>
                          <option value="in_production">قيد النسج</option>
                          <option value="cutting">في القص</option>
                          <option value="ready">جاهزة للتسليم</option>
                          <option value="delivered">تم التسليم</option>
                          <option value="cancelled">ملغاة</option>
                        </select>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function CustomersView() {
  const { hasPermission } = useAuth();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [nameAr, setNameAr] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [editingCustomer, setEditingCustomer] = useState<CustomerRow | null>(null);
  const [customerDraft, setCustomerDraft] = useState({ nameAr: '', phone: '', email: '', address: '', notes: '' });
  const [savingCustomer, setSavingCustomer] = useState(false);

  const startEditCustomer = (customer: CustomerRow) => {
    setEditingCustomer(customer);
    setCustomerDraft({ nameAr: customer.nameAr, phone: customer.phone || '', email: customer.email || '', address: customer.address || '', notes: customer.notes || '' });
  };

  const saveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    try {
      setSavingCustomer(true);
      await apiFetch(`/api/customers/${editingCustomer.id}`, { method: 'PATCH', body: JSON.stringify(customerDraft) });
      setEditingCustomer(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ بيانات العميل');
    } finally {
      setSavingCustomer(false);
    }
  };

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiFetch<CustomerRow[]>('/api/customers');
      setCustomers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل العملاء');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ nameAr, phone, address }),
      });
      setNameAr('');
      setPhone('');
      setAddress('');
      setShowAdd(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة العميل');
    }
  };

  const toggleActive = async (c: CustomerRow) => {
    try {
      await apiFetch(`/api/customers/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !c.isActive }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث العميل');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="العملاء"
        subtitle="دليل عملاء مصنع السندس المرتبطين بالطلبيات (بدون حذف نهائي)"
        action={
          hasPermission('customers.create') && (
            <button
              type="button"
              onClick={() => setShowAdd(!showAdd)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة عميل</span>
            </button>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {editingCustomer && (
        <form onSubmit={saveCustomer} className="bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-800 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold">تعديل بيانات العميل: {editingCustomer.nameAr}</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <label>اسم العميل / الشركة<input required value={customerDraft.nameAr} onChange={e => setCustomerDraft(p => ({ ...p, nameAr: e.target.value }))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent" /></label>
            <label>الهاتف<input value={customerDraft.phone} onChange={e => setCustomerDraft(p => ({ ...p, phone: e.target.value }))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent" /></label>
            <label>البريد الإلكتروني<input type="email" value={customerDraft.email} onChange={e => setCustomerDraft(p => ({ ...p, email: e.target.value }))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent" /></label>
            <label>العنوان<input value={customerDraft.address} onChange={e => setCustomerDraft(p => ({ ...p, address: e.target.value }))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent" /></label>
            <label className="md:col-span-2">ملاحظات<input value={customerDraft.notes} onChange={e => setCustomerDraft(p => ({ ...p, notes: e.target.value }))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent" /></label>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingCustomer(null)} className="px-3 py-2 border rounded-md">إلغاء</button><button type="submit" disabled={savingCustomer} className="px-4 py-2 bg-teal-700 text-white rounded-md">{savingCustomer ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</button></div>
        </form>
      )}

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs items-end"
        >
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">اسم العميل / الشركة</label>
            <input
              type="text"
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الهاتف</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">العنوان</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-md font-semibold cursor-pointer"
            >
              حفظ
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingRows cols={5} />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">الكود</th>
                <th className="py-2.5 px-4">اسم العميل</th>
                <th className="py-2.5 px-4">الهاتف</th>
                <th className="py-2.5 px-4">العنوان</th>
                <th className="py-2.5 px-4">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono tabular-nums">{c.code}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{c.nameAr}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{c.phone || '—'}</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{c.address || '—'}</td>
                  <td className="py-2.5 px-4">
                    {hasPermission('customers.manage') ? (
                      <button
                        type="button"
                        onClick={() => toggleActive(c)}
                        className="cursor-pointer hover:underline"
                      >
                        <StatusLabel status={c.isActive ? 'active' : 'inactive'} />
                      </button>
                    ) : (
                      <StatusLabel status={c.isActive ? 'active' : 'inactive'} />
                    )}
                  </td>
                  <td className="py-2.5 px-4">
                    {hasPermission('customers.manage') && <button type="button" onClick={() => startEditCustomer(c)} className="px-2.5 py-1 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 rounded-md hover:bg-teal-50 dark:hover:bg-teal-950/30">تعديل</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
