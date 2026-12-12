import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  Calculator,
  ClipboardList,
  Cog,
  Factory,
  LogOut,
  ListTree,
  Menu,
  Moon,
  Scissors,
  Shield,
  ShoppingCart,
  Sun,
  Users,
  UserCheck,
  FileSearch,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { APP_ROLES, ERP_MODULES, RoleCode } from './shared/rbac.ts';
import { DashboardView } from './views/DashboardView.tsx';
import { CustomersView, OrdersView } from './views/OrdersCustomersView.tsx';
import { ProductionView } from './views/ProductionView.tsx';
import { BuntView, CuttingView } from './views/BuntCuttingView.tsx';
import { EmployeesAttendanceView, MachinesShiftsView } from './views/MachinesEmployeesView.tsx';
import { InventoryView, PurchasesView } from './views/InventoryPurchasesView.tsx';
import { ReportsImportView } from './views/ReportsImportView.tsx';
import { DesignsView } from './views/DesignsView.tsx';
import { DefinitionsView } from './views/DefinitionsView.tsx';
import { AuditLogsView, UsersRolesView } from './views/UsersAuditView.tsx';

const MODULE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  dashboard: Activity,
  orders: ClipboardList,
  designs: ImageIcon,
  definitions: ListTree,
  customers: Users,
  production: Factory,
  bunt: Calculator,
  cutting: Scissors,
  machines: Cog,
  employees: UserCheck,
  inventory: Boxes,
  purchases: ShoppingCart,
  reports: BarChart3,
  users: Shield,
  audit: FileSearch,
};

const KNOWN_MODULE_KEYS = new Set(ERP_MODULES.map((m) => m.key));

function getInitialTabFromHash(): string {
  const hash = window.location.hash.replace(/^#\/?/, '').trim();
  if (!hash || hash.includes('=') || hash.includes('&')) return 'dashboard';
  return KNOWN_MODULE_KEYS.has(hash) ? hash : hash;
}

function ErpShell() {
  const { sessionUser, loading, logout, hasPermission, previewRole, setPreviewRole } = useAuth();
  const [activeTab, setActiveTab] = useState<string>(getInitialTabFromHash);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(getInitialTabFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = (tab: string) => {
    setActiveTab(tab);
    window.location.hash = `#/${tab}`;
    setMobileMenuOpen(false);
  };

  const allowedModules = useMemo(() => {
    if (!sessionUser) return [];
    return ERP_MODULES.filter((m) => hasPermission(m.requiredPermission));
  }, [sessionUser, hasPermission]);

  const groupedModules = useMemo(() => {
    const groups = new Map<string, typeof allowedModules>();
    for (const m of allowedModules) {
      const list = groups.get(m.groupAr) ?? [];
      list.push(m);
      groups.set(m.groupAr, list);
    }
    return Array.from(groups.entries());
  }, [allowedModules]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-xs font-medium text-slate-500">جارٍ التحقق من الصلاحيات وتحميل النظام...</div>
      </div>
    );
  }

  if (!sessionUser) {
    return <LoginScreen />;
  }

  const currentModuleMeta = ERP_MODULES.find((m) => m.key === activeTab);
  const isAuthorized = currentModuleMeta ? hasPermission(currentModuleMeta.requiredPermission) : false;

  const renderContent = () => {
    if (!currentModuleMeta || !isAuthorized) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-12 text-center max-w-lg mx-auto mt-10">
          <div className="font-mono text-3xl font-bold text-slate-300 dark:text-slate-700 mb-3">404</div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            الصفحة غير متاحة أو غير مصرح بالوصول إليها
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            دورك الحالي ({sessionUser.effectiveRoleNameAr}) لا يمتلك صلاحية فتح هذا القسم.
          </p>
          <button
            type="button"
            onClick={() => navigateTo(allowedModules[0]?.key || 'dashboard')}
            className="mt-5 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer"
          >
            العودة إلى الرئيسية
          </button>
        </div>
      );
    }

    switch (activeTab) {
      case 'dashboard':
        return <DashboardView onNavigate={navigateTo} />;
      case 'orders':
        return <OrdersView />;
      case 'designs':
        return <DesignsView />;
      case 'definitions':
        return <DefinitionsView />;
      case 'customers':
        return <CustomersView />;
      case 'production':
        return <ProductionView />;
      case 'bunt':
        return <BuntView />;
      case 'cutting':
        return <CuttingView />;
      case 'machines':
        return <MachinesShiftsView />;
      case 'employees':
        return <EmployeesAttendanceView />;
      case 'inventory':
        return <InventoryView />;
      case 'purchases':
        return <PurchasesView />;
      case 'reports':
        return <ReportsImportView />;
      case 'users':
        return <UsersRolesView />;
      case 'audit':
        return <AuditLogsView />;
      default:
        return <DashboardView onNavigate={navigateTo} />;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 dark:border-slate-700 p-1 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src="/assets/aistudio/Sondos_Logo_b2222ebc.png"
              alt="شعار مصنع السندس للنسيج"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              SonDos ERP V2
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              مصنع السندس للسجاد والموكيت
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-slate-500 cursor-pointer"
          aria-label="إغلاق القائمة"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groupedModules.map(([groupName, mods]) => (
          <div key={groupName}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              {groupName}
            </div>
            <div className="space-y-0.5">
              {mods.map((mod) => {
                const Icon = MODULE_ICONS[mod.key] ?? Activity;
                const active = activeTab === mod.key;
                return (
                  <button
                    key={mod.key}
                    type="button"
                    onClick={() => navigateTo(mod.key)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{mod.labelAr}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
        {sessionUser.actualRole === 'admin' && (
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              معاينة صلاحيات دور:
            </label>
            <select
              value={previewRole ?? 'admin'}
              onChange={(e) => {
                const val = e.target.value as RoleCode;
                setPreviewRole(val === sessionUser.actualRole ? null : val);
              }}
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-xs"
            >
              {APP_ROLES.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.nameAr}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'نهاري' : 'داكن'}</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-800 rounded-md text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full">
            {sidebarContent}
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 border border-slate-200 dark:border-slate-800 rounded-md cursor-pointer"
              aria-label="فتح القائمة"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              <span>السندس ERP</span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {currentModuleMeta?.labelAr ?? 'غير مصرح'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs shrink-0">
            <div className="hidden sm:block text-slate-500 dark:text-slate-400 font-mono">
              {sessionUser.email}
            </div>
            <span className="text-slate-300 hidden sm:inline">·</span>
            <div className="font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
              {sessionUser.effectiveRoleNameAr}
              {sessionUser.isPreviewing ? ' (معاينة)' : ''}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto">
          {renderContent()}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ErpShell />
    </AuthProvider>
  );
}
