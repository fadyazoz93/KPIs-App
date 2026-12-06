import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  Edit2,
  Globe,
  Image as ImageIcon,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  KpiDefinition,
  KpiExternalSource,
  KpiPolarity,
  MonthlyRecordsMap,
  OrganizationSettings,
} from '../types/kpi';
import {
  DiscoveredIndicatorOption,
  inspectExternalAppUrl,
  inspectSharedTursoTable,
  listSharedTursoTablesClient,
} from '../services/externalSource';
import { formatNumber } from '../utils/kpiHelpers';
import { DriveLogoImage } from './DriveLogoImage';

interface SettingsViewProps {
  kpis: KpiDefinition[];
  records: MonthlyRecordsMap;
  organization: OrganizationSettings;
  onAddKpi: (kpi: Omit<KpiDefinition, 'id' | 'createdAt'>) => void;
  onUpdateKpi: (id: string, updates: Omit<KpiDefinition, 'id' | 'createdAt'>) => void;
  onDeleteKpi: (id: string) => void;
  onUpdateOrganization: (org: OrganizationSettings) => void;
  onImportBackup: (data: {
    kpis: KpiDefinition[];
    records: MonthlyRecordsMap;
    organization?: OrganizationSettings;
  }) => void;
  onResetSampleData: () => void;
  onSaveToTurso: () => Promise<void>;
  onRestoreFromTurso: () => Promise<void>;
  onDeleteFromTurso: () => Promise<void>;
  tursoBusy: boolean;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const EMPTY_FORM: Omit<KpiDefinition, 'id' | 'createdAt'> = {
  name: '',
  policyCode: '',
  definition: '',
  formula: '',
  department: '',
  target: 90,
  polarity: 'higher_better',
  unit: '%',
  numeratorLabel: '',
  denominatorLabel: '',
};

const normalizeExternalUrl = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${pathname}${parsed.search}`;
  } catch {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  kpis,
  records,
  organization,
  onAddKpi,
  onUpdateKpi,
  onDeleteKpi,
  onUpdateOrganization,
  onImportBackup,
  onResetSampleData,
  onSaveToTurso,
  onRestoreFromTurso,
  onDeleteFromTurso,
  tursoBusy,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<KpiDefinition, 'id' | 'createdAt'>>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmTursoRestore, setConfirmTursoRestore] = useState(false);
  const [confirmTursoDelete, setConfirmTursoDelete] = useState(false);
  const [orgForm, setOrgForm] = useState<OrganizationSettings>(organization);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // External compliance source linking state (inside KPI Add/Edit form)
  const [sourceMode, setSourceMode] = useState<'none' | 'url' | 'turso_table'>('none');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceTable, setSourceTable] = useState('');
  const [sourceIndicatorKey, setSourceIndicatorKey] = useState('');
  const [sourceIndicatorLabel, setSourceIndicatorLabel] = useState('');
  const [discoveredIndicators, setDiscoveredIndicators] = useState<DiscoveredIndicatorOption[]>([]);
  const [tursoTables, setTursoTables] = useState<string[]>([]);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectFeedback, setInspectFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
    suggestTurso?: boolean;
  } | null>(null);
  const discoveredCacheRef = useRef<Record<string, DiscoveredIndicatorOption[]>>({});
  const lastAutoInspectedSourceRef = useRef<string>('');

  useEffect(() => {
    setOrgForm(organization);
  }, [organization]);

  const normalizedSourceUrl = useMemo(() => normalizeExternalUrl(sourceUrl), [sourceUrl]);

  // Unique external URLs already linked to other KPI cards (for quick reuse without retyping)
  const existingLinkedUrls = useMemo(() => {
    const map = new Map<string, { url: string; count: number; labels: string[] }>();
    for (const k of kpis) {
      if (k.id === editingId) continue;
      if (k.externalSource?.type !== 'url' || !k.externalSource.appUrl) continue;
      const norm = normalizeExternalUrl(k.externalSource.appUrl);
      if (!norm) continue;
      const existing = map.get(norm);
      if (existing) {
        existing.count += 1;
        existing.labels.push(k.policyCode);
      } else {
        map.set(norm, {
          url: k.externalSource.appUrl,
          count: 1,
          labels: [k.policyCode],
        });
      }
    }
    return Array.from(map.values());
  }, [kpis, editingId]);

  // Other KPI cards sharing the exact same URL as the currently entered URL
  const sameUrlLinkedKpis = useMemo(() => {
    if (!normalizedSourceUrl) return [];
    return kpis.filter(
      (k) =>
        k.id !== editingId &&
        k.externalSource?.type === 'url' &&
        k.externalSource.appUrl &&
        normalizeExternalUrl(k.externalSource.appUrl) === normalizedSourceUrl
    );
  }, [kpis, editingId, normalizedSourceUrl]);

  // Other KPI cards sharing the exact same Turso table
  const sameTableLinkedKpis = useMemo(() => {
    const tbl = sourceTable.trim();
    if (!tbl) return [];
    return kpis.filter(
      (k) =>
        k.id !== editingId &&
        k.externalSource?.type === 'turso_table' &&
        k.externalSource.tableName?.trim() === tbl
    );
  }, [kpis, editingId, sourceTable]);

  // Map indicatorKey -> other KPI cards already using that exact indicator on the same source
  const assignedIndicatorMap = useMemo(() => {
    const peers = sourceMode === 'url' ? sameUrlLinkedKpis : sameTableLinkedKpis;
    const map: Record<string, KpiDefinition[]> = {};
    for (const peer of peers) {
      const key = peer.externalSource?.indicatorKey;
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(peer);
    }
    return map;
  }, [sourceMode, sameUrlLinkedKpis, sameTableLinkedKpis]);

  const conflictingPeers = useMemo(() => {
    const key = sourceIndicatorKey.trim();
    if (!key) return [];
    return assignedIndicatorMap[key] || [];
  }, [assignedIndicatorMap, sourceIndicatorKey]);

  const filteredKpis = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return kpis;
    return kpis.filter(
      (k) =>
        k.name.toLowerCase().includes(q) ||
        k.policyCode.toLowerCase().includes(q) ||
        k.definition.toLowerCase().includes(q) ||
        k.formula.toLowerCase().includes(q) ||
        k.department.toLowerCase().includes(q)
    );
  }, [kpis, search]);

  const resetExternalSourceState = (ext?: KpiExternalSource) => {
    setInspectFeedback(null);
    lastAutoInspectedSourceRef.current = '';
    if (!ext) {
      setDiscoveredIndicators([]);
      setSourceMode('none');
      setSourceUrl('');
      setSourceTable('');
      setSourceIndicatorKey('');
      setSourceIndicatorLabel('');
      return;
    }
    setSourceMode(ext.type);
    setSourceUrl(ext.appUrl || '');
    setSourceTable(ext.tableName || '');
    setSourceIndicatorKey(ext.indicatorKey || '');
    setSourceIndicatorLabel(ext.indicatorLabel || '');
    const cacheKey =
      ext.type === 'url' && ext.appUrl
        ? `url:${normalizeExternalUrl(ext.appUrl)}`
        : ext.type === 'turso_table' && ext.tableName
          ? `table:${ext.tableName.trim()}`
          : '';
    setDiscoveredIndicators(cacheKey ? discoveredCacheRef.current[cacheKey] || [] : []);
  };

  const openAddForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    resetExternalSourceState(undefined);
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditForm = (kpi: KpiDefinition) => {
    setEditingId(kpi.id);
    setForm({
      name: kpi.name,
      policyCode: kpi.policyCode,
      definition: kpi.definition,
      formula: kpi.formula,
      department: kpi.department,
      target: kpi.target,
      polarity: kpi.polarity,
      unit: kpi.unit || '%',
      numeratorLabel: kpi.numeratorLabel || '',
      denominatorLabel: kpi.denominatorLabel || '',
    });
    resetExternalSourceState(kpi.externalSource);
    setFormError('');
    setIsFormOpen(true);
  };

  const applyDiscoveredIndicators = (
    indicators: DiscoveredIndicatorOption[],
    options: { isRepeatedSource: boolean; labelPrefix: string; resetSelection?: boolean }
  ) => {
    setDiscoveredIndicators(indicators);

    if (indicators.length === 1) {
      setSourceIndicatorKey(indicators[0].key);
      setSourceIndicatorLabel(indicators[0].label);
      setInspectFeedback({
        tone: 'success',
        message: `تم اكتشاف مؤشر واحد (${indicators[0].label}) وربطه تلقائياً.`,
      });
      return;
    }

    // Multiple indicators: keep current key ONLY if it still exists in the discovered list
    // and resetSelection was not explicitly requested; otherwise leave unselected so the user picks explicitly.
    const keepCurrent =
      !options.resetSelection &&
      Boolean(sourceIndicatorKey) &&
      indicators.some((i) => i.key === sourceIndicatorKey);
    if (!keepCurrent) {
      setSourceIndicatorKey('');
      setSourceIndicatorLabel('');
    }

    setInspectFeedback({
      tone: 'success',
      message: options.isRepeatedSource
        ? `تم اكتشاف ${indicators.length} مؤشر في هذا ${options.labelPrefix} المشترك. اختر المؤشر الخاص بهذا الكارت من القائمة أدناه.`
        : `تم اكتشاف ${indicators.length} مؤشر متاح لاستخراج نسبة الالتزام النهائية. اختر المؤشر المطلوب لهذا الكارت أدناه.`,
    });
  };

  const handleInspectUrl = async (
    urlOverride?: string,
    options?: { forceRefresh?: boolean; resetSelection?: boolean }
  ) => {
    const rawUrl = (urlOverride ?? sourceUrl).trim();
    if (!rawUrl) {
      setInspectFeedback({ tone: 'error', message: 'أدخل رابط التطبيق الخارجي أولاً.' });
      return;
    }

    const norm = normalizeExternalUrl(rawUrl);
    const cacheKey = `url:${norm}`;
    const isRepeated = kpis.some(
      (k) =>
        k.id !== editingId &&
        k.externalSource?.type === 'url' &&
        k.externalSource.appUrl &&
        normalizeExternalUrl(k.externalSource.appUrl) === norm
    );

    if (!options?.forceRefresh && discoveredCacheRef.current[cacheKey]?.length) {
      applyDiscoveredIndicators(discoveredCacheRef.current[cacheKey], {
        isRepeatedSource: isRepeated,
        labelPrefix: 'الرابط',
        resetSelection: options?.resetSelection,
      });
      return;
    }

    setInspectBusy(true);
    setInspectFeedback(null);
    const res = await inspectExternalAppUrl(rawUrl);
    setInspectBusy(false);

    if (!res.ok || !res.indicators) {
      setDiscoveredIndicators([]);
      setInspectFeedback({
        tone: 'error',
        message: res.error || 'تعذر قراءة المؤشرات من الرابط.',
        suggestTurso: res.suggestTurso || res.authRequired,
      });
      return;
    }

    const finalUrl = res.resolvedUrl && res.resolvedUrl !== rawUrl ? res.resolvedUrl : rawUrl;
    if (finalUrl !== sourceUrl.trim()) {
      setSourceUrl(finalUrl);
    }

    discoveredCacheRef.current[cacheKey] = res.indicators;
    const resolvedKey = `url:${normalizeExternalUrl(finalUrl)}`;
    discoveredCacheRef.current[resolvedKey] = res.indicators;

    applyDiscoveredIndicators(res.indicators, {
      isRepeatedSource: isRepeated,
      labelPrefix: 'الرابط',
      resetSelection: options?.resetSelection,
    });
  };

  const handleLoadTursoTables = async () => {
    setInspectBusy(true);
    setInspectFeedback(null);
    const res = await listSharedTursoTablesClient();
    setInspectBusy(false);

    if (!res.ok) {
      setInspectFeedback({
        tone: 'error',
        message: res.error || 'تعذر استعراض جداول Turso.',
      });
      return;
    }

    const tables = res.tables || [];
    setTursoTables(tables);
    if (tables.length === 0) {
      setInspectFeedback({
        tone: 'error',
        message: 'لا توجد جداول لتطبيقات أخرى في قاعدة بيانات Turso حالياً.',
      });
      return;
    }

    const nextTable = sourceTable && tables.includes(sourceTable) ? sourceTable : tables[0];
    setSourceTable(nextTable);
    setInspectFeedback({
      tone: 'success',
      message: `تم العثور على ${tables.length} جدول في قاعدة بيانات Turso. اختر الجدول ثم اضغط «فحص الجدول».`,
    });
  };

  const handleInspectTursoTable = async (
    tableOverride?: string,
    options?: { forceRefresh?: boolean }
  ) => {
    const targetTable = (tableOverride ?? sourceTable).trim();
    if (!targetTable) {
      setInspectFeedback({ tone: 'error', message: 'اختر جدولاً من قاعدة بيانات Turso أولاً.' });
      return;
    }

    const cacheKey = `table:${targetTable}`;
    const isRepeated = kpis.some(
      (k) =>
        k.id !== editingId &&
        k.externalSource?.type === 'turso_table' &&
        k.externalSource.tableName?.trim() === targetTable
    );

    if (!options?.forceRefresh && discoveredCacheRef.current[cacheKey]?.length) {
      applyDiscoveredIndicators(discoveredCacheRef.current[cacheKey], {
        isRepeatedSource: isRepeated,
        labelPrefix: 'الجدول',
      });
      return;
    }

    setInspectBusy(true);
    setInspectFeedback(null);
    const res = await inspectSharedTursoTable(targetTable);
    setInspectBusy(false);

    if (!res.ok || !res.indicators) {
      setDiscoveredIndicators([]);
      setInspectFeedback({
        tone: 'error',
        message: res.error || 'تعذر استخراج نسب الالتزام من هذا الجدول.',
      });
      return;
    }

    discoveredCacheRef.current[cacheKey] = res.indicators;
    applyDiscoveredIndicators(res.indicators, {
      isRepeatedSource: isRepeated,
      labelPrefix: 'الجدول',
    });
  };

  // When a URL or Turso table already used in another KPI card is entered/reused,
  // automatically load its indicators so the user immediately chooses which indicator belongs to this card.
  useEffect(() => {
    if (!isFormOpen) return;
    if (sourceMode === 'url' && normalizedSourceUrl && sameUrlLinkedKpis.length > 0) {
      const sig = `url:${normalizedSourceUrl}`;
      if (lastAutoInspectedSourceRef.current === sig) return;
      lastAutoInspectedSourceRef.current = sig;
      void handleInspectUrl(sourceUrl);
    } else if (
      sourceMode === 'turso_table' &&
      sourceTable.trim() &&
      sameTableLinkedKpis.length > 0
    ) {
      const sig = `table:${sourceTable.trim()}`;
      if (lastAutoInspectedSourceRef.current === sig) return;
      lastAutoInspectedSourceRef.current = sig;
      void handleInspectTursoTable(sourceTable.trim());
    }
  }, [
    isFormOpen,
    sourceMode,
    normalizedSourceUrl,
    sameUrlLinkedKpis.length,
    sourceTable,
    sameTableLinkedKpis.length,
  ]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('يرجى إدخال اسم المؤشر.');
      return;
    }
    if (!form.policyCode.trim()) {
      setFormError('يرجى إدخال كود السياسة المرتبط بالمؤشر.');
      return;
    }
    if (!form.definition.trim()) {
      setFormError('يرجى إدخال تعريف المؤشر.');
      return;
    }
    if (!form.formula.trim()) {
      setFormError('يرجى إدخال المعادلة الحسابية الخاصة بالمؤشر.');
      return;
    }

    let externalSource: KpiExternalSource | undefined;
    if (sourceMode === 'url') {
      if (!sourceUrl.trim()) {
        setFormError('يرجى إدخال رابط التطبيق الآخر أو التحويل إلى الإدخال اليدوي.');
        return;
      }
      if (!sourceIndicatorKey.trim()) {
        setFormError('يرجى فحص الرابط واختيار المؤشر المطلوب استخراج نسبة الالتزام منه.');
        return;
      }
      externalSource = {
        type: 'url',
        appUrl: sourceUrl.trim(),
        indicatorKey: sourceIndicatorKey.trim(),
        indicatorLabel: sourceIndicatorLabel.trim() || undefined,
      };
    } else if (sourceMode === 'turso_table') {
      if (!sourceTable.trim()) {
        setFormError('يرجى اختيار جدول من قاعدة بيانات Turso المشتركة.');
        return;
      }
      if (!sourceIndicatorKey.trim()) {
        setFormError('يرجى فحص الجدول واختيار المؤشر المطلوب لهذا الكارت.');
        return;
      }
      externalSource = {
        type: 'turso_table',
        tableName: sourceTable.trim(),
        indicatorKey: sourceIndicatorKey.trim(),
        indicatorLabel: sourceIndicatorLabel.trim() || undefined,
      };
    }

    const cleaned: Omit<KpiDefinition, 'id' | 'createdAt'> = {
      ...form,
      name: form.name.trim(),
      policyCode: form.policyCode.trim().toUpperCase(),
      definition: form.definition.trim(),
      formula: form.formula.trim(),
      department: form.department.trim() || 'عام',
      target: Number(form.target) || 0,
      unit: form.unit.trim() || '%',
      numeratorLabel: form.numeratorLabel?.trim() || undefined,
      denominatorLabel: form.denominatorLabel?.trim() || undefined,
      externalSource,
    };

    if (editingId) {
      onUpdateKpi(editingId, cleaned);
      onNotify(`تم تحديث المؤشر "${cleaned.name}" بنجاح.`);
    } else {
      onAddKpi(cleaned);
      onNotify(`تم إضافة المؤشر "${cleaned.name}" (${cleaned.policyCode}) بنجاح.`);
    }
    setIsFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    resetExternalSourceState(undefined);
  };

  const handleSaveOrganization = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateOrganization(orgForm);
    onNotify('تم حفظ بيانات ترويسة التقارير بنجاح.');
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      organization,
      kpis,
      records,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kpi-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('تم تصدير النسخة الاحتياطية بنجاح.');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.kpis) || typeof parsed.records !== 'object') {
          onNotify('صيغة الملف غير صالحة. يرجى اختيار ملف نسخة احتياطية صحيح.', 'error');
          return;
        }
        onImportBackup({
          kpis: parsed.kpis,
          records: parsed.records,
          organization: parsed.organization,
        });
        if (parsed.organization) {
          setOrgForm(parsed.organization);
        }
        onNotify(`تم استيراد ${parsed.kpis.length} مؤشر وبياناتها الشهرية بنجاح.`);
      } catch {
        onNotify('تعذر قراءة ملف النسخة الاحتياطية.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            إعدادات مؤشرات الأداء
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            تعريف المؤشرات وربطها بأكواد السياسات وتحديد تعريف المؤشر والمعادلة الحسابية الخاصة به
          </p>
        </div>

        <button
          type="button"
          onClick={openAddForm}
          className="touch-target inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] transition-colors whitespace-nowrap shrink-0 shadow-2xs"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة مؤشر جديد</span>
        </button>
      </div>

      {/* Add / Edit KPI Form Panel */}
      {isFormOpen && (
        <div className="clinical-card p-6 border-[#0D9488]/30">
          <div className="flex items-center justify-between pb-4 mb-5 border-b border-slate-200">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {editingId ? 'تعديل بيانات المؤشر' : 'إدراج مؤشر أداء جديد'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                جميع الحقول الأساسية مطلوبة لضمان دقة القياس والظهور الصحيح في التقارير المطبوعة
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              aria-label="إغلاق النموذج"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-5">
            {formError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-6">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  اسم المؤشر <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="مثال: نسبة الالتزام باكتمال توثيق السجلات"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  كود السياسة المرتبط <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.policyCode}
                  onChange={(e) => setForm({ ...form, policyCode: e.target.value })}
                  placeholder="QPS-01"
                  className="w-full px-3.5 py-2.5 text-sm font-mono uppercase text-left border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  القسم / الإدارة
                </label>
                <input
                  type="text"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="مثال: الجودة والسلامة"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  تعريف المؤشر <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={form.definition}
                  onChange={(e) => setForm({ ...form, definition: e.target.value })}
                  placeholder="وصف واضح لما يقيسه المؤشر والهدف من متابعته شهرياً..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  المعادلة الحسابية <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={form.formula}
                  onChange={(e) => setForm({ ...form, formula: e.target.value })}
                  placeholder="مثال: (عدد الحالات المطابقة ÷ إجمالي الحالات المفحوصة) × 100"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 resize-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  اتجاه الأداء الأفضل
                </label>
                <select
                  value={form.polarity}
                  onChange={(e) => setForm({ ...form, polarity: e.target.value as KpiPolarity })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                >
                  <option value="higher_better">الأعلى أفضل</option>
                  <option value="lower_better">الأقل أفضل</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  تسمية البسط (اختياري للحاسبة)
                </label>
                <input
                  type="text"
                  value={form.numeratorLabel || ''}
                  onChange={(e) => setForm({ ...form, numeratorLabel: e.target.value })}
                  placeholder="مثال: عدد السجلات المكتملة"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  تسمية المقام (اختياري للحاسبة)
                </label>
                <input
                  type="text"
                  value={form.denominatorLabel || ''}
                  onChange={(e) => setForm({ ...form, denominatorLabel: e.target.value })}
                  placeholder="مثال: إجمالي السجلات"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            {/* External Compliance Source Linking Section */}
            <div className="pt-4 border-t border-slate-200 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Link2 className="w-4 h-4 text-[#0D9488]" />
                    <span>جلب نسبة الالتزام النهائية تلقائياً من تطبيق آخر (اختياري)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    عند ربط المؤشر برابط تطبيق خارجي أو جدول مشترك، تُجلب نسبة الالتزام النهائية تلقائياً دون إدخالها يدوياً، ويمكنك اختيار المؤشر المحدد إذا كان التطبيق الآخر يحتوي أكثر من مؤشر.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
                  {(
                    [
                      ['none', 'إدخال يدوي'],
                      ['url', 'رابط تطبيق آخر'],
                      ['turso_table', 'قاعدة Turso المشتركة'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setSourceMode(mode);
                        setInspectFeedback(null);
                        setDiscoveredIndicators([]);
                      }}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        sourceMode === mode
                          ? 'bg-white text-[#0D9488] shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {sourceMode === 'url' && (
                <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                    <div className="md:col-span-9">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        رابط التطبيق الآخر (HTTPS أو رابط الـ API)
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={sourceUrl}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setSourceUrl(nextVal);
                          const nextNorm = normalizeExternalUrl(nextVal);
                          if (nextNorm !== normalizedSourceUrl) {
                            setDiscoveredIndicators([]);
                            setSourceIndicatorKey('');
                            setSourceIndicatorLabel('');
                            setInspectFeedback(null);
                          }
                        }}
                        placeholder="https://other-app.vercel.app/api/kpis"
                        className="w-full px-3.5 py-2 text-xs font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <button
                        type="button"
                        disabled={inspectBusy}
                        onClick={() => void handleInspectUrl(undefined, { forceRefresh: true })}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>{inspectBusy ? 'جاري الفحص...' : 'فحص الرابط'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick-pick already linked external app URLs (multi-KPI reuse) */}
                  {existingLinkedUrls.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-600">
                        روابط تطبيقات مستخدمة في كروت أخرى (اضغط لإعادة استخدام الرابط واختيار مؤشر آخر منه):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {existingLinkedUrls.map((entry) => {
                          const isSelected =
                            normalizeExternalUrl(entry.url) === normalizedSourceUrl;
                          return (
                            <button
                              key={entry.url}
                              type="button"
                              onClick={() => {
                                setSourceUrl(entry.url);
                                setSourceIndicatorKey('');
                                setSourceIndicatorLabel('');
                                lastAutoInspectedSourceRef.current = `url:${normalizeExternalUrl(entry.url)}`;
                                void handleInspectUrl(entry.url, { resetSelection: true });
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-lg border transition-colors ${
                                isSelected
                                  ? 'bg-sky-50 border-[#0284C7] text-sky-900 font-semibold'
                                  : 'bg-white border-slate-200 text-slate-700 hover:border-sky-300 hover:bg-sky-50/40'
                              }`}
                            >
                              <Link2 className="w-3 h-3 text-[#0284C7] shrink-0" />
                              <span dir="ltr" className="font-mono max-w-[230px] truncate">
                                {entry.url}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                ({entry.count} كارت)
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Repeated URL notice when the same URL is linked to other KPI cards */}
                  {sameUrlLinkedKpis.length > 0 && (
                    <div className="flex items-start gap-2 text-xs px-3 py-2.5 rounded-lg bg-sky-50/80 border border-sky-200 text-sky-900">
                      <AlertCircle className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-semibold">
                          هذا الرابط مُستخدم بالفعل في {sameUrlLinkedKpis.length} كارت آخر — اختر المؤشر المخصص لهذا الكارت:
                        </div>
                        <div className="text-[11px] text-sky-800/90">
                          المرتبط حالياً:{' '}
                          {sameUrlLinkedKpis
                            .map(
                              (peer) =>
                                `${peer.policyCode} (${peer.externalSource?.indicatorLabel || peer.externalSource?.indicatorKey})`
                            )
                            .join(' · ')}
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectFeedback && (
                    <div
                      className={`text-xs px-3 py-2.5 rounded-lg border space-y-2 ${
                        inspectFeedback.tone === 'success'
                          ? 'bg-teal-50/70 border-teal-200 text-teal-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <div>{inspectFeedback.message}</div>
                      {inspectFeedback.tone === 'error' && inspectFeedback.suggestTurso && (
                        <button
                          type="button"
                          onClick={() => {
                            setSourceMode('turso_table');
                            setDiscoveredIndicators([]);
                            setSourceIndicatorKey('');
                            setSourceIndicatorLabel('');
                            setInspectFeedback(null);
                            void handleLoadTursoTables();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg transition-colors"
                        >
                          <Database className="w-3.5 h-3.5" />
                          <span>الربط عبر «قاعدة Turso المشتركة» واستعراض الجداول</span>
                        </button>
                      )}
                    </div>
                  )}

                  {discoveredIndicators.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-800">
                        اختر المؤشر المقصود لهذا الكارت (نسبة الالتزام النهائية)
                        <span className="text-rose-600 mr-1">*</span>
                      </label>
                      <select
                        value={sourceIndicatorKey}
                        onChange={(e) => {
                          const key = e.target.value;
                          setSourceIndicatorKey(key);
                          const match = discoveredIndicators.find((i) => i.key === key);
                          setSourceIndicatorLabel(match ? match.label : '');
                        }}
                        className={`w-full px-3 py-2.5 text-xs font-medium bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 ${
                          !sourceIndicatorKey
                            ? 'border-[#0284C7] ring-1 ring-sky-200'
                            : 'border-slate-300'
                        }`}
                      >
                        {discoveredIndicators.length > 1 && (
                          <option value="">— اختر المؤشر المخصص لهذا الكارت —</option>
                        )}
                        {discoveredIndicators.map((ind) => {
                          const assignedPeers = assignedIndicatorMap[ind.key] || [];
                          const assignedSuffix =
                            assignedPeers.length > 0
                              ? ` [مرتبط بكارت: ${assignedPeers.map((p) => p.policyCode).join('، ')}]`
                              : '';
                          return (
                            <option key={ind.key} value={ind.key}>
                              {ind.label} — نسبة الالتزام: {formatNumber(ind.value, 1)}%
                              {ind.matchedPeriod ? ` (${ind.matchedPeriod})` : ''}
                              {assignedSuffix}
                            </option>
                          );
                        })}
                      </select>

                      {sourceIndicatorKey && conflictingPeers.length === 0 && (
                        <div className="flex items-center gap-1.5 text-[11px] text-teal-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>تم تحديد المؤشر لهذا الكارت بنجاح، وسيتم جلب نسبته تلقائياً.</span>
                        </div>
                      )}

                      {conflictingPeers.length > 0 && (
                        <div className="flex items-start gap-1.5 text-[11px] px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            تنبيه: نفس هذا المؤشر مرتبط بالفعل بكارت آخر (
                            {conflictingPeers
                              .map((p) => `${p.name} - ${p.policyCode}`)
                              .join('، ')}
                            ). إذا كان هذا الكارت يقيس مؤشراً مختلفاً من نفس الرابط، اختر المؤشر الآخر من القائمة.
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        معرّف المؤشر في المصدر
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={sourceIndicatorKey}
                        onChange={(e) => setSourceIndicatorKey(e.target.value)}
                        placeholder="يُملأ تلقائياً بعد اختيار المؤشر"
                        className="w-full px-3 py-2 text-xs font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        اسم العرض للمصدر (اختياري)
                      </label>
                      <input
                        type="text"
                        value={sourceIndicatorLabel}
                        onChange={(e) => setSourceIndicatorLabel(e.target.value)}
                        placeholder="مثال: تطبيق نظافة الأيدي"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>
                  </div>
                </div>
              )}

              {sourceMode === 'turso_table' && (
                <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                    <div className="md:col-span-6">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        اسم الجدول في قاعدة بيانات Turso المشتركة
                      </label>
                      {tursoTables.length > 0 ? (
                        <select
                          value={sourceTable}
                          onChange={(e) => {
                            const tbl = e.target.value;
                            setSourceTable(tbl);
                            setDiscoveredIndicators([]);
                            setSourceIndicatorKey('');
                            setSourceIndicatorLabel('');
                          }}
                          className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                        >
                          {tursoTables.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          dir="ltr"
                          value={sourceTable}
                          onChange={(e) => {
                            setSourceTable(e.target.value);
                            setDiscoveredIndicators([]);
                            setSourceIndicatorKey('');
                            setSourceIndicatorLabel('');
                          }}
                          placeholder="اضغط «استعراض الجداول» أو اكتب اسم الجدول"
                          className="w-full px-3 py-2 text-xs font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                        />
                      )}
                    </div>
                    <div className="md:col-span-3">
                      <button
                        type="button"
                        disabled={inspectBusy}
                        onClick={() => void handleLoadTursoTables()}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Database className="w-3.5 h-3.5" />
                        <span>استعراض الجداول</span>
                      </button>
                    </div>
                    <div className="md:col-span-3">
                      <button
                        type="button"
                        disabled={inspectBusy || !sourceTable.trim()}
                        onClick={() =>
                          void handleInspectTursoTable(undefined, { forceRefresh: true })
                        }
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{inspectBusy ? 'جاري الفحص...' : 'فحص الجدول'}</span>
                      </button>
                    </div>
                  </div>

                  {sameTableLinkedKpis.length > 0 && (
                    <div className="flex items-start gap-2 text-xs px-3 py-2.5 rounded-lg bg-sky-50/80 border border-sky-200 text-sky-900">
                      <AlertCircle className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-semibold">
                          هذا الجدول مُستخدم بالفعل في {sameTableLinkedKpis.length} كارت آخر — اختر المؤشر المخصص لهذا الكارت:
                        </div>
                        <div className="text-[11px] text-sky-800/90">
                          المرتبط حالياً:{' '}
                          {sameTableLinkedKpis
                            .map(
                              (peer) =>
                                `${peer.policyCode} (${peer.externalSource?.indicatorLabel || peer.externalSource?.indicatorKey})`
                            )
                            .join(' · ')}
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectFeedback && (
                    <div
                      className={`text-xs px-3 py-2 rounded-lg border ${
                        inspectFeedback.tone === 'success'
                          ? 'bg-teal-50/70 border-teal-200 text-teal-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {inspectFeedback.message}
                    </div>
                  )}

                  {discoveredIndicators.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-800">
                        اختر المؤشر المقصود داخل الجدول (نسبة الالتزام النهائية)
                        <span className="text-rose-600 mr-1">*</span>
                      </label>
                      <select
                        value={sourceIndicatorKey}
                        onChange={(e) => {
                          const key = e.target.value;
                          setSourceIndicatorKey(key);
                          const match = discoveredIndicators.find((i) => i.key === key);
                          setSourceIndicatorLabel(match ? match.label : '');
                        }}
                        className={`w-full px-3 py-2.5 text-xs font-medium bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 ${
                          !sourceIndicatorKey
                            ? 'border-[#0284C7] ring-1 ring-sky-200'
                            : 'border-slate-300'
                        }`}
                      >
                        {discoveredIndicators.length > 1 && (
                          <option value="">— اختر المؤشر المخصص لهذا الكارت —</option>
                        )}
                        {discoveredIndicators.map((ind) => {
                          const assignedPeers = assignedIndicatorMap[ind.key] || [];
                          const assignedSuffix =
                            assignedPeers.length > 0
                              ? ` [مرتبط بكارت: ${assignedPeers.map((p) => p.policyCode).join('، ')}]`
                              : '';
                          return (
                            <option key={ind.key} value={ind.key}>
                              {ind.label} — نسبة الالتزام: {formatNumber(ind.value, 1)}%
                              {ind.matchedPeriod ? ` (${ind.matchedPeriod})` : ''}
                              {assignedSuffix}
                            </option>
                          );
                        })}
                      </select>

                      {conflictingPeers.length > 0 && (
                        <div className="flex items-start gap-1.5 text-[11px] px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            تنبيه: نفس هذا المؤشر مرتبط بالفعل بكارت آخر (
                            {conflictingPeers
                              .map((p) => `${p.name} - ${p.policyCode}`)
                              .join('، ')}
                            ). اختر مؤشراً مختلفاً إذا كان هذا الكارت يقيس مؤشراً آخر.
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        معرّف المؤشر في الجدول
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={sourceIndicatorKey}
                        onChange={(e) => setSourceIndicatorKey(e.target.value)}
                        placeholder="يُملأ تلقائياً بعد اختيار المؤشر"
                        className="w-full px-3 py-2 text-xs font-mono text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        اسم العرض للمصدر (اختياري)
                      </label>
                      <input
                        type="text"
                        value={sourceIndicatorLabel}
                        onChange={(e) => setSourceIndicatorLabel(e.target.value)}
                        placeholder="مثال: جدول متابعة الالتزام"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-sm font-semibold text-white bg-[#0D9488] rounded-xl hover:bg-[#0F766E] transition-colors"
              >
                {editingId ? 'حفظ التعديلات' : 'إضافة المؤشر'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="clinical-card overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="search-field-group relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم المؤشر، كود السياسة، أو المعادلة..."
              className="w-full pr-10 pl-4 py-2 text-sm bg-[#F1F5F9] border border-transparent rounded-full focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488] transition-all"
            />
          </div>
        </div>

        {/* KPI Directory (Mobile Touch Cards + Desktop Table) */}
        {filteredKpis.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            لا توجد مؤشرات مطابقة لمعايير البحث الحالية.
          </div>
        ) : (
          <>
            {/* Mobile KPI Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredKpis.map((kpi) => (
                <div key={kpi.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-[#0D9488]">
                          {kpi.policyCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{kpi.department}</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 mt-1 leading-snug">
                        {kpi.name}
                      </h3>
                      {kpi.externalSource && (
                        <div className="flex items-center gap-1.5 text-[11px] text-[#0284C7] mt-1">
                          <Link2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            جلب تلقائي ·{' '}
                            {kpi.externalSource.indicatorLabel ||
                              kpi.externalSource.tableName ||
                              kpi.externalSource.indicatorKey}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 leading-relaxed">
                    <span className="font-semibold text-slate-800">التعريف: </span>
                    {kpi.definition}
                  </div>

                  <div className="text-xs text-slate-700 bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-3 py-2 leading-relaxed">
                    <span className="font-semibold text-slate-800">المعادلة: </span>
                    {kpi.formula}
                  </div>

                  <div className="pt-1 flex items-center gap-2">
                    {confirmDeleteId === kpi.id ? (
                      <div className="flex-1 flex items-center justify-between gap-2 bg-[#FEE2E2] rounded-xl px-3 py-2">
                        <span className="text-xs font-semibold text-[#DC2626]">تأكيد حذف المؤشر؟</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteKpi(kpi.id);
                              setConfirmDeleteId(null);
                              onNotify(`تم حذف المؤشر "${kpi.name}".`);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold bg-[#EF4444] text-white rounded-lg"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white rounded-lg"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditForm(kpi)}
                          className="touch-target flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0D9488] bg-teal-50/80 rounded-xl"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>تعديل المؤشر</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(kpi.id)}
                          className="touch-target inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#DC2626] bg-[#FEE2E2]/70 rounded-xl"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4 font-medium w-28">كود السياسة</th>
                    <th className="py-3 px-4 font-medium min-w-[210px]">اسم المؤشر والقسم</th>
                    <th className="py-3 px-4 font-medium min-w-[240px]">تعريف المؤشر</th>
                    <th className="py-3 px-4 font-medium min-w-[240px]">المعادلة الحسابية</th>
                    <th className="py-3 px-4 font-medium text-left w-28">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredKpis.map((kpi) => (
                    <tr key={kpi.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-4 px-4">
                        <span className="font-mono text-xs font-semibold text-[#0D9488]">
                          {kpi.policyCode}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <div className="font-semibold text-slate-900">{kpi.name}</div>
                        <div className="text-xs text-slate-500 mt-1">{kpi.department}</div>
                        {kpi.externalSource && (
                          <div className="flex items-center gap-1.5 text-[11px] text-[#0284C7] mt-1.5">
                            <Link2 className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[240px]">
                              مصدر تلقائي ·{' '}
                              {kpi.externalSource.indicatorLabel ||
                                kpi.externalSource.tableName ||
                                kpi.externalSource.indicatorKey}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-600 leading-relaxed">
                        {kpi.definition}
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-700 leading-relaxed">
                        <div className="bg-slate-50 border border-slate-200/80 rounded-md px-2.5 py-1.5">
                          {kpi.formula}
                        </div>
                      </td>
                      <td className="py-4 px-4 text-left">
                        {confirmDeleteId === kpi.id ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteKpi(kpi.id);
                                setConfirmDeleteId(null);
                                onNotify(`تم حذف المؤشر "${kpi.name}".`);
                              }}
                              className="px-2.5 py-1 text-xs font-medium bg-rose-600 text-white rounded hover:bg-rose-700"
                            >
                              تأكيد
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                            >
                              تراجع
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(kpi)}
                              className="p-2 text-slate-500 hover:text-[#0D9488] hover:bg-teal-50 rounded-lg transition-colors"
                              title="تعديل المؤشر"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(kpi.id)}
                              className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                              title="حذف المؤشر"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Organization Print Header & Data Backup Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 md:gap-4">
        <form
          onSubmit={handleSaveOrganization}
          className="lg:col-span-7 clinical-card p-6 space-y-5"
        >
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              بيانات الترويسة والشعارات والتوقيعات للتقارير المطبوعة
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يظهر اسم المستشفى في منتصف الترويسة، وأسفله وحدة مكافحة العدوى وعنوان التقرير، مع شعارين يميناً ويساراً عبر جوجل درايف
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                اسم المستشفى (يظهر في منتصف الترويسة)
              </label>
              <input
                type="text"
                value={orgForm.organizationName}
                onChange={(e) =>
                  setOrgForm({ ...orgForm, organizationName: e.target.value })
                }
                placeholder="مثال: مستشفى التخصصي العام"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الوحدة (أسفل اسم المستشفى)
              </label>
              <input
                type="text"
                value={orgForm.departmentHeader}
                onChange={(e) =>
                  setOrgForm({ ...orgForm, departmentHeader: e.target.value })
                }
                placeholder="وحدة مكافحة العدوى"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                عنوان التقرير الافتراضي
              </label>
              <input
                type="text"
                value={orgForm.reportTitleDefault}
                onChange={(e) =>
                  setOrgForm({ ...orgForm, reportTitleDefault: e.target.value })
                }
                placeholder="تقارير متابعة مؤشرات الأداء"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
              />
            </div>
          </div>

          {/* Google Drive Logos Section */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <ImageIcon className="w-4 h-4 text-[#0D9488]" />
              <span>شعارات الترويسة عبر روابط صور جوجل درايف (Google Drive)</span>
            </div>
            <p className="text-[11px] text-slate-500">
              الصق رابط مشاركة الصورة من جوجل درايف (تأكد من ضبط صلاحية الملف إلى «أي شخص لديه الرابط»).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  رابط لوجو أعلى اليمين
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={orgForm.rightLogoUrl || ''}
                  onChange={(e) =>
                    setOrgForm({ ...orgForm, rightLogoUrl: e.target.value })
                  }
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="w-full px-3 py-2 text-xs font-mono text-left border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
                />
                {orgForm.rightLogoUrl?.trim() && (
                  <div className="p-2.5 bg-[#F8FAFC] border border-slate-200 rounded-xl flex items-center justify-center min-h-[68px]">
                    <DriveLogoImage
                      rawUrl={orgForm.rightLogoUrl}
                      alt="معاينة اللوجو الأيمن"
                      className="max-h-14 max-w-[120px] object-contain"
                      showErrorHint={true}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  رابط لوجو أعلى اليسار
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={orgForm.leftLogoUrl || ''}
                  onChange={(e) =>
                    setOrgForm({ ...orgForm, leftLogoUrl: e.target.value })
                  }
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="w-full px-3 py-2 text-xs font-mono text-left border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
                />
                {orgForm.leftLogoUrl?.trim() && (
                  <div className="p-2.5 bg-[#F8FAFC] border border-slate-200 rounded-xl flex items-center justify-center min-h-[68px]">
                    <DriveLogoImage
                      rawUrl={orgForm.leftLogoUrl}
                      alt="معاينة اللوجو الأيسر"
                      className="max-h-14 max-w-[120px] object-contain"
                      showErrorHint={true}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Signatures Section */}
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                توقيع اليمين — مدير وحدة مكافحة العدوى (الاسم اختياري)
              </label>
              <input
                type="text"
                value={orgForm.preparedBy}
                onChange={(e) => setOrgForm({ ...orgForm, preparedBy: e.target.value })}
                placeholder="مدير وحدة مكافحة العدوى"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                توقيع اليسار — مدير عام المستشفى (الاسم اختياري)
              </label>
              <input
                type="text"
                value={orgForm.approvedBy}
                onChange={(e) => setOrgForm({ ...orgForm, approvedBy: e.target.value })}
                placeholder="مدير عام المستشفى"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              className="touch-target w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-[#0D9488] rounded-xl hover:bg-[#0F766E] transition-colors"
            >
              حفظ بيانات الترويسة والشعارات
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 clinical-card p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100 flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0D9488]" />
                <span>قاعدة بيانات Turso والنسخ الاحتياطي</span>
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed mt-3">
                يمكنك حفظ واستعادة وحذف جميع المؤشرات والنسب الشهرية والترويسة على قاعدة بيانات Turso السحابية بسجل موحد لتقليل عمليات القراءة.
              </p>
            </div>

            {/* Turso Database Actions */}
            <div className="p-3.5 rounded-xl bg-teal-50/45 border border-teal-200/70 space-y-2.5">
              <div className="text-xs font-bold text-teal-950">إدارة قاعدة بيانات Turso</div>

              <button
                type="button"
                disabled={tursoBusy}
                onClick={() => void onSaveToTurso()}
                className="touch-target w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 rounded-xl transition-colors"
              >
                <CloudUpload className="w-4 h-4" />
                <span>{tursoBusy ? 'جاري التنفيذ...' : 'حفظ البيانات على Turso'}</span>
              </button>

              {confirmTursoRestore ? (
                <div className="flex items-center justify-between gap-2 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                  <span className="text-xs font-medium text-sky-900">
                    استبدال البيانات الحالية بالمحفوظة في Turso؟
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={tursoBusy}
                      onClick={() => {
                        setConfirmTursoRestore(false);
                        void onRestoreFromTurso();
                      }}
                      className="px-2.5 py-1 text-xs font-semibold bg-[#0284C7] text-white rounded-lg hover:bg-sky-700"
                    >
                      تأكيد
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTursoRestore(false)}
                      className="text-xs text-slate-600 hover:text-slate-900"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={tursoBusy}
                  onClick={() => setConfirmTursoRestore(true)}
                  className="touch-target w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0284C7] bg-white border border-sky-200 hover:bg-sky-50 disabled:opacity-60 rounded-xl transition-colors"
                >
                  <CloudDownload className="w-4 h-4" />
                  <span>استعادة البيانات من Turso</span>
                </button>
              )}

              {confirmTursoDelete ? (
                <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  <span className="text-xs font-medium text-rose-800">
                    حذف جميع البيانات من قاعدة بيانات Turso؟
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={tursoBusy}
                      onClick={() => {
                        setConfirmTursoDelete(false);
                        void onDeleteFromTurso();
                      }}
                      className="px-2.5 py-1 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700"
                    >
                      تأكيد الحذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTursoDelete(false)}
                      className="text-xs text-slate-600 hover:text-slate-900"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={tursoBusy}
                  onClick={() => setConfirmTursoDelete(true)}
                  className="touch-target w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 disabled:opacity-60 rounded-xl transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف البيانات من Turso</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-600">نسخة احتياطية محلية (JSON)</div>
            <button
              type="button"
              onClick={handleExportJson}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>تصدير نسخة احتياطية (JSON)</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>استيراد نسخة احتياطية</span>
            </button>

            <div className="pt-2 border-t border-slate-100">
              {confirmReset ? (
                <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  <span className="text-xs text-rose-800">استعادة البيانات الافتراضية؟</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetSampleData();
                        setConfirmReset(false);
                        onNotify('تمت استعادة البيانات الافتراضية.');
                      }}
                      className="px-2.5 py-1 text-xs font-medium bg-rose-600 text-white rounded hover:bg-rose-700"
                    >
                      تأكيد
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="text-xs text-slate-600 hover:text-slate-900"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة البيانات التجريبية الافتراضية</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
