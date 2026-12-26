import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner, LoadingRows, PageHeader, StatusLabel } from '../components/UiPrimitives.tsx';

interface MachineDraft {
  nameAr: string;
  model: string;
  status: string;
  maxWidthCm: number | null;
  speed: number | null;
  speedUnit: string;
  reedSpec: string;
  pickRatio: number | null;
  targetBuntPerHour: number | null;
  gearSpec: string;
  colorNames: string[];
  notes: string;
}

interface MachinesPayload {
  machines: Array<{ id: number; machineNumber: string; nameAr: string; model: string; status: string; maxWidthCm: number | null; speed: number | null; speedUnit: string; reedSpec: string; pickRatio: number | null; targetBuntPerHour: number | null; gearSpec: string; colorNames?: string[]; notes: string }>;
  shifts: Array<{ id: number; code: string; nameAr: string; durationHours: number; targetBunt: number; startTime: string; endTime: string }>;
  downtimeReasons: Array<{ id: number; code: string; nameAr: string; category: string }>;
}

export function MachinesShiftsView() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<MachinesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newReason, setNewReason] = useState('');
  const [newCategory, setNewCategory] = useState('mechanical');
  const [machineDrafts, setMachineDrafts] = useState<Record<number, MachineDraft>>({});
  const [savingMachineId, setSavingMachineId] = useState<number | null>(null);
  const [editingMachineId, setEditingMachineId] = useState<number | null>(null);
  const [editingShiftId, setEditingShiftId] = useState<number | null>(null);
  const [editingReasonId, setEditingReasonId] = useState<number | null>(null);
  const [showAddMachine, setShowAddMachine] = useState(false);
  const [newMachine, setNewMachine] = useState({ machineNumber: '', nameAr: '', model: 'نول سجاد صناعي', maxWidthCm: '400', speed: '', speedUnit: 'لفة/دقيقة', reedSpec: '', pickRatio: '', targetBuntPerHour: '', gearSpec: '', colorNames: ['', '', '', '', '', '', '', ''] });
  const [showAddShift, setShowAddShift] = useState(false);
  const [newShift, setNewShift] = useState({ code: '', nameAr: '', durationHours: '8', targetBunt: '36', startTime: '08:00', endTime: '16:00' });
  const [shiftDrafts, setShiftDrafts] = useState<Record<number, { code: string; nameAr: string; durationHours: number; targetBunt: number; startTime: string; endTime: string; isActive: boolean }>>({});
  const [reasonDrafts, setReasonDrafts] = useState<Record<number, { nameAr: string; category: string; isActive: boolean }>>({});
  const [maintenanceRecords, setMaintenanceRecords] = useState<Array<{ id:number; machineId:number; machineNumber:string; recordType:string; category:string; status:string; reportedAt:string; startedAt:string|null; completedAt:string|null; description:string; actionTaken:string; spareParts:string; downtimeMinutes:number }>>([]);
  const [maintenanceDraft, setMaintenanceDraft] = useState({ machineId:'', recordType:'breakdown', category:'mechanical', description:'', downtimeMinutes:'0', actionTaken:'', spareParts:'' });
  const [maintenanceLoading, setMaintenanceLoading] = useState(false);
  const [maintenanceError, setMaintenanceError] = useState<string|null>(null);
  const [maintenanceSchedules, setMaintenanceSchedules] = useState<Array<{id:number;machineId:number;machineNumber:string;title:string;category:string;intervalDays:number;lastCompletedAt:string|null;nextDueAt:string;notes:string;isActive:boolean}>>([]);
  const [scheduleDraft, setScheduleDraft] = useState({machineId:'',title:'',category:'mechanical',intervalDays:'30',nextDueAt:new Date(Date.now()+30*86400000).toISOString().slice(0,10),notes:''});



  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<MachinesPayload>('/api/machines');
      setData(res);
      setShiftDrafts(Object.fromEntries(res.shifts.map(sh => [sh.id, { code: sh.code, nameAr: sh.nameAr, durationHours: sh.durationHours, targetBunt: sh.targetBunt, startTime: sh.startTime, endTime: sh.endTime, isActive: (sh as any).isActive !== false }])));
      setReasonDrafts(Object.fromEntries(res.downtimeReasons.map(r => [r.id, { nameAr: r.nameAr, category: r.category, isActive: (r as any).isActive !== false }])));
      setMachineDrafts(Object.fromEntries(res.machines.map((m) => [m.id, {
        nameAr: m.nameAr ?? '',
        model: m.model ?? '',
        status: m.status,
        maxWidthCm: m.maxWidthCm == null ? null : Number(m.maxWidthCm),
        speed: m.speed == null ? null : Number(m.speed),
        speedUnit: m.speedUnit ?? '',
        reedSpec: m.reedSpec ?? '',
        pickRatio: m.pickRatio == null ? null : Number(m.pickRatio),
        targetBuntPerHour: m.targetBuntPerHour == null ? null : Number(m.targetBuntPerHour),
        gearSpec: m.gearSpec ?? '',
        colorNames: Array.isArray(m.colorNames) ? m.colorNames.slice(0, 8) : ['', '', '', '', '', '', '', ''],
        notes: m.notes ?? '',
      }])));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الماكينات والورديات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);




  const loadMaintenance = async () => {
    try {
      setMaintenanceLoading(true);
      const result = await apiFetch<{ records: typeof maintenanceRecords }>('/api/machine-maintenance');
      setMaintenanceRecords(result.records || []);
    } catch (err) {
      setMaintenanceError(err instanceof Error ? err.message : 'تعذر تحميل سجل الصيانة');
    } finally { setMaintenanceLoading(false); }
  };

  useEffect(() => { loadMaintenance(); }, []);

  const loadMaintenanceSchedules = async () => {
    try {
      const result = await apiFetch<{ schedules: typeof maintenanceSchedules }>('/api/machine-maintenance-schedules');
      setMaintenanceSchedules(result.schedules || []);
    } catch (err) { setMaintenanceError(err instanceof Error ? err.message : 'تعذر تحميل خطط الصيانة الوقائية'); }
  };
  useEffect(() => { loadMaintenanceSchedules(); }, []);

  const createMaintenanceSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setMaintenanceError(null);
      await apiFetch('/api/machine-maintenance-schedules', {method:'POST',body:JSON.stringify({...scheduleDraft,machineId:Number(scheduleDraft.machineId),intervalDays:Number(scheduleDraft.intervalDays),nextDueAt:new Date(scheduleDraft.nextDueAt+'T09:00:00').toISOString()})});
      setScheduleDraft({machineId:'',title:'',category:'mechanical',intervalDays:'30',nextDueAt:new Date(Date.now()+30*86400000).toISOString().slice(0,10),notes:''});
      await loadMaintenanceSchedules();
    } catch(err) { setMaintenanceError(err instanceof Error ? err.message : 'تعذر حفظ خطة الصيانة'); }
  };

  const updateMaintenanceSchedule = async (id:number, patch:Record<string,unknown>) => {
    try {
      setMaintenanceError(null);
      await apiFetch('/api/machine-maintenance-schedules/'+id,{method:'PATCH',body:JSON.stringify(patch)});
      await loadMaintenanceSchedules();
    } catch(err) { setMaintenanceError(err instanceof Error ? err.message : 'تعذر تحديث خطة الصيانة'); }
  };

  const editMaintenanceSchedule = async (row: typeof maintenanceSchedules[number]) => {
    const title = window.prompt('اسم مهمة الصيانة', row.title);
    if (title === null) return;
    const interval = window.prompt('تكرار الصيانة بالأيام', String(row.intervalDays));
    if (interval === null) return;
    const due = window.prompt('موعد الاستحقاق القادم (YYYY-MM-DD)', new Date(row.nextDueAt).toISOString().slice(0,10));
    if (due === null) return;
    const intervalDays = Number(interval);
    if (!title.trim() || !Number.isInteger(intervalDays) || intervalDays < 1 || !/^\\d{4}-\\d{2}-\\d{2}$/.test(due) || Number.isNaN(new Date(due+'T09:00:00').getTime())) {
      setMaintenanceError('راجع اسم الخطة والتكرار والتاريخ المدخل.');
      return;
    }
    await updateMaintenanceSchedule(row.id,{title:title.trim(),intervalDays,nextDueAt:new Date(due+'T09:00:00').toISOString()});
  };

  const completeMaintenanceSchedule = async (id:number) => {
    try {
      setMaintenanceError(null);
      await apiFetch('/api/machine-maintenance-schedules/'+id+'/complete',{method:'POST',body:JSON.stringify({downtimeMinutes:0})});
      await Promise.all([loadMaintenanceSchedules(),loadMaintenance()]);
    } catch(err) { setMaintenanceError(err instanceof Error ? err.message : 'تعذر تسجيل تنفيذ الصيانة'); }
  };


  const createMaintenanceRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setMaintenanceError(null);
      await apiFetch('/api/machine-maintenance', { method:'POST', body:JSON.stringify({ ...maintenanceDraft, machineId:Number(maintenanceDraft.machineId), downtimeMinutes:Number(maintenanceDraft.downtimeMinutes) }) });
      setMaintenanceDraft({ machineId:'', recordType:'breakdown', category:'mechanical', description:'', downtimeMinutes:'0', actionTaken:'', spareParts:'' });
      await loadMaintenance();
    } catch (err) { setMaintenanceError(err instanceof Error ? err.message : 'تعذر تسجيل العطل'); }
  };

  const updateMaintenanceStatus = async (id:number, status:string) => {
    try {
      await apiFetch('/api/machine-maintenance/'+id, { method:'PATCH', body:JSON.stringify({ status, ...(status === 'in_progress' ? { startedAt:new Date().toISOString() } : {}), ...(status === 'resolved' ? { completedAt:new Date().toISOString() } : {}) }) });
      await loadMaintenance();
    } catch (err) { setMaintenanceError(err instanceof Error ? err.message : 'تعذر تحديث حالة العطل'); }
  };


  const addMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/machines', { method: 'POST', body: JSON.stringify({ ...newMachine, maxWidthCm: Number(newMachine.maxWidthCm), speed: newMachine.speed === '' ? null : Number(newMachine.speed) }) });
      setNewMachine({ machineNumber: '', nameAr: '', model: 'نول سجاد صناعي', maxWidthCm: '400', speed: '', speedUnit: 'لفة/دقيقة', reedSpec: '', pickRatio: '', targetBuntPerHour: '', gearSpec: '', colorNames: ['', '', '', '', '', '', '', ''] });
      setShowAddMachine(false);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر إضافة الماكينة'); }
  };

  const addShift = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/shifts', { method: 'POST', body: JSON.stringify({ ...newShift, durationHours: Number(newShift.durationHours), targetBunt: Number(newShift.targetBunt) }) });
      setNewShift({ code: '', nameAr: '', durationHours: '8', targetBunt: '36', startTime: '08:00', endTime: '16:00' });
      setShowAddShift(false);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر إضافة الوردية'); }
  };

  const updateMachine = async (id: number) => {
    const draft = machineDrafts[id];
    if (!draft) return;
    try {
      setSavingMachineId(id);
      await apiFetch(`/api/machines/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(draft),
      });
      setEditingMachineId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث بيانات الماكينة');
    } finally {
      setSavingMachineId(null);
    }
  };

  const changeMachineDraft = <K extends keyof MachineDraft>(id: number, key: K, value: MachineDraft[K]) => {
    setMachineDrafts((current) => ({
      ...current,
      [id]: { ...current[id], [key]: value },
    }));
  };

  const updateShiftTarget = async (id: number) => {
    try {
      await apiFetch(`/api/shifts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(shiftDrafts[id]),
      });
      setEditingShiftId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الوردية');
    }
  };

  const saveReason = async (id: number) => {
    try {
      await apiFetch(`/api/downtime-reasons/${id}`, { method: 'PATCH', body: JSON.stringify(reasonDrafts[id]) });
      setEditingReasonId(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر تعديل سبب التوقف'); }
  };

  const addReason = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/downtime-reasons', {
        method: 'POST',
        body: JSON.stringify({ nameAr: newReason, category: newCategory }),
      });
      setNewReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة سبب التوقف');
    }
  };

  if (loading) return <LoadingRows cols={5} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="الماكينات والورديات وأسباب التوقف"
        subtitle="إدارة السرعة والمشط ونسبة الطرح والمستهدف بنط/ساعة لكل ماكينة، بالإضافة إلى الورديات وأسباب التوقف"
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {hasPermission('machines.manage') && <div className="flex justify-end"><button type="button" onClick={() => setShowAddMachine(v => !v)} className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg">{showAddMachine ? 'إلغاء' : 'إضافة ماكينة'}</button></div>}
      {showAddMachine && <form onSubmit={addMachine} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <input required placeholder="رقم الماكينة" value={newMachine.machineNumber} onChange={e=>setNewMachine(v=>({...v,machineNumber:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <input required placeholder="اسم الماكينة" value={newMachine.nameAr} onChange={e=>setNewMachine(v=>({...v,nameAr:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <input placeholder="الموديل" value={newMachine.model} onChange={e=>setNewMachine(v=>({...v,model:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <input type="number" min="1" placeholder="عرض النول سم" value={newMachine.maxWidthCm} onChange={e=>setNewMachine(v=>({...v,maxWidthCm:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <input type="number" min="0" step="any" placeholder="السرعة" value={newMachine.speed} onChange={e=>setNewMachine(v=>({...v,speed:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <input placeholder="وحدة السرعة" value={newMachine.speedUnit} onChange={e=>setNewMachine(v=>({...v,speedUnit:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <input placeholder="المشط" value={newMachine.reedSpec} onChange={e=>setNewMachine(v=>({...v,reedSpec:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <input type="number" min="0.0001" step="any" placeholder="نسبة الطرح" value={newMachine.pickRatio} onChange={e=>setNewMachine(v=>({...v,pickRatio:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <input type="number" min="0.0001" step="any" placeholder="مستهدف بنط/ساعة" value={newMachine.targetBuntPerHour} onChange={e=>setNewMachine(v=>({...v,targetBuntPerHour:e.target.value}))} className="p-2 border rounded-md bg-transparent" />
        <div className="col-span-2 md:col-span-4 grid grid-cols-2 md:grid-cols-4 gap-2 border rounded-md p-3"><p className="col-span-full font-semibold">ألوان الماكينة (8 ألوان)</p>{Array.from({length:8},(_,i)=><label key={i} className="space-y-1">اللون {i+1}<input value={newMachine.colorNames[i] || ''} onChange={e=>setNewMachine(v=>({...v,colorNames:v.colorNames.map((x,j)=>j===i?e.target.value:x)}))} className="w-full p-2 border rounded-md bg-transparent" /></label>)}</div>
        <div className="col-span-2 md:col-span-4 flex justify-end"><button className="px-4 py-2 bg-teal-700 text-white rounded-md">حفظ الماكينة</button></div>
      </form>}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">بيانات ماكينات النسج</h2>
          <p className="text-[11px] text-slate-500 mt-1">يمكن لمدير النظام تعديل المواصفات الفنية والحالة من نفس الجدول</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1400px] text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3">الرقم</th>
                <th className="py-2.5 px-3">اسم الماكينة</th>
                <th className="py-2.5 px-3">الموديل</th>
                <th className="py-2.5 px-3">عرض النول (سم)</th>
                <th className="py-2.5 px-3">السرعة</th>
                <th className="py-2.5 px-3">وحدة السرعة</th>
                <th className="py-2.5 px-3">المشط</th>
                <th className="py-2.5 px-3">نسبة الطرح</th>
                <th className="py-2.5 px-3">مستهدف بنط/ساعة</th>
                <th className="py-2.5 px-3">ألوان الماكينة (8)</th>
                <th className="py-2.5 px-3">الحالة</th>
                {hasPermission('machines.manage') && <th className="py-2.5 px-3">الإجراء</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {data.machines.map((m) => {
                const draft = machineDrafts[m.id];
                const inputClass = "w-full min-w-[85px] px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md";
                return (
                  <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-mono tabular-nums font-bold">{m.machineNumber}</td>
                    {hasPermission('machines.manage') && editingMachineId === m.id && draft ? (
                      <>
                        <td className="py-2 px-3"><input aria-label={`اسم ماكينة ${m.machineNumber}`} className={inputClass} value={draft.nameAr} onChange={(e) => changeMachineDraft(m.id, 'nameAr', e.target.value)} /></td>
                        <td className="py-2 px-3"><input aria-label={`موديل ماكينة ${m.machineNumber}`} className={inputClass} value={draft.model} onChange={(e) => changeMachineDraft(m.id, 'model', e.target.value)} /></td>
                        <td className="py-2 px-3"><input aria-label={`عرض ماكينة ${m.machineNumber}`} type="number" min="1" className={inputClass} value={draft.maxWidthCm ?? ''} onChange={(e) => changeMachineDraft(m.id, 'maxWidthCm', e.target.value === '' ? null : Number(e.target.value))} /></td>
                        <td className="py-2 px-3"><input aria-label={`سرعة ماكينة ${m.machineNumber}`} type="number" min="0" step="any" className={inputClass} value={draft.speed ?? ''} onChange={(e) => changeMachineDraft(m.id, 'speed', e.target.value === '' ? null : Number(e.target.value))} /></td>
                        <td className="py-2 px-3"><input aria-label={`وحدة سرعة ماكينة ${m.machineNumber}`} className={inputClass} value={draft.speedUnit} onChange={(e) => changeMachineDraft(m.id, 'speedUnit', e.target.value)} placeholder="لفة/دقيقة" /></td>
                        <td className="py-2 px-3"><input aria-label={`مشط ماكينة ${m.machineNumber}`} className={inputClass} value={draft.reedSpec} onChange={(e) => changeMachineDraft(m.id, 'reedSpec', e.target.value)} /></td>
                        <td className="py-2 px-3"><input aria-label={`نسبة الطرح للماكينة ${m.machineNumber}`} type="number" min="0.0001" step="any" className={inputClass} value={draft.pickRatio ?? ''} onChange={(e) => changeMachineDraft(m.id, 'pickRatio', e.target.value === '' ? null : Number(e.target.value))} /></td>
                        <td className="py-2 px-3"><input aria-label={`مستهدف البنط في الساعة للماكينة ${m.machineNumber}`} type="number" min="0.0001" step="any" className={inputClass} value={draft.targetBuntPerHour ?? ''} onChange={(e) => changeMachineDraft(m.id, 'targetBuntPerHour', e.target.value === '' ? null : Number(e.target.value))} /></td>
                        <td className="py-2 px-3"><div className="grid grid-cols-2 gap-1 min-w-[220px]">{Array.from({length:8},(_,i)=><input key={i} aria-label={`اللون ${i+1} للماكينة ${m.machineNumber}`} placeholder={`لون ${i+1}`} className={inputClass} value={draft.colorNames[i] || ''} onChange={e=>changeMachineDraft(m.id,'colorNames',draft.colorNames.map((x,j)=>j===i?e.target.value:x))} />)}</div></td>
                        <td className="py-2 px-3">
                          <select value={draft.status} onChange={(e) => changeMachineDraft(m.id, 'status', e.target.value)} className={inputClass}>
                            <option value="active">نشطة</option>
                            <option value="inactive">غير نشطة</option>
                            <option value="maintenance">صيانة</option>
                          </select>
                        </td>
                        <td className="py-2 px-3 flex items-center gap-2">
                          <button type="button" disabled={savingMachineId === m.id} onClick={() => updateMachine(m.id)} className="px-3 py-1.5 bg-teal-700 disabled:opacity-50 text-white rounded-md font-semibold cursor-pointer">
                            {savingMachineId === m.id ? 'جارٍ الحفظ' : 'حفظ'}
                          </button>
                          <button type="button" disabled={savingMachineId === m.id} onClick={() => setEditingMachineId(null)} className="px-3 py-1.5 border rounded-md">إلغاء</button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2 px-3">{m.nameAr}</td>
                        <td className="py-2 px-3">{m.model || '—'}</td>
                        <td className="py-2 px-3 tabular-nums">{m.maxWidthCm ?? '—'}</td>
                        <td className="py-2 px-3 tabular-nums">{m.speed ?? '—'}</td>
                        <td className="py-2 px-3">{m.speedUnit || '—'}</td>
                        <td className="py-2 px-3">{m.reedSpec || '—'}</td>
                        <td className="py-2 px-3 tabular-nums">{m.pickRatio ?? '—'}</td>
                        <td className="py-2 px-3 tabular-nums">{m.targetBuntPerHour ?? '—'}</td>
                        <td className="py-2 px-3">{(m.colorNames || []).filter(Boolean).map((name,i)=><div key={i}>{i+1}. {name}</div>)}</td>
                        <td className="py-2 px-3"><StatusLabel status={m.status} /></td>
                        {hasPermission('machines.manage') && <td className="py-2 px-3"><button type="button" onClick={() => setEditingMachineId(m.id)} className="px-3 py-1.5 border border-teal-600 text-teal-700 rounded-md">تعديل</button></td>}
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">إعدادات الورديات</h2>
            {hasPermission('shifts.manage') && <button type="button" onClick={()=>setShowAddShift(v=>!v)} className="px-3 py-1.5 bg-teal-700 text-white rounded-md">{showAddShift ? 'إلغاء' : 'إضافة وردية'}</button>}
          </div>
          {showAddShift && <form onSubmit={addShift} className="p-4 grid grid-cols-2 gap-2 text-xs border-b">
            <input required placeholder="الكود" value={newShift.code} onChange={e=>setNewShift(v=>({...v,code:e.target.value}))} className="p-2 border rounded-md bg-transparent"/>
            <input required placeholder="اسم الوردية" value={newShift.nameAr} onChange={e=>setNewShift(v=>({...v,nameAr:e.target.value}))} className="p-2 border rounded-md bg-transparent"/>
            <input required type="number" min="1" step="any" placeholder="عدد الساعات" value={newShift.durationHours} onChange={e=>setNewShift(v=>({...v,durationHours:e.target.value}))} className="p-2 border rounded-md bg-transparent"/>
            <input required type="number" min="0" step="any" placeholder="مستهدف البنط" value={newShift.targetBunt} onChange={e=>setNewShift(v=>({...v,targetBunt:e.target.value}))} className="p-2 border rounded-md bg-transparent"/>
            <input required type="time" value={newShift.startTime} onChange={e=>setNewShift(v=>({...v,startTime:e.target.value}))} className="p-2 border rounded-md bg-transparent"/>
            <input required type="time" value={newShift.endTime} onChange={e=>setNewShift(v=>({...v,endTime:e.target.value}))} className="p-2 border rounded-md bg-transparent"/>
            <button className="col-span-2 px-4 py-2 bg-teal-700 text-white rounded-md">حفظ الوردية</button>
          </form>}
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.shifts.map((sh) => (
              <div key={sh.id} className="p-4 flex items-center justify-between gap-4">
                {hasPermission('shifts.manage') && editingShiftId === sh.id ? <div className="grid grid-cols-2 md:grid-cols-6 gap-2 flex-1">
                  <input aria-label="كود الوردية" value={shiftDrafts[sh.id]?.code ?? sh.code} onChange={e=>setShiftDrafts(v=>({...v,[sh.id]:{...v[sh.id],code:e.target.value}}))} className="p-2 border rounded bg-transparent"/>
                  <input aria-label="اسم الوردية" value={shiftDrafts[sh.id]?.nameAr ?? sh.nameAr} onChange={e=>setShiftDrafts(v=>({...v,[sh.id]:{...v[sh.id],nameAr:e.target.value}}))} className="p-2 border rounded bg-transparent"/>
                  <input aria-label="مدة الوردية" type="number" min="1" step="any" value={shiftDrafts[sh.id]?.durationHours ?? sh.durationHours} onChange={e=>setShiftDrafts(v=>({...v,[sh.id]:{...v[sh.id],durationHours:Number(e.target.value)}}))} className="p-2 border rounded bg-transparent"/>
                  <input aria-label="مستهدف البنط" type="number" min="0" value={shiftDrafts[sh.id]?.targetBunt ?? sh.targetBunt} onChange={e=>setShiftDrafts(v=>({...v,[sh.id]:{...v[sh.id],targetBunt:Number(e.target.value)}}))} className="p-2 border rounded bg-transparent"/>
                  <input aria-label="بداية الوردية" type="time" value={shiftDrafts[sh.id]?.startTime ?? sh.startTime} onChange={e=>setShiftDrafts(v=>({...v,[sh.id]:{...v[sh.id],startTime:e.target.value}}))} className="p-2 border rounded bg-transparent"/>
                  <input aria-label="نهاية الوردية" type="time" value={shiftDrafts[sh.id]?.endTime ?? sh.endTime} onChange={e=>setShiftDrafts(v=>({...v,[sh.id]:{...v[sh.id],endTime:e.target.value}}))} className="p-2 border rounded bg-transparent"/>
                  <div className="col-span-2 md:col-span-6 flex items-center justify-between"><label className="flex items-center gap-2"><input type="checkbox" checked={shiftDrafts[sh.id]?.isActive ?? true} onChange={e=>setShiftDrafts(v=>({...v,[sh.id]:{...v[sh.id],isActive:e.target.checked}}))}/> مفعلة</label><div className="flex gap-2"><button type="button" onClick={()=>updateShiftTarget(sh.id)} className="px-3 py-1.5 bg-teal-700 text-white rounded">حفظ</button><button type="button" onClick={()=>setEditingShiftId(null)} className="px-3 py-1.5 border rounded">إلغاء</button></div></div>
                </div> : <div className="flex flex-1 items-center justify-between gap-2"><div><div className="font-semibold">{sh.nameAr}</div><div className="text-slate-500">{sh.startTime} – {sh.endTime} · {sh.durationHours} ساعة · مستهدف {sh.targetBunt}</div></div>{hasPermission('shifts.manage') && <button type="button" onClick={()=>setEditingShiftId(sh.id)} className="px-3 py-1.5 border border-teal-600 text-teal-700 rounded">تعديل</button>}</div>}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">أسباب التوقف المعتمدة</h2>
          </div>
          {hasPermission('machines.manage') && (
            <form onSubmit={addReason} className="p-4 border-b border-slate-100 dark:border-slate-800 flex gap-2 text-xs">
              <input
                type="text"
                required
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                placeholder="إضافة سبب توقف..."
                className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              >
                <option value="mechanical">ميكانيكي</option>
                <option value="electrical">كهربائي</option>
                <option value="yarn">خيوط</option>
                <option value="changeover">تغيير تصميم</option>
              </select>
              <button type="submit" className="px-3 py-1.5 bg-teal-700 text-white rounded-md font-semibold cursor-pointer">
                إضافة
              </button>
            </form>
          )}
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.downtimeReasons.map((r) => (
              <div key={r.id} className="px-4 py-2.5 flex flex-wrap items-center gap-2">
                {hasPermission('machines.manage') && editingReasonId === r.id ? <>
                  <input value={reasonDrafts[r.id]?.nameAr ?? r.nameAr} onChange={e=>setReasonDrafts(v=>({...v,[r.id]:{...v[r.id],nameAr:e.target.value}}))} className="flex-1 min-w-32 p-2 border rounded bg-transparent"/>
                  <select value={reasonDrafts[r.id]?.category ?? r.category} onChange={e=>setReasonDrafts(v=>({...v,[r.id]:{...v[r.id],category:e.target.value}}))} className="p-2 border rounded bg-transparent"><option value="mechanical">ميكانيكي</option><option value="electrical">كهربائي</option><option value="yarn">خيوط</option><option value="changeover">تغيير تصميم</option></select>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={reasonDrafts[r.id]?.isActive ?? true} onChange={e=>setReasonDrafts(v=>({...v,[r.id]:{...v[r.id],isActive:e.target.checked}}))}/> نشط</label>
                  <button type="button" onClick={()=>saveReason(r.id)} className="px-2 py-1 bg-teal-700 text-white rounded">حفظ</button><button type="button" onClick={()=>setEditingReasonId(null)} className="px-2 py-1 border rounded">إلغاء</button>
                </> : <><span className="flex-1">{r.nameAr}</span><span className="font-mono text-[11px] text-slate-500">{r.code} · {r.category}</span>{hasPermission('machines.manage') && <button type="button" onClick={()=>setEditingReasonId(r.id)} className="px-2 py-1 border border-teal-600 text-teal-700 rounded">تعديل</button>}</>}
              </div>
            ))}
          </div>
        </div>
      <section className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-6">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div><h2 className="text-base font-bold">سجل الأعطال والصيانة</h2><p className="text-xs text-slate-500 mt-1">تسجيل الأعطال والصيانة الوقائية ومتابعة حالة الإصلاح لكل ماكينة.</p></div>
          <span className="text-xs rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1">{maintenanceRecords.filter(r=>r.status==='open'||r.status==='in_progress').length} بلاغ مفتوح</span>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold">جدول الصيانة الوقائية</h3><p className="text-[11px] text-slate-500 mt-1">حدد المهمة ودورية تكرارها وموعد الاستحقاق؛ عند تسجيل التنفيذ يُنشأ سجل صيانة تلقائي ويتحدد الموعد التالي.</p></div><div className="flex gap-2 text-[11px]"><span className="rounded-full px-2 py-1 bg-rose-100 text-rose-700">{maintenanceSchedules.filter(x=>x.isActive&&new Date(x.nextDueAt).getTime()<Date.now()).length} متأخرة</span><span className="rounded-full px-2 py-1 bg-amber-100 text-amber-800">{maintenanceSchedules.filter(x=>x.isActive&&new Date(x.nextDueAt).getTime()>=Date.now()&&new Date(x.nextDueAt).getTime()<Date.now()+7*86400000).length} خلال 7 أيام</span></div></div>
          {hasPermission('machines.manage') && <form onSubmit={createMaintenanceSchedule} className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
            <select required value={scheduleDraft.machineId} onChange={e=>setScheduleDraft(v=>({...v,machineId:e.target.value}))} className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"><option value="">اختر الماكينة</option>{data.machines.map(m=><option key={m.id} value={m.id}>{m.machineNumber} · {m.nameAr}</option>)}</select>
            <input required value={scheduleDraft.title} onChange={e=>setScheduleDraft(v=>({...v,title:e.target.value}))} placeholder="اسم مهمة الصيانة (مثال: تشحيم وفحص)" className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"/>
            <select value={scheduleDraft.category} onChange={e=>setScheduleDraft(v=>({...v,category:e.target.value}))} className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"><option value="mechanical">ميكانيكي</option><option value="electrical">كهربائي</option><option value="operational">تشغيلي</option><option value="other">أخرى</option></select>
            <label className="space-y-1">تكرار الصيانة بالأيام<input required type="number" min="1" step="1" value={scheduleDraft.intervalDays} onChange={e=>setScheduleDraft(v=>({...v,intervalDays:e.target.value}))} className="w-full p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"/></label>
            <label className="space-y-1">موعد الاستحقاق القادم<input required type="date" value={scheduleDraft.nextDueAt} onChange={e=>setScheduleDraft(v=>({...v,nextDueAt:e.target.value}))} className="w-full p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"/></label>
            <input value={scheduleDraft.notes} onChange={e=>setScheduleDraft(v=>({...v,notes:e.target.value}))} placeholder="ملاحظات (اختياري)" className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"/>
            <div className="md:col-span-3 flex justify-end"><button type="submit" className="px-4 py-2 rounded-lg bg-teal-700 text-white font-semibold">إضافة خطة صيانة</button></div>
          </form>}
          <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-right text-xs"><thead><tr className="border-b dark:border-slate-800 text-slate-500"><th className="p-2">الماكينة</th><th className="p-2">مهمة الصيانة</th><th className="p-2">التصنيف</th><th className="p-2">كل (يوم)</th><th className="p-2">آخر تنفيذ</th><th className="p-2">الموعد القادم</th><th className="p-2">الحالة</th><th className="p-2">الإجراء</th></tr></thead><tbody className="divide-y dark:divide-slate-800">{maintenanceSchedules.map(row=>{const due=new Date(row.nextDueAt);const overdue=row.isActive&&due.getTime()<Date.now();const soon=row.isActive&&!overdue&&due.getTime()<Date.now()+7*86400000;return <tr key={row.id}><td className="p-2 font-semibold">{row.machineNumber}</td><td className="p-2">{row.title}</td><td className="p-2">{({mechanical:'ميكانيكي',electrical:'كهربائي',operational:'تشغيلي',other:'أخرى'} as Record<string,string>)[row.category]||row.category}</td><td className="p-2">{row.intervalDays}</td><td className="p-2">{row.lastCompletedAt?new Date(row.lastCompletedAt).toLocaleDateString('ar-EG'):'لم تنفذ بعد'}</td><td className="p-2">{due.toLocaleDateString('ar-EG')}</td><td className="p-2">{!row.isActive?'متوقفة':overdue?<span className="text-rose-600 font-bold">متأخرة</span>:soon?<span className="text-amber-600 font-semibold">قريبة</span>:'في الموعد'}</td><td className="p-2"><div className="flex flex-wrap gap-1">{hasPermission('machines.manage')&&<><button type="button" onClick={()=>editMaintenanceSchedule(row)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700">تعديل</button><button type="button" onClick={()=>updateMaintenanceSchedule(row.id,{isActive:!row.isActive})} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700">{row.isActive?'إيقاف':'تفعيل'}</button>{row.isActive&&<button type="button" onClick={()=>completeMaintenanceSchedule(row.id)} className="px-2 py-1 rounded bg-teal-700 text-white">تم التنفيذ</button>}</>}</div></td></tr>})}{!maintenanceSchedules.length&&<tr><td colSpan={8} className="p-4 text-center text-slate-500">لا توجد خطط وقائية بعد.</td></tr>}</tbody></table></div>
        </div>

                {maintenanceError && <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">{maintenanceError}</div>}
        {hasPermission('machines.manage') && <form onSubmit={createMaintenanceRecord} className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
          <select required value={maintenanceDraft.machineId} onChange={e=>setMaintenanceDraft(v=>({...v,machineId:e.target.value}))} className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"><option value="">اختر الماكينة</option>{data.machines.map(m=><option key={m.id} value={m.id}>{m.machineNumber} · {m.nameAr}</option>)}</select>
          <select value={maintenanceDraft.recordType} onChange={e=>setMaintenanceDraft(v=>({...v,recordType:e.target.value}))} className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"><option value="breakdown">بلاغ عطل</option><option value="preventive">صيانة وقائية</option><option value="inspection">فحص دوري</option></select>
          <select value={maintenanceDraft.category} onChange={e=>setMaintenanceDraft(v=>({...v,category:e.target.value}))} className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"><option value="mechanical">ميكانيكي</option><option value="electrical">كهربائي</option><option value="operational">تشغيلي</option><option value="other">أخرى</option></select>
          <textarea required value={maintenanceDraft.description} onChange={e=>setMaintenanceDraft(v=>({...v,description:e.target.value}))} placeholder="وصف العطل أو أعمال الصيانة" className="md:col-span-3 min-h-20 p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"/>
          <input type="number" min="0" step="1" value={maintenanceDraft.downtimeMinutes} onChange={e=>setMaintenanceDraft(v=>({...v,downtimeMinutes:e.target.value}))} placeholder="مدة التوقف بالدقائق" className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"/>
          <input value={maintenanceDraft.actionTaken} onChange={e=>setMaintenanceDraft(v=>({...v,actionTaken:e.target.value}))} placeholder="الإجراء المتخذ (اختياري)" className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"/>
          <input value={maintenanceDraft.spareParts} onChange={e=>setMaintenanceDraft(v=>({...v,spareParts:e.target.value}))} placeholder="قطع الغيار المستخدمة (اختياري)" className="p-2 rounded border bg-transparent border-slate-300 dark:border-slate-700"/>
          <div className="md:col-span-3 flex justify-end"><button type="submit" className="px-4 py-2 rounded-lg bg-teal-700 text-white font-semibold">حفظ سجل العطل / الصيانة</button></div>
        </form>}
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full min-w-[900px] text-right text-xs"><thead><tr className="border-b dark:border-slate-800 text-slate-500"><th className="p-3">التاريخ</th><th className="p-3">الماكينة</th><th className="p-3">النوع والتصنيف</th><th className="p-3">الوصف</th><th className="p-3">التوقف</th><th className="p-3">الإجراء وقطع الغيار</th><th className="p-3">الحالة</th><th className="p-3">تحديث</th></tr></thead>
            <tbody className="divide-y dark:divide-slate-800">{maintenanceRecords.map(r=><tr key={r.id} className="align-top"><td className="p-3 whitespace-nowrap">{new Date(r.reportedAt).toLocaleString('ar-EG')}</td><td className="p-3 font-semibold">{r.machineNumber}</td><td className="p-3">{r.recordType==='breakdown'?'عطل':r.recordType==='preventive'?'وقائية':'فحص'} · {({mechanical:'ميكانيكي',electrical:'كهربائي',operational:'تشغيلي',other:'أخرى'} as Record<string,string>)[r.category]||r.category}</td><td className="p-3 whitespace-normal min-w-[180px]">{r.description}</td><td className="p-3">{r.downtimeMinutes} دقيقة</td><td className="p-3 whitespace-normal min-w-[180px]">{r.actionTaken||'—'}<div className="text-slate-500 mt-1">{r.spareParts||''}</div></td><td className="p-3">{({open:'جديد',in_progress:'قيد الإصلاح',resolved:'تم الإصلاح',cancelled:'ملغي'} as Record<string,string>)[r.status]||r.status}</td><td className="p-3">{hasPermission('machines.manage') && r.status!=='resolved' && r.status!=='cancelled' ? <select value={r.status} onChange={e=>updateMaintenanceStatus(r.id,e.target.value)} className="p-1.5 rounded border bg-transparent border-slate-300 dark:border-slate-700"><option value="open">جديد</option><option value="in_progress">قيد الإصلاح</option><option value="resolved">تم الإصلاح</option><option value="cancelled">إلغاء</option></select> : '—'}</td></tr>)}{!maintenanceLoading&&!maintenanceRecords.length&&<tr><td colSpan={8} className="p-6 text-center text-slate-500">لا توجد بلاغات أو سجلات صيانة حتى الآن.</td></tr>}</tbody>
          </table>
        </div>
      </section>
      </div>
    </div>
  );
}

interface EmployeesPayload {
  employees: Array<{ id: number; code: string; fullName: string; roleType: string; phone: string; isActive: boolean; notes: string }>;
  employeeNameAliases: Array<{ id: number; sourceName: string; normalizedName: string; roleType: string; employeeId: number; employeeName: string; createdAt: string; createdBy: string }>;
  shifts: Array<{ id: number; nameAr: string; durationHours: number; isActive: boolean }>;
  machines: Array<{ id: number; machineNumber: string; status: string }>;
  holidays: Array<{ id: number; holidayDate: string; nameAr: string; substituteDate: string | null; notes: string; isActive: boolean }>;
  attendance: Array<{
    id: number;
    employeeId: number;
    workDate: string;
    shiftId: number;
    machineId: number | null;
    transferredFromMachineId: number | null;
    status: string;
    sourceType: string;
    clockInTime: string;
    clockOutTime: string;
    regularHours: number;
    overtimeHours: number;
    downtimeMinutes: number;
    notes: string;
  }>;
}

export function EmployeesAttendanceView() {
  const { hasPermission, sessionUser } = useAuth();
  const [data, setData] = useState<EmployeesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'employees' | 'attendance'>('employees');
  const [search, setSearch] = useState('');
  const [showAddEmp, setShowAddEmp] = useState(false);
  const [employeeDrafts, setEmployeeDrafts] = useState<Record<number, { code: string; fullName: string; roleType: string; phone: string; isActive: boolean; notes: string }>>({});
  const [editingEmployeeId, setEditingEmployeeId] = useState<number | null>(null);
  const [editingHolidayId, setEditingHolidayId] = useState<number | null>(null);
  const [aliasSourceName, setAliasSourceName] = useState('');
  const [aliasRoleType, setAliasRoleType] = useState<'weaver' | 'assistant'>('weaver');
  const [aliasEmployeeId, setAliasEmployeeId] = useState('');
  const [savingAlias, setSavingAlias] = useState(false);

  const [fullName, setFullName] = useState('');
  const [roleType, setRoleType] = useState('weaver');
  const [phone, setPhone] = useState('');

  // Attendance form
  const [attEmpId, setAttEmpId] = useState('');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attShiftId, setAttShiftId] = useState('');
  const [attMachineId, setAttMachineId] = useState('');
  const [attFromMachineId, setAttFromMachineId] = useState('');
  const [attRegular, setAttRegular] = useState(8);
  const [attOvertime, setAttOvertime] = useState(0);
  const [attNotes, setAttNotes] = useState('');
  const [holidayDate, setHolidayDate] = useState(new Date().toISOString().slice(0, 10));
  const [holidayName, setHolidayName] = useState('');
  const [holidaySubstituteDate, setHolidaySubstituteDate] = useState('');
  const [holidayNotes, setHolidayNotes] = useState('');
  const [holidayDrafts, setHolidayDrafts] = useState<Record<number, { holidayDate: string; nameAr: string; substituteDate: string; notes: string; isActive: boolean }>>({});
  const [editingAttendanceId, setEditingAttendanceId] = useState<number | null>(null);
  const [attendanceDraft, setAttendanceDraft] = useState<{ status: string; clockInTime: string; clockOutTime: string; regularHours: number; overtimeHours: number; downtimeMinutes: number; notes: string; correctionReason: string } | null>(null);
  const [attendanceFrom, setAttendanceFrom] = useState('');
  const [attendanceTo, setAttendanceTo] = useState('');
  const [attendanceEmployeeId, setAttendanceEmployeeId] = useState('');
  const [attendancePage, setAttendancePage] = useState(1);
  const [attendanceTotal, setAttendanceTotal] = useState(0);
  const [attendancePageSize] = useState(100);
  const [attendanceLoading, setAttendanceLoading] = useState(false);


  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<EmployeesPayload>('/api/employees');
      setData(res);
      setEmployeeDrafts(Object.fromEntries(res.employees.map(e => [e.id, { code:e.code, fullName:e.fullName, roleType:e.roleType, phone:e.phone || '', isActive:e.isActive, notes:e.notes || '' }])));
      if (res.employees[0] && !attEmpId) setAttEmpId(String(res.employees[0].id));
      if (res.shifts[0] && !attShiftId) setAttShiftId(String(res.shifts[0].id));
      if (res.machines[0] && !attMachineId) setAttMachineId(String(res.machines[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الموظفين');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const loadAttendancePage = async () => {
    try {
      setAttendanceLoading(true);
      const params = new URLSearchParams({ page: String(attendancePage), pageSize: String(attendancePageSize) });
      if (attendanceFrom) params.set('from', attendanceFrom);
      if (attendanceTo) params.set('to', attendanceTo);
      if (attendanceEmployeeId) params.set('employeeId', attendanceEmployeeId);
      const result = await apiFetch<{ records: EmployeesPayload['attendance']; total: number }>(`/api/attendance?${params.toString()}`);
      setAttendanceTotal(result.total);
      setData((current) => current ? { ...current, attendance: result.records } : current);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل سجلات الحضور');
    } finally {
      setAttendanceLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'attendance' && data) loadAttendancePage();
  }, [subTab, data?.employees.length, attendanceFrom, attendanceTo, attendanceEmployeeId, attendancePage]);

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/employees', {
        method: 'POST',
        body: JSON.stringify({ fullName, roleType, phone }),
      });
      setFullName('');
      setPhone('');
      setShowAddEmp(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة الموظف');
    }
  };

  const saveEmployee = async (id: number) => {
    try {
      await apiFetch(`/api/employees/${id}`, { method: 'PATCH', body: JSON.stringify(employeeDrafts[id]) });
      setEditingEmployeeId(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر حفظ بيانات العامل'); }
  };

  const saveEmployeeAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aliasSourceName.trim() || !aliasEmployeeId) return;
    try {
      setSavingAlias(true);
      await apiFetch('/api/employee-name-aliases', {
        method: 'POST',
        body: JSON.stringify({ sourceName: aliasSourceName.trim(), roleType: aliasRoleType, employeeId: Number(aliasEmployeeId) }),
      });
      setAliasSourceName('');
      setAliasEmployeeId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الاسم البديل');
    } finally {
      setSavingAlias(false);
    }
  };

  const deleteEmployeeAlias = async (id: number) => {
    if (!window.confirm('هل تريد حذف الاسم البديل؟ لن يتم حذف أي سجل إنتاج سابق.')) return;
    try {
      await apiFetch('/api/employee-name-aliases/' + id, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف الاسم البديل');
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/holidays', { method: 'POST', body: JSON.stringify({ holidayDate, nameAr: holidayName, substituteDate: holidaySubstituteDate || null, notes: holidayNotes }) });
      setHolidayName(''); setHolidaySubstituteDate(''); setHolidayNotes('');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر إضافة الإجازة'); }
  };

  const saveHoliday = async (id: number) => {
    try {
      await apiFetch(`/api/holidays/${id}`, { method: 'PATCH', body: JSON.stringify(holidayDrafts[id]) });
      setEditingHolidayId(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر حفظ الإجازة'); }
  };

  const handleAddAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: Number(attEmpId),
          workDate: attDate,
          shiftId: Number(attShiftId),
          machineId: attMachineId ? Number(attMachineId) : null,
          transferredFromMachineId: attFromMachineId ? Number(attFromMachineId) : null,
          regularHours: attRegular,
          overtimeHours: attOvertime,
          notes: attNotes,
        }),
      });
      setAttNotes('');
      setAttOvertime(0);
      await load();
      if (subTab === 'attendance') await loadAttendancePage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الحضور');
    }
  };

  const beginAttendanceCorrection = (a: EmployeesPayload['attendance'][number]) => {
    setEditingAttendanceId(a.id);
    setAttendanceDraft({
      status: a.status,
      clockInTime: a.clockInTime || '',
      clockOutTime: a.clockOutTime || '',
      regularHours: Number(a.regularHours || 0),
      overtimeHours: Number(a.overtimeHours || 0),
      downtimeMinutes: Number(a.downtimeMinutes || 0),
      notes: a.notes || '',
      correctionReason: '',
    });
  };

  const saveAttendanceCorrection = async (id: number) => {
    if (!attendanceDraft) return;
    try {
      await apiFetch(`/api/attendance/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(attendanceDraft),
      });
      setEditingAttendanceId(null);
      setAttendanceDraft(null);
      await load();
      await loadAttendancePage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ تصحيح الحضور');
    }
  };

  if (loading) return <LoadingRows cols={5} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  const empMap = new Map(data.employees.map((e) => [e.id, e.fullName]));
  const shiftMap = new Map(data.shifts.map((s) => [s.id, s.nameAr]));
  const machineMap = new Map(data.machines.map((m) => [m.id, m.machineNumber]));

  const filteredEmps = data.employees.filter((e) =>
    e.fullName.toLowerCase().includes(search.toLowerCase()) || e.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="الموظفون والحضور والورديات"
        subtitle="الأسماء مطابقة حرفيًا لملف Excel المرجعي دون أي دمج تلقائي (محمد حسانين مستقل عن محمد حمدي محمد سليمان)"
        action={
          hasPermission('employees.create') && (
            <button
              type="button"
              onClick={() => setShowAddEmp(!showAddEmp)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة موظف</span>
            </button>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit text-xs">
        <button
          type="button"
          onClick={() => setSubTab('employees')}
          className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
            subTab === 'employees' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          دليل الموظفين ({data.employees.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('attendance')}
          className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
            subTab === 'attendance' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          الحضور والإضافي والتنقل ({attendanceTotal.toLocaleString('en-US')})
        </button>
      </div>

      {showAddEmp && (
        <form onSubmit={handleAddEmployee} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs items-end">
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الاسم الكامل (مطابق لـ Excel)</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">الدور الوظيفي</label>
            <select
              value={roleType}
              onChange={(e) => setRoleType(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              <option value="weaver">نساج</option>
              <option value="assistant">مساعد نساج</option>
              <option value="supervisor">مشرف وردية</option>
              <option value="cutter">فني قص</option>
              <option value="technician">فني صيانة</option>
            </select>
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
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md font-semibold cursor-pointer">
              حفظ
            </button>
            <button type="button" onClick={() => setShowAddEmp(false)} className="px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer">
              إلغاء
            </button>
          </div>
        </form>
      )}

      {subTab === 'employees' ? (
        <div className="space-y-4">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو الكود..."
            className="w-full max-w-sm px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <label className="flex flex-col gap-1">من تاريخ
              <input type="date" value={attendanceFrom} onChange={e=>{setAttendancePage(1);setAttendanceFrom(e.target.value);}} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
            </label>
            <label className="flex flex-col gap-1">إلى تاريخ
              <input type="date" value={attendanceTo} onChange={e=>{setAttendancePage(1);setAttendanceTo(e.target.value);}} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
            </label>
            <label className="flex flex-col gap-1">الموظف
              <select value={attendanceEmployeeId} onChange={e=>{setAttendancePage(1);setAttendanceEmployeeId(e.target.value);}} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700">
                <option value="">كل الموظفين</option>
                {data.employees.map(e=><option key={e.id} value={e.id}>{e.fullName}</option>)}
              </select>
            </label>
            <div className="flex items-end gap-2"><button type="button" onClick={()=>{setAttendanceFrom('');setAttendanceTo('');setAttendanceEmployeeId('');setAttendancePage(1);}} className="px-3 py-2 rounded border border-slate-300 dark:border-slate-700">مسح الفلاتر</button><span className="text-slate-500 pb-2">{attendanceTotal.toLocaleString('en-US')} سجل</span></div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">{attendanceLoading ? 'جارٍ تحميل السجلات...' : `عرض ${data.attendance.length ? ((attendancePage-1)*attendancePageSize+1).toLocaleString('en-US') : 0}–${Math.min(attendancePage*attendancePageSize,attendanceTotal).toLocaleString('en-US')} من ${attendanceTotal.toLocaleString('en-US')}`}</span>
            <div className="flex items-center gap-2"><button type="button" disabled={attendancePage<=1 || attendanceLoading} onClick={()=>setAttendancePage(p=>Math.max(1,p-1))} className="px-3 py-1.5 rounded border disabled:opacity-40">السابق</button><span>صفحة {attendancePage.toLocaleString('en-US')} / {Math.max(1,Math.ceil(attendanceTotal/attendancePageSize)).toLocaleString('en-US')}</span><button type="button" disabled={attendancePage>=Math.ceil(attendanceTotal/attendancePageSize) || attendanceLoading} onClick={()=>setAttendancePage(p=>p+1)} className="px-3 py-1.5 rounded border disabled:opacity-40">التالي</button></div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">الكود</th>
                  <th className="py-2.5 px-4">الاسم</th>
                  <th className="py-2.5 px-4">الوظيفة</th>
                  <th className="py-2.5 px-4">الهاتف</th>
                  <th className="py-2.5 px-4">ملاحظات</th>
                  <th className="py-2.5 px-4">إجراء</th>
                  <th className="py-2.5 px-4">إجراء</th>
                  {hasPermission('employees.update') && <th className="py-2.5 px-4">الإجراء</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {filteredEmps.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    {hasPermission('employees.update') && editingEmployeeId === emp.id ? <>
                      <td className="py-2.5 px-2"><input value={employeeDrafts[emp.id]?.code ?? emp.code} onChange={e=>setEmployeeDrafts(v=>({...v,[emp.id]:{...v[emp.id],code:e.target.value}}))} className="w-20 p-1.5 border rounded bg-transparent"/></td>
                      <td className="py-2.5 px-2"><input value={employeeDrafts[emp.id]?.fullName ?? emp.fullName} onChange={e=>setEmployeeDrafts(v=>({...v,[emp.id]:{...v[emp.id],fullName:e.target.value}}))} className="min-w-36 p-1.5 border rounded bg-transparent"/></td>
                      <td className="py-2.5 px-2"><select value={employeeDrafts[emp.id]?.roleType ?? emp.roleType} onChange={e=>setEmployeeDrafts(v=>({...v,[emp.id]:{...v[emp.id],roleType:e.target.value}}))} className="p-1.5 border rounded bg-transparent"><option value="weaver">نساج</option><option value="assistant">مساعد نساج</option><option value="cutter">فني قص</option><option value="supervisor">مشرف وردية</option></select></td>
                      <td className="py-2.5 px-2"><input value={employeeDrafts[emp.id]?.phone ?? emp.phone ?? ''} onChange={e=>setEmployeeDrafts(v=>({...v,[emp.id]:{...v[emp.id],phone:e.target.value}}))} className="w-28 p-1.5 border rounded bg-transparent"/></td>
                      <td className="py-2.5 px-2"><input value={employeeDrafts[emp.id]?.notes ?? emp.notes ?? ''} onChange={e=>setEmployeeDrafts(v=>({...v,[emp.id]:{...v[emp.id],notes:e.target.value}}))} className="min-w-28 p-1.5 border rounded bg-transparent"/></td>
                      <td className="py-2.5 px-2"><div className="flex items-center gap-2"><label className="flex items-center gap-1"><input type="checkbox" checked={employeeDrafts[emp.id]?.isActive ?? emp.isActive} onChange={e=>setEmployeeDrafts(v=>({...v,[emp.id]:{...v[emp.id],isActive:e.target.checked}}))}/> نشط</label><button type="button" onClick={()=>saveEmployee(emp.id)} className="px-2 py-1 bg-teal-700 text-white rounded">حفظ</button><button type="button" onClick={()=>setEditingEmployeeId(null)} className="px-2 py-1 border rounded">إلغاء</button></div></td>
                    </> : <>
                      <td className="py-2.5 px-4 font-mono">{emp.code}</td><td className="py-2.5 px-4 font-semibold">{emp.fullName}</td><td className="py-2.5 px-4">{emp.roleType === 'weaver' ? 'نساج' : emp.roleType === 'assistant' ? 'مساعد نساج' : emp.roleType}</td><td className="py-2.5 px-4">{emp.phone || '—'}</td><td className="py-2.5 px-4">{emp.notes || '—'}</td>
                      {hasPermission('employees.update') && <td className="py-2.5 px-2"><button type="button" onClick={()=>setEditingEmployeeId(emp.id)} className="px-2 py-1 border border-teal-600 text-teal-700 rounded">تعديل</button></td>}
                    </>}
                  </tr>
                ))}
                {!attendanceLoading && data.attendance.length===0 && <tr><td colSpan={10} className="p-6 text-center text-slate-500">لا توجد سجلات حضور مطابقة للفلاتر.</td></tr>}
              </tbody>
            </table>
          </div>

          {sessionUser?.actualRole === 'admin' && hasPermission('employees.update') && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold">الأسماء البديلة للاستيراد التاريخي</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">اربط الاسم المختصر بالموظف الصحيح. المطابقة حسب نوع العامل فقط، ولا يتم دمج أسماء تلقائيًا.</p>
              </div>
              <form onSubmit={saveEmployeeAlias} className="p-4 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs border-b border-slate-200 dark:border-slate-800">
                <input required value={aliasSourceName} onChange={e=>setAliasSourceName(e.target.value)} placeholder="الاسم كما يظهر في ملف الإنتاج" className="p-2 border border-slate-200 dark:border-slate-700 rounded bg-transparent text-slate-900 dark:text-slate-100"/>
                <select value={aliasRoleType} onChange={e=>{setAliasRoleType(e.target.value as 'weaver'|'assistant');setAliasEmployeeId('');}} className="p-2 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                  <option value="weaver">نساج</option><option value="assistant">مساعد نساج</option>
                </select>
                <select required value={aliasEmployeeId} onChange={e=>setAliasEmployeeId(e.target.value)} className="p-2 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                  <option value="">اختر الموظف المطابق</option>
                  {data.employees.filter(emp=>emp.roleType===aliasRoleType).map(emp=><option key={emp.id} value={emp.id}>{emp.fullName} — {emp.code}</option>)}
                </select>
                <button type="submit" disabled={savingAlias} className="px-3 py-2 bg-teal-700 disabled:opacity-50 text-white rounded font-semibold">{savingAlias ? 'جارٍ الحفظ...' : 'إضافة اسم بديل'}</button>
              </form>
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs">
                  <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400"><th className="p-3">الاسم في ملف الإنتاج</th><th className="p-3">النوع</th><th className="p-3">الموظف المرتبط</th><th className="p-3">إجراء</th></tr></thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.employeeNameAliases.map(alias=><tr key={alias.id}>
                      <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{alias.sourceName}</td>
                      <td className="p-3 text-slate-700 dark:text-slate-300">{alias.roleType==='weaver'?'نساج':'مساعد نساج'}</td>
                      <td className="p-3 text-slate-700 dark:text-slate-300">{alias.employeeName}</td>
                      <td className="p-3"><button type="button" onClick={()=>deleteEmployeeAlias(alias.id)} className="px-2 py-1 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 rounded">حذف</button></td>
                    </tr>)}
                    {data.employeeNameAliases.length===0 && <tr><td colSpan={4} className="p-4 text-center text-slate-500">لا توجد أسماء بديلة مسجلة</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold">الإجازات والعطلات الرسمية</h2>
              <p className="text-[11px] text-slate-500 mt-1">إدارة أيام الإجازات دون تعديل سجلات الحضور السابقة</p>
            </div>
            {hasPermission('attendance.manage') && <form onSubmit={handleAddHoliday} className="p-4 grid grid-cols-1 md:grid-cols-5 gap-2 text-xs border-b">
              <input required type="date" value={holidayDate} onChange={e=>setHolidayDate(e.target.value)} className="p-2 border rounded bg-transparent"/>
              <input required placeholder="اسم الإجازة" value={holidayName} onChange={e=>setHolidayName(e.target.value)} className="p-2 border rounded bg-transparent"/>
              <input type="date" aria-label="تاريخ بديل" value={holidaySubstituteDate} onChange={e=>setHolidaySubstituteDate(e.target.value)} className="p-2 border rounded bg-transparent"/>
              <input placeholder="ملاحظات" value={holidayNotes} onChange={e=>setHolidayNotes(e.target.value)} className="p-2 border rounded bg-transparent"/>
              <button type="submit" className="px-3 py-2 bg-teal-700 text-white rounded">إضافة إجازة</button>
            </form>}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data.holidays.map(h => {
                const d = holidayDrafts[h.id] || { holidayDate: h.holidayDate, nameAr: h.nameAr, substituteDate: h.substituteDate || '', notes: h.notes || '', isActive: h.isActive };
                return <div key={h.id} className="p-3 grid grid-cols-1 md:grid-cols-6 gap-2 items-center">
                  {hasPermission('attendance.manage') && editingHolidayId === h.id ? <>
                    <input type="date" value={d.holidayDate} onChange={e=>setHolidayDrafts(v=>({...v,[h.id]:{...d,holidayDate:e.target.value}}))} className="p-2 border rounded bg-transparent"/>
                    <input value={d.nameAr} onChange={e=>setHolidayDrafts(v=>({...v,[h.id]:{...d,nameAr:e.target.value}}))} className="p-2 border rounded bg-transparent"/>
                    <input type="date" aria-label="تاريخ بديل" value={d.substituteDate} onChange={e=>setHolidayDrafts(v=>({...v,[h.id]:{...d,substituteDate:e.target.value}}))} className="p-2 border rounded bg-transparent"/>
                    <input value={d.notes} onChange={e=>setHolidayDrafts(v=>({...v,[h.id]:{...d,notes:e.target.value}}))} placeholder="ملاحظات" className="p-2 border rounded bg-transparent"/>
                    <label className="flex items-center gap-1"><input type="checkbox" checked={d.isActive} onChange={e=>setHolidayDrafts(v=>({...v,[h.id]:{...d,isActive:e.target.checked}}))}/> مفعلة</label>
                    <div className="flex gap-1"><button type="button" onClick={()=>saveHoliday(h.id)} className="px-3 py-2 bg-teal-700 text-white rounded">حفظ</button><button type="button" onClick={()=>setEditingHolidayId(null)} className="px-3 py-2 border rounded">إلغاء</button></div>
                  </> : <><span>{h.holidayDate}</span><span className="font-semibold">{h.nameAr}</span><span>{h.substituteDate || '—'}</span><span>{h.notes || '—'}</span><span>{h.isActive ? 'مفعلة' : 'متوقفة'}</span>{hasPermission('attendance.manage') && <button type="button" onClick={()=>setEditingHolidayId(h.id)} className="px-3 py-2 border border-teal-600 text-teal-700 rounded">تعديل</button>}</>}
                </div>;
              })}
              {data.holidays.length === 0 && <div className="p-4 text-slate-500">لا توجد إجازات مسجلة حتى الآن</div>}
            </div>
          </section>
          {hasPermission('attendance.manage') && (
            <form onSubmit={handleAddAttendance} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid grid-cols-1 md:grid-cols-6 gap-3 text-xs items-end">
              <div className="md:col-span-2">
                <label className="block text-slate-600 dark:text-slate-400 mb-1">الموظف</label>
                <select value={attEmpId} onChange={(e) => setAttEmpId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                  {data.employees.filter((e) => e.isActive).map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">التاريخ</label>
                <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono" />
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">الوردية</label>
                <select required value={attShiftId} onChange={(e) => { const nextId = e.target.value; setAttShiftId(nextId); const selectedShift = data.shifts.find((s) => String(s.id) === nextId); if (selectedShift) setAttRegular(Number(selectedShift.durationHours)); }} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                  <option value="">اختر الوردية</option>
                  {data.shifts.filter((s) => s.isActive).map((s) => (
                    <option key={s.id} value={s.id}>{s.nameAr} · {s.durationHours} ساعات</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">الماكينة الحالية</label>
                <select value={attMachineId} onChange={(e) => setAttMachineId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                  {data.machines.filter((m) => m.status === 'active').map((m) => (
                    <option key={m.id} value={m.id}>{m.machineNumber}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">نُقل من ماكينة</label>
                <select value={attFromMachineId} onChange={(e) => setAttFromMachineId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                  <option value="">بدون تنقل</option>
                  {data.machines.map((m) => (
                    <option key={m.id} value={m.id}>{m.machineNumber}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">ساعات أساسية</label>
                <input type="number" step="0.5" value={attRegular} onChange={(e) => setAttRegular(Number(e.target.value))} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono" />
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">ساعات إضافي</label>
                <input type="number" step="0.5" value={attOvertime} onChange={(e) => setAttOvertime(Number(e.target.value))} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-mono" />
              </div>
              <div className="md:col-span-3">
                <label className="block text-slate-600 dark:text-slate-400 mb-1">ملاحظات التنقل / الوردية</label>
                <input type="text" value={attNotes} onChange={(e) => setAttNotes(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md" />
              </div>
              <button type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-md font-semibold cursor-pointer">
                تسجيل حضور
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">التاريخ</th>
                  <th className="py-2.5 px-4">الموظف</th>
                  <th className="py-2.5 px-4">الوردية</th>
                  <th className="py-2.5 px-4">الماكينة والتنقل</th>
                  <th className="py-2.5 px-4">الحضور والانصراف</th>
                  <th className="py-2.5 px-4">أساسي / إضافي</th>
                  <th className="py-2.5 px-4">المصدر</th>
                  <th className="py-2.5 px-4">الحالة</th>
                  <th className="py-2.5 px-4">ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {data.attendance.map((a) => (<React.Fragment key={a.id}>

                  <tr key={a.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono tabular-nums">{a.workDate}</td>
                    <td className="py-2.5 px-4 font-medium">{empMap.get(a.employeeId) ?? '—'}</td>
                    <td className="py-2.5 px-4">{shiftMap.get(a.shiftId) ?? '—'}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {a.transferredFromMachineId
                        ? `${machineMap.get(a.transferredFromMachineId)} → ${a.machineId ? machineMap.get(a.machineId) : '—'}`
                        : a.machineId ? `ماكينة ${machineMap.get(a.machineId)}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {a.clockInTime || '—'} → {a.clockOutTime || '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {a.regularHours}س + <span className="text-teal-700 dark:text-teal-400">{a.overtimeHours}س إضافي</span>
                    </td>
                    <td className="py-2.5 px-4">{a.sourceType === 'production' ? 'من الإنتاج' : 'يدوي'}</td>
                    <td className="py-2.5 px-4">{a.status === 'off' ? (a.sourceType === 'production' ? 'ملغي تلقائيًا' : 'غير حاضر') : a.status === 'present' ? 'حاضر' : a.status === 'absent' ? 'غائب' : a.status === 'late' ? 'متأخر' : a.status === 'leave' ? 'إجازة' : a.status}</td>
                    <td className="py-2.5 px-4 text-slate-500">{a.notes || '—'}</td>
                    <td className="py-2.5 px-4">
                      {hasPermission('attendance.manage') && <button type="button" onClick={() => beginAttendanceCorrection(a)} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">تصحيح</button>}
                    </td>
                  </tr>
                  {editingAttendanceId === a.id && attendanceDraft && (
                    <tr className="bg-amber-50/70 dark:bg-amber-950/20">
                      <td colSpan={10} className="p-4">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                          <label className="flex flex-col gap-1">الحالة
                            <select value={attendanceDraft.status} onChange={e => setAttendanceDraft(v => v ? {...v, status:e.target.value} : v)} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700">
                              <option value="present">حاضر</option><option value="absent">غائب</option><option value="late">متأخر</option><option value="leave">إجازة</option><option value="off">ملغي</option>
                            </select>
                          </label>
                          <label className="flex flex-col gap-1">وقت الحضور
                            <input type="time" value={attendanceDraft.clockInTime} onChange={e => setAttendanceDraft(v => v ? {...v, clockInTime:e.target.value} : v)} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
                          </label>
                          <label className="flex flex-col gap-1">وقت الانصراف
                            <input type="time" value={attendanceDraft.clockOutTime} onChange={e => setAttendanceDraft(v => v ? {...v, clockOutTime:e.target.value} : v)} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
                          </label>
                          <label className="flex flex-col gap-1">الساعات الأساسية
                            <input type="number" min="0" step="0.25" value={attendanceDraft.regularHours} onChange={e => setAttendanceDraft(v => v ? {...v, regularHours:Number(e.target.value)} : v)} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
                          </label>
                          <label className="flex flex-col gap-1">الساعات الإضافية
                            <input type="number" min="0" step="0.25" value={attendanceDraft.overtimeHours} onChange={e => setAttendanceDraft(v => v ? {...v, overtimeHours:Number(e.target.value)} : v)} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
                          </label>
                          <label className="flex flex-col gap-1">التوقف بالدقائق
                            <input type="number" min="0" step="1" value={attendanceDraft.downtimeMinutes} onChange={e => setAttendanceDraft(v => v ? {...v, downtimeMinutes:Number(e.target.value)} : v)} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
                          </label>
                          <label className="flex flex-col gap-1 md:col-span-2">الملاحظات
                            <input value={attendanceDraft.notes} onChange={e => setAttendanceDraft(v => v ? {...v, notes:e.target.value} : v)} className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
                          </label>
                          <label className="flex flex-col gap-1 md:col-span-2">سبب التصحيح (إجباري)
                            <input required value={attendanceDraft.correctionReason} onChange={e => setAttendanceDraft(v => v ? {...v, correctionReason:e.target.value} : v)} placeholder="اكتب سبب تعديل سجل الحضور" className="p-2 rounded border bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"/>
                          </label>
                          <div className="md:col-span-4 flex gap-2 justify-end">
                            <button type="button" onClick={() => {setEditingAttendanceId(null);setAttendanceDraft(null);}} className="px-3 py-2 rounded border border-slate-300 dark:border-slate-700">إلغاء</button>
                            <button type="button" disabled={!attendanceDraft.correctionReason.trim()} onClick={() => saveAttendanceCorrection(a.id)} className="px-3 py-2 rounded bg-teal-700 text-white disabled:opacity-50">حفظ التصحيح</button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
