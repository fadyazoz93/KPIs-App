import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Info,
  Link2,
  Lock,
  RefreshCw,
  Save,
  Search,
} from 'lucide-react';
import { ARABIC_MONTHS } from '../data/seedData';
import { KpiDefinition, MonthlyEntryValue, MonthlyRecordsMap } from '../types/kpi';
import { syncExternalComplianceRates } from '../services/externalSource';
import {
  formatNumber,
  formatPeriodKey,
  formatPeriodLabel,
  getPreviousPeriod,
  parsePeriodKey,
} from '../utils/kpiHelpers';
import { AnimatedCheckToggle } from './MedicalIcons';

interface DataEntryViewProps {
  kpis: KpiDefinition[];
  records: MonthlyRecordsMap;
  initialPeriod: string;
  onSaveMonthRecords: (
    period: string,
    entries: Record<string, MonthlyEntryValue>
  ) => void;
  onMergeSyncedRecords: (
    period: string,
    entries: Record<string, MonthlyEntryValue>
  ) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface DraftRow {
  valueStr: string;
  numStr: string;
  denStr: string;
  note: string;
  useCalc: boolean;
}

export const DataEntryView: React.FC<DataEntryViewProps> = ({
  kpis,
  records,
  initialPeriod,
  onSaveMonthRecords,
  onMergeSyncedRecords,
  onNotify,
}) => {
  const initialParsed = parsePeriodKey(initialPeriod);
  const [selectedYear, setSelectedYear] = useState<number>(initialParsed.year);
  const [selectedMonth, setSelectedMonth] = useState<number>(initialParsed.month);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [expandedInfoIds, setExpandedInfoIds] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [syncingIds, setSyncingIds] = useState<string[]>([]);
  const [syncErrors, setSyncErrors] = useState<Record<string, string>>({});
  const lastAutoSyncSignatureRef = useRef<string>('');
  const lastHydratedPeriodRef = useRef<string>('');
  const activePeriodRef = useRef<string>('');

  const linkedKpis = useMemo(
    () => kpis.filter((k) => Boolean(k.externalSource)),
    [kpis]
  );

  const linkedSignature = useMemo(
    () =>
      linkedKpis
        .map(
          (k) =>
            `${k.id}:${k.externalSource?.type}:${k.externalSource?.appUrl || k.externalSource?.tableName}:${k.externalSource?.indicatorKey}`
        )
        .join('|'),
    [linkedKpis]
  );

  const activePeriod = formatPeriodKey(selectedYear, selectedMonth);
  const previousPeriod = getPreviousPeriod(activePeriod);
  activePeriodRef.current = activePeriod;

  useEffect(() => {
    const existing = records[activePeriod] || {};
    const periodChanged = lastHydratedPeriodRef.current !== activePeriod;

    if (periodChanged) {
      lastHydratedPeriodRef.current = activePeriod;
      const nextDrafts: Record<string, DraftRow> = {};
      for (const kpi of kpis) {
        const rec = existing[kpi.id];
        nextDrafts[kpi.id] = {
          valueStr: rec !== undefined ? String(rec.value) : '',
          numStr: rec?.numerator !== undefined ? String(rec.numerator) : '',
          denStr: rec?.denominator !== undefined ? String(rec.denominator) : '',
          note: rec?.note || '',
          useCalc: false,
        };
      }
      setDrafts(nextDrafts);
      setIsDirty(false);
      setSyncErrors({});
      return;
    }

    setDrafts((prev) => {
      const next: Record<string, DraftRow> = {};
      for (const kpi of kpis) {
        const rec = existing[kpi.id];
        const prevRow = prev[kpi.id];
        if (kpi.externalSource) {
          next[kpi.id] = {
            valueStr: rec !== undefined ? String(rec.value) : prevRow?.valueStr || '',
            numStr: '',
            denStr: '',
            note: prevRow ? prevRow.note : rec?.note || '',
            useCalc: false,
          };
        } else if (prevRow) {
          next[kpi.id] = prevRow;
        } else {
          next[kpi.id] = {
            valueStr: rec !== undefined ? String(rec.value) : '',
            numStr: rec?.numerator !== undefined ? String(rec.numerator) : '',
            denStr: rec?.denominator !== undefined ? String(rec.denominator) : '',
            note: rec?.note || '',
            useCalc: false,
          };
        }
      }
      return next;
    });
  }, [activePeriod, kpis, records]);

  const years = useMemo(() => {
    const current = 2026;
    const set = new Set<number>([current - 2, current - 1, current, current + 1]);
    Object.keys(records).forEach((k) => {
      const { year } = parsePeriodKey(k);
      if (year >= 2020 && year <= 2035) set.add(year);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [records]);

  const departments = useMemo(() => {
    return Array.from(new Set(kpis.map((k) => k.department).filter(Boolean)));
  }, [kpis]);

  const filteredKpis = useMemo(() => {
    return kpis.filter((k) => {
      const matchDept = departmentFilter === 'all' || k.department === departmentFilter;
      const q = search.trim().toLowerCase();
      if (!q) return matchDept;
      return (
        matchDept &&
        (k.name.toLowerCase().includes(q) ||
          k.policyCode.toLowerCase().includes(q) ||
          k.department.toLowerCase().includes(q))
      );
    });
  }, [kpis, search, departmentFilter]);

  const updateRow = (kpiId: string, patch: Partial<DraftRow>) => {
    setDrafts((prev) => {
      const current = prev[kpiId] || {
        valueStr: '',
        numStr: '',
        denStr: '',
        note: '',
        useCalc: false,
      };
      const updated = { ...current, ...patch };

      if (('numStr' in patch || 'denStr' in patch) && updated.useCalc) {
        const n = parseFloat(updated.numStr);
        const d = parseFloat(updated.denStr);
        if (!Number.isNaN(n) && !Number.isNaN(d) && d > 0) {
          const pct = (n / d) * 100;
          updated.valueStr = String(Number(pct.toFixed(2)));
        }
      }

      return { ...prev, [kpiId]: updated };
    });
    setIsDirty(true);
  };

  const filledCount = useMemo(() => {
    return kpis.filter((k) => {
      const v = drafts[k.id]?.valueStr.trim();
      return v !== '' && !Number.isNaN(parseFloat(v));
    }).length;
  }, [kpis, drafts]);

  const handleSave = () => {
    const entries: Record<string, MonthlyEntryValue> = {};
    const now = new Date().toISOString();

    for (const kpi of kpis) {
      const row = drafts[kpi.id];
      if (!row) continue;
      const trimmed = row.valueStr.trim();
      if (trimmed === '') continue;

      const parsedVal = parseFloat(trimmed);
      if (Number.isNaN(parsedVal)) continue;

      const numParsed = row.numStr.trim() !== '' ? parseFloat(row.numStr) : undefined;
      const denParsed = row.denStr.trim() !== '' ? parseFloat(row.denStr) : undefined;

      entries[kpi.id] = {
        kpiId: kpi.id,
        value: Number(parsedVal.toFixed(2)),
        numerator: numParsed !== undefined && !Number.isNaN(numParsed) ? numParsed : undefined,
        denominator: denParsed !== undefined && !Number.isNaN(denParsed) ? denParsed : undefined,
        note: row.note.trim() || undefined,
        updatedAt: now,
      };
    }

    onSaveMonthRecords(activePeriod, entries);
    setIsDirty(false);
    onNotify(
      `تم حفظ ${Object.keys(entries).length} مؤشر لشهر ${formatPeriodLabel(activePeriod)} بنجاح.`
    );
  };

  const handleSyncLinkedKpis = async (
    targetKpis: KpiDefinition[],
    options?: { silent?: boolean }
  ) => {
    const validTargets = targetKpis.filter((k) => Boolean(k.externalSource));
    if (validTargets.length === 0) {
      if (!options?.silent) {
        onNotify('لا توجد مؤشرات مرتبطة بمصدر خارجي حالياً.', 'error');
      }
      return;
    }

    const requestPeriod = activePeriod;
    const ids = validTargets.map((k) => k.id);
    setSyncingIds((prev) => Array.from(new Set([...prev, ...ids])));
    const res = await syncExternalComplianceRates(
      requestPeriod,
      validTargets.map((k) => ({ kpiId: k.id, source: k.externalSource! }))
    );
    setSyncingIds((prev) => prev.filter((id) => !ids.includes(id)));

    const isStillActivePeriod = activePeriodRef.current === requestPeriod;

    if (!res.ok || !res.results) {
      const errMsg = res.error || 'تعذر جلب نسب الالتزام من المصادر المرتبطة.';
      if (isStillActivePeriod) {
        setSyncErrors((prev) => {
          const next = { ...prev };
          for (const id of ids) next[id] = errMsg;
          return next;
        });
      }
      if (!options?.silent) {
        onNotify(errMsg, 'error');
      }
      return;
    }

    const succeeded = res.results.filter((r) => r.ok && typeof r.value === 'number');
    const failed = res.results.filter((r) => !r.ok);

    if (isStillActivePeriod) {
      setSyncErrors((prev) => {
        const next = { ...prev };
        for (const item of succeeded) {
          delete next[item.kpiId];
        }
        for (const item of failed) {
          next[item.kpiId] = item.error || 'تعذر الجلب من المصدر المرتبط.';
        }
        return next;
      });
    }

    if (succeeded.length > 0) {
      const now = new Date().toISOString();
      const existingMonth = records[requestPeriod] || {};
      const syncedEntries: Record<string, MonthlyEntryValue> = {};

      for (const item of succeeded) {
        const rounded = Number(item.value!.toFixed(2));
        const existingNote = isStillActivePeriod
          ? drafts[item.kpiId]?.note?.trim() || existingMonth[item.kpiId]?.note
          : existingMonth[item.kpiId]?.note;
        syncedEntries[item.kpiId] = {
          kpiId: item.kpiId,
          value: rounded,
          note: existingNote || undefined,
          updatedAt: now,
        };
      }

      if (isStillActivePeriod) {
        setDrafts((prev) => {
          const next = { ...prev };
          for (const item of succeeded) {
            const rounded = Number(item.value!.toFixed(2));
            const current = next[item.kpiId] || {
              valueStr: '',
              numStr: '',
              denStr: '',
              note: '',
              useCalc: false,
            };
            next[item.kpiId] = {
              ...current,
              valueStr: String(rounded),
              useCalc: false,
            };
          }
          return next;
        });
      }

      onMergeSyncedRecords(requestPeriod, syncedEntries);
    }

    if (!options?.silent) {
      if (succeeded.length > 0 && failed.length === 0) {
        onNotify(
          `تم تحديث وحفظ نسبة الالتزام التلقائية لـ ${succeeded.length} مؤشر لشهر ${formatPeriodLabel(requestPeriod)}.`
        );
      } else if (succeeded.length > 0 && failed.length > 0) {
        onNotify(
          `تم جلب ${succeeded.length} مؤشر وتعذر جلب ${failed.length} مؤشر من المصدر المرتبط.`,
          'error'
        );
      } else {
        onNotify(
          failed[0]?.error || 'تعذر جلب نسبة الالتزام من المصدر الخارجي.',
          'error'
        );
      }
    }
  };

  // Automatically fetch linked KPIs whenever the selected period or linked source configuration changes
  useEffect(() => {
    if (linkedKpis.length === 0) return;
    const sig = `${activePeriod}::${linkedSignature}`;
    if (lastAutoSyncSignatureRef.current === sig) return;
    lastAutoSyncSignatureRef.current = sig;
    void handleSyncLinkedKpis(linkedKpis, { silent: true });
  }, [activePeriod, linkedSignature]);

  return (
    <div className="space-y-4">
      {/* Header & Primary Save CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            إدخال النسب الشهرية
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            اختر الشهر والسنة لإدخال نسب المؤشرات اليدوية؛ أما المؤشرات المرتبطة برابط أو مصدر خارجي فتُجلب نسبتها تلقائياً
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
          {isDirty && (
            <span className="inline-flex items-center justify-center px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FEF3C7] text-[#B45309]">
              توجد تعديلات غير محفوظة
            </span>
          )}
          {linkedKpis.length > 0 && (
            <button
              type="button"
              disabled={syncingIds.length > 0}
              onClick={() => void handleSyncLinkedKpis(linkedKpis)}
              className="touch-target inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-50 text-[#0284C7] border border-sky-200 text-xs sm:text-sm font-semibold rounded-xl hover:bg-sky-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${syncingIds.length > 0 ? 'animate-spin' : ''}`}
              />
              <span>
                {syncingIds.length > 0
                  ? 'جاري التحديث التلقائي...'
                  : `تحديث النسب المرتبطة (${linkedKpis.length})`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="touch-target inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] transition-colors whitespace-nowrap shrink-0 shadow-2xs"
          >
            <Save className="w-4 h-4" />
            <span>حفظ بيانات {formatPeriodLabel(activePeriod)}</span>
          </button>
        </div>
      </div>

      {/* Month & Year Picker + 12-Month Status Bar */}
      <div className="clinical-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label
                htmlFor="entry-year"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                السنة
              </label>
              <select
                id="entry-year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-num font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="entry-month"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                الشهر
              </label>
              <select
                id="entry-month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488] min-w-[140px]"
              >
                {ARABIC_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.name} ({String(m.value).padStart(2, '0')})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Completion Summary */}
          <div className="flex items-center gap-4 min-w-[230px]">
            <div className="flex-1">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-slate-600 font-semibold">اكتمال إدخال الشهر</span>
                <span className="font-num font-bold text-slate-900">
                  {filledCount} / {kpis.length}
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0D9488] rounded-full transition-all duration-300"
                  style={{
                    width: `${kpis.length > 0 ? Math.round((filledCount / kpis.length) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Clickable 12-Month Grid for Selected Year */}
        <div className="pt-3 border-t border-slate-100">
          <div className="text-xs text-slate-500 mb-2.5">
            الأشهر المسجلة لعام <span className="font-num font-bold text-slate-700">{selectedYear}</span> (اضغط على أي شهر للانتقال السريع):
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">
            {ARABIC_MONTHS.map((m) => {
              const pKey = formatPeriodKey(selectedYear, m.value);
              const savedCount = Object.keys(records[pKey] || {}).filter((id) =>
                kpis.some((k) => k.id === id)
              ).length;
              const isSelected = m.value === selectedMonth;
              const isComplete = kpis.length > 0 && savedCount >= kpis.length;

              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setSelectedMonth(m.value)}
                  className={`px-2 py-2 rounded-xl text-center border transition-all duration-250 ease-out ${
                    isSelected
                      ? 'bg-[#0D9488] text-white border-[#0D9488] shadow-xs'
                      : savedCount > 0
                        ? 'bg-[#F8FAFC] text-slate-800 border-slate-200 hover:border-[#0D9488]'
                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{m.name}</div>
                  <div
                    className={`text-[11px] font-num mt-1 flex items-center justify-center gap-1 ${
                      isSelected
                        ? 'text-teal-50'
                        : isComplete
                          ? 'text-[#059669] font-semibold'
                          : 'text-slate-400'
                    }`}
                  >
                    {isComplete && !isSelected && (
                      <AnimatedCheckToggle checked={true} size="sm" />
                    )}
                    <span>
                      {savedCount}/{kpis.length}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filter Toolbar + KPI Entry List */}
      <div className="clinical-card overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="search-field-group relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="تصفية المؤشرات..."
              className="w-full pr-10 pl-4 py-2 text-sm bg-[#F1F5F9] border border-transparent rounded-full focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488] transition-all"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setDepartmentFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                departmentFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              جميع الأقسام
            </button>
            {departments.map((dept) => (
              <button
                key={dept}
                type="button"
                onClick={() => setDepartmentFilter(dept)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  departmentFilter === dept
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {dept}
              </button>
            ))}
          </div>
        </div>

        {filteredKpis.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            لا توجد مؤشرات للعرض. يمكنك إضافة مؤشرات جديدة من صفحة الإعدادات.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredKpis.map((kpi) => {
              const row = drafts[kpi.id] || {
                valueStr: '',
                numStr: '',
                denStr: '',
                note: '',
                useCalc: false,
              };
              const numericVal =
                row.valueStr.trim() !== '' && !Number.isNaN(parseFloat(row.valueStr))
                  ? parseFloat(row.valueStr)
                  : undefined;
              const prevVal = records[previousPeriod]?.[kpi.id]?.value;
              const infoOpen = !!expandedInfoIds[kpi.id];
              const isFilled = numericVal !== undefined;
              const isAutoLinked = Boolean(kpi.externalSource);
              const isSyncingThis = syncingIds.includes(kpi.id);
              const syncErrorThis = syncErrors[kpi.id];

              return (
                <div key={kpi.id} className="p-5 hover:bg-slate-50/50 transition-colors">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* KPI Info Column */}
                    <div className="lg:col-span-5 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <AnimatedCheckToggle checked={isFilled} size="sm" />
                        <span className="font-mono font-bold text-[#0D9488]">
                          {kpi.policyCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{kpi.department}</span>
                      </div>

                      <div className="text-base font-bold text-slate-900 leading-snug">
                        {kpi.name}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedInfoIds((prev) => ({
                              ...prev,
                              [kpi.id]: !prev[kpi.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0D9488] font-semibold transition-colors"
                        >
                          <Info className="w-3.5 h-3.5" />
                          <span>التعريف والمعادلة</span>
                          {infoOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {!isAutoLinked && (
                          <button
                            type="button"
                            onClick={() => updateRow(kpi.id, { useCalc: !row.useCalc })}
                            className={`inline-flex items-center gap-1 font-semibold transition-colors ${
                              row.useCalc
                                ? 'text-[#0D9488]'
                                : 'text-slate-600 hover:text-[#0D9488]'
                            }`}
                          >
                            <Calculator className="w-3.5 h-3.5" />
                            <span>
                              {row.useCalc ? 'إخفاء حاسبة البسط والمقام' : 'حساب من البسط والمقام'}
                            </span>
                          </button>
                        )}

                        {isAutoLinked && (
                          <button
                            type="button"
                            disabled={isSyncingThis}
                            onClick={() => void handleSyncLinkedKpis([kpi])}
                            className="inline-flex items-center gap-1 text-[#0284C7] hover:text-sky-800 disabled:opacity-50 font-semibold transition-colors"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${isSyncingThis ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {isSyncingThis ? 'جاري التحديث...' : 'تحديث من المصدر'}
                            </span>
                          </button>
                        )}

                        {prevVal !== undefined && (
                          <span className="text-slate-500">
                            الشهر السابق:{' '}
                            <strong className="font-num text-[#0284C7]">
                              {formatNumber(prevVal, 1)}
                              {kpi.unit}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Percentage Input Column (Automatic Read-Only when Linked, Editable when Manual) */}
                    <div className="lg:col-span-3">
                      <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 mb-1">
                        <span>النسبة المحققة ({kpi.unit})</span>
                        {isAutoLinked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0284C7]">
                            <Link2 className="w-3 h-3" />
                            <span>جلب تلقائي</span>
                          </span>
                        )}
                      </label>

                      {isAutoLinked ? (
                        <div className="space-y-1.5">
                          <div
                            className="w-full px-3.5 py-2.5 rounded-xl border border-sky-200/80 bg-sky-50/45 flex items-center justify-between gap-2"
                            aria-readonly="true"
                          >
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                              <Lock className="w-3.5 h-3.5 text-[#0284C7]" />
                              <span>تلقائي</span>
                            </span>
                            <span
                              dir="ltr"
                              className="text-base font-num font-bold text-slate-900 tabular-nums"
                            >
                              {isSyncingThis
                                ? '...'
                                : numericVal !== undefined
                                  ? `${formatNumber(numericVal, 1)}${kpi.unit}`
                                  : '—'}
                            </span>
                          </div>
                          <div className="text-[11px] font-medium leading-snug">
                            {isSyncingThis ? (
                              <span className="text-[#0284C7]">جاري جلب نسبة الالتزام تلقائياً...</span>
                            ) : syncErrorThis ? (
                              <span className="text-rose-600">{syncErrorThis}</span>
                            ) : isFilled ? (
                              <span className="text-[#059669]">
                                تم الجلب تلقائياً من المصدر المرتبط
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                لا توجد قيمة لهذا الشهر في المصدر المرتبط
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              dir="ltr"
                              value={row.valueStr}
                              onChange={(e) => {
                                const normalized = e.target.value
                                  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
                                  .replace(/[،,]/g, '.');
                                if (/^\d*\.?\d*$/.test(normalized)) {
                                  updateRow(kpi.id, { valueStr: normalized });
                                }
                              }}
                              placeholder="0.0"
                              className="w-full pl-9 pr-3.5 py-2.5 text-base font-num font-bold text-left border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
                            />
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-num text-slate-400">
                              {kpi.unit}
                            </span>
                          </div>
                          <div className="mt-1.5 text-[11px] font-medium">
                            {isFilled ? (
                              <span className="text-[#059669]">تم إدخال النسبة</span>
                            ) : (
                              <span className="text-slate-400">بانتظار الإدخال</span>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Monthly Note Column */}
                    <div className="lg:col-span-4">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        ملاحظات / مبررات الشهر (اختياري)
                      </label>
                      <input
                        type="text"
                        value={row.note}
                        onChange={(e) => updateRow(kpi.id, { note: e.target.value })}
                        placeholder="أضف ملاحظة توضيحية أو سبب الانحراف إن وجد..."
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
                      />
                    </div>
                  </div>

                  {/* Formula Calculator Helper Drawer (Manual KPIs only) */}
                  {!isAutoLinked && row.useCalc && (
                    <div className="mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end bg-[#F8FAFC] p-4 rounded-xl border border-slate-200/70">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {kpi.numeratorLabel || 'البسط (القيمة المتحققة)'}
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          dir="ltr"
                          value={row.numStr}
                          onChange={(e) => updateRow(kpi.id, { numStr: e.target.value })}
                          placeholder="0"
                          className="w-full px-3 py-2 text-sm font-num text-left bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#0D9488]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {kpi.denominatorLabel || 'المقام (الإجمالي الكلي)'}
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          dir="ltr"
                          value={row.denStr}
                          onChange={(e) => updateRow(kpi.id, { denStr: e.target.value })}
                          placeholder="0"
                          className="w-full px-3 py-2 text-sm font-num text-left bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#0D9488]"
                        />
                      </div>

                      <div className="text-xs text-slate-600 pb-2">
                        يتم احتساب النسبة تلقائياً:{' '}
                        <span className="font-mono font-semibold text-[#0D9488]">
                          (البسط ÷ المقام) × 100
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Expanded Definition & Formula */}
                  {infoOpen && (
                    <div className="mt-3.5 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600">
                      <div>
                        <div className="font-semibold text-slate-800 mb-1">تعريف المؤشر</div>
                        <p className="leading-relaxed">{kpi.definition}</p>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-800 mb-1">المعادلة الحسابية</div>
                        <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 text-slate-800">
                          {kpi.formula}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom Save Footer */}
        <div className="p-4 bg-[#F8FAFC] border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-600">
            الفترة المحددة للحفظ:{' '}
            <strong className="text-slate-900">{formatPeriodLabel(activePeriod)}</strong> — تم
            تعبئة <span className="font-num font-bold">{filledCount}</span> من أصل{' '}
            <span className="font-num font-bold">{kpis.length}</span> مؤشر
          </div>
          <button
            type="button"
            onClick={handleSave}
            className="touch-target w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>حفظ بيانات الشهر</span>
          </button>
        </div>
      </div>
    </div>
  );
};
