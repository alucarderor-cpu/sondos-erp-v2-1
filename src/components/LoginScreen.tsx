import React from 'react';
import { ShieldCheck, Layers, ClipboardCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export function LoginScreen() {
  const { signInWithGoogle, signInWithGoogleRedirect, loading, error } = useAuth();
  const isStandaloneWindow = typeof window !== 'undefined' && window.self === window.top;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="md:col-span-7 p-8 md:p-10 flex flex-col justify-between border-b md:border-b-0 md:border-l border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 dark:border-slate-700 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src="/assets/aistudio/Sondos_Logo_b2222ebc.png"
                  alt="شعار مصنع السندس للنسيج"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  SonDos ERP V2
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  نظام إدارة مصنع السندس للسجاد والموكيت
                </p>
              </div>
            </div>

            <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100 leading-snug mb-3">
              منصة التشغيل والإنتاج والرقابة الموحدة
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-8">
              إدارة الطلبيات، خطوط النسج، حسابات البنط المخصصة، القص، الموظفين والورديات، الخامات والمشتريات، واستيراد بيانات الإنتاج التاريخية مع سجل تدقيق كامل.
            </p>

            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>صلاحيات دقيقة لـ 8 أدوار تشغيلية و41 صلاحية محمية من الخادم</span>
              </div>
              <div className="flex items-center gap-3">
                <ClipboardCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>تحقق رباعي قبل اعتماد النسج ومنع مضاعفة احتساب الإنتاج</span>
              </div>
              <div className="flex items-center gap-3">
                <Layers className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>دفتر حركات غير قابل للحذف مع توثيق الحركات العكسية</span>
              </div>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>الماكينات المعتمدة: 101 – 110</span>
            <span>الورديات: الأولى · الثانية · الثالثة</span>
          </div>
        </div>

        <div className="md:col-span-5 p-8 md:p-10 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col justify-center">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-2">
            تسجيل الدخول إلى النظام
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
            استخدم حساب Google المصرح به للدخول إلى مساحة عمل المصنع وتحميل صلاحيات دورك تلقائيًا.
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 leading-relaxed">
              {error}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={loading}
              className="w-full py-3 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {loading ? 'جارٍ التحقق من الجلسة...' : 'الدخول باستخدام حساب Google'}
            </button>

            {isStandaloneWindow && (
              <button
                type="button"
                onClick={signInWithGoogleRedirect}
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                الدخول بإعادة التوجيه (بديل النوافذ المنبثقة)
              </button>
            )}
          </div>

          <p className="mt-5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            تُمنح صلاحية مدير النظام للبريد المعتمد فقط، وباقي الحسابات تبدأ بصلاحية المراقب حتى يعتمدها المدير.
          </p>
        </div>
      </div>
    </div>
  );
}
