import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Download,
  Edit2,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  KpiDefinition,
  KpiPolarity,
  KpiReceiveMode,
  MonthlyRecordsMap,
  OrganizationSettings,
} from '../types/kpi';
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
  receiveMode: 'manual',
  sourceAppName: '',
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

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [ingestSnippetTab, setIngestSnippetTab] = useState<'single' | 'batch' | 'fetch'>('single');

  const ingestEndpointUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/api/ingest`;
    }
    return '/api/ingest';
  }, []);

  const copyToClipboard = async (text: string, key: string, successLabel: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
      onNotify(successLabel);
    } catch {
      onNotify('تعذر النسخ التلقائي، يرجى النسخ يدوياً.', 'error');
    }
  };

  useEffect(() => {
    setOrgForm(organization);
  }, [organization]);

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

  const openAddForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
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
      receiveMode: kpi.receiveMode || 'manual',
      sourceAppName: kpi.sourceAppName || '',
    });
    setFormError('');
    setIsFormOpen(true);
  };

  const getKpiIngestUrl = (kpiIdOrCode: string) => {
    const token = (kpiIdOrCode || 'KPI-01').trim();
    return `${ingestEndpointUrl}/${encodeURIComponent(token)}`;
  };

  const buildCardPushPayload = (sourceApp?: string) => {
    const year = new Date().getFullYear();
    const payload: Record<string, unknown> = {
      replaceExisting: true,
      ...(sourceApp?.trim() ? { sourceApp: sourceApp.trim() } : {}),
      items: [
        { period: `${year}-01`, value: 89.4 },
        { period: `${year}-02`, value: 92.5 },
      ],
    };
    return JSON.stringify(payload, null, 2);
  };

  const buildCardFetchSnippet = (kpiIdOrCode: string, sourceApp?: string) => {
    const cardUrl = getKpiIngestUrl(kpiIdOrCode);
    return `await fetch('${cardUrl}', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify({\n    replaceExisting: true,${sourceApp?.trim() ? `\n    sourceApp: '${sourceApp.trim().replace(/'/g, "\\'")}',` : ''}\n    items: allMonthlyResults.map((m) => ({\n      period: m.period, // مثال: '2026-01'\n      value: m.complianceRate,\n    })),\n  }),\n});`;
  };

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

    const receiveMode: KpiReceiveMode = form.receiveMode === 'auto_push' ? 'auto_push' : 'manual';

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
      receiveMode,
      sourceAppName: receiveMode === 'auto_push' ? form.sourceAppName?.trim() || undefined : undefined,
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
        <div className="clinical-card p-4 sm:p-6 border-[#0D9488]/30">
          <div className="flex items-start sm:items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-200">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-900">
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

            {/* External Push Reception Config Section */}
            <div className="pt-4 border-t border-slate-200 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Send className="w-4 h-4 text-[#0D9488]" />
                    <span>طريقة تسكين النسبة الشهرية لهذا الكارت</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    يمكن للتطبيقات الأخرى تصدير النتيجة النهائية مباشرة إلى رابط هذا التطبيق لتُسكَّن تلقائياً في الشهر والكارت المطابق لكود السياسة.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
                  {(
                    [
                      ['manual', 'إدخال يدوي'],
                      ['auto_push', 'استقبال تلقائي'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setForm({ ...form, receiveMode: mode })}
                      className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        (form.receiveMode || 'manual') === mode
                          ? 'bg-white text-[#0D9488] shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {form.receiveMode === 'auto_push' && (
                <div className="p-4 rounded-xl bg-sky-50/50 border border-sky-200/80 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        اسم التطبيق المُصدِّر (اختياري)
                      </label>
                      <input
                        type="text"
                        value={form.sourceAppName || ''}
                        onChange={(e) => setForm({ ...form, sourceAppName: e.target.value })}
                        placeholder="مثال: تطبيق نظافة الأيدي WHO"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        كود الربط المستخدم عند التصدير
                      </label>
                      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg">
                        <span dir="ltr" className="text-xs font-mono font-bold text-[#0D9488]">
                          {(form.policyCode || 'KPI-01').trim().toUpperCase()}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          يُسكَّن تلقائياً دون إدخال يدوي
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        رابط الاستقبال الخاص بهذا المؤشر فقط (معزول لمنع التداخل):
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void copyToClipboard(
                              getKpiIngestUrl(editingId || form.policyCode || 'KPI-01'),
                              'form-url',
                              'تم نسخ الرابط الخاص بهذا المؤشر بنجاح.'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] bg-white border border-sky-200 hover:bg-sky-50 rounded-lg transition-colors"
                        >
                          {copiedKey === 'form-url' ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>نسخ رابط المؤشر</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void copyToClipboard(
                              buildCardFetchSnippet(
                                editingId || form.policyCode || 'KPI-01',
                                form.sourceAppName
                              ),
                              'form-fetch',
                              'تم نسخ كود التصدير الجاهز لهذا المؤشر.'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg transition-colors"
                        >
                          {copiedKey === 'form-fetch' ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>نسخ كود التصدير</span>
                        </button>
                      </div>
                    </div>
                    <div
                      dir="ltr"
                      className="px-3 py-2 text-[11px] font-mono text-left bg-white border border-slate-200 rounded-lg text-slate-700 overflow-x-auto"
                    >
                      POST {getKpiIngestUrl(editingId || form.policyCode || 'KPI-01')}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="touch-target w-full sm:w-auto px-4 py-2.5 sm:py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="touch-target w-full sm:w-auto px-5 py-2.5 sm:py-2 text-sm font-semibold text-white bg-[#0D9488] rounded-xl hover:bg-[#0F766E] transition-colors"
              >
                {editingId ? 'حفظ التعديلات' : 'إضافة المؤشر'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="clinical-card overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="search-field-group relative w-full sm:flex-1 sm:min-w-[240px] sm:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم المؤشر، كود السياسة، أو المعادلة..."
              className="w-full pr-10 pl-4 py-2.5 sm:py-2 text-base sm:text-sm bg-[#F1F5F9] border border-transparent rounded-full focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488] transition-all"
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
                      {kpi.receiveMode === 'auto_push' && (
                        <div className="flex items-center gap-1.5 text-[11px] text-[#0284C7] mt-1">
                          <Send className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            استقبال تلقائي
                            {kpi.sourceAppName ? ` · ${kpi.sourceAppName}` : ''}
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

                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    {confirmDeleteId === kpi.id ? (
                      <div className="flex-1 flex flex-wrap items-center justify-between gap-2 bg-[#FEE2E2] rounded-xl px-3 py-2">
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
                          onClick={() =>
                            void copyToClipboard(
                              getKpiIngestUrl(kpi.id),
                              `mob-url-${kpi.id}`,
                              `تم نسخ رابط الاستقبال الخاص بمؤشر "${kpi.name}".`
                            )
                          }
                          className="touch-target inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0284C7] bg-sky-50/90 rounded-xl"
                        >
                          {copiedKey === `mob-url-${kpi.id}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>رابط المؤشر</span>
                        </button>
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
                        {kpi.receiveMode === 'auto_push' && (
                          <div className="flex items-center gap-1.5 text-[11px] text-[#0284C7] mt-1.5">
                            <Send className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[240px]">
                              استقبال تلقائي
                              {kpi.sourceAppName ? ` · ${kpi.sourceAppName}` : ''}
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
                              onClick={() =>
                                void copyToClipboard(
                                  getKpiIngestUrl(kpi.id),
                                  `row-${kpi.id}`,
                                  `تم نسخ رابط الاستقبال الخاص بمؤشر "${kpi.name}".`
                                )
                              }
                              className="p-2 text-slate-500 hover:text-[#0284C7] hover:bg-sky-50 rounded-lg transition-colors"
                              title="نسخ رابط الاستقبال الخاص بهذا المؤشر"
                            >
                              {copiedKey === `row-${kpi.id}` ? (
                                <Check className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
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

      {/* External Push Ingest Endpoint Card */}
      <div className="clinical-card p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Send className="w-4 h-4 text-[#0D9488] shrink-0" />
              <span>روابط الاستقبال المستقلة لكل مؤشر (منع التداخل بين المؤشرات)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              لكل مؤشر رابط استقبال خاص ومعزول تماماً؛ عند التصدير إليه يتم مسح القيم اليدوية السابقة لهذا المؤشر فقط وتسكين جميع أشهره تلقائياً دون التأثير على أي مؤشر آخر.
            </p>
          </div>
        </div>

        {/* Dedicated Per-KPI URLs List */}
        {kpis.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-800">
              الرابط الخاص لكل مؤشر (انسخ الرابط وضعه في التطبيق المصدر):
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
              {kpis.map((kpi) => {
                const kpiUrl = getKpiIngestUrl(kpi.id);
                return (
                  <div
                    key={kpi.id}
                    className="p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 lg:w-64 shrink-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#0D9488] shrink-0">
                          {kpi.policyCode}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {kpi.name}
                        </span>
                      </div>
                      {kpi.sourceAppName && (
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          المصدر: {kpi.sourceAppName}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex items-center gap-2 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-2 sm:py-1.5 overflow-hidden">
                      <span className="text-[10px] font-bold text-[#0D9488] shrink-0">POST</span>
                      <code
                        dir="ltr"
                        className="text-[11px] font-mono text-slate-700 truncate flex-1 text-left"
                        title={kpiUrl}
                      >
                        {kpiUrl}
                      </code>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard(
                            kpiUrl,
                            `card-url-${kpi.id}`,
                            `تم نسخ رابط الاستقبال الخاص بمؤشر "${kpi.name}".`
                          )
                        }
                        className="w-full lg:w-auto min-h-[40px] lg:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {copiedKey === `card-url-${kpi.id}` ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>نسخ الرابط</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar max-w-full">
              {(
                [
                  ['single', 'صيغة JSON للمؤشر'],
                  ['fetch', 'كود الإرسال (JS)'],
                  ['batch', 'الرابط العام'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setIngestSnippetTab(tab)}
                  className={`min-h-[36px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    ingestSnippetTab === tab
                      ? 'bg-white text-[#0D9488] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const firstId = kpis[0]?.id || 'kpi-01';
                const firstCode = kpis[0]?.policyCode || 'IPC-01';
                const secondCode = kpis[1]?.policyCode || 'IPC-02';
                const year = new Date().getFullYear();
                const snippet =
                  ingestSnippetTab === 'single'
                    ? buildCardPushPayload(kpis[0]?.sourceAppName || 'WHO Hand Hygiene')
                    : ingestSnippetTab === 'batch'
                      ? JSON.stringify(
                          {
                            replaceExisting: true,
                            sourceApp: 'التقييمات الدورية',
                            items: [
                              { policyCode: firstCode, period: `${year}-01`, value: 91.0 },
                              { policyCode: firstCode, period: `${year}-02`, value: 92.5 },
                              { policyCode: secondCode, period: `${year}-01`, value: 86.5 },
                              { policyCode: secondCode, period: `${year}-02`, value: 88.0 },
                            ],
                          },
                          null,
                          2
                        )
                      : buildCardFetchSnippet(firstId, kpis[0]?.sourceAppName || 'WHO Hand Hygiene');
                void copyToClipboard(snippet, 'snippet-copy', 'تم نسخ نموذج التصدير بنجاح.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              {copiedKey === 'snippet-copy' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>نسخ النموذج</span>
            </button>
          </div>

          <pre
            dir="ltr"
            className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed text-left"
          >
            {ingestSnippetTab === 'single'
              ? buildCardPushPayload(kpis[0]?.sourceAppName || 'WHO Hand Hygiene')
              : ingestSnippetTab === 'batch'
                ? JSON.stringify(
                    {
                      replaceExisting: true,
                      sourceApp: 'التقييمات الدورية',
                      items: [
                        {
                          policyCode: kpis[0]?.policyCode || 'IPC-01',
                          period: `${new Date().getFullYear()}-01`,
                          value: 91.0,
                        },
                        {
                          policyCode: kpis[0]?.policyCode || 'IPC-01',
                          period: `${new Date().getFullYear()}-02`,
                          value: 92.5,
                        },
                        {
                          policyCode: kpis[1]?.policyCode || 'IPC-02',
                          period: `${new Date().getFullYear()}-01`,
                          value: 86.5,
                        },
                        {
                          policyCode: kpis[1]?.policyCode || 'IPC-02',
                          period: `${new Date().getFullYear()}-02`,
                          value: 88.0,
                        },
                      ],
                    },
                    null,
                    2
                  )
                : buildCardFetchSnippet(
                    kpis[0]?.id || 'kpi-01',
                    kpis[0]?.sourceAppName || 'WHO Hand Hygiene'
                  )}
          </pre>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            عند استخدام الرابط الخاص بكل مؤشر (<code dir="ltr" className="font-mono text-slate-700">/api/ingest/&lt;kpiId&gt;</code>) لا يحتاج التطبيق الآخر لإرسال <code dir="ltr" className="font-mono text-slate-700">policyCode</code>، كما يضمن العزل التام عدم مسح أو تعديل أي مؤشر آخر. ويدعم أيضاً <code dir="ltr" className="font-mono text-slate-700">GET</code> على نفس الرابط للتحقق من اسم المؤشر المرتبط به.
          </p>
        </div>
      </div>

      {/* Organization Print Header & Data Backup Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 md:gap-4">
        <form
          onSubmit={handleSaveOrganization}
          className="lg:col-span-7 clinical-card p-4 sm:p-6 space-y-5"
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

        <div className="lg:col-span-5 clinical-card p-4 sm:p-6 flex flex-col justify-between space-y-5">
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
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2.5">
                  <span className="text-xs font-medium text-sky-900">
                    استبدال البيانات الحالية بالمحفوظة في Turso؟
                  </span>
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={tursoBusy}
                      onClick={() => {
                        setConfirmTursoRestore(false);
                        void onRestoreFromTurso();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#0284C7] text-white rounded-lg hover:bg-sky-700"
                    >
                      تأكيد
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTursoRestore(false)}
                      className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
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
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
                  <span className="text-xs font-medium text-rose-800">
                    حذف جميع البيانات من قاعدة بيانات Turso؟
                  </span>
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={tursoBusy}
                      onClick={() => {
                        setConfirmTursoDelete(false);
                        void onDeleteFromTurso();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700"
                    >
                      تأكيد الحذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTursoDelete(false)}
                      className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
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
