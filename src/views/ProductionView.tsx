import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

interface ProductionPayload {
  entries: Array<{
    id: number;
    entryNumber: string;
    isHistoricalImport: boolean;
    productionDate: string;
    machineNumber: string;
    shiftName: string;
    orderNumber: string;
    productName: string;
    buntPerUnit: number;
    quantityProduced: number;
    unit: string;
    storyFileName: string;
    operatingGear: number | null;
    drawingGear: number | null;
    pickRatio: number | null;
    squareMetersPerBunt: number | null;
    reedSpec: string;
    operatingHours: number;
    downtimeMinutes: number;
    downtimeReasonName: string;
    status: string;
    isDuplicateCandidate: boolean;
    duplicateGroupKey: string;
    correctionReason: string;
    participants: Array<{
      id: number;
      employeeName: string;
      participantRole: string;
      hoursWorked: number;
      overtimeHours: number;
      shareRatio: number;
      attributedQuantity: number;
      attributedBunt: number;
      attributedSquareMeters: number;
    }>;
    criteria: {
      hasQuantity: boolean;
      hasOrderLink: boolean;
      hasCrew: boolean;
      hasHours: boolean;
    };
  }>;
  machines: Array<{ id: number; machineNumber: string; nameAr: string; status: string }>;
  shifts: Array<{ id: number; code: string; nameAr: string; durationHours: number; targetBunt: number }>;
  orders: Array<{
    id: number;
    orderNumber: string;
    items: Array<{ id: number; productName: string; carpetType: string; widthCm: number; lengthCm: number; unit: string; buntPerUnit: number }>;
  }>;
  downtimeReasons: Array<{ id: number; nameAr: string }>;
  employees: Array<{ id: number; code: string; fullName: string; roleType: string }>;
  storyFiles: Array<{ fileName: string; storyName: string; machineId: number; orderId: number | null; operatingGear: number | null; drawingGear: number | null; pickRatio: number | null }>;
}

