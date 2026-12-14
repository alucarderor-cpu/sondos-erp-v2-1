import React from 'react';
import { AlertCircle, CheckCircle2, Clock, AlertTriangle, RotateCcw } from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{title}</h1>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  );
}

export function KpiTile({
  label,
  value,
  meta,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string | number;
  meta?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  onClick?: () => void;
}) {
  const valueTone =
    tone === 'success'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'warning'
        ? 'text-amber-700 dark:text-amber-400'
        : tone === 'danger'
          ? 'text-red-700 dark:text-red-400'
          : 'text-slate-900 dark:text-slate-100';

  const content = (
    <>
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className={\`text-2xl font-bold font-mono tabular-nums mt-1.5 \${valueTone}\`}>
        {value}
      </div>
      {meta && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">{meta}</div>
      )}
    </>
  );
  const className = "w-full text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4" + (onClick ? " hover:border-teal-500 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer transition" : "");
  return onClick
    ? <button type="button" onClick={onClick} className={className}>{content}</button>
    : <div className={className}>{content}</div>;
}

export function StatusLabel({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string; Icon: React.ComponentType<{ className?: string }> }> = {
    active: { label: 'نشطة', cls: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    inactive: { label: 'غير نشطة', cls: 'text-slate-500 dark:text-slate-400', Icon: Clock },
    maintenance: { label: 'صيانة', cls: 'text-amber-700 dark:text-amber-400', Icon: AlertTriangle },
    approved: { label: 'معتمد', cls: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    reviewed: { label: 'تمت المراجعة', cls: 'text-teal-700 dark:text-teal-400', Icon: CheckCircle2 },
    ready_for_approval: { label: 'جاهز للاعتماد', cls: 'text-amber-700 dark:text-amber-400', Icon: Clock },
    draft: { label: 'مسودة', cls: 'text-slate-600 dark:text-slate-400', Icon: Clock },
    reversed: { label: 'معكوس / ملغي', cls: 'text-red-700 dark:text-red-400', Icon: RotateCcw },
    confirmed: { label: 'مؤكدة', cls: 'text-teal-700 dark:text-teal-400', Icon: CheckCircle2 },
    in_production: { label: 'قيد النسج', cls: 'text-amber-700 dark:text-amber-400', Icon: Clock },
    cutting: { label: 'في القص', cls: 'text-teal-700 dark:text-teal-400', Icon: Clock },
    ready: { label: 'جاهزة للتسليم', cls: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    delivered: { label: 'تم التسليم', cls: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    cancelled: { label: 'ملغاة', cls: 'text-red-700 dark:text-red-400', Icon: AlertCircle },
    completed: { label: 'مكتمل', cls: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    recorded: { label: 'مسجل', cls: 'text-teal-700 dark:text-teal-400', Icon: CheckCircle2 },
    ordered: { label: 'مطلوب', cls: 'text-amber-700 dark:text-amber-400', Icon: Clock },
    received: { label: 'تم الاستلام', cls: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    accepted: { label: 'مقبول', cls: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    pending_review: { label: 'قيد المراجعة', cls: 'text-amber-700 dark:text-amber-400', Icon: AlertTriangle },
    flagged: { label: 'معلّم للمعالجة', cls: 'text-red-700 dark:text-red-400', Icon: AlertCircle },
    preview: { label: 'بانتظار مراجعة التكرار', cls: 'text-amber-700 dark:text-amber-400', Icon: AlertTriangle },
    imported: { label: 'تم الاستيراد', cls: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
  };

  const entry = map[status] ?? { label: status, cls: 'text-slate-600 dark:text-slate-400', Icon: Clock };
  const Icon = entry.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${entry.cls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{entry.label}</span>
    </span>
  );
}

export function LoadingRows({ cols = 5 }: { cols?: number }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-3">
      {[1, 2, 3, 4].map((r) => (
        <div key={r} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((_, idx) => (
            <div key={idx} className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2 text-sm text-red-700 dark:text-red-300">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 rounded-md hover:bg-red-50 cursor-pointer whitespace-nowrap"
        >
          إعادة المحاولة
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto">
        {description}
      </p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
