import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { apiFetch } from '../lib/api.ts';
import { storage } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { parseDesignFileName } from '../lib/design-code-parser.ts';

const WEBP_MAX_EDGE = 500;
const WEBP_QUALITY = 0.82;

async function compressDesignImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, WEBP_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('تعذر تجهيز الصورة للتحويل إلى WebP');
    context.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('المتصفح لم يتمكن من إنشاء صورة WebP')), 'image/webp', WEBP_QUALITY);
    });
  } finally { bitmap.close(); }
}

type DesignRow = {
  id: number;
  originalFileName: string;
  relativePath: string;
  originalCode: string;
  designCode: string;
  modifierCode: string;
  colorCandidate: string;
  variantCode: string;
  machinePatternCode: string;
  machineNumber: number | null;
  drawingTooth: number | null;
  dimensionCode: string;
  dimensionSuffix: string;
  dimensionValues: string;
  parserConfidence: string;
  reviewReasons: string;
  downloadUrl: string;
  fileSize: number;
  createdAt: string;
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 بايت';
  const units = ['بايت', 'KB', 'MB', 'GB'];
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toFixed(unit > 1 ? 2 : 0)} ${units[unit]}`;
}

export function DesignLibraryView() {
  const { firebaseUser, hasPermission } = useAuth();
  const canUpload = hasPermission('orders.manage');
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<DesignRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentFile, setCurrentFile] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [failureStage, setFailureStage] = useState<'image_compression' | 'storage_upload' | 'database_register' | ''>('');
  const [pendingRegistration, setPendingRegistration] = useState<{ fileName: string; relativePath: string; storagePath: string; downloadUrl: string; contentType: string; fileSize: number } | null>(null);
  const [retryingRegistration, setRetryingRegistration] = useState(false);

  const load = async () => {
    setLoading(true);
    try { setRows(await apiFetch<DesignRow[]>('/api/designs')); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحميل المكتبة'); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => [r.originalFileName, r.originalCode, r.designCode, r.colorCandidate, r.variantCode, r.machinePatternCode, String(r.machineNumber ?? ''), String(r.drawingTooth ?? '')].some((v) => (v || '').toLowerCase().includes(q)));
  }, [rows, search]);

  const uploadFolder = async (fileList: FileList | null) => {
    if (!fileList?.length || !firebaseUser || !canUpload) return;
    const files = Array.from(fileList).filter((f) => /\.(jpe?g|png|bmp|webp)$/i.test(f.name));
    if (!files.length) { setError('لم يتم العثور على صور بصيغ JPG أو PNG أو BMP أو WEBP داخل المجلد.'); return; }
    setUploading(true); setError(''); setNotice(''); setFailureStage(''); setPendingRegistration(null);
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    let completedBytes = 0, uploaded = 0, failed = 0, skipped = 0;
    let firstFailure = '';
    for (const file of files) {
      const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      setCurrentFile(relativePath);
      let stage: 'image_compression' | 'storage_upload' | 'database_register' = 'image_compression';
      let registrationPayload: { fileName: string; relativePath: string; storagePath: string; downloadUrl: string; contentType: string; fileSize: number } | null = null;
      try {
        const safeRelative = relativePath.split('/').map((part) => encodeURIComponent(part)).join('/');
        const compressed = await compressDesignImage(file);
        stage = 'storage_upload';
        const safeWebpPath = safeRelative.replace(/\.[^.]+$/, '');
        const storagePath = `design-library/${firebaseUser.uid}/${Date.now()}-${safeWebpPath}.webp`;
        const task = uploadBytesResumable(ref(storage, storagePath), compressed, {
          contentType: 'image/webp',
          customMetadata: { originalFileName: file.name, relativePath, originalFileSize: String(file.size), compression: 'webp-500-q82' },
        });
        await new Promise<void>((resolve, reject) => {
          task.on('state_changed', (snapshot) => {
            const activeProgress = snapshot.bytesTransferred;
            setProgress(Math.min(100, Math.round(((completedBytes + (activeProgress / Math.max(compressed.size, 1)) * file.size) / Math.max(totalBytes, 1)) * 100)));
          }, reject, () => resolve());
        });
        const downloadUrl = await getDownloadURL(task.snapshot.ref);
        registrationPayload = { fileName: file.name, relativePath, storagePath, downloadUrl, contentType: file.type || 'application/octet-stream', fileSize: compressed.size };
        stage = 'database_register';
        await apiFetch('/api/designs/register', {
          method: 'POST',
          body: JSON.stringify(registrationPayload),
        });
        uploaded += 1;
      } catch (e) {
        failed += 1;
        const err = e as { code?: string; message?: string; serverResponse?: unknown; status?: number; customData?: Record<string, unknown> };
        const code = typeof err?.code === 'string' ? err.code : 'unknown';
        const message = e instanceof Error ? e.message : String(e);
        const serverResponse = err?.serverResponse ?? err?.customData?.serverResponse;
        const diagnostics = [
          message,
          err?.status ? `HTTP status: ${err.status}` : '',
          serverResponse ? `استجابة Firebase: ${typeof serverResponse === 'string' ? serverResponse : JSON.stringify(serverResponse)}` : '',
          err?.customData ? `بيانات إضافية: ${JSON.stringify(err.customData)}` : '',
          `Bucket: ${storage.app.options.storageBucket || 'غير محدد'}`,
        ].filter(Boolean).join('\\n');
        setFailureStage(stage);
        if (stage === 'database_register' && registrationPayload) setPendingRegistration(registrationPayload);
        const stageLabel = stage === 'image_compression' ? 'ضغط الصورة وتحويلها إلى WebP' : stage === 'storage_upload' ? 'رفع الصورة إلى Firebase Storage' : 'تسجيل بيانات الصورة في قاعدة البيانات';
        firstFailure = `المرحلة: ${stageLabel}\\nالملف: ${relativePath}\\nكود الخطأ: ${code}\\nالتفاصيل: ${diagnostics}`;
        console.error('Design upload failed:', relativePath, e);
        // Stop on the first failure: the same configuration/auth problem would
        // otherwise cause thousands of identical failed attempts.
        skipped = files.length - uploaded - failed;
        break;
      }
      completedBytes += file.size;
      setProgress(Math.min(100, Math.round((completedBytes / Math.max(totalBytes, 1)) * 100)));
    }
    setUploading(false); setCurrentFile('');
    setNotice(`اكتمل رفع ${uploaded} ملف، وفشل ${failed} ملف، وتم إيقاف ${skipped} ملف لتجنب تكرار نفس الخطأ. إجمالي حجم المجلد: ${formatBytes(totalBytes)}.`);
    if (failed) setError(`توقف الرفع عند أول خطأ حتى لا نكرر الفشل آلاف المرات.\n${firstFailure}`);
    if (inputRef.current) inputRef.current.value = '';
    await load();
  };

  const retryDatabaseRegistration = async () => {
    if (!pendingRegistration) return;
    setRetryingRegistration(true);
    setError('');
    try {
      await apiFetch('/api/designs/register', { method: 'POST', body: JSON.stringify(pendingRegistration) });
      setPendingRegistration(null);
      setFailureStage('');
      setNotice('تم تسجيل بيانات الصورة بنجاح دون إعادة رفعها إلى Storage.');
      await load();
    } catch (e) {
      const err = e as { code?: string };
      setError(`فشل تسجيل البيانات مرة أخرى. كود الخطأ: ${err?.code || 'API/HTTP'}\nالتفاصيل: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRetryingRegistration(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">مكتبة التصميمات</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">أرشيف مركزي للتصميمات؛ يتم تحويل الصور تلقائيًا إلى WebP بحد أقصى 500×500 وجودة 82% مع الاحتفاظ باسم الملف الأصلي.</p>
        </div>
        {canUpload && (
          <button type="button" disabled={uploading} onClick={() => inputRef.current?.click()} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {uploading ? 'جارٍ رفع المجلد...' : 'رفع مجلد تصميمات'}
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.bmp,.webp"
          className="hidden"
          {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
          onChange={(e) => void uploadFolder(e.target.files)}
        />
      </div>

      {uploading && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 p-4 dark:border-teal-900 dark:bg-teal-950/30">
          <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">رفع الملفات باستكمال الرفع</span><span className="font-mono">{progress}%</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full bg-teal-600 transition-all" style={{ width: `${progress}%` }} /></div>
          <p className="mt-2 truncate text-xs text-slate-600 dark:text-slate-400">{currentFile}</p>
        </div>
      )}
      {notice && <div className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">{notice}</div>}
      {error && <div role="alert" aria-live="assertive" className="rounded-lg border-2 border-red-400 bg-red-50 p-4 text-sm text-red-800 shadow-sm dark:border-red-700 dark:bg-red-950/50 dark:text-red-200"><div className="mb-2 flex items-center gap-2 font-bold"><span aria-hidden="true">⚠</span> تفاصيل فشل رفع التصميم</div><pre className="whitespace-pre-wrap break-words font-sans leading-6">{error}</pre>{pendingRegistration && <div className="mt-3 flex flex-wrap items-center gap-3"><span className="text-xs">الصورة موجودة بالفعل في Storage؛ يمكنك إعادة تسجيل بياناتها دون رفعها مرة أخرى.</span><button type="button" disabled={retryingRegistration} onClick={() => void retryDatabaseRegistration()} className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{retryingRegistration ? 'جارٍ إعادة التسجيل...' : 'إعادة تسجيل البيانات فقط'}</button></div>}</div>}

      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث بكود التصميم أو اللون أو اسم الملف..." className="w-full max-w-md rounded-md border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          <span className="text-xs text-slate-500">{filtered.length} تصميم</span>
        </div>
        {loading ? <p className="py-8 text-center text-sm text-slate-500">جارٍ تحميل التصميمات...</p> : filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">{rows.length ? 'لا توجد نتائج مطابقة.' : 'المكتبة فارغة. ارفع مجلد التصميمات للبدء.'}</div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[900px] text-right text-xs">
              <thead><tr className="border-b text-slate-500 dark:border-slate-800">
                <th className="p-2">معاينة</th><th className="p-2">اسم الملف الأصلي</th><th className="p-2">التصميم</th><th className="p-2">التعديل</th><th className="p-2">اللون المقترح</th><th className="p-2">الرقم</th><th className="p-2">كود الماكينة/المسنن</th><th className="p-2">الماكينة</th><th className="p-2">مسنن الرسم</th><th className="p-2">المقاس</th><th className="p-2">الحجم</th>
              </tr></thead>
              <tbody className="divide-y dark:divide-slate-800">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-2"><a href={r.downloadUrl} target="_blank" rel="noreferrer"><img src={r.downloadUrl} alt={r.originalFileName} loading="lazy" className="h-14 w-14 rounded object-cover" /></a></td>
                    <td className="max-w-[220px] truncate p-2 font-mono" title={r.originalFileName}>{r.originalFileName}</td>
                    <td className="p-2 font-mono">{r.designCode || '—'}</td><td className="p-2 font-mono">{r.modifierCode || '—'}</td><td className="p-2 font-mono">{r.colorCandidate || '—'}</td><td className="p-2 font-mono">{r.variantCode || '—'}</td><td className="p-2 font-mono">{r.machinePatternCode || '—'}</td><td className="p-2 font-mono">{r.machineNumber ?? '—'}</td><td className="p-2 font-mono">{r.drawingTooth ?? '—'}</td><td className="p-2 font-mono">{r.dimensionCode || '—'}</td><td className="p-2">{formatBytes(r.fileSize)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">ملاحظة: تقسيم اللون والمقاس قراءة مبدئية. كود الماكينة/مسنن الرسم يُقرأ من الرقم الثلاثي: أول رقم للماكينة (100 + الرقم)، وآخر رقمين لمسنن الرسم. أي حروف بعد المقاس يتم تجاهلها.</p>
    </div>
  );
}
