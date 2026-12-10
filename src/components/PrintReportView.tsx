import React, { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { ARABIC_MONTHS } from '../data/seedData';
import {
  ChartVisualType,
  KpiDefinition,
  MonthlyRecordsMap,
  OrganizationSettings,
  PrintHandoffConfig,
  PrintOrientation,
} from '../types/kpi';
import {
  computeKpiStats,
  computeOverallPerformanceAverage,
  computePeriodOverallAverage,
  formatNumber,
  formatPeriodKey,
  formatPeriodLabel,
  generatePeriodRange,
  getAllAvailablePeriods,
  getPreviousPeriod,
  parsePeriodKey,
  SERIES_PALETTE,
} from '../utils/kpiHelpers';
import { DriveLogoImage } from './DriveLogoImage';
import {
  MultiKpiChart,
  SingleKpiChart,
  SingleMonthComparisonChart,
} from './KpiChart';
import { AnimatedCheckToggle } from './MedicalIcons';

interface PrintReportViewProps {
  kpis: KpiDefinition[];
  records: MonthlyRecordsMap;
  organization: OrganizationSettings;
  handoffConfig: PrintHandoffConfig | null;
  embedded?: boolean;
}

type PrintTimeScope = 'single_month' | 'date_range';
type PrintKpiScope = 'single_kpi' | 'multiple_kpis';

export const PrintReportView: React.FC<PrintReportViewProps> = ({
  kpis,
  records,
  organization,
  handoffConfig,
  embedded = false,
}) => {
  const availablePeriods = useMemo(() => getAllAvailablePeriods(records), [records]);
  const latestPeriod = availablePeriods[availablePeriods.length - 1] || '2026-11';
  const defaultStart =
    availablePeriods.length >= 6
      ? availablePeriods[availablePeriods.length - 6]
      : availablePeriods[0] || '2026-01';

  // Scope states: Single Month vs Date Range, Single KPI vs Multiple KPIs
  const [timeScope, setTimeScope] = useState<PrintTimeScope>(() => {
    if (handoffConfig && handoffConfig.startPeriod === handoffConfig.endPeriod) {
      return 'single_month';
    }
    return 'date_range';
  });

  const [kpiScope, setKpiScope] = useState<PrintKpiScope>(() => {
    if (handoffConfig?.selectedKpiIds?.length === 1) {
      return 'single_kpi';
    }
    return 'multiple_kpis';
  });

  const [singleKpiId, setSingleKpiId] = useState<string>(() => {
    if (handoffConfig?.selectedKpiIds?.[0]) return handoffConfig.selectedKpiIds[0];
    return kpis[0]?.id || '';
  });

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    handoffConfig?.selectedKpiIds?.length
      ? handoffConfig.selectedKpiIds
      : kpis.map((k) => k.id)
  );

  const [singlePeriod, setSinglePeriod] = useState<string>(
    handoffConfig?.endPeriod || latestPeriod
  );
  const [startPeriod, setStartPeriod] = useState<string>(
    handoffConfig?.startPeriod || defaultStart
  );
  const [endPeriod, setEndPeriod] = useState<string>(
    handoffConfig?.endPeriod || latestPeriod
  );
  const [chartType, setChartType] = useState<ChartVisualType>(
    handoffConfig?.chartType || 'line'
  );
  const [orientation, setOrientation] = useState<PrintOrientation>('portrait');
  const [reportTitle, setReportTitle] = useState<string>(
    organization.reportTitleDefault || 'تقارير متابعة مؤشرات الأداء'
  );
  const [showDefinition, setShowDefinition] = useState(true);
  const [showDataTable, setShowDataTable] = useState(true);
  const [showSignatures, setShowSignatures] = useState(true);

  useEffect(() => {
    setReportTitle(organization.reportTitleDefault || 'تقارير متابعة مؤشرات الأداء');
  }, [organization.reportTitleDefault]);

  useEffect(() => {
    if (!handoffConfig) return;
    const isSingleMonth = handoffConfig.startPeriod === handoffConfig.endPeriod;
    setTimeScope(isSingleMonth ? 'single_month' : 'date_range');
    if (isSingleMonth) {
      setSinglePeriod(handoffConfig.endPeriod);
    } else {
      setStartPeriod(handoffConfig.startPeriod);
      setEndPeriod(handoffConfig.endPeriod);
    }
    if (handoffConfig.selectedKpiIds?.length === 1) {
      setKpiScope('single_kpi');
      setSingleKpiId(handoffConfig.selectedKpiIds[0]);
      setSelectedIds(handoffConfig.selectedKpiIds);
    } else if (handoffConfig.selectedKpiIds?.length > 1) {
      setKpiScope('multiple_kpis');
      setSelectedIds(handoffConfig.selectedKpiIds);
    }
    if (handoffConfig.chartType) {
      setChartType(handoffConfig.chartType);
    }
  }, [handoffConfig]);

  const years = useMemo(() => {
    const set = new Set<number>([2024, 2025, 2026, 2027]);
    availablePeriods.forEach((p) => set.add(parsePeriodKey(p).year));
    return Array.from(set).sort((a, b) => b - a);
  }, [availablePeriods]);

  const selectedKpis = useMemo(() => {
    if (kpiScope === 'single_kpi') {
      const found = kpis.find((k) => k.id === singleKpiId) || kpis[0];
      return found ? [found] : [];
    }
    return kpis.filter((k) => selectedIds.includes(k.id));
  }, [kpis, kpiScope, singleKpiId, selectedIds]);

  const periods = useMemo(() => {
    if (timeScope === 'single_month') {
      return [singlePeriod];
    }
    return generatePeriodRange(startPeriod, endPeriod);
  }, [timeScope, singlePeriod, startPeriod, endPeriod]);

  // Whenever more than 1 KPI is selected, unify them into ONE table + ONE chart on ONE single page
  const isUnifiedMultiPage = selectedKpis.length > 1;

  const overallPerformanceAvg = useMemo(
    () => computeOverallPerformanceAverage(selectedKpis, periods, records),
    [selectedKpis, periods, records]
  );

  const overallAvgExtremes = useMemo(() => {
    const scopePeriods = timeScope === 'single_month' ? availablePeriods : periods;
    const vals = scopePeriods
      .map((p) => computePeriodOverallAverage(selectedKpis, p, records))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return { min: null as number | null, max: null as number | null };
    return { min: Math.min(...vals), max: Math.max(...vals) };
  }, [selectedKpis, periods, availablePeriods, timeScope, records]);

  const pages = useMemo(() => {
    if (selectedKpis.length === 0) return [];
    return [selectedKpis];
  }, [selectedKpis]);

  const toggleKpi = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePrint = () => {
    window.print();
  };

  const renderPeriodSelect = (
    value: string,
    onChange: (val: string) => void,
    label: string
  ) => {
    const { year, month } = parsePeriodKey(value);
    return (
      <div className="flex items-center gap-1.5 w-full sm:w-auto">
        <span className="text-xs font-semibold text-slate-600 whitespace-nowrap min-w-[30px] sm:min-w-0">
          {label}:
        </span>
        <select
          value={month}
          onChange={(e) => onChange(formatPeriodKey(year, Number(e.target.value)))}
          className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[38px] bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-sm sm:text-xs font-medium text-slate-900 focus:outline-none focus:border-[#0D9488]"
        >
          {ARABIC_MONTHS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          value={year}
          onChange={(e) => onChange(formatPeriodKey(Number(e.target.value), month))}
          className="w-24 sm:w-auto min-h-[42px] sm:min-h-[38px] bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-sm sm:text-xs font-num font-semibold text-slate-900 focus:outline-none focus:border-[#0D9488]"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
    );
  };

  const sheetMaxWidthClass =
    orientation === 'landscape' ? 'max-w-[1120px]' : 'max-w-[820px]';

  const periodHeaderText =
    timeScope === 'single_month'
      ? formatPeriodLabel(periods[0])
      : `${formatPeriodLabel(periods[0], true)} — ${formatPeriodLabel(periods[periods.length - 1], true)}`;

  return (
    <div className="space-y-5">
      {/* Dynamic @page orientation for crisp A4 printing */}
      <style>{`@media print { @page { size: A4 ${orientation}; margin: 10mm; } }`}</style>

      {/* Compact Print Settings Panel (Screen only) */}
      <div className="no-print clinical-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
          {!embedded ? (
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">
              إعداد وطباعة التقرير
            </h1>
          ) : (
            <div className="text-xs font-semibold text-slate-600">
              اضبط الفترة والمؤشرات المطلوبة ثم اضغط طباعة (تظهر المعاينة الحية مباشرة أدناه)
            </div>
          )}

          <button
            type="button"
            onClick={handlePrint}
            disabled={selectedKpis.length === 0}
            className="touch-target w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 sm:py-2 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 shadow-2xs"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة التقرير / PDF</span>
          </button>
        </div>

        {/* Row 1: Time Scope & KPI Scope Toggles */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pb-4 border-b border-slate-100">
          {/* Time Scope */}
          <div className="lg:col-span-6 space-y-2.5">
            <div className="text-xs font-bold text-slate-700">الفترة الزمنية:</div>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
                  <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setTimeScope('single_month')}
                      className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        timeScope === 'single_month'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      شهر واحد
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimeScope('date_range')}
                      className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        timeScope === 'date_range'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      فترة زمنية (من – إلى)
                    </button>
                  </div>

                  {timeScope === 'single_month' ? (
                    renderPeriodSelect(singlePeriod, setSinglePeriod, 'الشهر')
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
                      {renderPeriodSelect(startPeriod, setStartPeriod, 'من')}
                      {renderPeriodSelect(endPeriod, setEndPeriod, 'إلى')}
                    </div>
                  )}
                </div>
              </div>

              {/* KPI Scope */}
              <div className="lg:col-span-6 space-y-2.5">
                <div className="text-xs font-bold text-slate-700">المؤشرات:</div>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
                  <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setKpiScope('single_kpi')}
                      className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        kpiScope === 'single_kpi'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      مؤشر واحد
                    </button>
                    <button
                      type="button"
                      onClick={() => setKpiScope('multiple_kpis')}
                      className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        kpiScope === 'multiple_kpis'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      عدة مؤشرات
                    </button>
                  </div>

                  {kpiScope === 'single_kpi' && (
                    <select
                      value={singleKpiId}
                      onChange={(e) => setSingleKpiId(e.target.value)}
                      className="w-full sm:flex-1 sm:min-w-[200px] min-h-[42px] sm:min-h-[38px] bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-sm sm:text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0D9488]"
                    >
                      {kpis.map((k) => (
                        <option key={k.id} value={k.id}>
                          [{k.policyCode}] {k.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>

            {/* Row 2: Orientation, Chart Type & Title */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4 items-end">
              <div className="lg:col-span-3 space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">اتجاه الصفحة:</div>
                <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setOrientation('portrait')}
                    className={`flex-1 min-h-[38px] sm:min-h-0 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      orientation === 'portrait'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    عمودي
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientation('landscape')}
                    className={`flex-1 min-h-[38px] sm:min-h-0 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      orientation === 'landscape'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    أفقي
                  </button>
                </div>
              </div>

              {timeScope === 'date_range' && (
                <div className="lg:col-span-3 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">نوع الرسم البياني:</div>
                  <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl">
                    {(
                      [
                        ['line', 'خطي'],
                        ['bar', 'أعمدة'],
                      ] as [ChartVisualType, string][]
                    ).map(([type, label]) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setChartType(type)}
                        className={`flex-1 min-h-[38px] sm:min-h-0 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          chartType === type
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className={`sm:col-span-2 ${timeScope === 'date_range' ? 'lg:col-span-6' : 'lg:col-span-9'}`}>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  عنوان التقرير المطبوع
                </label>
                <input
                  type="text"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#0D9488]"
                />
              </div>
            </div>

            {/* Display Checkboxes */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDefinition}
                  onChange={(e) => setShowDefinition(e.target.checked)}
                  className="rounded border-slate-300 text-[#0D9488] focus:ring-[#0D9488]"
                />
                <span>تعريف المؤشر</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDataTable}
                  onChange={(e) => setShowDataTable(e.target.checked)}
                  className="rounded border-slate-300 text-[#0D9488] focus:ring-[#0D9488]"
                />
                <span>جدول القيم</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSignatures}
                  onChange={(e) => setShowSignatures(e.target.checked)}
                  className="rounded border-slate-300 text-[#0D9488] focus:ring-[#0D9488]"
                />
                <span>خانات التوقيعات</span>
              </label>
            </div>

            {/* Row 4: Multi-KPI Checklist (shown when multiple_kpis is active) */}
            {kpiScope === 'multiple_kpis' && (
              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold text-slate-700">
                    اختر المؤشرات المطلوب طباعتها ({selectedKpis.length} من {kpis.length}):
                  </span>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedIds(kpis.map((k) => k.id))}
                      className="text-[#0D9488] hover:text-[#0F766E] font-semibold"
                    >
                      تحديد الكل
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="text-slate-500 hover:text-slate-800"
                    >
                      إلغاء التحديد
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {kpis.map((kpi) => {
                    const checked = selectedIds.includes(kpi.id);
                    return (
                      <button
                        key={kpi.id}
                        type="button"
                        onClick={() => toggleKpi(kpi.id)}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-right transition-all duration-250 ease-out ${
                          checked
                            ? 'bg-teal-50/60 border-[#0D9488] text-slate-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <AnimatedCheckToggle checked={checked} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">{kpi.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {kpi.policyCode} · {kpi.department}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
      </div>

      {/* Live Paginated A4 Print Preview Workspace */}
      <div className="space-y-2 print:space-y-0">
        {pages.length > 0 && (
          <div className="no-print md:hidden text-[11px] text-slate-500 text-center">
            اسحب أفقياً لمعاينة ورقة الطباعة A4 بالحجم الكامل
          </div>
        )}
        <div className="print-workspace space-y-6 overflow-x-auto print:overflow-visible pb-2">
          {pages.length === 0 ? (
            <div className="no-print bg-white border border-dashed border-slate-300 rounded-2xl p-8 sm:p-12 text-center text-sm text-slate-500">
              اختر مؤشراً واحداً على الأقل من القائمة أعلاه لمعاينة التقرير القابل للطباعة.
            </div>
          ) : (
            <div className="space-y-6 print:space-y-0">
              {pages.map((pageKpis, pageIdx) => (
                <section
                  key={pageIdx}
                  className={`print-sheet mx-auto bg-white border border-slate-200 shadow-xs rounded-xl p-6 sm:p-8 flex flex-col justify-between min-w-[680px] md:min-w-0 print:min-w-0 ${sheetMaxWidthClass}`}
                  style={{
                    minHeight: orientation === 'landscape' ? '680px' : '1020px',
                  }}
                >
                <div className="space-y-4 print:space-y-3">
                  {/* Official Print Sheet Header (Right Logo | Centered Hospital & Unit | Left Logo) */}
                  <header className="pb-4 border-b-2 border-slate-900 space-y-2.5">
                    <div className="grid grid-cols-12 items-center gap-3">
                      {/* Top Right Logo (RTL col 1) */}
                      <div className="col-span-3 flex items-center justify-start min-h-[56px]">
                        <DriveLogoImage
                          rawUrl={organization.rightLogoUrl}
                          alt="شعار أعلى اليمين"
                          className="max-h-16 max-w-full object-contain"
                        />
                      </div>

                      {/* Center Institutional Titles */}
                      <div className="col-span-6 text-center space-y-1">
                        <div className="text-lg font-bold text-slate-900 leading-tight">
                          {organization.organizationName || 'اسم المستشفى'}
                        </div>
                        <div className="text-sm font-semibold text-teal-800 leading-tight">
                          {organization.departmentHeader || 'وحدة مكافحة العدوى'}
                        </div>
                        <h2 className="text-sm font-bold text-slate-800 leading-tight pt-0.5">
                          {reportTitle || 'تقارير متابعة مؤشرات الأداء'}
                        </h2>
                      </div>

                      {/* Top Left Logo (RTL col 3) */}
                      <div className="col-span-3 flex items-center justify-end min-h-[56px]">
                        <DriveLogoImage
                          rawUrl={organization.leftLogoUrl}
                          alt="شعار أعلى اليسار"
                          className="max-h-16 max-w-full object-contain"
                        />
                      </div>
                    </div>

                    {/* Period, Overall Average, Date & Page Number Metadata Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-2 border-t border-slate-200">
                      <div>
                        <span className="text-slate-400">
                          {timeScope === 'single_month' ? 'الشهر: ' : 'الفترة: '}
                        </span>
                        <span className="font-semibold text-slate-900">{periodHeaderText}</span>
                      </div>
                      {isUnifiedMultiPage && overallPerformanceAvg !== null && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>
                            <span className="text-slate-500">متوسط الأداء العام للمؤشرات: </span>
                            <span className="font-mono font-bold text-teal-900 tabular-nums">
                              {formatNumber(overallPerformanceAvg, 1)}%
                            </span>
                          </span>
                          {overallAvgExtremes.min !== null && (
                            <span>
                              <span className="text-slate-400">· </span>
                              <span className="text-slate-500">أدنى متوسط: </span>
                              <span className="font-mono font-bold text-rose-800 tabular-nums">
                                {formatNumber(overallAvgExtremes.min, 1)}%
                              </span>
                            </span>
                          )}
                          {overallAvgExtremes.max !== null && (
                            <span>
                              <span className="text-slate-400">· </span>
                              <span className="text-slate-500">أعلى متوسط: </span>
                              <span className="font-mono font-bold text-emerald-800 tabular-nums">
                                {formatNumber(overallAvgExtremes.max, 1)}%
                              </span>
                            </span>
                          )}
                        </div>
                      )}
                      <div className="font-mono text-slate-500">
                        صفحة {pageIdx + 1} من {pages.length}
                      </div>
                    </div>
                  </header>

                  {/* ==========================================================
                      MODE A: UNIFIED SINGLE-PAGE REPORT (> 1 KPI Selected)
                      All selected KPIs in ONE chart + ONE table on ONE page
                      ========================================================== */}
                  {isUnifiedMultiPage ? (
                    timeScope === 'single_month' ? (
                      /* Single Month — Multiple KPIs Unified Executive Sheet */
                      <div className="space-y-4">
                        <div className="border border-slate-200 rounded-lg p-3.5">
                          <SingleMonthComparisonChart
                            kpis={pageKpis}
                            period={periods[0]}
                            records={records}
                            showTargetMarkers={false}
                            height={orientation === 'landscape' ? 215 : 235}
                          />
                        </div>

                        {showDataTable && (() => {
                          const allPeriodAvgs = availablePeriods
                            .map((p) => computePeriodOverallAverage(pageKpis, p, records))
                            .filter((v): v is number => v !== null);
                          const overallHistoricalMin =
                            allPeriodAvgs.length > 0 ? Math.min(...allPeriodAvgs) : null;
                          const overallHistoricalMax =
                            allPeriodAvgs.length > 0 ? Math.max(...allPeriodAvgs) : null;

                          return (
                            <div className="overflow-hidden border border-slate-200 rounded-lg">
                              <table className="w-full text-[11px] text-right">
                                <thead>
                                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                                    <th className="py-1.5 px-2.5 font-semibold">الكود / المؤشر</th>
                                    <th className="py-1.5 px-2 font-semibold text-center whitespace-nowrap">
                                      النسبة المحققة
                                    </th>
                                    <th className="py-1.5 px-2 font-semibold text-center whitespace-nowrap bg-rose-50/50 text-rose-900">
                                      أدنى نسبة
                                    </th>
                                    <th className="py-1.5 px-2 font-semibold text-center whitespace-nowrap bg-emerald-50/50 text-emerald-900">
                                      أعلى نسبة
                                    </th>
                                    <th className="py-1.5 px-2.5 font-semibold">ملاحظات الشهر</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {pageKpis.map((kpi) => {
                                    const rec = records[periods[0]]?.[kpi.id];
                                    const val = rec?.value;
                                    const historyStats = computeKpiStats(
                                      kpi,
                                      availablePeriods,
                                      records
                                    );
                                    return (
                                      <tr key={kpi.id}>
                                        <td className="py-1.5 px-2.5">
                                          <span className="font-mono font-semibold text-teal-900 ml-1.5">
                                            {kpi.policyCode}
                                          </span>
                                          <span className="font-medium text-slate-900">
                                            {kpi.name}
                                          </span>
                                        </td>
                                        <td className="py-1.5 px-2 text-center font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                                          {val !== undefined
                                            ? `${formatNumber(val, 1)}${kpi.unit}`
                                            : '—'}
                                        </td>
                                        <td className="py-1.5 px-2 text-center font-mono font-semibold tabular-nums text-rose-800 bg-rose-50/25 whitespace-nowrap">
                                          {historyStats.min !== null
                                            ? `${formatNumber(historyStats.min, 1)}${kpi.unit}`
                                            : '—'}
                                        </td>
                                        <td className="py-1.5 px-2 text-center font-mono font-semibold tabular-nums text-emerald-800 bg-emerald-50/25 whitespace-nowrap">
                                          {historyStats.max !== null
                                            ? `${formatNumber(historyStats.max, 1)}${kpi.unit}`
                                            : '—'}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-600">
                                          {rec?.note || '—'}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                  <tr className="bg-teal-50/80 border-t-2 border-teal-200 text-teal-950">
                                    <td className="py-2 px-2.5 font-bold">
                                      متوسط الأداء العام للمؤشرات
                                    </td>
                                    <td className="py-2 px-2 text-center font-mono font-bold tabular-nums text-teal-900 whitespace-nowrap">
                                      {overallPerformanceAvg !== null
                                        ? `${formatNumber(overallPerformanceAvg, 1)}%`
                                        : '—'}
                                    </td>
                                    <td className="py-2 px-2 text-center font-mono font-bold tabular-nums text-rose-900 whitespace-nowrap">
                                      {overallHistoricalMin !== null
                                        ? `${formatNumber(overallHistoricalMin, 1)}%`
                                        : '—'}
                                    </td>
                                    <td className="py-2 px-2 text-center font-mono font-bold tabular-nums text-emerald-900 whitespace-nowrap">
                                      {overallHistoricalMax !== null
                                        ? `${formatNumber(overallHistoricalMax, 1)}%`
                                        : '—'}
                                    </td>
                                    <td className="py-2 px-2.5 text-slate-600 text-[10.5px]">
                                      متوسط نسب المؤشرات المختارة
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          );
                        })()}

                        {showDefinition && (
                          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-[10.5px]">
                            {pageKpis.map((kpi) => (
                              <div key={kpi.id} className="px-2.5 py-1.5">
                                <span className="font-mono font-bold text-teal-900 ml-1.5">
                                  {kpi.policyCode}
                                </span>
                                <span className="font-semibold text-slate-900">{kpi.name}: </span>
                                <span className="text-slate-600">{kpi.definition}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      /* Date Range — Combined Multi-KPI Sheet (1 chart + 1 table on 1 page) */
                      <div className="space-y-4">
                        <div className="border border-slate-200 rounded-lg p-3.5">
                          <MultiKpiChart
                            kpis={pageKpis}
                            periods={periods}
                            records={records}
                            chartType={chartType}
                            height={
                              orientation === 'landscape'
                                ? periods.length > 6
                                  ? 195
                                  : 225
                                : periods.length > 6
                                  ? 215
                                  : 245
                            }
                          />
                        </div>

                        {showDataTable && (() => {
                          const periodOverallValues = periods
                            .map((p) => computePeriodOverallAverage(pageKpis, p, records))
                            .filter((v): v is number => v !== null);
                          const overallMin =
                            periodOverallValues.length > 0
                              ? Math.min(...periodOverallValues)
                              : null;
                          const overallMax =
                            periodOverallValues.length > 0
                              ? Math.max(...periodOverallValues)
                              : null;
                          const kpiStatsList = pageKpis.map((kpi) => ({
                            kpi,
                            stats: computeKpiStats(kpi, periods, records),
                          }));

                          if (periods.length > 1) {
                            return (
                              <div className="overflow-hidden border border-slate-200 rounded-lg">
                                <table className="w-full text-[10.5px] text-right border-collapse">
                                  <thead>
                                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                                      <th className="py-1.5 px-2 font-semibold text-right whitespace-nowrap border-l border-slate-200">
                                        الشهر
                                      </th>
                                      {pageKpis.map((kpi) => (
                                        <th
                                          key={kpi.id}
                                          className="py-1.5 px-1.5 font-semibold text-center align-bottom border-l border-slate-200"
                                        >
                                          <div className="font-mono text-[9.5px] font-bold text-teal-900">
                                            {kpi.policyCode}
                                          </div>
                                          <div className="text-[10px] font-semibold text-slate-800 leading-tight mt-0.5">
                                            {kpi.name}
                                          </div>
                                        </th>
                                      ))}
                                      <th className="py-1.5 px-1.5 font-bold text-center bg-teal-50/80 text-teal-950 whitespace-nowrap">
                                        متوسط الأداء العام
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200">
                                    {periods.map((p) => {
                                      const pAvg = computePeriodOverallAverage(
                                        pageKpis,
                                        p,
                                        records
                                      );
                                      return (
                                        <tr key={p}>
                                          <td className="py-1.5 px-2 font-semibold text-slate-900 whitespace-nowrap border-l border-slate-200">
                                            {formatPeriodLabel(p, true)}
                                          </td>
                                          {pageKpis.map((kpi) => {
                                            const val = records[p]?.[kpi.id]?.value;
                                            return (
                                              <td
                                                key={kpi.id}
                                                className={`py-1.5 px-1.5 text-center font-mono tabular-nums border-l border-slate-200 whitespace-nowrap ${
                                                  val !== undefined
                                                    ? 'text-slate-800'
                                                    : 'text-slate-300'
                                                }`}
                                              >
                                                {val !== undefined
                                                  ? `${formatNumber(val, 1)}${kpi.unit}`
                                                  : '—'}
                                              </td>
                                            );
                                          })}
                                          <td className="py-1.5 px-1.5 text-center font-mono font-bold tabular-nums text-teal-900 bg-teal-50/35 whitespace-nowrap">
                                            {pAvg !== null ? `${formatNumber(pAvg, 1)}%` : '—'}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                    <tr className="bg-rose-50/35 border-t-2 border-slate-300 text-rose-900">
                                      <td className="py-1.5 px-2 font-bold whitespace-nowrap border-l border-slate-200">
                                        أدنى نسبة
                                      </td>
                                      {kpiStatsList.map(({ kpi, stats }) => (
                                        <td
                                          key={kpi.id}
                                          className="py-1.5 px-1.5 text-center font-mono font-semibold tabular-nums text-rose-800 border-l border-slate-200 whitespace-nowrap"
                                        >
                                          {stats.min !== null
                                            ? `${formatNumber(stats.min, 1)}${kpi.unit}`
                                            : '—'}
                                        </td>
                                      ))}
                                      <td className="py-1.5 px-1.5 text-center font-mono font-bold tabular-nums bg-rose-100/50 text-rose-900 whitespace-nowrap">
                                        {overallMin !== null
                                          ? `${formatNumber(overallMin, 1)}%`
                                          : '—'}
                                      </td>
                                    </tr>
                                    <tr className="bg-emerald-50/35 text-emerald-900">
                                      <td className="py-1.5 px-2 font-bold whitespace-nowrap border-l border-slate-200">
                                        أعلى نسبة
                                      </td>
                                      {kpiStatsList.map(({ kpi, stats }) => (
                                        <td
                                          key={kpi.id}
                                          className="py-1.5 px-1.5 text-center font-mono font-semibold tabular-nums text-emerald-800 border-l border-slate-200 whitespace-nowrap"
                                        >
                                          {stats.max !== null
                                            ? `${formatNumber(stats.max, 1)}${kpi.unit}`
                                            : '—'}
                                        </td>
                                      ))}
                                      <td className="py-1.5 px-1.5 text-center font-mono font-bold tabular-nums bg-emerald-100/50 text-emerald-900 whitespace-nowrap">
                                        {overallMax !== null
                                          ? `${formatNumber(overallMax, 1)}%`
                                          : '—'}
                                      </td>
                                    </tr>
                                    <tr className="bg-teal-50/80 border-t-2 border-teal-200 text-teal-950">
                                      <td className="py-2 px-2 font-bold whitespace-nowrap border-l border-slate-200">
                                        المتوسط
                                      </td>
                                      {kpiStatsList.map(({ kpi, stats }) => (
                                        <td
                                          key={kpi.id}
                                          className="py-2 px-1.5 text-center font-mono font-bold tabular-nums text-slate-900 border-l border-slate-200 whitespace-nowrap"
                                        >
                                          {stats.average !== null
                                            ? `${formatNumber(stats.average, 1)}${kpi.unit}`
                                            : '—'}
                                        </td>
                                      ))}
                                      <td className="py-2 px-1.5 text-center font-mono font-bold tabular-nums bg-teal-100/70 text-teal-950 whitespace-nowrap">
                                        {overallPerformanceAvg !== null
                                          ? `${formatNumber(overallPerformanceAvg, 1)}%`
                                          : '—'}
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                            );
                          }

                          return (
                            <div className="overflow-hidden border border-slate-200 rounded-lg">
                              <table className="w-full text-[10.5px] text-right">
                                <thead>
                                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                                    <th className="py-1.5 px-2 font-semibold">الكود / المؤشر</th>
                                    {periods.map((p) => (
                                      <th key={p} className="py-1.5 px-1 font-medium text-center">
                                        {formatPeriodLabel(p, true)}
                                      </th>
                                    ))}
                                    <th className="py-1.5 px-1.5 font-semibold text-center bg-rose-50/60 text-rose-900 whitespace-nowrap">
                                      أدنى نسبة
                                    </th>
                                    <th className="py-1.5 px-1.5 font-semibold text-center bg-emerald-50/60 text-emerald-900 whitespace-nowrap">
                                      أعلى نسبة
                                    </th>
                                    <th className="py-1.5 px-1.5 font-semibold text-center bg-slate-200/60 whitespace-nowrap">
                                      المتوسط
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {kpiStatsList.map(({ kpi, stats }) => (
                                    <tr key={kpi.id}>
                                      <td className="py-1.5 px-2">
                                        <span className="font-mono font-semibold text-teal-900 ml-1">
                                          {kpi.policyCode}
                                        </span>
                                        <span className="font-medium text-slate-900">
                                          {kpi.name}
                                        </span>
                                      </td>
                                      {periods.map((p) => {
                                        const val = records[p]?.[kpi.id]?.value;
                                        return (
                                          <td
                                            key={p}
                                            className="py-1.5 px-1 text-center font-mono tabular-nums text-slate-800"
                                          >
                                            {val !== undefined ? formatNumber(val, 1) : '—'}
                                          </td>
                                        );
                                      })}
                                      <td className="py-1.5 px-1.5 text-center font-mono font-semibold tabular-nums text-rose-800 bg-rose-50/25 whitespace-nowrap">
                                        {stats.min !== null
                                          ? `${formatNumber(stats.min, 1)}${kpi.unit}`
                                          : '—'}
                                      </td>
                                      <td className="py-1.5 px-1.5 text-center font-mono font-semibold tabular-nums text-emerald-800 bg-emerald-50/25 whitespace-nowrap">
                                        {stats.max !== null
                                          ? `${formatNumber(stats.max, 1)}${kpi.unit}`
                                          : '—'}
                                      </td>
                                      <td className="py-1.5 px-1.5 text-center font-mono font-bold tabular-nums bg-slate-50 whitespace-nowrap">
                                        {stats.average !== null
                                          ? `${formatNumber(stats.average, 1)}${kpi.unit}`
                                          : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                  <tr className="bg-teal-50/80 border-t-2 border-teal-200 text-teal-950">
                                    <td className="py-2 px-2 font-bold">
                                      متوسط الأداء العام للمؤشرات
                                    </td>
                                    {periods.map((p) => {
                                      const pAvg = computePeriodOverallAverage(pageKpis, p, records);
                                      return (
                                        <td
                                          key={p}
                                          className="py-2 px-1 text-center font-mono font-bold tabular-nums text-teal-900"
                                        >
                                          {pAvg !== null ? `${formatNumber(pAvg, 1)}%` : '—'}
                                        </td>
                                      );
                                    })}
                                    <td className="py-2 px-1.5 text-center font-mono font-bold tabular-nums bg-rose-100/50 text-rose-900 whitespace-nowrap">
                                      {overallMin !== null ? `${formatNumber(overallMin, 1)}%` : '—'}
                                    </td>
                                    <td className="py-2 px-1.5 text-center font-mono font-bold tabular-nums bg-emerald-100/50 text-emerald-900 whitespace-nowrap">
                                      {overallMax !== null ? `${formatNumber(overallMax, 1)}%` : '—'}
                                    </td>
                                    <td className="py-2 px-1.5 text-center font-mono font-bold tabular-nums bg-teal-100/70 text-teal-950 whitespace-nowrap">
                                      {overallPerformanceAvg !== null
                                        ? `${formatNumber(overallPerformanceAvg, 1)}%`
                                        : '—'}
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          );
                        })()}

                        {showDefinition && (
                          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-[10.5px]">
                            {pageKpis.map((kpi) => (
                              <div key={kpi.id} className="px-2.5 py-1.5">
                                <span className="font-mono font-bold text-teal-900 ml-1.5">
                                  {kpi.policyCode}
                                </span>
                                <span className="font-semibold text-slate-900">{kpi.name}: </span>
                                <span className="text-slate-600">{kpi.definition}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  ) : (
                    /* ==========================================================
                       MODE B: SINGLE KPI DETAILED SHEET (1 KPI Selected)
                       ========================================================== */
                    <div className="space-y-5">
                      {pageKpis.map((kpi, idxInPage) => {
                        const stats = computeKpiStats(kpi, periods, records);
                        const isCompact4 = false;
                        const globalIdx = kpis.findIndex((k) => k.id === kpi.id);
                        const color =
                          SERIES_PALETTE[
                            (globalIdx >= 0 ? globalIdx : idxInPage) % SERIES_PALETTE.length
                          ];

                        const singleRec =
                          timeScope === 'single_month'
                            ? records[periods[0]]?.[kpi.id]
                            : undefined;
                        const prevMonthKey =
                          timeScope === 'single_month' ? getPreviousPeriod(periods[0]) : '';
                        const prevMonthVal =
                          timeScope === 'single_month'
                            ? records[prevMonthKey]?.[kpi.id]?.value
                            : undefined;

                        return (
                          <article
                            key={kpi.id}
                            className={`avoid-break border border-slate-300 rounded-lg ${
                              isCompact4 ? 'p-3 space-y-2' : 'p-4 space-y-3'
                            }`}
                          >
                            {/* KPI Card Header */}
                            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                  <span className="font-mono font-bold text-teal-800">
                                    {kpi.policyCode}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{kpi.department}</span>
                                </div>
                                <h3
                                  className={`font-bold text-slate-900 mt-0.5 leading-snug ${
                                    isCompact4 ? 'text-xs' : 'text-sm'
                                  }`}
                                >
                                  {kpi.name}
                                </h3>
                              </div>

                              <div className="text-left shrink-0">
                                <div
                                  className={`font-mono font-bold tabular-nums text-slate-900 ${
                                    isCompact4 ? 'text-sm' : 'text-base'
                                  }`}
                                >
                                  {stats.average !== null
                                    ? `${formatNumber(stats.average, 1)}${kpi.unit}`
                                    : '—'}
                                </div>
                                <div className="text-[10px] font-medium text-slate-500">
                                  {timeScope === 'single_month' ? 'نتيجة الشهر' : 'متوسط الفترة'}
                                </div>
                              </div>
                            </div>

                            {/* Definition (Formula removed in print) */}
                            {showDefinition && (
                              <div
                                className={`${
                                  isCompact4 ? 'text-[10px]' : 'text-[11px]'
                                } text-slate-600 bg-slate-50 rounded-md px-2.5 py-2 leading-snug`}
                              >
                                <strong className="text-slate-800">التعريف: </strong>
                                {kpi.definition}
                              </div>
                            )}

                            {/* Visualization: Single Month Gauge + Details OR Multi-Month Chart */}
                            {timeScope === 'single_month' ? (
                              <div className="space-y-3 py-1">
                                {/* Achieved Percentage Visual Bar */}
                                <div className="space-y-2 bg-slate-50/70 border border-slate-200 rounded-lg p-3">
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="font-semibold text-slate-700">
                                        النسبة المحققة ({formatPeriodLabel(periods[0])})
                                      </span>
                                      <span className="font-mono font-bold text-slate-900">
                                        {singleRec?.value !== undefined
                                          ? `${formatNumber(singleRec.value, 1)}${kpi.unit}`
                                          : 'غير مدخل'}
                                      </span>
                                    </div>
                                    <div className="h-3 bg-slate-200 rounded-full overflow-hidden">
                                      <div
                                        className="h-full rounded-full"
                                        style={{
                                          width: `${Math.min(100, Math.max(0, singleRec?.value ?? 0))}%`,
                                          backgroundColor: '#0D9488',
                                        }}
                                      />
                                    </div>
                                  </div>
                                </div>

                                {/* Single Month Data Summary Box */}
                                {showDataTable && (() => {
                                  const historyStats = computeKpiStats(
                                    kpi,
                                    availablePeriods,
                                    records
                                  );
                                  return (
                                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                                      <div className="border border-slate-200 rounded-md px-3 py-2 flex items-center justify-between">
                                        <span className="text-slate-600 font-medium">
                                          الشهر السابق ({formatPeriodLabel(prevMonthKey, true)})
                                        </span>
                                        <span className="font-mono font-bold text-slate-800 tabular-nums">
                                          {prevMonthVal !== undefined
                                            ? `${formatNumber(prevMonthVal, 1)}${kpi.unit}`
                                            : '—'}
                                        </span>
                                      </div>
                                      <div className="border border-rose-200/80 bg-rose-50/30 rounded-md px-3 py-2 flex items-center justify-between">
                                        <span className="text-rose-900 font-medium">أدنى نسبة</span>
                                        <span className="font-mono font-bold text-rose-800 tabular-nums">
                                          {historyStats.min !== null
                                            ? `${formatNumber(historyStats.min, 1)}${kpi.unit}`
                                            : '—'}
                                        </span>
                                      </div>
                                      <div className="border border-emerald-200/80 bg-emerald-50/30 rounded-md px-3 py-2 flex items-center justify-between">
                                        <span className="text-emerald-900 font-medium">أعلى نسبة</span>
                                        <span className="font-mono font-bold text-emerald-800 tabular-nums">
                                          {historyStats.max !== null
                                            ? `${formatNumber(historyStats.max, 1)}${kpi.unit}`
                                            : '—'}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })()}

                                {singleRec?.note && (
                                  <div className="text-[11px] bg-amber-50/70 border border-amber-200/80 rounded-md px-2.5 py-1.5 text-slate-700">
                                    <strong className="text-slate-900">ملاحظات الشهر: </strong>
                                    {singleRec.note}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <>
                                {/* Crisp Vector SVG Trend Chart */}
                                <SingleKpiChart
                                  kpi={kpi}
                                  periods={periods}
                                  records={records}
                                  chartType={chartType}
                                  showTargetLine={false}
                                  showValueLabels={true}
                                  height={
                                    orientation === 'landscape'
                                      ? periods.length > 6
                                        ? 195
                                        : 230
                                      : periods.length > 6
                                        ? 220
                                        : 260
                                  }
                                  compact={false}
                                  accentColor={color}
                                />

                                {/* Compact Monthly Values Table */}
                                {showDataTable &&
                                  (periods.length > 1 ? (
                                    <div className="overflow-hidden border border-slate-200 rounded-md">
                                      <table className="w-full text-[10.5px] border-collapse">
                                        <thead>
                                          <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                            <th className="py-1.5 px-2.5 font-semibold text-right border-l border-slate-200 whitespace-nowrap w-40">
                                              الشهر
                                            </th>
                                            <th className="py-1.5 px-2.5 font-semibold text-center">
                                              <span className="font-mono font-bold text-teal-900 ml-1.5">
                                                {kpi.policyCode}
                                              </span>
                                              <span className="text-slate-900">{kpi.name}</span>
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-200">
                                          {periods.map((p) => {
                                            const val = records[p]?.[kpi.id]?.value;
                                            return (
                                              <tr key={p}>
                                                <td className="py-1 px-2.5 text-right font-medium text-slate-800 border-l border-slate-200 whitespace-nowrap">
                                                  {formatPeriodLabel(p, true)}
                                                </td>
                                                <td
                                                  className={`py-1 px-2.5 text-center font-mono font-semibold tabular-nums whitespace-nowrap ${
                                                    val !== undefined
                                                      ? 'text-slate-800'
                                                      : 'text-slate-300'
                                                  }`}
                                                >
                                                  {val !== undefined
                                                    ? `${formatNumber(val, 1)}${kpi.unit}`
                                                    : '—'}
                                                </td>
                                              </tr>
                                            );
                                          })}
                                          <tr className="bg-rose-50/35 border-t-2 border-slate-300 text-rose-900">
                                            <td className="py-1 px-2.5 text-right font-bold border-l border-slate-200 whitespace-nowrap">
                                              أدنى نسبة
                                            </td>
                                            <td className="py-1 px-2.5 text-center font-mono font-bold tabular-nums text-rose-800 whitespace-nowrap">
                                              {stats.min !== null
                                                ? `${formatNumber(stats.min, 1)}${kpi.unit}`
                                                : '—'}
                                            </td>
                                          </tr>
                                          <tr className="bg-emerald-50/35 text-emerald-900">
                                            <td className="py-1 px-2.5 text-right font-bold border-l border-slate-200 whitespace-nowrap">
                                              أعلى نسبة
                                            </td>
                                            <td className="py-1 px-2.5 text-center font-mono font-bold tabular-nums text-emerald-800 whitespace-nowrap">
                                              {stats.max !== null
                                                ? `${formatNumber(stats.max, 1)}${kpi.unit}`
                                                : '—'}
                                            </td>
                                          </tr>
                                          <tr className="bg-teal-50/80 border-t-2 border-teal-200 text-teal-950">
                                            <td className="py-1.5 px-2.5 text-right font-bold border-l border-slate-200 whitespace-nowrap">
                                              المتوسط
                                            </td>
                                            <td className="py-1.5 px-2.5 text-center font-mono font-bold tabular-nums text-teal-950 whitespace-nowrap">
                                              {stats.average !== null
                                                ? `${formatNumber(stats.average, 1)}${kpi.unit}`
                                                : '—'}
                                            </td>
                                          </tr>
                                        </tbody>
                                      </table>
                                    </div>
                                  ) : (
                                    <div className="overflow-hidden border border-slate-200 rounded-md">
                                      <table className="w-full text-center border-collapse">
                                        <thead>
                                          <tr className="bg-slate-100 text-[10px] text-slate-600 border-b border-slate-200">
                                            {periods.map((p) => (
                                              <th
                                                key={p}
                                                className="py-1 px-1 font-medium border-l border-slate-200"
                                              >
                                                {formatPeriodLabel(p, true)}
                                              </th>
                                            ))}
                                            <th className="py-1 px-1.5 font-semibold border-l border-slate-200 bg-rose-50/70 text-rose-900 whitespace-nowrap">
                                              أدنى نسبة
                                            </th>
                                            <th className="py-1 px-1.5 font-semibold border-l border-slate-200 bg-emerald-50/70 text-emerald-900 whitespace-nowrap">
                                              أعلى نسبة
                                            </th>
                                            <th className="py-1 px-1.5 font-semibold bg-slate-200/70 text-slate-800 whitespace-nowrap">
                                              المتوسط
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          <tr className="text-[10.5px] font-mono font-semibold tabular-nums">
                                            {periods.map((p) => {
                                              const val = records[p]?.[kpi.id]?.value;
                                              return (
                                                <td
                                                  key={p}
                                                  className={`py-1.5 px-1 border-l border-slate-200 ${
                                                    val !== undefined
                                                      ? 'text-slate-800'
                                                      : 'text-slate-300'
                                                  }`}
                                                >
                                                  {val !== undefined
                                                    ? `${formatNumber(val, 1)}${kpi.unit}`
                                                    : '—'}
                                                </td>
                                              );
                                            })}
                                            <td className="py-1.5 px-1.5 border-l border-slate-200 text-rose-800 bg-rose-50/25 whitespace-nowrap">
                                              {stats.min !== null
                                                ? `${formatNumber(stats.min, 1)}${kpi.unit}`
                                                : '—'}
                                            </td>
                                            <td className="py-1.5 px-1.5 border-l border-slate-200 text-emerald-800 bg-emerald-50/25 whitespace-nowrap">
                                              {stats.max !== null
                                                ? `${formatNumber(stats.max, 1)}${kpi.unit}`
                                                : '—'}
                                            </td>
                                            <td className="py-1.5 px-1.5 font-bold text-slate-900 bg-slate-50 whitespace-nowrap">
                                              {stats.average !== null
                                                ? `${formatNumber(stats.average, 1)}${kpi.unit}`
                                                : '—'}
                                            </td>
                                          </tr>
                                        </tbody>
                                      </table>
                                    </div>
                                  ))}
                              </>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Official Sign-Off Footer (Right: مدير وحدة مكافحة العدوى | Left: مدير عام المستشفى) */}
                {showSignatures && (
                  <footer className="mt-6 pt-4 border-t border-slate-300 flex items-end justify-between gap-6 text-xs text-slate-800">
                    {/* Right Signature (RTL first flex child) */}
                    <div className="text-right min-w-[180px]">
                      <div className="font-bold text-slate-900 text-xs">
                        مدير وحدة مكافحة العدوى
                      </div>
                      {organization.preparedBy &&
                        organization.preparedBy.trim() !== 'مدير وحدة مكافحة العدوى' && (
                          <div className="text-[11px] text-slate-600 mt-1">
                            {organization.preparedBy}
                          </div>
                        )}
                    </div>

                    {/* Left Signature (RTL last flex child) */}
                    <div className="text-left min-w-[180px]">
                      <div className="font-bold text-slate-900 text-xs">
                        مدير عام المستشفى
                      </div>
                      {organization.approvedBy &&
                        organization.approvedBy.trim() !== 'مدير عام المستشفى' && (
                          <div className="text-[11px] text-slate-600 mt-1">
                            {organization.approvedBy}
                          </div>
                        )}
                    </div>
                  </footer>
                )}
              </section>
            ))}
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
