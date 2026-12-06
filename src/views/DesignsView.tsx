import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, FileText, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { ErrorBanner, LoadingRows, PageHeader, EmptyState } from '../components/UiPrimitives.tsx';

interface DesignRow {
  id: number;
  designCode: string;
  nameAr: string;
  description: string;
  previewPath: string;
  fileName: string;
  mimeType: string;
  status: string;
}

export function DesignsView() {
  const [designs, setDesigns] = useState<DesignRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      setDesigns(await apiFetch<DesignRow[]>('/api/designs'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل مكتبة التصميمات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="مكتبة التصميمات"
        subtitle="التصميمات المعتمدة للاختيار داخل بنود الطلبيات، مع معاينة التصميم المرتبط بكل بند."
        action={<button type="button" onClick={load} className="inline-flex items-center gap-2 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"><RefreshCw className="w-3.5 h-3.5" /> تحديث</button>}
      />
      {error && <ErrorBanner message={error} onRetry={load} />}
      {loading ? <LoadingRows cols={4} /> : designs.length === 0 ? (
        <EmptyState title="مكتبة التصميمات فارغة" description="لا توجد تصميمات نشطة مسجلة حاليًا. بعد إضافة التصميمات إلى مكتبة المصنع ستظهر هنا ويمكن اختيار تصميم مستقل لكل بند في الطلبية." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {designs.map((design) => (
            <article key={design.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="h-48 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                {design.previewPath?.startsWith('http') ? (
                  <img src={design.previewPath} alt={design.nameAr} className="w-full h-full object-contain" />
                ) : <ImageIcon className="w-12 h-12 text-slate-300" />}
              </div>
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">{design.designCode}</span>
                  <span className="text-[10px] text-slate-500">{design.status === 'active' ? 'نشط' : design.status}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{design.nameAr}</h3>
                {design.description && <p className="text-xs text-slate-500">{design.description}</p>}
                {design.fileName && <p className="flex items-center gap-1.5 text-[11px] text-slate-500"><FileText className="w-3.5 h-3.5" />{design.fileName}</p>}
                {!design.previewPath?.startsWith('http') && <p className="text-[11px] text-amber-700 dark:text-amber-400">ملف التصميم محفوظ بمسار خاص؛ رابط المعاينة الآمن غير متاح حاليًا.</p>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
