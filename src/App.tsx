import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ClipboardEdit,
  LayoutDashboard,
  Menu,
  Printer,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { DataEntryView } from './components/DataEntryView';
import { EcgLoader } from './components/MedicalIcons';
import { ReportsView, ReportsWorkspaceMode } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import {
  buildInitialRecords,
  DEFAULT_ORGANIZATION,
  INITIAL_KPIS,
} from './data/seedData';
import {
  ActiveTab,
  KpiDefinition,
  MonthlyEntryValue,
  MonthlyRecordsMap,
  OrganizationSettings,
  PrintHandoffConfig,
} from './types/kpi';
import {
  deleteStateFromTurso,
  loadStateFromTurso,
  saveStateToTurso,
} from './services/tursoStorage';
import { getLatestRecordedPeriod } from './utils/kpiHelpers';

const STORAGE_KEYS = {
  KPIS: 'mizan_kpis_v1',
  RECORDS: 'mizan_records_v1',
  ORG: 'mizan_org_v1',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'لوحة المتابعة', shortLabel: 'المتابعة', icon: LayoutDashboard },
  { id: 'entry', label: 'إدخال النسب الشهرية', shortLabel: 'الإدخال', icon: ClipboardEdit },
  { id: 'reports', label: 'التقارير والطباعة', shortLabel: 'التقارير', icon: BarChart3 },
  { id: 'settings', label: 'إعدادات المؤشرات', shortLabel: 'الإعدادات', icon: Settings },
];

