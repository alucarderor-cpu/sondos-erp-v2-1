import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { EmptyState, ErrorBanner, LoadingRows, PageHeader } from '../components/UiPrimitives.tsx';

type DefinitionCategory = 'color_code' | 'color' | 'roll_size' | 'carpet_size' | 'drawing_abbreviation';
interface DefinitionRow {
  id: number;
  category: DefinitionCategory;
  code: string;
  nameAr: string;
  notes: string;
  isActive: boolean;
}
const CATEGORIES: Array<{ value: DefinitionCategory; label: string }> = [
  { value: 'color_code', label: 'اختصارات الألوان' },
  { value: 'color', label: 'ألوان الطلبات' },
  { value: 'roll_size', label: 'مقاسات الرولات' },
  { value: 'carpet_size', label: 'مقاسات السجاد والمشايات' },
  { value: 'drawing_abbreviation', label: 'اختصارات الرسومات' },
];

export function DefinitionsView() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('machines.manage');
  const [rows, setRows] = useState<DefinitionRow[]>([]);
  const [category, setCategory] = useState<DefinitionCategory>('color_code');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<DefinitionRow | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState({ code: '', nameAr: '', notes: '' });

  const load = async () => {
    try {
      setLoading(true); setError(null);
      setRows(await apiFetch<DefinitionRow[]>('/api/definitions'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل القوائم والتعريفات');
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const visible = useMemo(() => rows.filter(row => row.category === category), [rows, category]);
  const openAdd = () => { setEditing(null); setDraft({ code: '', nameAr: '', notes: '' }); setShowAdd(true); };
  const openEdit = (row: DefinitionRow) => { setEditing(row); setDraft({ code: row.code, nameAr: row.nameAr, notes: row.notes || '' }); setShowAdd(true); };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      setSaving(true); setError(null);
      if (editing) {
        await apiFetch('/api/definitions/' + editing.id, { method: 'PATCH', body: JSON.stringify({ ...draft, category }) });
      } else {
        await apiFetch('/api/definitions', { method: 'POST', body: JSON.stringify({ ...draft, category }) });
      }
      setShowAdd(false); setEditing(null); await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ التعريف');
    } finally { setSaving(false); }
  };

  const toggleActive = async (row: DefinitionRow) => {
    try {
      await apiFetch('/api/definitions/' + row.id, { method: 'PATCH', body: JSON.stringify({ isActive: !row.isActive }) });
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر تغيير حالة التعريف'); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="القوائم والتعريفات" subtitle="إدارة أكواد الألوان والمقاسات واختصارات الرسومات. نسب الطرح وسرعات ومواصفات التشغيل تُدار من صفحة الماكينات والورديات." action={<div className="flex gap-2">{canEdit && <button type="button" onClick={openAdd} className="inline-flex items-center gap-2 px-3 py-2 text-xs bg-teal-700 text-white rounded-lg"><Plus className="w-4 h-4" /> إضافة تعريف</button>}<button type="button" onClick={load} className="inline-flex items-center gap-2 px-3 py-2 text-xs border rounded-lg"><RefreshCw className="w-3.5 h-3.5" /> تحديث</button></div>} />
      {error && <ErrorBanner message={error} onRetry={load} />}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map(item => <button key={item.value} type="button" onClick={() => { setCategory(item.value); setShowAdd(false); setEditing(null); }} className={category === item.value ? 'px-3 py-2 text-xs rounded-lg bg-teal-700 text-white' : 'px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700'}>{item.label}</button>)}
      </div>
      {showAdd && canEdit && <form onSubmit={save} className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-900 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold">{editing ? 'تعديل تعريف' : 'إضافة تعريف جديد'} — {CATEGORIES.find(x => x.value === category)?.label}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">الكود / القيمة<input required value={draft.code} onChange={e => setDraft(v => ({ ...v, code: e.target.value }))} className="w-full px-3 py-2 border rounded-md bg-transparent" placeholder={category === 'color_code' ? 'ggr' : 'مثال: 140x200'} /></label>
          <label className="space-y-1">الاسم الظاهر<input required value={draft.nameAr} onChange={e => setDraft(v => ({ ...v, nameAr: e.target.value }))} className="w-full px-3 py-2 border rounded-md bg-transparent" placeholder="الاسم بالعربية" /></label>
          <label className="space-y-1">ملاحظات<input value={draft.notes} onChange={e => setDraft(v => ({ ...v, notes: e.target.value }))} className="w-full px-3 py-2 border rounded-md bg-transparent" /></label>
        </div>
        <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowAdd(false)} className="px-3 py-2 border rounded-md text-xs">إلغاء</button><button disabled={saving} className="px-4 py-2 bg-teal-700 text-white rounded-md text-xs">{saving ? 'جارٍ الحفظ...' : 'حفظ التعريف'}</button></div>
      </form>}
      {loading ? <LoadingRows cols={4} /> : visible.length === 0 ? <EmptyState title="لا توجد تعريفات في هذه القائمة" description="يمكنك إضافة أول تعريف من زر إضافة تعريف إذا كانت لديك صلاحية الإدارة." /> : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between"><div className="text-xs text-slate-500">عدد التعريفات: <strong className="text-slate-900 dark:text-slate-100">{visible.length}</strong></div><div className="text-[11px] text-slate-500">التعديل متاح لمدير النظام حسب صلاحيات إدارة الماكينات.</div></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-right text-xs"><thead className="bg-slate-50 dark:bg-slate-800"><tr><th className="p-3">الكود</th><th className="p-3">الاسم</th><th className="p-3">ملاحظات</th><th className="p-3">الحالة</th>{canEdit && <th className="p-3">إجراءات</th>}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{visible.map(row => <tr key={row.id}><td className="p-3 font-mono font-semibold">{row.code}</td><td className="p-3">{row.nameAr}</td><td className="p-3 text-slate-500">{row.notes || '—'}</td><td className="p-3">{row.isActive ? <span className="text-emerald-700">نشط</span> : <span className="text-slate-400">موقوف</span>}</td>{canEdit && <td className="p-3"><div className="flex gap-2"><button type="button" onClick={() => openEdit(row)} className="inline-flex items-center gap-1 text-teal-700"><Pencil className="w-3.5 h-3.5" /> تعديل</button><button type="button" onClick={() => toggleActive(row)} className="text-amber-700">{row.isActive ? 'إيقاف' : 'تفعيل'}</button></div></td>}</tr>)}</tbody></table></div>
        </div>
      )}
    </div>
  );
}
