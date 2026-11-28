import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart2,
  Calendar,
  Download,
  GitCompare,
  LineChart,
  Printer,
} from 'lucide-react';
import {
  ChartVisualType,
  KpiDefinition,
  MonthlyRecordsMap,
  OrganizationSettings,
  PrintHandoffConfig,
} from '../types/kpi';
import {
  computeKpiStats,
  computeOverallPerformanceAverage,
  computePeriodOverallAverage,
  dateToPeriodKey,
  exportReportCsv,
  formatDateArabic,
  formatNumber,
  formatPeriodKey,
  formatPeriodLabel,
  generatePeriodRange,
  getAllAvailablePeriods,
  parsePeriodKey,
  periodEndDate,
  periodStartDate,
  SERIES_PALETTE,
} from '../utils/kpiHelpers';
import { MultiKpiChart, PeriodComparisonChart, SingleKpiChart } from './KpiChart';
import { AnimatedCheckToggle } from './MedicalIcons';
import { PrintReportView } from './PrintReportView';

export type ReportsWorkspaceMode = 'trend' | 'compare_periods' | 'print';

interface ReportsViewProps {
  kpis: KpiDefinition[];
  records: MonthlyRecordsMap;
  organization: OrganizationSettings;
  focusKpiId?: string | null;
  activeMode?: ReportsWorkspaceMode;
  onModeChange?: (mode: ReportsWorkspaceMode) => void;
  handoffConfig?: PrintHandoffConfig | null;
}

type TrendDisplayMode = 'combined' | 'individual';