export default function App() {
  const [kpis, setKpis] = useState<KpiDefinition[]>(() =>
    loadJson(STORAGE_KEYS.KPIS, INITIAL_KPIS)
  );
  const [records, setRecords] = useState<MonthlyRecordsMap>(() =>
    loadJson(STORAGE_KEYS.RECORDS, buildInitialRecords())
  );
  const [organization, setOrganization] = useState<OrganizationSettings>(() => {
    const saved = loadJson<OrganizationSettings>(STORAGE_KEYS.ORG, DEFAULT_ORGANIZATION);
    return {
      ...DEFAULT_ORGANIZATION,
      ...saved,
      organizationName:
        saved.organizationName === 'إدارة الجودة والتميز المؤسسي'
          ? DEFAULT_ORGANIZATION.organizationName
          : saved.organizationName,
      departmentHeader:
        saved.departmentHeader === 'قسم قياس وتحليل مؤشرات الأداء'
          ? DEFAULT_ORGANIZATION.departmentHeader
          : saved.departmentHeader,
      reportTitleDefault:
        saved.reportTitleDefault === 'تقرير متابعة مؤشرات الأداء الدورية'
          ? DEFAULT_ORGANIZATION.reportTitleDefault
          : saved.reportTitleDefault,
      preparedBy:
        saved.preparedBy === 'منسق الجودة والمؤشرات'
          ? DEFAULT_ORGANIZATION.preparedBy
          : saved.preparedBy,
      approvedBy:
        saved.approvedBy === 'مدير إدارة الجودة'
          ? DEFAULT_ORGANIZATION.approvedBy
          : saved.approvedBy,
    };
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [entryPeriod, setEntryPeriod] = useState<string>(() =>
    getLatestRecordedPeriod(loadJson(STORAGE_KEYS.RECORDS, buildInitialRecords()))
  );
  const [printHandoff, setPrintHandoff] = useState<PrintHandoffConfig | null>(null);
  const [reportsMode, setReportsMode] = useState<ReportsWorkspaceMode>('trend');
  const [reportFocusKpiId, setReportFocusKpiId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(
    null
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [tursoBusy, setTursoBusy] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.KPIS, JSON.stringify(kpis));
    } catch {
      // ignore storage quota issues
    }
  }, [kpis]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(records));
    } catch {
      // ignore storage quota issues
    }
  }, [records]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ORG, JSON.stringify(organization));
    } catch {
      // ignore storage quota issues
    }
  }, [organization]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!searchFocused) return;
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [searchFocused]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileDrawerOpen]);

  const lastSyncCheckRef = useRef<number>(0);

  const syncFromTursoSilently = async (options?: {
    forceFresh?: boolean;
    updateEntryPeriod?: boolean;
    bypassThrottle?: boolean;
  }) => {
    const now = Date.now();
    if (!options?.bypassThrottle && now - lastSyncCheckRef.current < 2500) {
      return;
    }
    lastSyncCheckRef.current = now;

    const res = await loadStateFromTurso(Boolean(options?.forceFresh));
    if (!res.configured || !res.exists || res.notModified || !res.data) return;

    if (Array.isArray(res.data.kpis)) {
      setKpis(res.data.kpis);
    }
    if (res.data.records && typeof res.data.records === 'object') {
      setRecords(res.data.records);
      if (options?.updateEntryPeriod) {
        setEntryPeriod(getLatestRecordedPeriod(res.data.records));
      }
    }
    if (res.data.organization && typeof res.data.organization === 'object') {
      setOrganization({
        ...DEFAULT_ORGANIZATION,
        ...res.data.organization,
      });
    }
  };

  // Fresh initial load from Turso + automatic silent refresh when returning to this tab
  useEffect(() => {
    void syncFromTursoSilently({
      forceFresh: true,
      updateEntryPeriod: true,
      bypassThrottle: true,
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncFromTursoSilently({ forceFresh: false, updateEntryPeriod: false });
      }
    };
    const handleFocus = () => {
      void syncFromTursoSilently({ forceFresh: false, updateEntryPeriod: false });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  const triggerSyncPulse = () => {
    setIsSyncing(true);
    setTimeout(() => setIsSyncing(false), 650);
  };

  const notify = (message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
  };

  const persistToTursoQuietly = (
    nextKpis: KpiDefinition[],
    nextRecords: MonthlyRecordsMap,
    nextOrg: OrganizationSettings
  ) => {
    void saveStateToTurso({
      kpis: nextKpis,
      records: nextRecords,
      organization: nextOrg,
    });
  };

  const handleAddKpi = (data: Omit<KpiDefinition, 'id' | 'createdAt'>) => {
    const newKpi: KpiDefinition = {
      ...data,
      id: `kpi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    const nextKpis = [...kpis, newKpi];
    setKpis(nextKpis);
    persistToTursoQuietly(nextKpis, records, organization);
    triggerSyncPulse();
  };

  const handleUpdateKpi = (
    id: string,
    updates: Omit<KpiDefinition, 'id' | 'createdAt'>
  ) => {
    const nextKpis = kpis.map((item) => (item.id === id ? { ...item, ...updates } : item));
    setKpis(nextKpis);
    persistToTursoQuietly(nextKpis, records, organization);
    triggerSyncPulse();
  };

  const handleDeleteKpi = (id: string) => {
    const nextKpis = kpis.filter((item) => item.id !== id);
    const nextRecords: MonthlyRecordsMap = {};
    for (const [period, entries] of Object.entries(records)) {
      const copy = { ...entries };
      delete copy[id];
      nextRecords[period] = copy;
    }
    setKpis(nextKpis);
    setRecords(nextRecords);
    persistToTursoQuietly(nextKpis, nextRecords, organization);
    triggerSyncPulse();
  };

  const handleSaveMonthRecords = (
    period: string,
    entries: Record<string, MonthlyEntryValue>
  ) => {
    const nextRecords: MonthlyRecordsMap = {
      ...records,
      [period]: entries,
    };
    setRecords(nextRecords);
    persistToTursoQuietly(kpis, nextRecords, organization);
    triggerSyncPulse();
  };

  const handleUpdateOrganization = (nextOrg: OrganizationSettings) => {
    setOrganization(nextOrg);
    persistToTursoQuietly(kpis, records, nextOrg);
    triggerSyncPulse();
  };

  const handleImportBackup = (data: {
    kpis: KpiDefinition[];
    records: MonthlyRecordsMap;
    organization?: OrganizationSettings;
  }) => {
    const nextOrg = data.organization
      ? { ...DEFAULT_ORGANIZATION, ...data.organization }
      : organization;
    setKpis(data.kpis);
    setRecords(data.records);
    if (data.organization) {
      setOrganization(nextOrg);
    }
    persistToTursoQuietly(data.kpis, data.records, nextOrg);
    triggerSyncPulse();
  };

  const handleResetSampleData = () => {
    const freshRecords = buildInitialRecords();
    setKpis(INITIAL_KPIS);
    setRecords(freshRecords);
    setOrganization(DEFAULT_ORGANIZATION);
    setEntryPeriod(getLatestRecordedPeriod(freshRecords));
    persistToTursoQuietly(INITIAL_KPIS, freshRecords, DEFAULT_ORGANIZATION);
    triggerSyncPulse();
  };

  const handleSaveToTurso = async () => {
    setTursoBusy(true);
    setIsSyncing(true);
    try {
      const res = await saveStateToTurso({ kpis, records, organization });
      if (res.ok) {
        notify('تم حفظ جميع البيانات في قاعدة بيانات Turso بنجاح.');
      } else {
        notify(
          res.error || 'تعذر حفظ البيانات في قاعدة بيانات Turso.',
          'error'
        );
      }
    } finally {
      setTursoBusy(false);
      setIsSyncing(false);
    }
  };

  const handleRestoreFromTurso = async () => {
    setTursoBusy(true);
    setIsSyncing(true);
    try {
      const res = await loadStateFromTurso(true);
      if (!res.configured) {
        notify(
          res.error ||
            'يرجى إضافة TURSO_DATABASE_URL و TURSO_AUTH_TOKEN في إعدادات البيئة أولاً.',
          'error'
        );
        return;
      }
      if (res.error) {
        notify(res.error, 'error');
        return;
      }
      if (!res.exists || !res.data) {
        notify('لا توجد بيانات محفوظة حالياً في قاعدة بيانات Turso.', 'error');
        return;
      }
      if (Array.isArray(res.data.kpis)) setKpis(res.data.kpis);
      if (res.data.records && typeof res.data.records === 'object') {
        setRecords(res.data.records);
        setEntryPeriod(getLatestRecordedPeriod(res.data.records));
      }
      if (res.data.organization && typeof res.data.organization === 'object') {
        setOrganization({
          ...DEFAULT_ORGANIZATION,
          ...res.data.organization,
        });
      }
      notify('تمت استعادة جميع البيانات من قاعدة بيانات Turso بنجاح.');
    } finally {
      setTursoBusy(false);
      setIsSyncing(false);
    }
  };

  const handleDeleteFromTurso = async () => {
    setTursoBusy(true);
    setIsSyncing(true);
    try {
      const res = await deleteStateFromTurso();
      if (res.ok) {
        notify('تم حذف البيانات المحفوظة من قاعدة بيانات Turso بنجاح.');
      } else {
        notify(
          res.error || 'تعذر حذف البيانات من قاعدة بيانات Turso.',
          'error'
        );
      }
    } finally {
      setTursoBusy(false);
      setIsSyncing(false);
    }
  };

  const handleSendToPrint = (config: PrintHandoffConfig) => {
    setPrintHandoff(config);
    setReportsMode('print');
    setActiveTab('reports');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPrintWorkspace = () => {
    setReportsMode('print');
    setActiveTab('reports');
    setMobileSearchOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const latestPeriod = useMemo(() => getLatestRecordedPeriod(records), [records]);

  const quickSearchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    return kpis
      .filter(
        (k) =>
          k.name.toLowerCase().includes(q) ||
          k.policyCode.toLowerCase().includes(q) ||
          k.department.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [kpis, globalQuery]);

  const activeNavObj = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleTabSelect = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileDrawerOpen(false);
    setMobileSearchOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (tab === 'entry' || tab === 'dashboard' || tab === 'reports') {
      void syncFromTursoSilently({ forceFresh: false, updateEntryPeriod: false });
    }
  };

  const handleOpenKpiReport = (kpiId: string) => {
    setReportFocusKpiId(kpiId);
    setReportsMode('trend');
    setGlobalQuery('');
    setSearchFocused(false);
    setMobileDrawerOpen(false);
    setMobileSearchOpen(false);
    setActiveTab('reports');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div dir="rtl" className="min-h-screen bg-[#F8FAFC] text-slate-900 flex overflow-x-clip print:block print:min-h-0 print:bg-white print:overflow-visible">
      {/* Desktop Sidebar (Right in RTL) */}
      <aside className="no-print print:hidden hidden lg:flex lg:flex-col w-64 xl:w-[272px] shrink-0 bg-white border-l border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-teal-50 text-[#0D9488] shrink-0">
            <Activity className="w-5 h-5 animate-icon-heartbeat" />
          </span>
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ميزان الأداء
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto" aria-label="التنقل الرئيسي">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-active={isActive ? 'true' : 'false'}
                onClick={() => handleTabSelect(item.id)}
                className={`nav-item-btn w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-50/90 text-[#0D9488] font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon
                  className={`nav-icon-lift w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#0D9488]' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
          {isSyncing && <EcgLoader size="sm" label="جاري حفظ البيانات..." />}
          <div className="font-semibold text-slate-700 truncate">
            {organization.organizationName}
          </div>
          <div className="font-num">
            {kpis.length} مؤشر معتمد · {Object.keys(records).length} شهر مسجل
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        {/* Sticky Clinical Glass Top Bar (Compact 52px mobile, 64px desktop) */}
        <header className="no-print clinical-header-glass h-[52px] lg:h-16 border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="فتح القائمة الجانبية"
              aria-expanded={mobileDrawerOpen}
              className="hidden sm:inline-flex lg:hidden touch-target items-center justify-center rounded-xl text-slate-700 hover:text-[#0D9488] hover:bg-teal-50/70 transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-xl bg-teal-50 text-[#0D9488] shrink-0">
              <Activity className="w-4 h-4 animate-icon-heartbeat" />
            </span>
            <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
              <span className="hidden sm:inline whitespace-nowrap">ميزان الأداء</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-bold text-slate-900 truncate text-sm sm:text-sm">
                {activeNavObj.label}
              </span>
            </div>
          </div>

          {/* Desktop Rounded Pill Global Search Bar */}
          <div ref={searchBoxRef} className="search-field-group hidden md:block relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={globalQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setGlobalQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="بحث سريع عن مؤشر أو كود سياسة..."
              className="w-full pr-10 pl-4 py-2 text-xs bg-[#F1F5F9] border border-transparent rounded-full text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/15 transition-all duration-200 ease-out"
            />

            {searchFocused && globalQuery.trim().length > 0 && (
              <div className="absolute right-0 left-0 mt-2 bg-white border border-slate-200 rounded-2xl shadow-lg z-50 overflow-hidden">
                {quickSearchResults.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    لا توجد مؤشرات مطابقة لـ "{globalQuery}"
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {quickSearchResults.map((kpi) => {
                      const val = records[latestPeriod]?.[kpi.id]?.value;
                      return (
                        <button
                          key={kpi.id}
                          type="button"
                          onClick={() => handleOpenKpiReport(kpi.id)}
                          className="w-full px-4 py-2.5 text-right hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {kpi.name}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {kpi.policyCode} · {kpi.department}
                            </div>
                          </div>
                          <span className="font-num text-xs font-bold text-[#0284C7] shrink-0">
                            {val !== undefined ? `${val}${kpi.unit}` : '—'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Mobile Quick Search Trigger */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              aria-label="بحث سريع في المؤشرات"
              className={`md:hidden touch-target inline-flex items-center justify-center rounded-full transition-colors ${
                mobileSearchOpen
                  ? 'bg-teal-50 text-[#0D9488]'
                  : 'text-slate-600 hover:text-[#0D9488] hover:bg-teal-50/70'
              }`}
            >
              {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            {activeTab !== 'reports' && (
              <button
                type="button"
                onClick={handleOpenPrintWorkspace}
                className="nav-item-btn inline-flex items-center justify-center gap-2 px-3 sm:px-4 min-h-[40px] sm:min-h-[36px] text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-full transition-all duration-200 ease-out whitespace-nowrap shrink-0 shadow-xs"
                aria-label="طباعة تقرير"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">طباعة تقرير</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile Expandable Search Panel */}
        {mobileSearchOpen && (
          <div className="no-print md:hidden bg-white border-b border-slate-200 px-3 py-3 space-y-2.5 sticky top-[52px] z-20 shadow-sm">
            <div className="search-field-group relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="ابحث باسم المؤشر أو كود السياسة..."
                className="w-full pr-10 pl-4 py-2.5 text-base sm:text-sm bg-[#F1F5F9] border border-transparent rounded-full text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D9488] focus:outline-none"
              />
            </div>

            {globalQuery.trim().length > 0 && (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden bg-white">
                {quickSearchResults.length === 0 ? (
                  <div className="p-3.5 text-xs text-slate-500 text-center">
                    لا توجد مؤشرات مطابقة
                  </div>
                ) : (
                  quickSearchResults.map((kpi) => {
                    const val = records[latestPeriod]?.[kpi.id]?.value;
                    return (
                      <button
                        key={kpi.id}
                        type="button"
                        onClick={() => handleOpenKpiReport(kpi.id)}
                        className="w-full px-3.5 py-3 text-right hover:bg-slate-50 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {kpi.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {kpi.policyCode} · {kpi.department}
                          </div>
                        </div>
                        <span className="font-num text-xs font-bold text-[#0284C7] shrink-0">
                          {val !== undefined ? `${val}${kpi.unit}` : '—'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Active View Workspace */}
        <main className="flex-1 px-3 py-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto print:p-0 print:pb-0 print:max-w-none">
          {activeTab === 'dashboard' && (
            <DashboardView
              kpis={kpis}
              records={records}
              onNavigate={handleTabSelect}
              onSelectEntryPeriod={setEntryPeriod}
              onSendToPrint={handleSendToPrint}
            />
          )}

          {activeTab === 'entry' && (
            <DataEntryView
              kpis={kpis}
              records={records}
              initialPeriod={entryPeriod}
              onSaveMonthRecords={handleSaveMonthRecords}
              onRefreshFromCloud={handleRestoreFromTurso}
              cloudRefreshing={tursoBusy}
              onNotify={notify}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              key={reportFocusKpiId || 'reports-default'}
              kpis={kpis}
              records={records}
              organization={organization}
              focusKpiId={reportFocusKpiId}
              activeMode={reportsMode}
              onModeChange={setReportsMode}
              handoffConfig={printHandoff}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              kpis={kpis}
              records={records}
              organization={organization}
              onAddKpi={handleAddKpi}
              onUpdateKpi={handleUpdateKpi}
              onDeleteKpi={handleDeleteKpi}
              onUpdateOrganization={handleUpdateOrganization}
              onImportBackup={handleImportBackup}
              onResetSampleData={handleResetSampleData}
              onSaveToTurso={handleSaveToTurso}
              onRestoreFromTurso={handleRestoreFromTurso}
              onDeleteFromTurso={handleDeleteFromTurso}
              tursoBusy={tursoBusy}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (Thumb Zone, Hidden on Desktop & Print) */}
      <nav
        aria-label="التنقل السريع للهاتف"
        className="no-print print:hidden lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_16px_-6px_rgba(15,23,42,0.08)] pb-safe"
      >
        <div className="grid grid-cols-4 h-[60px] max-w-lg mx-auto px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-active={isActive ? 'true' : 'false'}
                onClick={() => handleTabSelect(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                  isActive
                    ? 'text-[#0D9488] font-bold'
                    : 'text-slate-500 hover:text-slate-800 font-medium'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 w-8 h-0.5 rounded-full bg-[#0D9488]"
                  />
                )}
                <Icon className={`w-5 h-5 ${isActive ? 'text-[#0D9488]' : 'text-slate-400'}`} />
                <span className="text-[11px] leading-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Tablet Slide-Over Side Navigation Drawer (sm..md, Hidden on Desktop & Print) */}
      <div
        className={`no-print lg:hidden fixed inset-0 z-50 transition-opacity duration-250 ${
          mobileDrawerOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!mobileDrawerOpen}
      >
        {/* Backdrop */}
        <div
          onClick={() => setMobileDrawerOpen(false)}
          className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px]"
        />

        {/* Slide-Over Panel */}
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="القائمة الجانبية للتنقل"
          className={`absolute top-0 bottom-0 right-0 w-72 max-w-[84vw] bg-white border-l border-slate-200 shadow-2xl flex flex-col transition-transform duration-300 ease-out ${
            mobileDrawerOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-teal-50 text-[#0D9488] shrink-0">
                <Activity className="w-5 h-5 animate-icon-heartbeat" />
              </span>
              <span className="text-base font-bold tracking-tight text-slate-900 truncate">
                ميزان الأداء
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="إغلاق القائمة الجانبية"
              className="touch-target inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto p-4 space-y-1.5" aria-label="التنقل الجانبي للهاتف">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-active={isActive ? 'true' : 'false'}
                  onClick={() => handleTabSelect(item.id)}
                  className={`nav-item-btn w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                    isActive
                      ? 'bg-teal-50/90 text-[#0D9488] font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Icon
                    className={`nav-icon-lift w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#0D9488]' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5 pb-safe">
            {isSyncing && <EcgLoader size="sm" label="جاري حفظ البيانات..." />}
            <div className="font-semibold text-slate-700 truncate">
              {organization.organizationName}
            </div>
            <div className="font-num">
              {kpis.length} مؤشر معتمد · {Object.keys(records).length} شهر مسجل
            </div>
          </div>
        </aside>
      </div>

      {/* Inline Toast Feedback (Positioned cleanly above mobile bottom bar) */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-[76px] lg:bottom-5 left-3 right-3 sm:right-auto sm:left-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg text-sm font-medium border ${
            toast.tone === 'error'
              ? 'bg-[#FEE2E2] text-[#DC2626] border-rose-200'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
        </div>
      )}
    </div>
  );
}