export function ProductionView() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<ProductionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);

  // Form state
  const [productionDate, setProductionDate] = useState(new Date().toISOString().slice(0, 10));
  const [machineId, setMachineId] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [orderItemId, setOrderItemId] = useState('');
  const [storyFileName, setStoryFileName] = useState('');
  const [quantityProduced, setQuantityProduced] = useState(20);
  const [operatingHours, setOperatingHours] = useState(8);
  const [downtimeMinutes, setDowntimeMinutes] = useState(0);
  const [downtimeReasonId, setDowntimeReasonId] = useState('');
  const [notes, setNotes] = useState('');
  const [crew, setCrew] = useState<Array<{ employeeId: string; participantRole: string; hoursWorked: number; overtimeHours: number }>>([]);
  const [saving, setSaving] = useState(false);

  // Reversal modal state
  const [reversingId, setReversingId] = useState<number | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<ProductionPayload>('/api/production');
      setData(res);
      if (res.machines[0] && !machineId) setMachineId(String(res.machines[0].id));
      if (res.shifts[0] && !shiftId) setShiftId(String(res.shifts[0].id));
      if (res.orders[0] && !orderId) {
        setOrderId(String(res.orders[0].id));
        if (res.orders[0].items[0]) setOrderItemId(String(res.orders[0].items[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل سجلات الإنتاج');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectedOrder = data?.orders.find((o) => String(o.id) === orderId);
  const selectedItem = selectedOrder?.items.find((i) => String(i.id) === orderItemId);
  const selectedMachine = data?.machines.find((m) => String(m.id) === machineId);
  const selectedShift = data?.shifts.find((s) => String(s.id) === shiftId);
  const availableStoryFiles = (data?.storyFiles ?? []).filter(story => String(story.machineId) === machineId && (!orderId || !story.orderId || String(story.orderId) === orderId));
  const selectedStory = availableStoryFiles.find(story => story.fileName === storyFileName);
  const estimatedSquareMetersPerBunt = selectedStory?.drawingGear ? (1000 / selectedStory.drawingGear * 10 * 8) / 100 : null;
  const estimatedSquareMeters = estimatedSquareMetersPerBunt ? quantityProduced * estimatedSquareMetersPerBunt : null;

  const duplicateWarning =
    data && selectedMachine && selectedShift
      ? data.entries.some(
          (e) =>
            e.status !== 'reversed' &&
            e.duplicateGroupKey === `${productionDate}|${selectedMachine.machineNumber}|${selectedShift.code}`
        )
      : false;

  const selectedCrewIds = crew.map(member => member.employeeId).filter(Boolean);
  const hasDuplicateCrew = new Set(selectedCrewIds).size !== selectedCrewIds.length;
  const criteriaCheck = {
    qty: quantityProduced > 0,
    order: Boolean(orderId && orderItemId),
    crew: crew.filter((c) => c.participantRole === 'weaver' && Boolean(c.employeeId)).length >= 1 && crew.filter((c) => c.participantRole === 'assistant' && Boolean(c.employeeId)).length >= 2 && !hasDuplicateCrew,
    hours: operatingHours > 0,
  };
  const allCriteriaMet = criteriaCheck.qty && criteriaCheck.order && criteriaCheck.crew && criteriaCheck.hours;

  const quantityForEachParticipant = Number(quantityProduced || 0).toFixed(2);

  const addCrewMember = () => {
    const weavers = crew.filter(member => member.participantRole === 'weaver').length;
    const assistants = crew.filter(member => member.participantRole === 'assistant').length;
    const role = weavers === 0 ? 'weaver' : assistants < 2 ? 'assistant' : 'assistant';
    const usedIds = new Set(crew.map(member => member.employeeId).filter(Boolean));
    const firstEmp = data?.employees.find(employee => employee.roleType === role && !usedIds.has(String(employee.id)));
    setCrew((prev) => [...prev, {
      employeeId: firstEmp ? String(firstEmp.id) : '',
      participantRole: role,
      hoursWorked: operatingHours || 8,
      overtimeHours: 0,
    }]);
  };

  const startNewProduction = () => {
    if (!showForm && data) {
      const roles = ['weaver', 'assistant', 'assistant'];
      const usedIds = new Set<string>();
      setCrew(roles.map(role => {
        const employee = data.employees.find(item => item.roleType === role && !usedIds.has(String(item.id)));
        if (employee) usedIds.add(String(employee.id));
        return { employeeId: employee ? String(employee.id) : '', participantRole: role, hoursWorked: operatingHours || 8, overtimeHours: 0 };
      }));
    }
    setShowForm(!showForm);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await apiFetch('/api/production', {
        method: 'POST',
        body: JSON.stringify({
          productionDate,
          machineId: Number(machineId),
          shiftId: Number(shiftId),
          orderId: orderId ? Number(orderId) : null,
          orderItemId: orderItemId ? Number(orderItemId) : null,
          storyFileName: storyFileName || null,
          quantityProduced: Number(quantityProduced),
          operatingHours: Number(operatingHours),
          downtimeMinutes: Number(downtimeMinutes),
          downtimeReasonId: downtimeReasonId ? Number(downtimeReasonId) : null,
          notes,
          participants: crew.map((c) => ({
            employeeId: Number(c.employeeId),
            participantRole: c.participantRole,
            hoursWorked: Number(c.hoursWorked),
            overtimeHours: Number(c.overtimeHours),
          })),
        }),
      });
      setShowForm(false);
      setCrew([]);
      setNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ سجل الإنتاج');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (id: number) => {
    try {
      setError(null);
      await apiFetch(`/api/production/${id}/approve`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر اعتماد السجل');
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingId) return;
    try {
      await apiFetch(`/api/production/${reversingId}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ correctionReason }),
      });
      setReversingId(null);
      setCorrectionReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تنفيذ الحركة العكسية');
    }
  };

  if (loading) return <LoadingRows cols={6} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  const filteredEntries = data.entries.filter((e) =>
    filterStatus === 'all' ? true : filterStatus === 'duplicates' ? e.isDuplicateCandidate : e.status === filterStatus
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="الإنتاج والنسج"
        subtitle="كمية الوردية تسجل بالبنط، ويُنسب كامل الرقم لكل فرد من الطاقم. ربط القصة يتيح تحويل البنط إلى م² بمعادلة ملف القصات."
        action={
          hasPermission('production.create') && (
            <button
              type="button"
              onClick={startNewProduction}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل إنتاج جديد</span>
            </button>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              تسجيل وردية نسج يومية
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className={criteriaCheck.qty ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-400'}>
                1. الكمية ({criteriaCheck.qty ? 'مكتمل' : 'ناقص'})
              </span>
              <span className="text-slate-300">·</span>
              <span className={criteriaCheck.order ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-400'}>
                2. الطلبية والبند ({criteriaCheck.order ? 'مكتمل' : 'ناقص'})
              </span>
              <span className="text-slate-300">·</span>
              <span className={criteriaCheck.crew ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-400'}>
                3. طاقم 1 نساج + 2 مساعدين ({criteriaCheck.crew ? 'مكتمل' : 'ناقص'})
              </span>
              <span className="text-slate-300">·</span>
              <span className={criteriaCheck.hours ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-400'}>
                4. ساعات التشغيل ({criteriaCheck.hours ? 'مكتمل' : 'ناقص'})
              </span>
            </div>
          </div>

          {duplicateWarning && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                تنبيه: يوجد سجل مسجل مسبقًا لنفس التاريخ والماكينة والوردية. سيتم حفظ السجل مع تعليمه للمراجعة دون حذف تلقائي.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">التاريخ</label>
              <input
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                required
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">الماكينة</label>
              <select
                value={machineId}
                onChange={(e) => { setMachineId(e.target.value); setStoryFileName(''); }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                {data.machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    ماكينة {m.machineNumber} ({m.status === 'active' ? 'نشطة' : 'غير نشطة'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">الوردية</label>
              <select
                value={shiftId}
                onChange={(e) => {
                  setShiftId(e.target.value);
                  const sh = data.shifts.find((s) => String(s.id) === e.target.value);
                  if (sh) {
                    setOperatingHours(sh.durationHours);
                    setCrew(prev => prev.map(member => ({ ...member, hoursWorked: sh.durationHours })));
                  }
                }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                {data.shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameAr} ({s.durationHours}س · مستهدف {s.targetBunt})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">الكمية المنتجة (بنط)</label>
              <input
                type="number"
                step="0.1"
                value={quantityProduced}
                onChange={(e) => setQuantityProduced(Number(e.target.value))}
                min={0}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">الطلبية</label>
              <select
                value={orderId}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  setStoryFileName('');
                  const ord = data.orders.find((o) => String(o.id) === e.target.value);
                  setOrderItemId(ord?.items[0] ? String(ord.items[0].id) : '');
                }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                <option value="">-- بدون طلبية (مسودة) --</option>
                {data.orders.map((o) => (
                  <option key={o.id} value={o.id}>{o.orderNumber}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">بند الطلبية</label>
              <select
                value={orderItemId}
                onChange={(e) => setOrderItemId(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                <option value="">-- اختر البند --</option>
                {(selectedOrder?.items ?? []).map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.productName} — {it.carpetType} — {it.widthCm}×{it.lengthCm} سم
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-slate-600 dark:text-slate-400 mb-1">ملف القصة (لتحويل البنط إلى م²)</label>
              <select value={storyFileName} onChange={e => setStoryFileName(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                <option value="">-- بدون قصة مرتبطة --</option>
                {availableStoryFiles.map(story => <option key={story.fileName} value={story.fileName}>{story.storyName} — مسنن {story.operatingGear} / مسنن الرسم {story.drawingGear}</option>)}
              </select>
              {selectedStory && estimatedSquareMetersPerBunt !== null ? (
                <p className="mt-1 text-[10px] text-teal-700 dark:text-teal-400">معامل التحويل: {estimatedSquareMetersPerBunt.toFixed(4)} م²/بنط · الناتج التقديري لهذه الوردية: {(estimatedSquareMeters || 0).toFixed(2)} م² · المعادلة من ملف القصات.</p>
              ) : <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-400">بدون ملف قصة لن نحسب م² حتى لا نستخدم مسننًا غير مؤكد.</p>}
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">ساعات التشغيل الفعلية</label>
              <input
                type="number"
                step="0.5"
                value={operatingHours}
                onChange={(e) => setOperatingHours(Number(e.target.value))}
                min={0}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">التوقف (دقيقة) وسببه</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={downtimeMinutes}
                  onChange={(e) => setDowntimeMinutes(Number(e.target.value))}
                  min={0}
                  className="w-24 px-2 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
                />
                <select
                  value={downtimeReasonId}
                  onChange={(e) => setDowntimeReasonId(e.target.value)}
                  className="flex-1 px-2 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                >
                  <option value="">بدون توقف</option>
                  {data.downtimeReasons.map((r) => (
                    <option key={r.id} value={r.id}>{r.nameAr}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  طاقم الوردية (1 نساج + 2 مساعدين على الأقل؛ كل فرد يُسجل له كامل الإنتاج)
                </h4>
                {hasDuplicateCrew && <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">لا يمكن تسجيل نفس الموظف أكثر من مرة في طاقم الوردية.</p>}
                {crew.length > 0 && (
                  <p className="text-[11px] text-teal-700 dark:text-teal-400 font-mono tabular-nums mt-0.5">
                    إنتاج الوردية: {quantityForEachParticipant} بنط · يُسجل نفس العدد لكل مشارك
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={addCrewMember}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
              >
                + إضافة مشارك
              </button>
            </div>

            {crew.map((member, idx) => (
              <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs">
                <div className="md:col-span-2">
                  <select
                    value={member.participantRole}
                    onChange={(e) => {
                      const nextRole = e.target.value;
                      const usedByOthers = new Set(crew.filter((_, i) => i !== idx).map(item => item.employeeId).filter(Boolean));
                      const eligible = data.employees.filter((emp) => emp.roleType === nextRole && !usedByOthers.has(String(emp.id)));
                      setCrew((prev) => prev.map((c, i) => i === idx
                        ? { ...c, participantRole: nextRole, employeeId: eligible.some((emp) => String(emp.id) === c.employeeId) ? c.employeeId : (eligible[0] ? String(eligible[0].id) : '') }
                        : c));
                    }}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                  >
                    <option value="weaver">نساج</option>
                    <option value="assistant">مساعد</option>
                  </select>
                </div>
                <div className="md:col-span-5">
                  <select
                    value={member.employeeId}
                    onChange={(e) => setCrew((prev) => prev.map((c, i) => i === idx ? { ...c, employeeId: e.target.value } : c))}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                  >
                    <option value="">-- اختر {member.participantRole === 'weaver' ? 'النساج' : 'المساعد'} --</option>
                    {data.employees.filter((emp) => emp.roleType === member.participantRole && (String(emp.id) === member.employeeId || !crew.some((other, otherIndex) => otherIndex !== idx && other.employeeId === String(emp.id)))).map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.fullName}</option>
                    ))}
                  </select>
                  {data.employees.every((emp) => emp.roleType !== member.participantRole) && (
                    <p className="mt-1 text-[10px] text-amber-600">لا توجد أسماء مسجلة ضمن هذه الفئة.</p>
                  )}
                </div>
                <div className="md:col-span-2">
                  <input
                    type="number"
                    step="0.5"
                    value={member.hoursWorked}
                    onChange={(e) =>
                      setCrew((prev) => prev.map((c, i) => (i === idx ? { ...c, hoursWorked: Number(e.target.value) } : c)))
                    }
                    placeholder="ساعات أساسية قبل خصم التوقف"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
                  />
                </div>
                <div className="md:col-span-2">
                  <input
                    type="number"
                    step="0.5"
                    value={member.overtimeHours}
                    onChange={(e) =>
                      setCrew((prev) => prev.map((c, i) => (i === idx ? { ...c, overtimeHours: Number(e.target.value) } : c)))
                    }
                    placeholder="إضافي"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono"
                  />
                </div>
                <div className="md:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setCrew((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md cursor-pointer"
                    aria-label="إزالة مشارك"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="text-slate-500 dark:text-slate-400">
              {allCriteriaMet
                ? 'الشروط الأربعة مكتملة (1 نساج + 2 مساعدين بأسماء مختلفة) — سيُحفظ السجل بحالة "جاهز للاعتماد"'
                : 'الشروط غير مكتملة — سيُحفظ السجل كـ "مسودة" ولن يقبل الاعتماد'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white font-semibold rounded-lg cursor-pointer"
              >
                {saving ? 'جارٍ الحفظ...' : 'حفظ سجل الإنتاج'}
              </button>
            </div>
          </div>
        </form>
      )}

      {reversingId !== null && (
        <form
          onSubmit={handleReverse}
          className="bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-lg p-4 flex flex-col md:flex-row items-center gap-3 text-xs"
        >
          <span className="font-semibold text-red-800 dark:text-red-300 whitespace-nowrap">
            عكس وتصحيح السجل #{reversingId} (بدون حذف):
          </span>
          <input
            type="text"
            required
            value={correctionReason}
            onChange={(e) => setCorrectionReason(e.target.value)}
            placeholder="أدخل سبب الحركة العكسية الموثقة..."
            className="flex-1 w-full px-3 py-2 bg-white dark:bg-slate-950 border border-red-200 dark:border-red-800 rounded-md"
          />
          <div className="flex gap-2 shrink-0">
            <button
              type="submit"
              className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white font-semibold rounded-md cursor-pointer"
            >
              تأكيد العكس
            </button>
            <button
              type="button"
              onClick={() => setReversingId(null)}
              className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit text-xs">
        {[
          { k: 'all', label: 'الكل' },
          { k: 'ready_for_approval', label: 'جاهز للاعتماد' },
          { k: 'approved', label: 'المعتمد' },
          { k: 'draft', label: 'المسودات' },
          { k: 'duplicates', label: 'تنبيهات التكرار' },
          { k: 'reversed', label: 'المعكوسة' },
        ].map((tab) => (
          <button
            key={tab.k}
            type="button"
            onClick={() => setFilterStatus(tab.k)}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
              filterStatus === tab.k
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">السجل والتاريخ</th>
                <th className="py-2.5 px-4">الماكينة والوردية</th>
                <th className="py-2.5 px-4">الطلبية والصنف</th>
                <th className="py-2.5 px-4">الكمية والساعات</th>
                <th className="py-2.5 px-4">نفس كمية البنط لكل فرد</th>
                <th className="py-2.5 px-4">الحالة والشروط</th>
                <th className="py-2.5 px-4">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {filteredEntries.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 align-top">
                  <td className="py-3 px-4">
                    <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {entry.entryNumber}
                    </div>
                    {entry.isHistoricalImport && <div className="text-[10px] text-indigo-700 dark:text-indigo-300 mt-1">سجل تاريخي مستورد · معتمد</div>}
                    <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                      {entry.productionDate}
                    </div>
                    {entry.isDuplicateCandidate && (
                      <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                        تكرار ({entry.duplicateGroupKey})
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-mono tabular-nums font-medium">ماكينة {entry.machineNumber}</div>
                    <div className="text-[11px] text-slate-500">{entry.shiftName}</div>
                    {entry.storyFileName && <div className="mt-1 text-[10px] text-teal-700 dark:text-teal-400">{entry.storyFileName} · مسنن {entry.operatingGear} / الرسم {entry.drawingGear}</div>}
                    {entry.squareMetersPerBunt && <div className="text-[10px] text-indigo-700 dark:text-indigo-300">{(entry.quantityProduced * entry.squareMetersPerBunt).toFixed(2)} م² محسوبة</div>}
                  </td>
                  <td className="py-3 px-4">
                    {entry.orderNumber ? (
                      <>
                        <div className="font-mono tabular-nums text-teal-700 dark:text-teal-400 font-medium">
                          {entry.orderNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">{entry.productName}</div>
                      </>
                    ) : (
                      <span className="text-red-600 text-[11px]">غير مربوط بطلبية</span>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    <div className="font-semibold">
                      {entry.quantityProduced} {entry.unit}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      تشغيل {entry.operatingHours}س · توقف {entry.downtimeMinutes}د
                    </div>
                  </td>
                  <td className="py-3 px-4 space-y-1">
                    {entry.participants.length === 0 ? (
                      <span className="text-red-600 text-[11px]">لم يُحدد طاقم</span>
                    ) : (
                      entry.participants.map((p) => (
                        <div key={p.id} className="text-[11px] text-slate-700 dark:text-slate-300">
                          <span className="font-medium">{p.employeeName}</span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="font-mono tabular-nums">
                            {p.attributedBunt} بنط كامل
                            {p.attributedSquareMeters > 0 ? ' · ' + p.attributedSquareMeters.toFixed(2) + ' م²' : ''}
                          </span>
                        </div>
                      ))
                    )}
                  </td>
                  <td className="py-3 px-4 space-y-1">
                    <StatusLabel status={entry.status} />
                    <div className="text-[10px] text-slate-500">
                      {[
                        entry.criteria.hasQuantity ? 'كمية ✓' : 'كمية ✗',
                        entry.criteria.hasOrderLink ? 'طلبية ✓' : 'طلبية ✗',
                        entry.criteria.hasCrew ? (entry.isHistoricalImport && entry.participants.length === 0 ? 'بدون طاقم بالملف ✓' : 'طاقم ✓') : 'طاقم ✗',
                        entry.criteria.hasHours ? 'ساعات ✓' : 'ساعات ✗',
                      ].join(' · ')}
                    </div>
                    {entry.correctionReason && (
                      <div className="text-[11px] text-red-600">السبب: {entry.correctionReason}</div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      {entry.status === 'ready_for_approval' && hasPermission('production.approve') && (
                        <button
                          type="button"
                          onClick={() => handleApprove(entry.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>اعتماد</span>
                        </button>
                      )}
                      {entry.status !== 'reversed' && hasPermission('production.update') && (
                        <button
                          type="button"
                          onClick={() => setReversingId(entry.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>عكس</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
