import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { ErrorBanner, LoadingRows, PageHeader } from '../components/UiPrimitives.tsx';
import { RoleCode } from '../shared/rbac.ts';

interface UsersPayload {
  users: Array<{ id: number; uid: string; email: string; fullName: string; phone: string; roleCode: RoleCode; roleNameAr: string; isActive: boolean }>;
  roles: Array<{ id: number; code: RoleCode; nameAr: string; description: string }>;
  permissions: Array<{ id: number; code: string; moduleAr: string; nameAr: string }>;
  rolePermissions: Array<{ roleId: number; permissionId: number }>;
  userPermissionOverrides: Array<{ id: number; profileId: number; permissionId: number; effect: 'allow' | 'deny'; reason: string }>;
}

export function UsersRolesView() {
  const [data, setData] = useState<UsersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [selectedOverrideUserId, setSelectedOverrideUserId] = useState<number | null>(null);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [userDrafts, setUserDrafts] = useState<Record<number, { fullName: string; phone: string; isActive: boolean }>>({});

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<UsersPayload>('/api/users');
      setData(res);
      if (res.roles[0] && selectedRoleId === null) setSelectedRoleId(res.roles[0].id);
      if (res.users[0] && selectedOverrideUserId === null) setSelectedOverrideUserId(res.users[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المستخدمين والصلاحيات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveUser = async (user: UsersPayload['users'][number], patch: { fullName: string; phone: string; isActive: boolean }) => {
    try {
      await apiFetch(`/api/users/${user.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setEditingUserId(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر تحديث بيانات المستخدم'); }
  };

  const saveRole = async (role: UsersPayload['roles'][number], patch: { nameAr: string; description: string }) => {
    try {
      await apiFetch(`/api/roles/${role.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'تعذر تحديث بيانات الدور'); }
  };

  const changeRole = async (profileId: number, roleCode: string) => {
    try {
      await apiFetch(`/api/users/${profileId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ roleCode }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعيين الدور');
    }
  };

  const changeUserPermission = async (profileId: number, permissionId: number, effect: 'allow' | 'deny' | 'inherit') => {
    try {
      await apiFetch('/api/users/' + profileId + '/permissions/' + permissionId, {
        method: 'PATCH',
        body: JSON.stringify({ effect }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث صلاحية المستخدم');
    }
  };

  const changePermission = async (roleId: number, permissionId: number, enabled: boolean) => {
    try {
      await apiFetch(`/api/roles/${roleId}/permissions/${permissionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الصلاحية');
    }
  };

  if (loading) return <LoadingRows cols={4} />;
  if (!data) return <ErrorBanner message={error || 'لا توجد بيانات'} onRetry={load} />;

  const selectedRole = data.roles.find(role => role.id === selectedRoleId);
  const activeRolePermIds = new Set(
    data.rolePermissions.filter((rp) => rp.roleId === selectedRoleId).map((rp) => rp.permissionId)
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="المستخدمون والأدوار والصلاحيات"
        subtitle="تغيير أدوار المستخدمين وتعديل صلاحيات كل دور مباشرة من نفس الشاشة"
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">حسابات المستخدمين المسجلة</h2>
        </div>
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
              <th className="py-2.5 px-4">الاسم</th>
              <th className="py-2.5 px-4">البريد الإلكتروني</th>
              <th className="py-2.5 px-4">الدور الحالي</th>
              <th className="py-2.5 px-4">تغيير الدور</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {data.users.map((u) => (
              <tr key={u.id}>
                <td className="py-2.5 px-4">
                  {editingUserId === u.id ? <div className="space-y-2 min-w-40">
                    <input aria-label="اسم المستخدم" value={userDrafts[u.id]?.fullName ?? u.fullName} onChange={e=>setUserDrafts(v=>({...v,[u.id]:{...v[u.id],fullName:e.target.value,phone:v[u.id]?.phone ?? u.phone ?? '',isActive:v[u.id]?.isActive ?? u.isActive}}))} className="w-full px-2 py-1 border rounded bg-transparent font-semibold" />
                    <input aria-label="هاتف المستخدم" value={userDrafts[u.id]?.phone ?? u.phone ?? ''} onChange={e=>setUserDrafts(v=>({...v,[u.id]:{...v[u.id],fullName:v[u.id]?.fullName ?? u.fullName,phone:e.target.value,isActive:v[u.id]?.isActive ?? u.isActive}}))} placeholder="الهاتف" className="w-full px-2 py-1 border rounded bg-transparent text-[10px]" />
                    <label className="inline-flex items-center gap-1"><input type="checkbox" checked={userDrafts[u.id]?.isActive ?? u.isActive} onChange={e=>setUserDrafts(v=>({...v,[u.id]:{...v[u.id],fullName:v[u.id]?.fullName ?? u.fullName,phone:v[u.id]?.phone ?? u.phone ?? '',isActive:e.target.checked}}))}/> نشط</label>
                    <div className="flex gap-1"><button type="button" onClick={()=>saveUser(u,userDrafts[u.id] || {fullName:u.fullName,phone:u.phone || '',isActive:u.isActive})} className="px-2 py-1 bg-teal-700 text-white rounded">حفظ</button><button type="button" onClick={()=>setEditingUserId(null)} className="px-2 py-1 border rounded">إلغاء</button></div>
                  </div> : <div className="space-y-1"><div className="font-semibold">{u.fullName}</div><div className="text-[10px] text-slate-500">{u.phone || 'بدون هاتف'} · {u.isActive ? 'نشط' : 'موقوف'}</div><button type="button" onClick={()=>{setEditingUserId(u.id);setUserDrafts(v=>({...v,[u.id]:{fullName:u.fullName,phone:u.phone || '',isActive:u.isActive}}));}} className="mt-1 px-2 py-1 border border-teal-600 text-teal-700 rounded">تعديل البيانات</button></div>}
                </td>
                <td className="py-2.5 px-4 font-mono text-slate-500">{u.email}</td>
                <td className="py-2.5 px-4 text-teal-700 dark:text-teal-400 font-medium">{u.roleNameAr}</td>
                <td className="py-2.5 px-4">
                  <select
                    value={u.roleCode}
                    onChange={(e) => changeRole(u.id, e.target.value)}
                    className="px-2.5 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                  >
                    {data.roles.map((r) => (
                      <option key={r.id} value={r.code}>{r.nameAr} ({r.code})</option>
                    ))}
                  </select>
                  <label className="mr-3 inline-flex items-center gap-1 text-[10px]"><input type="checkbox" checked={u.isActive} onChange={e => saveUser(u, { fullName: u.fullName, phone: u.phone || '', isActive: e.target.checked })} /> نشط</label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">استثناءات الصلاحيات لكل مستخدم</h2>
          <p className="text-xs text-slate-500 mt-1">تقدر تمنح أو تمنع صلاحية محددة لمستخدم بعينه دون تغيير صلاحيات باقي أصحاب نفس الدور. «حسب الدور» يلغي الاستثناء الشخصي.</p>
          <select value={selectedOverrideUserId ?? ''} onChange={e=>setSelectedOverrideUserId(e.target.value ? Number(e.target.value) : null)} className="mt-3 w-full max-w-md px-3 py-2 border rounded-md bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
            {data.users.map(user=><option key={user.id} value={user.id}>{user.fullName} — {user.email} ({user.roleNameAr})</option>)}
          </select>
        </div>
        {(() => {
          const selectedUser = data.users.find(user=>user.id===selectedOverrideUserId);
          const role = data.roles.find(item=>item.code===selectedUser?.roleCode);
          const baseIds = new Set(data.rolePermissions.filter(item=>item.roleId===role?.id).map(item=>item.permissionId));
          return <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-2">
            {data.permissions.map(permission=>{
              const override=data.userPermissionOverrides.find(item=>item.profileId===selectedOverrideUserId && item.permissionId===permission.id);
              const inherited=baseIds.has(permission.id);
              const current=override?.effect || 'inherit';
              return <div key={permission.id} className="flex items-center justify-between gap-3 p-2.5 rounded-md border border-slate-200 dark:border-slate-800">
                <div className="min-w-0"><div className="text-xs font-medium">{permission.nameAr}</div><div className="text-[10px] text-slate-500">{permission.code === 'users.manage' ? 'مدير النظام فقط — غير قابلة للتفويض' : permission.moduleAr + ' · ' + (inherited ? 'مسموح بالدور' : 'محجوب بالدور')}</div></div>
                <select disabled={!selectedUser || selectedUser.roleCode==='admin' || permission.code==='users.manage'} value={current} onChange={e=>selectedOverrideUserId && changeUserPermission(selectedOverrideUserId,permission.id,e.target.value as 'allow'|'deny'|'inherit')} className="text-xs border rounded-md px-2 py-1.5 bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
                  <option value="inherit">حسب الدور</option><option value="allow">سماح للمستخدم</option><option value="deny">منع المستخدم</option>
                </select>
              </div>;
            })}
          </div>;
        })()}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-sm font-semibold">مصفوفة صلاحيات الدور ({data.permissions.length} صلاحية)</h2><p className="text-[10px] text-slate-500 mt-1">صلاحيات التعديل لغير مدير النظام تُمنح لكل مستخدم من قسم الاستثناءات أعلاه.</p></div>
          <div className="flex flex-wrap gap-1">
            {data.roles.map((r) => (
              <div key={r.id} className="flex items-center gap-1">
                <button type="button" onClick={() => setSelectedRoleId(r.id)} className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${selectedRoleId === r.id ? 'bg-teal-700 text-white font-semibold' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>{r.nameAr}</button>
                <button type="button" title="تعديل اسم ووصف الدور" onClick={() => {
                  const nameAr = window.prompt('اسم الدور', r.nameAr);
                  if (nameAr === null || !nameAr.trim()) return;
                  const description = window.prompt('وصف الدور', r.description || '');
                  if (description === null) return;
                  saveRole(r, { nameAr: nameAr.trim(), description });
                }} className="px-1.5 py-1 text-[10px] border rounded">تعديل</button>
              </div>
            ))}
          </div>
        </div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {data.permissions.map((p) => {
            const granted = activeRolePermIds.has(p.id);
            const roleToggleDisabled = String(selectedRole?.code) === 'admin' || (String(selectedRole?.code) !== 'admin' && !p.code.endsWith('.view')) || p.code === 'users.manage';
            return (
              <div
                key={p.id}
                className={`p-2.5 rounded-md border flex items-center justify-between gap-2 ${
                  granted
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-800 opacity-55'
                }`}
              >
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{p.nameAr}</div>
                  <div className="font-mono text-[10px] text-slate-500">{p.code} · {p.moduleAr}</div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={granted}
                    disabled={roleToggleDisabled}
                    onChange={(e) => changePermission(selectedRoleId!, p.id, e.target.checked)}
                    aria-label={`تغيير صلاحية ${p.nameAr}`}
                    className="h-4 w-4 accent-teal-700"
                  />
                  <span className={`font-semibold text-[11px] ${granted ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                    {granted ? 'مسموح' : 'محجوب'}
                  </span>
                </label>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface AuditRow {
  id: number;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  tableName: string;
  recordId: string;
  summaryAr: string;
  beforeData: string;
  afterData: string;
  createdAt: string;
}

export function AuditLogsView() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiFetch<AuditRow[]>('/api/audit-logs');
      setLogs(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل سجل التدقيق');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = logs.filter(
    (l) =>
      l.summaryAr.toLowerCase().includes(search.toLowerCase()) ||
      l.actorEmail.toLowerCase().includes(search.toLowerCase()) ||
      l.tableName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="سجل المراجعة والتدقيق (Audit Logs)"
        subtitle="سجل غير قابل للتعديل أو الحذف يوثق هوية المستخدم الحقيقي وكل عملية إضافة وتعديل واعتماد وعكس"
        action={
          <button
            type="button"
            onClick={load}
            className="px-4 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg cursor-pointer"
          >
            تحديث السجل
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="تصفية حسب المستخدم أو الجدول أو الوصف..."
        className="w-full max-w-sm px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
      />

      {loading ? (
        <LoadingRows cols={5} />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-4">التوقيت</th>
                <th className="py-2.5 px-4">المستخدم والدور</th>
                <th className="py-2.5 px-4">العملية والجدول</th>
                <th className="py-2.5 px-4">الوصف التشغيلي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-slate-500">
                    {new Date(l.createdAt).toLocaleString('en-GB')}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="font-mono text-[11px]">{l.actorEmail}</div>
                    <div className="text-[10px] text-slate-500">{l.actorRole}</div>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px]">
                    <span className="font-semibold text-teal-700 dark:text-teal-400">{l.action}</span>
                    <span className="text-slate-400 mx-1">·</span>
                    <span>{l.tableName}#{l.recordId}</span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">{l.summaryAr}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