export const ReportsView: React.FC<ReportsViewProps> = ({
  kpis,
  records,
  organization,
  focusKpiId,
  activeMode,
  onModeChange,
  handoffConfig = null,
}) => {
  const availablePeriods = useMemo(() => getAllAvailablePeriods(records), [records]);
  const latestPeriod = availablePeriods[availablePeriods.length - 1] || '2026-11';
  const earliestPeriod = availablePeriods[0] || '2026-01';

  const [internalMode, setInternalMode] = useState<ReportsWorkspaceMode>(
    activeMode || 'trend'
  );
  const analysisMode: ReportsWorkspaceMode = activeMode ?? internalMode;
  const setAnalysisMode = (mode: ReportsWorkspaceMode) => {
    setInternalMode(mode);
    onModeChange?.(mode);
  };

  const [localPrintHandoff, setLocalPrintHandoff] = useState<PrintHandoffConfig | null>(
    handoffConfig
  );

  useEffect(() => {
    if (handoffConfig) {
      setLocalPrintHandoff(handoffConfig);
    }
  }, [handoffConfig]);

  const [trendDisplayMode, setTrendDisplayMode] = useState<TrendDisplayMode>('individual');
  const [chartType, setChartType] = useState<ChartVisualType>('line');
  const [selectedKpiIds, setSelectedKpiIds] = useState<string[]>(() => {
    if (focusKpiId && kpis.some((k) => k.id === focusKpiId)) {
      return [focusKpiId];
    }
    return kpis.slice(0, 4).map((k) => k.id);
  });

  // Trend range state (exact day dates YYYY-MM-DD)
  const defaultStartPeriod =
    availablePeriods.length >= 6
      ? availablePeriods[availablePeriods.length - 6]
      : earliestPeriod;

  const [startDate, setStartDate] = useState<string>(() =>
    periodStartDate(defaultStartPeriod)
  );
  const [endDate, setEndDate] = useState<string>(() => periodEndDate(latestPeriod));

  // Compare periods state (Period A vs Period B by exact days)
  const [periodAStartDate, setPeriodAStartDate] = useState<string>('2026-01-01');
  const [periodAEndDate, setPeriodAEndDate] = useState<string>('2026-05-31');
  const [periodBStartDate, setPeriodBStartDate] = useState<string>('2026-06-01');
  const [periodBEndDate, setPeriodBEndDate] = useState<string>('2026-11-30');

  const startPeriod = dateToPeriodKey(startDate);
  const endPeriod = dateToPeriodKey(endDate);

  const selectedKpis = useMemo(() => {
    const valid = kpis.filter((k) => selectedKpiIds.includes(k.id));
    return valid.length > 0 ? valid : kpis.slice(0, 1);
  }, [kpis, selectedKpiIds]);

  const trendPeriods = useMemo(
    () => generatePeriodRange(startPeriod, endPeriod),
    [startPeriod, endPeriod]
  );

  const periodAList = useMemo(
    () =>
      generatePeriodRange(
        dateToPeriodKey(periodAStartDate),
        dateToPeriodKey(periodAEndDate)
      ),
    [periodAStartDate, periodAEndDate]
  );
  const periodBList = useMemo(
    () =>
      generatePeriodRange(
        dateToPeriodKey(periodBStartDate),
        dateToPeriodKey(periodBEndDate)
      ),
    [periodBStartDate, periodBEndDate]
  );

  const comparisonItems = useMemo(() => {
    return selectedKpis.map((kpi) => {
      const statsA = computeKpiStats(kpi, periodAList, records);
      const statsB = computeKpiStats(kpi, periodBList, records);
      const diff =
        statsA.average !== null && statsB.average !== null
          ? statsB.average - statsA.average
          : null;
      return {
        kpi,
        avgA: statsA.average,
        avgB: statsB.average,
        diff,
        countA: statsA.count,
        countB: statsB.count,
      };
    });
  }, [selectedKpis, periodAList, periodBList, records]);

  const trendOverallAverage = useMemo(
    () => computeOverallPerformanceAverage(selectedKpis, trendPeriods, records),
    [selectedKpis, trendPeriods, records]
  );

  const trendOverallExtremes = useMemo(() => {
    const vals = trendPeriods
      .map((p) => computePeriodOverallAverage(selectedKpis, p, records))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return { min: null as number | null, max: null as number | null };
    return { min: Math.min(...vals), max: Math.max(...vals) };
  }, [selectedKpis, trendPeriods, records]);

  const compareOverallA = useMemo(
    () => computeOverallPerformanceAverage(selectedKpis, periodAList, records),
    [selectedKpis, periodAList, records]
  );

  const compareOverallB = useMemo(
    () => computeOverallPerformanceAverage(selectedKpis, periodBList, records),
    [selectedKpis, periodBList, records]
  );

  const compareOverallDiff =
    compareOverallA !== null && compareOverallB !== null
      ? compareOverallB - compareOverallA
      : null;

  const toggleKpi = (id: string) => {
    setSelectedKpiIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const applyPreset = (preset: 'last6' | 'last12' | 'q1' | 'q2' | 'q3' | 'q4') => {
    const latest = parsePeriodKey(latestPeriod);
    if (preset === 'last6') {
      const endT = latest.year * 12 + (latest.month - 1);
      const startT = endT - 5;
      const sp = formatPeriodKey(Math.floor(startT / 12), (startT % 12) + 1);
      setStartDate(periodStartDate(sp));
      setEndDate(periodEndDate(latestPeriod));
    } else if (preset === 'last12') {
      const endT = latest.year * 12 + (latest.month - 1);
      const startT = endT - 11;
      const sp = formatPeriodKey(Math.floor(startT / 12), (startT % 12) + 1);
      setStartDate(periodStartDate(sp));
      setEndDate(periodEndDate(latestPeriod));
    } else if (preset === 'q1') {
      setStartDate(periodStartDate(formatPeriodKey(latest.year, 1)));
      setEndDate(periodEndDate(formatPeriodKey(latest.year, 3)));
    } else if (preset === 'q2') {
      setStartDate(periodStartDate(formatPeriodKey(latest.year, 4)));
      setEndDate(periodEndDate(formatPeriodKey(latest.year, 6)));
    } else if (preset === 'q3') {
      setStartDate(periodStartDate(formatPeriodKey(latest.year, 7)));
      setEndDate(periodEndDate(formatPeriodKey(latest.year, 9)));
    } else if (preset === 'q4') {
      setStartDate(periodStartDate(formatPeriodKey(latest.year, 10)));
      setEndDate(periodEndDate(formatPeriodKey(latest.year, 12)));
    }
  };

  const renderDateInput = (
    value: string,
    onChange: (val: string) => void,
    label: string
  ) => (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold text-slate-600 whitespace-nowrap flex items-center gap-1">
        <Calendar className="w-3.5 h-3.5 text-[#0D9488]" />
        <span>{label}:</span>
      </span>
      <input
        type="date"
        dir="ltr"
        value={value}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-num font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
      />
    </div>
  );

  const handleOpenPrintTab = () => {
    setLocalPrintHandoff({
      selectedKpiIds: selectedKpis.map((k) => k.id),
      startPeriod,
      endPeriod,
      startDate,
      endDate,
      chartType,
    });
    setAnalysisMode('print');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-4">
      {/* Unified Page Header (Hidden in Print) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-1">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            التقارير والمقارنة والطباعة
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            تحليل تطور مؤشرات الأداء ومقارنة الفترات، ومعاينة وطباعة التقارير الرسمية من صفحة واحدة
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              exportReportCsv(
                selectedKpis,
                trendPeriods,
                records,
                `kpi-report-${startDate}-to-${endDate}.csv`
              )
            }
            className="touch-target flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shadow-2xs"
          >
            <Download className="w-4 h-4" />
            <span>تصدير CSV</span>
          </button>

          {analysisMode !== 'print' && (
            <button
              type="button"
              onClick={handleOpenPrintTab}
              className="touch-target flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0D9488] rounded-xl hover:bg-[#0F766E] transition-colors whitespace-nowrap shrink-0 shadow-2xs"
            >
              <Printer className="w-4 h-4" />
              <span>معاينة وطباعة التقرير</span>
            </button>
          )}
        </div>
      </div>

      {/* Unified 3-Mode Workspace Switcher (Hidden in Print) */}
      <div className="no-print clinical-card p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setAnalysisMode('trend')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              analysisMode === 'trend'
                ? 'bg-white text-[#0D9488] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LineChart className="w-3.5 h-3.5 shrink-0" />
            <span>التقارير البيانية</span>
          </button>
          <button
            type="button"
            onClick={() => setAnalysisMode('compare_periods')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              analysisMode === 'compare_periods'
                ? 'bg-white text-[#0D9488] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5 shrink-0" />
            <span>مقارنة فترتين</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (analysisMode !== 'print') handleOpenPrintTab();
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              analysisMode === 'print'
                ? 'bg-[#0D9488] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>الطباعة والمعاينة</span>
          </button>
        </div>

        {analysisMode === 'trend' && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTrendDisplayMode('individual')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendDisplayMode === 'individual'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                مخطط لكل مؤشر
              </button>
              <button
                type="button"
                onClick={() => setTrendDisplayMode('combined')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendDisplayMode === 'combined'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                مخطط مقارن موحد
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['line', 'bar', 'area'] as ChartVisualType[]).map((type) => {
                const disabled = trendDisplayMode === 'combined' && type === 'area';
                if (disabled) return null;
                const label =
                  type === 'line' ? 'خطي' : type === 'bar' ? 'أعمدة' : 'مساحي';
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setChartType(type)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      chartType === type
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Print & A4 Preview Workspace (Embedded directly in this single page) */}
      {analysisMode === 'print' ? (
        <PrintReportView
          kpis={kpis}
          records={records}
          organization={organization}
          handoffConfig={localPrintHandoff}
          embedded={true}
        />
      ) : (
        <>
          {/* Analysis Controls Bar */}
          <div className="no-print clinical-card p-5 space-y-5">


        {/* Period Selectors (Exact Day Date Pickers) */}
        {analysisMode === 'trend' ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              {renderDateInput(startDate, setStartDate, 'من تاريخ')}
              {renderDateInput(endDate, setEndDate, 'إلى تاريخ')}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 ml-1">اختيار سريع:</span>
              {(
                [
                  ['last6', 'آخر 6 أشهر'],
                  ['last12', 'آخر 12 شهراً'],
                  ['q1', 'الربع 1'],
                  ['q2', 'الربع 2'],
                  ['q3', 'الربع 3'],
                  ['q4', 'الربع 4'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPreset(key)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
              <div className="text-xs font-bold text-slate-800">
                الفترة الأولى (المرجعية)
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {renderDateInput(periodAStartDate, setPeriodAStartDate, 'من تاريخ')}
                {renderDateInput(periodAEndDate, setPeriodAEndDate, 'إلى تاريخ')}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-teal-200 bg-teal-50/30 space-y-2.5">
              <div className="text-xs font-bold text-teal-900">
                الفترة الثانية (المقارنة)
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {renderDateInput(periodBStartDate, setPeriodBStartDate, 'من تاريخ')}
                {renderDateInput(periodBEndDate, setPeriodBEndDate, 'إلى تاريخ')}
              </div>
            </div>
          </div>
        )}

        {/* KPI Multi-Selector */}
        <div className="pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-700">
              المؤشرات المشمولة في التقرير ({selectedKpis.length} من {kpis.length}):
            </span>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setSelectedKpiIds(kpis.map((k) => k.id))}
                className="text-teal-700 hover:text-teal-800 font-medium"
              >
                تحديد الكل
              </button>
              <button
                type="button"
                onClick={() => setSelectedKpiIds(kpis.slice(0, 1).map((k) => k.id))}
                className="text-slate-500 hover:text-slate-800"
              >
                إلغاء التحديد
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {kpis.map((kpi) => {
              const active = selectedKpis.some((s) => s.id === kpi.id);
              return (
                <button
                  key={kpi.id}
                  type="button"
                  onClick={() => toggleKpi(kpi.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-xl border transition-all duration-250 ease-out ${
                    active
                      ? 'bg-teal-50/70 border-[#0D9488] text-teal-950 font-semibold'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <AnimatedCheckToggle checked={active} size="sm" />
                  <span className="font-mono text-[11px] font-bold text-[#0D9488]">
                    {kpi.policyCode}
                  </span>
                  <span className="truncate max-w-[200px]">{kpi.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Chart Output */}
      {analysisMode === 'trend' && trendDisplayMode === 'combined' && (
        <div className="clinical-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                المقارنة البيانية المجمعة للمؤشرات
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                من {formatDateArabic(startDate)} إلى {formatDateArabic(endDate)}
              </p>
            </div>
          </div>
          <MultiKpiChart
            kpis={selectedKpis}
            periods={trendPeriods}
            records={records}
            chartType={chartType === 'bar' ? 'bar' : 'line'}
            height={330}
          />
        </div>
      )}

      {analysisMode === 'trend' && trendDisplayMode === 'individual' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">
          {selectedKpis.map((kpi, idx) => {
            const stats = computeKpiStats(kpi, trendPeriods, records);
            const accent = SERIES_PALETTE[idx % SERIES_PALETTE.length];
            const isImproving =
              stats.change !== null &&
              ((kpi.polarity === 'higher_better' && stats.change >= 0) ||
                (kpi.polarity === 'lower_better' && stats.change <= 0));

            return (
              <div
                key={kpi.id}
                className="clinical-card p-5 flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-teal-800">
                        {kpi.policyCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{kpi.department}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 mt-1">
                      {kpi.name}
                    </h3>
                  </div>

                  {stats.change !== null && (
                    <div
                      className={`inline-flex items-center gap-0.5 text-xs font-mono font-semibold tabular-nums whitespace-nowrap ${
                        isImproving ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {stats.change >= 0 ? (
                        <ArrowUpRight className="w-4 h-4 animate-arrow-up" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 animate-arrow-down" />
                      )}
                      {stats.change > 0 ? '+' : ''}
                      {formatNumber(stats.change, 1)}
                      {kpi.unit}
                    </div>
                  )}
                </div>

                <SingleKpiChart
                  kpi={kpi}
                  periods={trendPeriods}
                  records={records}
                  chartType={chartType}
                  showTargetLine={false}
                  showValueLabels={true}
                  height={225}
                  compact={true}
                  accentColor={accent}
                />

                {/* Key Period Stats Footer */}
                <div className="grid grid-cols-4 gap-2 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <div className="text-slate-500">المتوسط</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      {stats.average !== null
                        ? `${formatNumber(stats.average, 1)}${kpi.unit}`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">أعلى قيمة</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      {stats.max !== null ? `${formatNumber(stats.max, 1)}${kpi.unit}` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">أدنى قيمة</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      {stats.min !== null ? `${formatNumber(stats.min, 1)}${kpi.unit}` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">آخر قيمة</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      {stats.latest !== null
                        ? `${formatNumber(stats.latest, 1)}${kpi.unit}`
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Period-over-Period Comparison Output */}
      {analysisMode === 'compare_periods' && (
        <div className="space-y-4">
          <div className="clinical-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-[#0D9488] animate-icon-float" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  مقارنة متوسط الأداء بين الفترتين
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  مقارنة متوسط النسب المحققة خلال كل فترة لتحديد اتجاه التحسن أو التراجع
                </p>
              </div>
            </div>

            <PeriodComparisonChart
              items={comparisonItems}
              labelA={`${formatDateArabic(periodAStartDate)} – ${formatDateArabic(periodAEndDate)}`}
              labelB={`${formatDateArabic(periodBStartDate)} – ${formatDateArabic(periodBEndDate)}`}
              height={310}
            />
          </div>

          <div className="clinical-card overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                جدول الفروقات بين الفترتين
              </h3>
            </div>

            {/* Mobile Comparison Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {comparisonItems.map((row) => {
                const improved =
                  row.diff !== null &&
                  ((row.kpi.polarity === 'higher_better' && row.diff >= 0) ||
                    (row.kpi.polarity === 'lower_better' && row.diff <= 0));
                return (
                  <div key={row.kpi.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[#0D9488]">
                            {row.kpi.policyCode}
                          </span>
                          <span>·</span>
                          <span>{row.kpi.department}</span>
                        </div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">
                          {row.kpi.name}
                        </div>
                      </div>
                      {row.diff !== null && (
                        <span
                          className={`font-num text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${
                            improved
                              ? 'bg-[#DCFCE7] text-[#059669]'
                              : 'bg-[#FEE2E2] text-[#DC2626]'
                          }`}
                        >
                          {row.diff > 0 ? '+' : ''}
                          {formatNumber(row.diff, 1)}
                          {row.kpi.unit} ({improved ? 'تحسن' : 'تراجع'})
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-[#F8FAFC] rounded-xl p-2.5 text-center text-xs">
                      <div>
                        <div className="text-[10px] text-slate-500">الفترة الأولى</div>
                        <div className="font-num font-semibold text-slate-700 mt-0.5">
                          {row.avgA !== null ? `${formatNumber(row.avgA, 1)}${row.kpi.unit}` : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">الفترة الثانية</div>
                        <div className="font-num font-bold text-slate-900 mt-0.5">
                          {row.avgB !== null ? `${formatNumber(row.avgB, 1)}${row.kpi.unit}` : '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Mobile Overall Average Summary Card */}
              <div className="p-4 bg-teal-50/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-teal-950">
                    متوسط الأداء العام للمؤشرات
                  </div>
                  {compareOverallDiff !== null && (
                    <span
                      className={`font-num text-xs font-bold px-2.5 py-1 rounded-full ${
                        compareOverallDiff >= 0
                          ? 'bg-[#DCFCE7] text-[#059669]'
                          : 'bg-[#FEE2E2] text-[#DC2626]'
                      }`}
                    >
                      {compareOverallDiff > 0 ? '+' : ''}
                      {formatNumber(compareOverallDiff, 1)}%
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 bg-white/80 border border-teal-200/70 rounded-xl p-2.5 text-center text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500">متوسط الفترة الأولى</div>
                    <div className="font-num font-bold text-slate-800 mt-0.5">
                      {compareOverallA !== null ? `${formatNumber(compareOverallA, 1)}%` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">متوسط الفترة الثانية</div>
                    <div className="font-num font-bold text-[#0D9488] mt-0.5">
                      {compareOverallB !== null ? `${formatNumber(compareOverallB, 1)}%` : '—'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Desktop Comparison Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">كود السياسة / المؤشر</th>
                    <th className="py-3 px-4 text-left">
                      متوسط الفترة الأولى ({periodAList.length} أشهر)
                    </th>
                    <th className="py-3 px-4 text-left">
                      متوسط الفترة الثانية ({periodBList.length} أشهر)
                    </th>
                    <th className="py-3 px-4 text-left">مقدار التغير</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparisonItems.map((row) => {
                    const improved =
                      row.diff !== null &&
                      ((row.kpi.polarity === 'higher_better' && row.diff >= 0) ||
                        (row.kpi.polarity === 'lower_better' && row.diff <= 0));

                    return (
                      <tr key={row.kpi.id} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{row.kpi.name}</div>
                          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                            <span className="font-mono text-[#0D9488]">{row.kpi.policyCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>{row.kpi.department}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-left font-num font-medium text-slate-700">
                          {row.avgA !== null
                            ? `${formatNumber(row.avgA, 1)}${row.kpi.unit}`
                            : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-left font-num font-semibold text-slate-900">
                          {row.avgB !== null
                            ? `${formatNumber(row.avgB, 1)}${row.kpi.unit}`
                            : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-left font-num font-semibold">
                          {row.diff !== null ? (
                            <span className={improved ? 'text-[#059669]' : 'text-[#DC2626]'}>
                              {row.diff > 0 ? '+' : ''}
                              {formatNumber(row.diff, 1)}
                              {row.kpi.unit} ({improved ? 'تحسن' : 'تراجع'})
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-teal-200/80 bg-teal-50/60">
                    <td className="py-3.5 px-4 font-bold text-teal-950">
                      متوسط الأداء العام للمؤشرات ({selectedKpis.length} مؤشر)
                    </td>
                    <td className="py-3.5 px-4 text-left font-num font-bold text-slate-800">
                      {compareOverallA !== null ? `${formatNumber(compareOverallA, 1)}%` : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-left font-num font-bold text-[#0D9488]">
                      {compareOverallB !== null ? `${formatNumber(compareOverallB, 1)}%` : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-left font-num font-bold">
                      {compareOverallDiff !== null ? (
                        <span
                          className={
                            compareOverallDiff >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                          }
                        >
                          {compareOverallDiff > 0 ? '+' : ''}
                          {formatNumber(compareOverallDiff, 1)}%
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Detailed Monthly Data Table (for Trend Mode) */}
      {analysisMode === 'trend' && (
        <div className="clinical-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              جدول القيم الشهرية التفصيلي
            </h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {trendOverallAverage !== null && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-bold text-[#0D9488]">
                    متوسط الأداء العام:{' '}
                    <span className="font-num">{formatNumber(trendOverallAverage, 1)}%</span>
                  </span>
                  {trendOverallExtremes.min !== null && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-slate-600">
                        أدنى متوسط:{' '}
                        <strong className="font-num text-rose-700">
                          {formatNumber(trendOverallExtremes.min, 1)}%
                        </strong>
                      </span>
                    </>
                  )}
                  {trendOverallExtremes.max !== null && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-slate-600">
                        أعلى متوسط:{' '}
                        <strong className="font-num text-emerald-700">
                          {formatNumber(trendOverallExtremes.max, 1)}%
                        </strong>
                      </span>
                    </>
                  )}
                </div>
              )}
              <span aria-hidden="true" className="text-slate-300 hidden sm:inline">·</span>
              <span className="text-slate-500">
                {trendPeriods.length} أشهر معروضة
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-3 px-4 font-medium min-w-[200px] sticky right-0 bg-slate-50">
                    المؤشر
                  </th>
                  {trendPeriods.map((p) => (
                    <th key={p} className="py-3 px-2.5 font-medium text-center whitespace-nowrap">
                      {formatPeriodLabel(p, true)}
                    </th>
                  ))}
                  <th className="py-3 px-3 font-semibold text-center bg-rose-50/60 text-rose-900 whitespace-nowrap">
                    أدنى نسبة
                  </th>
                  <th className="py-3 px-3 font-semibold text-center bg-emerald-50/60 text-emerald-900 whitespace-nowrap">
                    أعلى نسبة
                  </th>
                  <th className="py-3 px-3 font-semibold text-center bg-slate-100/70 text-slate-800 whitespace-nowrap">
                    المتوسط
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedKpis.map((kpi) => {
                  const stats = computeKpiStats(kpi, trendPeriods, records);
                  return (
                    <tr key={kpi.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 sticky right-0 bg-white">
                        <div className="font-semibold text-slate-900">{kpi.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{kpi.policyCode}</div>
                      </td>
                      {trendPeriods.map((p) => {
                        const val = records[p]?.[kpi.id]?.value;
                        return (
                          <td
                            key={p}
                            className={`py-3 px-2.5 text-center font-mono tabular-nums whitespace-nowrap ${
                              val !== undefined
                                ? 'font-medium text-slate-800'
                                : 'text-slate-300'
                            }`}
                          >
                            {val !== undefined ? `${formatNumber(val, 1)}${kpi.unit}` : '—'}
                          </td>
                        );
                      })}
                      <td className="py-3 px-3 text-center font-mono font-semibold text-rose-800 tabular-nums bg-rose-50/25 whitespace-nowrap">
                        {stats.min !== null ? `${formatNumber(stats.min, 1)}${kpi.unit}` : '—'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-semibold text-emerald-800 tabular-nums bg-emerald-50/25 whitespace-nowrap">
                        {stats.max !== null ? `${formatNumber(stats.max, 1)}${kpi.unit}` : '—'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-900 tabular-nums bg-slate-50/70 whitespace-nowrap">
                        {stats.average !== null
                          ? `${formatNumber(stats.average, 1)}${kpi.unit}`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-teal-200/80 bg-teal-50/70">
                  <td className="py-3 px-4 sticky right-0 bg-teal-50 font-bold text-teal-950">
                    متوسط الأداء العام للمؤشرات
                  </td>
                  {trendPeriods.map((p) => {
                    const pAvg = computePeriodOverallAverage(selectedKpis, p, records);
                    return (
                      <td
                        key={p}
                        className="py-3 px-2.5 text-center font-mono font-bold text-teal-900 tabular-nums whitespace-nowrap"
                      >
                        {pAvg !== null ? `${formatNumber(pAvg, 1)}%` : '—'}
                      </td>
                    );
                  })}
                  <td className="py-3 px-3 text-center font-mono font-bold text-rose-900 tabular-nums bg-rose-100/50 whitespace-nowrap">
                    {trendOverallExtremes.min !== null
                      ? `${formatNumber(trendOverallExtremes.min, 1)}%`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-emerald-900 tabular-nums bg-emerald-100/50 whitespace-nowrap">
                    {trendOverallExtremes.max !== null
                      ? `${formatNumber(trendOverallExtremes.max, 1)}%`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-[#0D9488] tabular-nums bg-teal-100/70 whitespace-nowrap">
                    {trendOverallAverage !== null
                      ? `${formatNumber(trendOverallAverage, 1)}%`
                      : '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
