import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, FileText, RefreshCw, Plus, Pencil, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, EmptyState } from '../components/UiPrimitives.tsx';

const DESIGN_COLOR_PRESETS = ['بيج * بيج', 'بيج * رصاصي', 'بيج * تركواز', 'بيج * كحلي', 'بيج * احمر', 'بيج * بني', 'رصاصي * رصاصي', 'رصاصي * كحلي', 'رصاصي * تركواز', 'ذهبي * بني', 'ذهبي * رصاصي', 'رصاصي * مكس', 'بيج * ميكس'];
const splitDesignColors = (value: string) => value.split('||').map((color) => color.trim()).filter(Boolean);

interface DesignRow {
  id: number;
  designCode: string;
  nameAr: string;
  description: string;
  colors: string;
  drawingGear: string;
  previewPath: string;
  fileName: string;
  mimeType: string;
  status: string;
  linkedCustomerId?: number | null;
  sizeOptions: string;
}

export function DesignsView() {
  const { hasPermission } = useAuth();
  const [designs, setDesigns] = useState<DesignRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: number; nameAr: string; code: string }>>([]);
  const [colorPresets, setColorPresets] = useState<string[]>(DESIGN_COLOR_PRESETS);
  const [sizePresets, setSizePresets] = useState<Array<{ value: string; label: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<DesignRow | null>(null);
  const [designCode, setDesignCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [description, setDescription] = useState('');
  const [colors, setColors] = useState('');
  const [drawingGear, setDrawingGear] = useState('');
  const [linkedCustomerId, setLinkedCustomerId] = useState('');
  const [sizeOptions, setSizeOptions] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [designRows, definitions, orderData] = await Promise.all([
        apiFetch<DesignRow[]>('/api/designs'),
        apiFetch<Array<{ category: string; code: string; nameAr: string; isActive: boolean }>>('/api/definitions'),
        apiFetch<{ customers: Array<{ id: number; nameAr: string; code: string }> }>('/api/orders'),
      ]);
      setDesigns(designRows);
      setCustomers(orderData.customers);
      const activeColors = definitions.filter(row => row.category === 'color' && row.isActive).map(row => row.nameAr);
      setColorPresets(activeColors.length ? activeColors : DESIGN_COLOR_PRESETS);
      setSizePresets(definitions.filter(row => row.isActive && ['roll_size', 'carpet_size'].includes(row.category)).map(row => ({
        value: (row.category === 'roll_size' ? 'roll:' + row.code : 'carpet:' + row.code.toLowerCase().replace(/[×*]/g, 'x')),
        label: row.category === 'roll_size' ? 'رول ' + row.code + ' سم' : row.nameAr,
      })));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل مكتبة التصميمات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const acceptDesignFile = (candidate?: File) => {
    if (!candidate) return;
    const extension = candidate.name.split('.').pop()?.toLowerCase() || '';
    const allowed = ['jpg', 'jpeg', 'bmp', 'png', 'webp', 'gif', 'pdf'];
    if (!allowed.includes(extension)) {
      setError('نوع الملف غير مدعوم. اختر JPG أو JPEG أو BMP أو PNG أو WEBP أو GIF أو PDF.');
      return;
    }
    if (candidate.size > 10 * 1024 * 1024) {
      setError('حجم الملف يجب ألا يتجاوز 10 ميجابايت.');
      return;
    }
    setError(null);
    setFile(candidate);
  };

  const openCreate = () => {
    setEditing(null); setDesignCode(''); setNameAr(''); setDescription(''); setColors(''); setDrawingGear(''); setLinkedCustomerId(''); setSizeOptions(''); setFile(null); setShowForm(true);
  };

  const openEdit = (design: DesignRow) => {
    setEditing(design); setDesignCode(design.designCode); setNameAr(design.nameAr);
    setDescription(design.description || ''); setColors(design.colors || ''); setDrawingGear(design.drawingGear || ''); setLinkedCustomerId(design.linkedCustomerId ? String(design.linkedCustomerId) : ''); setSizeOptions(design.sizeOptions || ''); setFile(null); setShowForm(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      setSaving(true); setError(null);
      const payload: Record<string, unknown> = { designCode, nameAr, description, colors, drawingGear, linkedCustomerId: linkedCustomerId ? Number(linkedCustomerId) : null, sizeOptions };
      if (file) {
        if (file.size > 10 * 1024 * 1024) throw new Error('حجم الملف يجب ألا يتجاوز 10 ميجابايت');
        const extension = file.name.split('.').pop()?.toLowerCase();
        const mimeType = file.type || (extension === 'bmp' ? 'image/bmp' : extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : extension === 'pdf' ? 'application/pdf' : '');
        if (!mimeType) throw new Error('تعذر تحديد نوع الملف؛ اختر JPG أو JPEG أو BMP أو PNG أو WEBP أو GIF أو PDF');
        const upload = await apiFetch<{ storagePath: string; signedUrl: string }>('/api/storage/design-upload-url', {
          method: 'POST',
          body: JSON.stringify({ fileName: file.name, mimeType, fileSize: file.size }),
        });
        const uploaded = await fetch(upload.signedUrl, { method: 'PUT', headers: { 'Content-Type': mimeType }, body: file });
        if (!uploaded.ok) {
          const detail = await uploaded.text().catch(() => '');
          throw new Error('فشل رفع الملف إلى مخزن التصميمات (' + uploaded.status + '). ' + detail.slice(0, 180));
        }
        payload.fileName = file.name;
        payload.mimeType = mimeType;
        payload.storagePath = upload.storagePath;
      }
      if (editing) {
        await apiFetch('/api/designs/' + editing.id, { method: 'PATCH', body: JSON.stringify(payload) });
      } else {
        if (!file) throw new Error('اختار ملف التصميم قبل الحفظ');
        await apiFetch('/api/designs', { method: 'POST', body: JSON.stringify(payload) });
      }
      setShowForm(false); setEditing(null); setFile(null); await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ التصميم');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="مكتبة التصميمات"
        subtitle="رفع وإدارة التصميمات وإعادة استخدامها في طلبيات متعددة للعميل نفسه."
        action={<div className="flex gap-2">
          {hasPermission('orders.update') && <button type="button" onClick={openCreate} className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg"><Plus className="w-3.5 h-3.5" /> إضافة تصميم</button>}
          <button type="button" onClick={load} className="inline-flex items-center gap-2 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"><RefreshCw className="w-3.5 h-3.5" /> تحديث</button>
        </div>}
      />
      {error && <ErrorBanner message={error} onRetry={load} />}
      {showForm && <form onSubmit={save} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <h3 className="font-semibold text-sm">{editing ? 'تعديل بيانات التصميم' : 'إضافة تصميم جديد'}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">كود التصميم<input required value={designCode} onChange={e => setDesignCode(e.target.value)} className="w-full border rounded-md bg-transparent px-3 py-2" /></label>
          <label className="space-y-1">اسم التصميم<input required value={nameAr} onChange={e => setNameAr(e.target.value)} className="w-full border rounded-md bg-transparent px-3 py-2" /></label>
          <label className="space-y-1">الوصف<input value={description} onChange={e => setDescription(e.target.value)} className="w-full border rounded-md bg-transparent px-3 py-2" /></label>
          <label className="space-y-1 md:col-span-3">العميل التابع له التصميم
            <select value={linkedCustomerId} onChange={e=>setLinkedCustomerId(e.target.value)} className="w-full border rounded-md bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 px-3 py-2">
              <option value="">غير محدد — يحدد عند أول ربط بطلبية</option>
              {customers.map(customer=><option key={customer.id} value={customer.id}>{customer.code} — {customer.nameAr}</option>)}
            </select>
          </label>
          <label className="space-y-1 md:col-span-3">ألوان التصميم (يمكن اختيار أكثر من لون)
            <select multiple size={6} value={splitDesignColors(colors)} onChange={e=>setColors(Array.from(e.currentTarget.selectedOptions).map(option=>option.value).join("||"))} className="w-full border rounded-md bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 px-3 py-2">
              {Array.from(new Set([...splitDesignColors(colors), ...colorPresets])).map(color=><option key={color} value={color}>{color}</option>)}
            </select>
            <span className="text-[10px] text-slate-500">استخدم Ctrl لاختيار أكثر من لون.</span>
          </label>
          <label className="space-y-1 md:col-span-3">مقاسات التصميم (اختر سجاد و/أو رول)
            <select multiple size={8} value={sizeOptions.split("||").filter(Boolean)} onChange={e=>setSizeOptions(Array.from(e.currentTarget.selectedOptions).map(option=>option.value).join("||"))} className="w-full border rounded-md bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 px-3 py-2">
              {sizePresets.map(size=><option key={size.value} value={size.value}>{size.label}</option>)}
            </select>
            <span className="text-[10px] text-slate-500">اختيار المقاسات هنا يحفظها مع التصميم للرجوع إليها عند تجهيز الطلبيات.</span>
          </label>
          <label className="space-y-1 md:col-span-3">مسنن الرسم<input value={drawingGear} onChange={e=>setDrawingGear(e.target.value)} placeholder="أدخل مسنن الرسم" className="w-full border rounded-md bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 px-3 py-2" /></label>
        </div>
        <div
          onDragEnter={e => { e.preventDefault(); setIsDraggingFile(true); }}
          onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setIsDraggingFile(true); }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDraggingFile(false); }}
          onDrop={e => { e.preventDefault(); setIsDraggingFile(false); acceptDesignFile(e.dataTransfer.files?.[0]); }}
          className={'rounded-xl border-2 border-dashed p-4 text-xs space-y-2 transition-colors ' + (isDraggingFile ? 'border-teal-600 bg-teal-100 dark:bg-teal-900/40' : 'border-teal-300 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/20')}
        >
          <label className="block space-y-2 cursor-pointer">
            <span className="font-semibold text-teal-800 dark:text-teal-300">{editing ? 'استبدال ملف التصميم (اختياري)' : 'ملف التصميم — اسحب الملف وأفلته هنا أو اضغط للاختيار'}</span>
            <input type="file" required={!editing} accept=".jpg,.jpeg,.bmp,image/jpeg,image/bmp,image/x-ms-bmp,image/png,image/webp,image/gif,application/pdf" onChange={e => acceptDesignFile(e.target.files?.[0])} className="block w-full text-xs" />
          </label>
          <span className="text-[11px] text-slate-500">الأنواع المدعومة: JPG وJPEG وBMP وPNG وWEBP وGIF وPDF — الحد الأقصى 10 ميجابايت</span>
          {file && <span className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">الملف المحدد: {file.name} · {(file.size / 1024 / 1024).toFixed(2)} ميجابايت</span>}
          {editing?.fileName && !file && <span className="block text-[11px] text-slate-500">الملف الحالي: {editing.fileName}</span>}
        </div>
        <div className="flex gap-2">
          <button disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white rounded-md text-xs disabled:opacity-50"><Upload className="w-3.5 h-3.5" />{saving ? 'جارٍ الحفظ...' : 'حفظ التصميم'}</button>
          <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 border rounded-md text-xs">إلغاء</button>
        </div>
      </form>}
      {loading ? <LoadingRows cols={4} /> : designs.length === 0 ? (
        <EmptyState title="مكتبة التصميمات فارغة" description="أضف التصميمات من هنا، وبعدها يمكنك ربط التصميم الواحد بأكثر من طلبية للعميل نفسه." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {designs.map((design) => (
            <article key={design.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="h-48 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                {design.mimeType?.startsWith('image/') && design.previewPath ? (
                  <img src={design.previewPath} alt={design.nameAr} className="w-full h-full object-contain" />
                ) : design.mimeType === 'application/pdf' && design.previewPath ? (
                  <a href={design.previewPath} target="_blank" rel="noreferrer" className="flex flex-col items-center gap-2 text-teal-700"><FileText className="w-12 h-12" /><span className="text-xs">فتح ملف PDF</span></a>
                ) : <ImageIcon className="w-12 h-12 text-slate-300" />}
              </div>
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">{design.designCode}</span>
                  <span className="text-[10px] text-slate-500">{design.status === 'active' ? 'نشط' : design.status}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{design.nameAr}</h3>
                {design.description && <p className="text-xs text-slate-500">{design.description}</p>}
                {design.colors && <p className="text-xs text-indigo-700 dark:text-indigo-300">الألوان: {design.colors}</p>}
                {design.drawingGear && <p className="text-xs text-slate-600 dark:text-slate-300">مسنن الرسم: {design.drawingGear}</p>}
                {design.linkedCustomerId && <p className="text-xs text-slate-600 dark:text-slate-300">العميل: {customers.find(customer => customer.id === design.linkedCustomerId)?.nameAr || 'مرتبط بعميل'}</p>}
                {design.sizeOptions && <p className="text-xs text-slate-600 dark:text-slate-300">المقاسات: {design.sizeOptions.split('||').map(value => { const [type, size] = value.split(':'); return type === 'roll' ? 'رول ' + size : size?.replace('x', '×'); }).join('، ')}</p>}
                {design.fileName && <p className="flex items-center gap-1.5 text-[11px] text-slate-500"><FileText className="w-3.5 h-3.5" />{design.fileName}</p>}
                <p className="text-[11px] text-slate-500">{design.linkedCustomerId ? 'مرتبط بعميل وبيُسمح بإعادة استخدامه في طلبياته فقط' : 'لم يرتبط بعميل بعد'}</p>
                {hasPermission('orders.update') && <button type="button" onClick={() => openEdit(design)} className="inline-flex items-center gap-1.5 text-xs text-teal-700 hover:underline"><Pencil className="w-3.5 h-3.5" /> تعديل التصميم</button>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
