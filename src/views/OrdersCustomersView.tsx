import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Plus } from 'lucide-react';
import { downloadOrderSheetImage, downloadWorkbook } from '../lib/exportImage.ts';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { EmptyState, ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

const splitDesignColors = (value: string) => value.split('||').map((color) => color.trim()).filter(Boolean);
const COLOR_SWATCHES: Record<string, string> = { 'بيج':'#ead9b5', 'رصاصي':'#9ca3af', 'رمادي':'#9ca3af', 'تركواز':'#40b7b2', 'كحلي':'#243b64', 'أحمر':'#d9534f', 'احمر':'#d9534f', 'بني':'#8b5e3c', 'ذهبي':'#d4af37', 'أبيض':'#ffffff', 'ابيض':'#ffffff', 'أسود':'#333333', 'اسود':'#333333', 'أخضر':'#4f8a55', 'اخضر':'#4f8a55', 'أزرق':'#4385c5', 'ازرق':'#4385c5', 'وردي':'#e6a6b8', 'موف':'#9b82bd', 'برتقالي':'#e99542', 'مكس':'#b8b8b8', 'ميكس':'#b8b8b8' };
const colorCellBackground = (value: string) => { const parts = value.split(/[|*×]/).map(v => v.trim()).filter(Boolean); const colors = parts.map(v => COLOR_SWATCHES[v] || '#dbe4e8'); if (!colors.length) return 'transparent'; if (colors.length === 1) return colors[0] + 'DD'; return `linear-gradient(90deg, ${colors[0]}DD 0%, ${colors[0]}DD 50%, ${colors[1]}DD 50%, ${colors[1]}DD 100%)`; };
const colorCellTextColor = (value: string) => {
  const parts = value.split(/[|*×]/).map(v => v.trim()).filter(Boolean);
  if (!parts.length) return undefined;
  const luminances = parts.map(part => {
    const hex = (COLOR_SWATCHES[part] || '#dbe4e8').replace('#', '');
    const channels = [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255).map(channel => channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  });
  const average = luminances.reduce((sum, value) => sum + value, 0) / luminances.length;
  return average > 0.42 ? '#111827' : '#ffffff';
};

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
  sizeOptions?: string;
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

interface SheetOrderLine { id: string; designId: string; designCode?: string; color: string; quantities: Record<string, number>; }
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
  customerCode?: string;
  orderDate: string;
  dueDate: string;
  status: string;
  notes: string;
  cuttingSummary?: {
    rowsCount: number;
    sourceCount: number;
    adjustedCount: number;
    squareMeters: number;
    linearMeters: number;
    scheduleLength: number;
    colors: string[];
  };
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
  const availableRollWidths = definitions.filter(row => row.category === 'roll_size').map(row => Number(row.code)).filter(value => Number.isFinite(value) && value > 0).sort((a,b) => a-b);
  const availableCarpetSizes = definitions.filter(row => row.category === 'carpet_size').map(row => row.code).filter(Boolean);
  const availableColors = definitions.filter(row => row.category === 'color').map(row => row.nameAr).filter(Boolean);
  const colorsForDesign = (designId: string | number | null | undefined) => {
    const design = designs.find((row) => row.id === Number(designId));
    const designColors = splitDesignColors(design?.colors || '');
    return designColors.length ? designColors : availableColors;
  };
  const sizeKeysForDesign = (designId: string | number | null | undefined) => {
    const design = designs.find((row) => row.id === Number(designId));
    const keys = (design?.sizeOptions || '').split('||').map(value => value.trim()).filter(Boolean);
    return keys.length ? keys : [
      ...availableRollWidths.map(value => 'roll:' + value),
      ...availableCarpetSizes.map(value => 'carpet:' + value.toLowerCase().replace(/[×*]/g, 'x')),
    ];
  };
  const itemSizeKeys = sizeKeysForDesign(itemDraft.designId);
  const itemRollWidths = itemSizeKeys.filter(value => value.startsWith('roll:')).map(value => Number(value.slice(5))).filter(Number.isFinite);
  const itemCarpetSizes = itemSizeKeys.filter(value => value.startsWith('carpet:')).map(value => value.slice(7));

  const areaPerUnitM2 = (item: OrderItemRow | AdditionalOrderItemDraft) => Number(((Number(item.widthCm) * Number(item.lengthCm)) / 10000).toFixed(4));
  const totalOrderAreaM2 = (order: OrderRow) => order.items.reduce((sum, item) => sum + areaPerUnitM2(item) * Number(item.orderedQty || 0), 0);

  const exportOrderImage = async (order: OrderRow) => {
    const imageItems = order.items.map(item => ({
      design: item.design ? item.design.designCode + ' — ' + item.design.nameAr : item.productName,
      color: item.colors || '—',
      type: item.carpetType,
      size: item.carpetType === 'رول' ? 'رول ' + item.widthCm + ' سم' : item.widthCm + '×' + item.lengthCm + ' سم',
      quantity: Number(item.orderedQty || 0),
      area: Number((areaPerUnitM2(item) * Number(item.orderedQty || 0)).toFixed(3)),
      unit: item.unit || 'قطعة',
      imageUrl: item.design?.previewPath || undefined,
    }));
    await downloadOrderSheetImage('أمر إنتاج — مصنع السندس', {
      customer: order.customerName + (order.customerCode ? ' (' + order.customerCode + ')' : ''),
      orderNumber: order.orderNumber,
      orderDate: order.orderDate,
      dueDate: order.dueDate || '—',
      notes: order.notes || '—',
      status: order.status,
    }, imageItems, order.orderNumber + '-production-order');
  };

  const exportOrderWorkbook = (order: OrderRow) => {
    const items = order.items.map((item, index) => ({
      'م': index + 1,
      'التصميم': item.design ? item.design.designCode + ' — ' + item.design.nameAr : item.productName,
      'كود التصميم': item.design?.designCode || '—',
      'اللون': item.colors || '—',
      'النوع': item.carpetType,
      'المقاس': item.carpetType === 'رول' ? 'رول ' + item.widthCm + ' سم' : item.widthCm + ' × ' + item.lengthCm + ' سم',
      'طول الرول (متر)': item.carpetType === 'رول' ? Number((item.lengthCm / 100).toFixed(2)) : '',
      'الكمية': Number(item.orderedQty || 0),
      'المساحة للوحدة م²': Number(areaPerUnitM2(item).toFixed(3)),
      'إجمالي المساحة م²': Number((areaPerUnitM2(item) * Number(item.orderedQty || 0)).toFixed(2)),
      'الوحدة': item.unit || 'قطعة'
    }));
    downloadWorkbook(
      'أمر إنتاج — مصنع السندس',
      'العميل: ' + order.customerName + ' (' + (order.customerCode || 'بدون كود') + ') — رقم الطلبية: ' + order.orderNumber,
      [
        { name: 'بيانات الطلبية', rows: [
          { 'البيان': 'اسم العميل', 'القيمة': order.customerName },
          { 'البيان': 'كود العميل', 'القيمة': order.customerCode || '—' },
          { 'البيان': 'رقم الطلبية', 'القيمة': order.orderNumber },
          { 'البيان': 'تاريخ الطلب', 'القيمة': order.orderDate },
          { 'البيان': 'موعد التسليم', 'القيمة': order.dueDate || '—' },
          { 'البيان': 'الحالة', 'القيمة': order.status },
          { 'البيان': 'ملاحظات', 'القيمة': order.notes || '—' },
          { 'البيان': 'عدد البنود', 'القيمة': items.length },
          { 'البيان': 'إجمالي القطع', 'القيمة': items.reduce((sum, row) => sum + row['الكمية'], 0) },
          { 'البيان': 'إجمالي المساحة م²', 'القيمة': Number(items.reduce((sum, row) => sum + row['إجمالي المساحة م²'], 0).toFixed(2)) },
          { 'البيان': 'عدد صفوف القصات المرتبطة', 'القيمة': order.cuttingSummary?.rowsCount ?? 0 },
          { 'البيان': 'عدد القصات الأصلي', 'القيمة': order.cuttingSummary?.sourceCount ?? 0 },
          { 'البيان': 'عدد القصات بعد المعامل', 'القيمة': order.cuttingSummary?.adjustedCount ?? 0 },
          { 'البيان': 'مساحة القصات م²', 'القيمة': order.cuttingSummary?.squareMeters ?? 0 },
          { 'البيان': 'المتر الطولي للرولات', 'القيمة': order.cuttingSummary?.linearMeters ?? 0 },
          { 'البيان': 'Schedule length', 'القيمة': order.cuttingSummary?.scheduleLength ?? 0 },
          { 'البيان': 'ألوان القصات', 'القيمة': order.cuttingSummary?.colors.join('، ') || '—' }
        ]},
        { name: 'بنود أمر الإنتاج', rows: items }
      ],
      order.orderNumber + '-production-order'
    );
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
  const [sheetLines, setSheetLines] = useState<SheetOrderLine[]>([{ id: 'line-1', designId: '', color: '', quantities: {} }]);
  const [designPickerLineId, setDesignPickerLineId] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState('');
  const [importFileName, setImportFileName] = useState('');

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


  const [rollLengthMeters, setRollLengthMeters] = useState(25);
  const [sheetSizeColumns, setSheetSizeColumns] = useState<Array<{key:string;label:string;type:'رول'|'سجاد';widthCm:number;lengthCm:number}>>([
    ...[60,80,100,120,150].map(w=>({key:'roll:'+w,label:'رول '+w,type:'رول' as const,widthCm:w,lengthCm:2500})),
    ...[[140,200],[160,220],[200,280],[240,325],[260,360]].map(([w,h])=>({key:'carpet:'+w+'x'+h,label:w+'×'+h,type:'سجاد' as const,widthCm:w,lengthCm:h}))
  ]);
  const rollShortcut = (width:number) => ({60:'6×25',80:'8×25',100:'10×25',120:'12×25',150:'15×25'} as Record<number,string>)[width] || '';
  const carpetShortcut = (size:string) => ({'140x200':'14×20','160x220':'16×22','200x280':'20×28','240x325':'24×32.5','260x360':'26×36'} as Record<string,string>)[size] || '';
  const sizeColumnOptions = [
    ...Array.from(new Set([60,80,100,120,150,...availableRollWidths])).map(w=>({value:'رول|'+w,label:(rollShortcut(w)?rollShortcut(w)+' — ':'')+'رول '+w+' سم × '+rollLengthMeters+' متر'})),
    ...Array.from(new Set(['140x200','160x220','200x280','240x325','260x360',...availableCarpetSizes.map(v=>v.toLowerCase().replace(/[×]/g,'x'))])).map(v=>({value:'سجاد|'+v,label:(carpetShortcut(v)?carpetShortcut(v)+' — ':'')+v.replace('x','×')+' سم'}))
  ];
  const updateSheetColumn = (index:number,value:string) => {
    const [type,size]=value.split('|');
    const next = type==='رول' ? {key:'roll:'+Number(size),label:'رول '+Number(size),type:'رول' as const,widthCm:Number(size),lengthCm:rollLengthMeters*100} : (()=>{const [w,h]=size.split('x').map(Number);return {key:'carpet:'+w+'x'+h,label:w+'×'+h,type:'سجاد' as const,widthCm:w,lengthCm:h};})();
    setSheetSizeColumns(cols=>cols.map((col,i)=>i===index?next:col));
  };
  const addSheetSizeColumn = () => {
    const unused=sizeColumnOptions.find(option=>!sheetSizeColumns.some(col=>(col.type+'|'+(col.type==='رول'?col.widthCm:col.widthCm+'x'+col.lengthCm))===option.value));
    if(!unused)return;
    const [type,size]=unused.value.split('|');
    const next=type==='رول'?{key:'roll:'+Number(size),label:'رول '+Number(size),type:'رول' as const,widthCm:Number(size),lengthCm:rollLengthMeters*100}:(()=>{const [w,h]=size.split('x').map(Number);return {key:'carpet:'+w+'x'+h,label:w+'×'+h,type:'سجاد' as const,widthCm:w,lengthCm:h};})();
    setSheetSizeColumns(cols=>[...cols,next]);
  };
  const updateSheetLine = (id: string, patch: Partial<SheetOrderLine>) => setSheetLines(rows => rows.map(row => row.id === id ? {...row,...patch} : row));
  const addSheetLine = () => setSheetLines(rows => [...rows,{id:'line-'+Date.now(),designId:'',color:'',quantities:{}}]);
  const sheetLineItems = sheetLines.flatMap(line => sheetSizeColumns.flatMap(col => { const qty=Number(line.quantities[col.key]||0); if(qty<=0)return []; const design=designs.find(d=>String(d.id)===line.designId); return [{productName:design?design.designCode+' — '+design.nameAr:'صنف سجاد',carpetType:col.type,widthCm:col.widthCm,lengthCm:col.lengthCm,densityPicks:48,customFormulaFactor:0.0005,orderedQty:qty,unit:col.type==='رول'?'رول':'قطعة',designId:line.designId?Number(line.designId):null,colors:line.color}]; }));
  const sheetTotalQty=sheetLineItems.reduce((s,i)=>s+i.orderedQty,0), sheetTotalArea=sheetLineItems.reduce((s,i)=>s+i.widthCm*i.lengthCm/10000*i.orderedQty,0);
  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if(!customerId||!sheetLineItems.length){setError('اختر العميل وأدخل كميات في جدول الطلبية.');return;}
    if(sheetLines.some(l=>Object.values(l.quantities).some(q=>Number(q)>0)&&(!l.color||!l.designId))){setError('اربط كل صف به تصميم ولون.');return;}
    if(sheetLines.some(line=>{const design=designs.find(row=>String(row.id)===line.designId);const allowed=(design?.sizeOptions||'').split('||').filter(Boolean);return allowed.length>0&&Object.entries(line.quantities).some(([key,value])=>Number(value)>0&&!allowed.includes(key));})){setError('يوجد مقاس غير مسموح به للتصميم المختار. راجع المقاسات المحددة في مكتبة التصميمات.');return;}
    if(sheetLineItems.some(i=>!Number.isInteger(i.orderedQty)||i.orderedQty<=0||(!/رول|roll/i.test(String(i.carpetType||'')+' '+String(i.unit||''))&&i.orderedQty%2!==0))){setError('كمية السجاد يجب أن تكون زوجية، أما الرول فيقبل أي عدد صحيح موجب.');return;}
    try{setSaving(true);await apiFetch('/api/orders',{method:'POST',body:JSON.stringify({customerId:Number(customerId),orderDate,dueDate,notes:[notes,productName?'الفكرة / الفئة: '+productName:'',importFileName?'استيراد من ملف: '+importFileName:''].filter(Boolean).join(' | '),items:sheetLineItems})});setShowCreate(false);setSheetLines([{id:'line-'+Date.now(),designId:'',color:'',quantities:{}}]);setImportMessage('');setImportFileName('');await load();}
    catch(err){setError(err instanceof Error?err.message:'تعذر إنشاء الطلبية');}finally{setSaving(false);}
  };
  const parseOrderWorkbook = async (file: File) => {
    setError(null);setImportMessage('جارٍ قراءة ملف Excel...');
    try{
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true,cellNF:true,cellText:true});
      const normalizeText=(value:unknown)=>String(value??'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toLowerCase();
      const wantedSheet=wb.SheetNames.find(n=>normalizeText(n).replace(/ة/g,'ه')===normalizeText('أمر إنتاج').replace(/ة/g,'ه'))||wb.SheetNames.find(n=>normalizeText(n).includes('امر')&&normalizeText(n).includes('انتاج'));
      const ws=(wantedSheet?wb.Sheets[wantedSheet]:undefined)||wb.Sheets[wb.SheetNames[0]];
      if(!ws)throw new Error('ملف Excel لا يحتوي على ورقة قابلة للقراءة.');
      const range=XLSX.utils.decode_range(ws['!ref']||'A1:A1');
      const matrix:string[][]=Array.from({length:range.e.r+1},()=>Array.from({length:range.e.c+1},()=>'')); 
      for(let rr=range.s.r;rr<=range.e.r;rr++)for(let cc=range.s.c;cc<=range.e.c;cc++){
        const address=XLSX.utils.encode_cell({r:rr,c:cc}),cellValue=ws[address];
        const value=cellValue?.w??cellValue?.v;
        matrix[rr][cc]=value===undefined||value===null?'':String(value).trim();
      }
      for(const merge of (ws['!merges']||[])){
        const topLeft=matrix[merge.s.r]?.[merge.s.c]||'';
        if(topLeft)for(let rr=merge.s.r;rr<=merge.e.r;rr++)for(let cc=merge.s.c;cc<=merge.e.c;cc++)matrix[rr][cc]=topLeft;
      }
      const cell=(r:number,col:number)=>String(matrix[r]?.[col]??'').trim();
      const parseQty=(value:unknown)=>{
        let raw=String(value??'').trim().replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٬,،]/g,'').replace(/٫/g,'.').replace(/\s/g,'');
        if(!raw||['-','—','–'].includes(raw))return 0;
        const n=Number(raw);return Number.isFinite(n)?n:0;
      };
      const parseSize=(value:unknown)=>{
        const h=normalizeText(value).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[×XхХ*]/g,'x').replace(/\s/g,'');
        const dimensions=h.match(/(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)/);
        if(dimensions){
          const first=Number(dimensions[1]),second=Number(dimensions[2]);
          const rollWidths=[6,8,10,12,15,60,80,100,120,150];
          if(rollWidths.includes(first)&&second>=20&&second<=30){
            return {key:'roll:'+(first<=15?first*10:first),kind:'roll'};
          }
          const width=first<100?first*10:first;
          const length=second<100?second*10:second;
          return {key:'carpet:'+width+'x'+length,kind:'carpet'};
        }
        const roll=h.match(/(?:رول|roll|عرض)?(60|80|100|120|150)(?:سم|cm)?/);
        if(roll)return {key:'roll:'+Number(roll[1]),kind:'roll'};
        return null;
      };
      const rowText=(r:number)=>matrix[r]?.map(v=>String(v||'').trim()).filter(Boolean).join(' | ')||'';
      const findLabeledValue=(label:string,fallbackRow:number,fallbackCol:number)=>{
        for(let rr=range.s.r;rr<=Math.min(range.e.r,fallbackRow+2);rr++)for(let cc=range.s.c;cc<=range.e.c;cc++){
          if(normalizeText(cell(rr,cc)).includes(normalizeText(label))){
            const inline=cell(rr,cc).split(/[:：]/).slice(1).join(':').trim();
            if(inline)return inline;
            return cell(rr,cc+1)||cell(rr+1,cc)||cell(rr+1,cc+1)||'';
          }
        }
        return cell(fallbackRow,fallbackCol);
      };
      const customerName=findLabeledValue('اسم العميل',5,0)||findLabeledValue('العميل',5,0);
      const dateText=findLabeledValue('تاريخ الطلب',0,13);
      const extNo=findLabeledValue('رقم الطلب',5,10);
      if(extNo&&orders.some(o=>normalizeText(o.customerName)===normalizeText(customerName)&&o.notes.includes('رقم الطلب الخارجي: '+extNo)))throw new Error('يبدو أن هذه الطلبية مستوردة من قبل لنفس العميل ورقم الطلب. راجع قائمة الطلبيات قبل إعادة الاستيراد.');
      let date=new Date().toISOString().slice(0,10);
      const dm=dateText.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
      if(dm)date=dm[3]+'-'+dm[2].padStart(2,'0')+'-'+dm[1].padStart(2,'0');
      else if(dateText){const d=new Date(dateText);if(!Number.isNaN(d.getTime()))date=d.toISOString().slice(0,10);}
      const lines:SheetOrderLine[]=[];
      const designRows:number[]=[];
      for(let rr=range.s.r;rr<=range.e.r;rr++){
        const markerCol=matrix[rr]?.findIndex(v=>/^\s*التصميم\s*[:：]?/i.test(String(v||'')))??-1;
        if(markerCol>=0)designRows.push(rr);
      }
      for(let index=0;index<designRows.length;index++){
        const r=designRows[index],nextDesign=designRows[index+1]??(range.e.r+1);
        const marker=matrix[r]?.find(v=>/^\s*التصميم\s*[:：]?/i.test(String(v||'')))||'';
        const code=String(marker).replace(/^\s*التصميم\s*[:：]?\s*/i,'').trim()||cell(r,1)||cell(r,2);
        if(!code)continue;
        let headerRow=-1,sizeColumns:Array<{col:number,key:string}>=[];
        for(let hr=r+1;hr<Math.min(nextDesign,r+6);hr++){
          const found:Array<{col:number,key:string}>=[];
          for(let col=range.s.c;col<=range.e.c;col++){const parsed=parseSize(cell(hr,col));if(parsed)found.push({col,key:parsed.key});}
          if(found.length>sizeColumns.length){headerRow=hr;sizeColumns=found;}
        }
        if(headerRow<0||!sizeColumns.length)continue;
        const sizeColSet=new Set(sizeColumns.map(x=>x.col));
        let previousColor='';
        const design=designs.find(d=>normalizeText(d.designCode)===normalizeText(code));
        for(let rr=headerRow+1;rr<nextDesign;rr++){
          const text=rowText(rr);
          if(/إجمالي\s*(القطع|المتر)|total\s*(qty|quantity|area)/i.test(text))break;
          const nonSizeCells=matrix[rr]?.map((v,col)=>({v:String(v||'').trim(),col})).filter(x=>x.v&&!sizeColSet.has(x.col))||[];
          const colorCell=nonSizeCells.find(x=>!/^لون|^اللون|^كود|^المجموع|^الإجمالي/i.test(normalizeText(x.v))&&!/^\d+(?:[.,]\d+)?$/.test(x.v));
          const color=colorCell?.v||previousColor;
          const quantities:Record<string,number>={};
          for(const size of sizeColumns){const qty=parseQty(matrix[rr]?.[size.col]);if(qty>0)quantities[size.key]=(quantities[size.key]||0)+qty;}
          if(color)previousColor=color;
          if(color&&Object.keys(quantities).length)lines.push({id:'import-'+r+'-'+rr,designId:design?String(design.id):'',designCode:code,color,quantities});
        }
      }
      if(!lines.length){
        const sizeHeaders=matrix.flatMap((row,ri)=>row.map((value,col)=>parseSize(value)?{row:ri,col,value}:null).filter(Boolean));
        throw new Error('لم أجد صفوف ألوان بها كميات. تم فحص الورقة "'+(wantedSheet||wb.SheetNames[0])+'" ('+range.e.r+' صف)، وتم التعرف على '+sizeHeaders.length+' خلية مقاس. تأكد من وجود سطر "التصميم: كود التصميم" وصف عناوين المقاسات أسفله، أو أرسل الملف لمراجعة تخطيطه.');
      }
      if(!lines.length)throw new Error('لم أجد صفوف ألوان بها كميات.');
      const customer=customers.find(c=>normalizeText(c.nameAr)===normalizeText(customerName));setCustomerId(customer?String(customer.id):'');setOrderDate(date);setProductName(cell(5,5));setNotes('رقم الطلب الخارجي: '+(extNo||'غير محدد'));setSheetLines(lines);setImportFileName(file.name+' | رقم Excel: '+(extNo||'—'));
      const missing=lines.filter(l=>!l.designId).length,odd=lines.flatMap(l=>Object.values(l.quantities)).filter(q=>!Number.isInteger(q)||q%2!==0).length;
      setImportMessage('تمت قراءة '+lines.length+' صف لون. العميل: '+(customer?'مطابق':'غير مطابق — اختره يدويًا')+'. تصميمات غير مطابقة: '+missing+'. كميات فردية تحتاج مراجعة: '+odd+'.');setShowCreate(true);
    }catch(err){setImportMessage('');setError(err instanceof Error?err.message:'تعذر قراءة ملف الطلبية');}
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
            <div className="flex flex-wrap gap-2">
              <label
                onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
                onDrop={e => { e.preventDefault(); const dropped = e.dataTransfer.files?.[0]; if (dropped) void parseOrderWorkbook(dropped); }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-dashed border-teal-600 text-teal-700 dark:text-teal-300 dark:border-teal-700 rounded-lg cursor-pointer hover:bg-teal-50 dark:hover:bg-teal-950/30"
                title="اسحب ملف Excel وأفلته هنا أو اضغط للاختيار"
              ><span>اسحب ملف الطلبية هنا أو اضغط للاستيراد</span><input type="file" accept=".xlsx,.xlsm,.xls" className="hidden" onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void parseOrderWorkbook(file);e.currentTarget.value='';}} /></label>
              <button type="button" onClick={()=>{setShowCreate(!showCreate);setImportMessage('');setImportFileName('');}} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg"><Plus className="w-4 h-4"/><span>طلبية جديدة</span></button>
            </div>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {editingOrder && (
        <form onSubmit={saveOrderHeader} className="bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-800 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold">تعديل بيانات الطلبية {editingOrder.orderNumber}</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div><label className="block mb-1 text-slate-600 dark:text-slate-400">العميل</label><select required value={editCustomerId} onChange={(e) => setEditCustomerId(e.target.value)} className="w-full px-3 py-2 bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md">{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.nameAr}</option>)}</select></div>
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
              <label>عرض الرول<select value={itemDraft.widthCm} onChange={e=>setItemDraft(p=>({...p,widthCm:Number(e.target.value)}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent">{itemRollWidths.map(v=><option key={v} value={v}>عرض {Number(v/100).toLocaleString('en-US')} متر</option>)}</select></label>
              <label>طول الرول (متر)<input type="number" min="1" step="0.5" required value={itemDraft.lengthCm/100} onChange={e=>setItemDraft(p=>({...p,lengthCm:Number(e.target.value)*100}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            </> : <label className="md:col-span-2">مقاس السجاد<select value={itemDraft.widthCm+'x'+itemDraft.lengthCm} onChange={e=>{const [w,l]=e.target.value.split('x').map(Number);setItemDraft(p=>({...p,widthCm:w,lengthCm:l}));}} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent">{itemCarpetSizes.map(v=><option key={v} value={v}>{v.replace('x',' × ')} سم</option>)}</select></label>}
            <label>الكثافة<input type="number" min="1" required value={itemDraft.densityPicks} onChange={e => setItemDraft(p => ({...p, densityPicks:Number(e.target.value)}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            <label>معامل المعادلة<input type="number" min="0.000001" step="any" required value={itemDraft.customFormulaFactor} onChange={e => setItemDraft(p => ({...p, customFormulaFactor:Number(e.target.value)}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            <label>الكمية<input type="number" min="2" step="2" required value={itemDraft.orderedQty} onChange={e => setItemDraft(p => ({...p, orderedQty:Number(e.target.value)}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
            <label>الوحدة<select value={itemDraft.unit} onChange={e => setItemDraft(p => ({...p, unit:e.target.value}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"><option value="قطعة">قطعة</option><option value="متر">متر</option></select></label>
            <label className="md:col-span-2">التصميم<select value={itemDraft.designId} onChange={e => { const nextId=e.target.value; const keys=(designs.find(d=>String(d.id)===nextId)?.sizeOptions||'').split('||').filter(Boolean); const first=keys[0]; if(first?.startsWith('roll:')) setItemDraft(p=>({...p,designId:nextId,colors:'',carpetType:'رول',widthCm:Number(first.slice(5))})); else if(first?.startsWith('carpet:')) { const [w,h]=first.slice(7).split('x').map(Number); setItemDraft(p=>({...p,designId:nextId,colors:'',carpetType:'سجاد',widthCm:w,lengthCm:h})); } else setItemDraft(p=>({...p,designId:nextId,colors:''})); }} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"><option value="">بدون تصميم</option>{designs.filter(d => !d.linkedCustomerId || d.linkedCustomerId === Number(editingItem ? orders.find(o => o.id === editingItem.orderId)?.customerId : customerId)).map(d => <option key={d.id} value={d.id}>{d.designCode} — {d.nameAr}</option>)}</select></label>
            <label className="md:col-span-2">لون الطلبية<select required value={itemDraft.colors} onChange={e=>setItemDraft(p=>({...p,colors:e.target.value}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"><option value="">اختر اللون</option>{Array.from(new Set([...colorsForDesign(itemDraft.designId), ...(itemDraft.colors && !colorsForDesign(itemDraft.designId).includes(itemDraft.colors) ? [itemDraft.colors] : [])])).map(color=><option key={color} value={color}>{color}</option>)}</select><span className="text-[10px] text-slate-500">{itemDraft.designId?'اختر لونًا من ألوان التصميم.':'اختر اللون من القائمة الثابتة.'}</span></label>
            <label className="md:col-span-2">ملاحظات<input value={itemDraft.notes} onChange={e => setItemDraft(p => ({...p, notes:e.target.value}))} className="mt-1 w-full px-3 py-2 border rounded-md bg-transparent"/></label>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingItem(null)} className="px-3 py-2 border rounded-md">إلغاء</button><button disabled={savingItem} type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md">{savingItem ? 'جارٍ الحفظ...' : 'حفظ البند'}</button></div>
          <p className="text-[11px] text-amber-700">لو البند مرتبط بإنتاج أو قص أو حساب بنط، الخادم سيرفض التعديل حفاظًا على السجلات.</p>
        </form>
      )}

      {designPickerLineId && (
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={e=>{if(e.target===e.currentTarget)setDesignPickerLineId(null);}}>
          <div className="w-full max-w-4xl max-h-[85vh] overflow-hidden rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700" dir="rtl">
            <div className="flex items-center justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800"><div><h3 className="font-bold text-base">اختيار تصميم الطلبية</h3><p className="text-xs text-slate-500 mt-1">اختر التصميم من الصورة والاسم للتأكد من الاختيار الصحيح</p></div><button type="button" onClick={()=>setDesignPickerLineId(null)} className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700">✕</button></div>
            <div className="p-4 overflow-y-auto max-h-[calc(85vh-86px)]"><div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {designs.filter(d=>!d.linkedCustomerId||d.linkedCustomerId===Number(customerId)).map(d=><button key={d.id} type="button" onClick={()=>{const allowed=(d.sizeOptions||'').split('||').filter(Boolean);const current=sheetLines.find(line=>line.id===designPickerLineId);const quantities=Object.fromEntries(Object.entries(current?.quantities||{}).filter(([key])=>!allowed.length||allowed.includes(key)));updateSheetLine(designPickerLineId,{designId:String(d.id),designCode:'',color:'',quantities});setDesignPickerLineId(null);}} className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-right hover:border-teal-500 hover:bg-teal-50/60 dark:hover:bg-teal-950/30 transition">
                {d.previewPath?<img src={d.previewPath} alt={d.nameAr} className="h-20 w-20 shrink-0 rounded-lg border border-slate-200 bg-white object-contain"/>:<span className="h-20 w-20 shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-400">لا توجد صورة</span>}
                <span className="min-w-0"><span className="block text-[10px] text-slate-500 font-mono">{d.designCode}</span><span className="block font-semibold text-sm text-slate-900 dark:text-white">{d.nameAr}</span><span className="block text-[11px] text-slate-500 mt-1 truncate">{splitDesignColors(d.colors||'').join('، ')||'لا توجد ألوان مسجلة'}</span><span className="block text-[10px] text-slate-500 mt-1 truncate">{d.sizeOptions ? d.sizeOptions.split('||').map(value=>{const [type,size]=value.split(':');return type==='roll'?'رول '+size:size?.replace('x','×');}).join('، ') : 'كل المقاسات'}</span></span>
              </button>)}
            </div>{!designs.length&&<p className="text-center text-sm text-slate-500 py-10">لا توجد تصميمات متاحة.</p>}</div>
          </div>
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreateOrder} className="relative overflow-visible bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm rounded-2xl p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3"><div className="h-11 w-11 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 flex items-center justify-center font-bold">SD</div><div><h3 className="font-bold text-base text-slate-900 dark:text-white">إنشاء أمر إنتاج جديد</h3><p className="text-xs text-slate-500 mt-1">بيانات العميل والتصميمات والمقاسات والكميات في شاشة واحدة</p></div></div>
            <label className="text-xs text-slate-600 dark:text-slate-300">طول الرول (متر)<input type="number" min="1" step="0.5" value={rollLengthMeters} onChange={e=>{const value=Math.max(1,Number(e.target.value)||1);setRollLengthMeters(value);setSheetSizeColumns(cols=>cols.map(col=>col.type==='رول'?{...col,lengthCm:value*100}:col));}} className="mt-1 mr-2 w-24 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-slate-50 dark:bg-slate-950" /></label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <label>اسم العميل<select required value={customerId} onChange={e=>setCustomerId(e.target.value)} className="w-full border border-slate-300 dark:border-slate-600 rounded-lg p-2.5 bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100"><option className="bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100" value="">اختر العميل</option>{customers.map(c=><option key={c.id} value={c.id}>{c.nameAr}</option>)}</select></label>
            <label>الفكرة / الفئة<input value={productName} onChange={e=>setProductName(e.target.value)} className="w-full border border-slate-300 dark:border-slate-600 rounded-lg p-2.5 bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100"/></label>
            <label>تاريخ الطلب<input type="date" required value={orderDate} onChange={e=>setOrderDate(e.target.value)} className="w-full border rounded p-2 bg-transparent"/></label>
            <label>موعد التسليم<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)} className="w-full border rounded p-2 bg-transparent"/></label>
            <label className="md:col-span-4">ملاحظات<input value={notes} onChange={e=>setNotes(e.target.value)} className="w-full border rounded p-2 bg-transparent"/></label>
          </div>
          {importMessage&&<div className="p-3 text-xs rounded bg-sky-50 text-sky-800 border">{importMessage}</div>}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-xl"><table className="min-w-[1500px] w-full text-xs border-collapse">
            <thead><tr className="bg-slate-50 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300"><th className="p-2 border">التصميم</th><th className="p-2 border">اللون</th>{sheetSizeColumns.map((c,index)=><th key={c.key} className="p-1 border"><select aria-label="اختيار مقاس العمود" value={c.type+'|'+(c.type==='رول'?c.widthCm:c.widthCm+'x'+c.lengthCm)} onChange={e=>updateSheetColumn(index,e.target.value)} className="w-full min-w-[90px] bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 border rounded p-1">{sizeColumnOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></th>)}<th className="p-2 border">الإجمالي</th><th className="p-2 border">م²</th><th className="p-2 border">حذف</th></tr></thead>
            <tbody>{sheetLines.map(line=>{const selectedDesign=designs.find(d=>String(d.id)===line.designId);const allowedSizes=(selectedDesign?.sizeOptions||'').split('||').filter(Boolean);const active=sheetSizeColumns.filter(c=>Number(line.quantities[c.key]||0)>0),qty=active.reduce((s,c)=>s+Number(line.quantities[c.key]||0),0),area=active.reduce((s,c)=>s+c.widthCm*c.lengthCm/10000*Number(line.quantities[c.key]||0),0);return <tr key={line.id} style={{ background: colorCellBackground(line.color) }}>
              <td className="p-2 border min-w-[245px]">
                {(()=>{const selected=designs.find(d=>String(d.id)===line.designId);return <button type="button" onClick={()=>setDesignPickerLineId(line.id)} className="w-full min-h-[66px] flex items-center gap-2 text-right rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-slate-800 px-2 py-2 transition">
                  {selected?.previewPath?<img src={selected.previewPath} alt={selected.nameAr} className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-contain bg-white"/>:<span className="h-12 w-12 shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 text-[10px]">صورة</span>}
                  <span className="min-w-0 flex-1"><span className="block text-[10px] text-slate-500">{selected?selected.designCode:(line.designCode?'كود غير مطابق: '+line.designCode:'اختيار التصميم')}</span><span className="block truncate font-semibold text-slate-800 dark:text-slate-100">{selected?selected.nameAr:'اضغط لاختيار التصميم'}</span></span><span className="text-slate-400">⌄</span>
                </button>})()}
              </td>
              <td className="p-2 border min-w-[160px]"><select value={line.color} onChange={e=>updateSheetLine(line.id,{color:e.target.value})} className="w-full min-h-[44px] border border-slate-200 dark:border-slate-700 rounded-lg px-2 bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100"><option value="">اختر اللون</option>{colorsForDesign(line.designId).map(c=><option key={c} value={c}>{c}</option>)}</select></td>
              {sheetSizeColumns.map(c=><td key={c.key} className="p-1 border"><input type="number" min="0" step="2" disabled={allowedSizes.length>0&&!allowedSizes.includes(c.key)} title={allowedSizes.length>0&&!allowedSizes.includes(c.key)?'هذا المقاس غير مخصص للتصميم المختار':''} value={line.quantities[c.key]||''} onChange={e=>updateSheetLine(line.id,{quantities:{...line.quantities,[c.key]:Number(e.target.value)}})} className="w-[72px] border border-slate-300 dark:border-slate-600 rounded p-2 text-center bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold disabled:opacity-20 disabled:cursor-not-allowed"/></td>)}
              <td className="p-2 border text-center font-bold">{qty}</td><td className="p-2 border text-center">{area.toFixed(2)}</td><td className="p-2 border text-center"><button type="button" onClick={()=>setSheetLines(rows=>rows.filter(r=>r.id!==line.id))} className="text-red-600">حذف</button></td>
            </tr>})}</tbody>
            <tfoot><tr className="bg-teal-50 dark:bg-teal-950/30 font-bold"><td colSpan={2} className="p-2 border">الإجمالي</td>{sheetSizeColumns.map(c=><td key={c.key} className="p-2 border text-center">{sheetLines.reduce((s,l)=>s+Number(l.quantities[c.key]||0),0)}</td>)}<td className="p-2 border text-center">{sheetTotalQty}</td><td className="p-2 border text-center">{sheetTotalArea.toFixed(2)}</td><td className="border"/></tr></tfoot>
          </table></div>
          <div className="flex flex-wrap justify-between items-center gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700 p-3"><div className="flex flex-wrap gap-2"><button type="button" onClick={addSheetLine} className="border border-dashed border-teal-700 text-teal-700 rounded px-3 py-2">+ إضافة لون / صف</button><button type="button" onClick={addSheetSizeColumn} disabled={sheetSizeColumns.length>=sizeColumnOptions.length} className="border border-dashed border-indigo-600 text-indigo-700 rounded px-3 py-2 disabled:opacity-40">+ إضافة عمود مقاس</button></div><strong className="text-xs">إجمالي القطع {sheetTotalQty.toLocaleString('en-US')} — المساحة {sheetTotalArea.toFixed(2)} م²</strong></div>
          <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-4"><button type="button" onClick={()=>setShowCreate(false)} className="border rounded px-4 py-2">إلغاء</button><button type="submit" disabled={saving||!sheetLineItems.length} className="bg-teal-700 text-white rounded px-4 py-2">{saving?'جارٍ الحفظ...':importFileName?'استيراد وحفظ الطلبية':'حفظ الطلبية'}</button></div>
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
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{o.customerName}<div className="mt-1 text-[10px] font-mono text-slate-500">كود العميل: {o.customerCode || '—'}</div></td>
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
                      {!!o.cuttingSummary?.rowsCount && (
                        <div className="mt-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-2 space-y-1 text-[11px]">
                          <div className="font-semibold text-amber-800 dark:text-amber-300">ملخص القصات المرتبطة بالطلبية</div>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-700 dark:text-slate-300">
                            <span>صفوف القصات: {o.cuttingSummary.rowsCount}</span>
                            <span>العدد الأصلي: {o.cuttingSummary.sourceCount}</span>
                            <span>العدد بعد المعامل: {o.cuttingSummary.adjustedCount}</span>
                            <span>مساحة القصات: {o.cuttingSummary.squareMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })} م²</span>
                            {o.cuttingSummary.linearMeters > 0 && <span>المتر الطولي للرولات: {o.cuttingSummary.linearMeters.toLocaleString('en-US', { maximumFractionDigits: 2 })} م ط</span>}
                            {o.cuttingSummary.scheduleLength > 0 && <span>Schedule length: {o.cuttingSummary.scheduleLength.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>}
                          </div>
                          {!!o.cuttingSummary.colors.length && <div className="text-slate-600 dark:text-slate-400">الألوان المسجلة في القصات: {o.cuttingSummary.colors.join('، ')}</div>}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={o.status} />
                      <button type="button" onClick={() => exportOrderWorkbook(o)} className="mt-2 block px-2.5 py-1.5 border border-teal-600 text-teal-700 dark:text-teal-400 rounded-md text-[11px] whitespace-nowrap">تصدير أمر الطلبية Excel</button>
                      <button type="button" onClick={() => void exportOrderImage(o)} className="mt-2 block px-2.5 py-1.5 border border-indigo-600 text-indigo-700 dark:text-indigo-300 rounded-md text-[11px] whitespace-nowrap">تصدير أمر الطلبية صورة PNG</button>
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
