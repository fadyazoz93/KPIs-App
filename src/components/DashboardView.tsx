import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ClipboardEdit,
  Gauge,
  Printer,
  Settings,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  ActiveTab,
  KpiDefinition,
  MonthlyRecordsMap,
  PrintHandoffConfig,
} from '../types/kpi';
import {
  computePeriodOverallAverage,
  formatNumber,
  formatPeriodLabel,
  generatePeriodRange,
  getAllAvailablePeriods,
  getPreviousPeriod,
} from '../utils/kpiHelpers';
import { MiniSparkline, SingleKpiChart } from './KpiChart';

interface DashboardViewProps {
  kpis: KpiDefinition[];
  records: MonthlyRecordsMap;
  onNavigate: (tab: ActiveTab) => void;
  onSelectEntryPeriod: (period: string) => void;
  onSendToPrint: (config: PrintHandoffConfig) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  kpis,
  records,
  onNavigate,
  onSelectEntryPeriod,
  onSendToPrint,
}) => {
  const availablePeriods = useMemo(() => getAllAvailablePeriods(records), [records]);
  const [selectedPeriod, setSelectedPeriod] = useState<string>(
    availablePeriods[availablePeriods.length - 1] || '2026-11'
  );
  const [featuredKpiId, setFeaturedKpiId] = useState<string>(kpis[0]?.id || '');
  const spotlightRef = useRef<HTMLDivElement>(null);

  const activePeriod = availablePeriods.includes(selectedPeriod)
    ? selectedPeriod
    : availablePeriods[availablePeriods.length - 1] || selectedPeriod;

  const previousPeriod = getPreviousPeriod(activePeriod);

  const last6Periods = useMemo(() => {
    const [y, m] = activePeriod.split('-').map(Number);
    const endTotal = y * 12 + (m - 1);
    const startTotal = endTotal - 5;
    const startY = Math.floor(startTotal / 12);
    const startM = (startTotal % 12) + 1;
    return generatePeriodRange(
      `${startY}-${String(startM).padStart(2, '0')}`,
      activePeriod
    );
  }, [activePeriod]);

  const summary = useMemo(() => {
    let recorded = 0;
    let highest: { kpi: KpiDefinition; value: number } | null = null;
    let lowest: { kpi: KpiDefinition; value: number } | null = null;

    for (const kpi of kpis) {
      const val = records[activePeriod]?.[kpi.id]?.value;
      if (val !== undefined && !Number.isNaN(val)) {
        recorded++;
        if (!highest || val > highest.value) highest = { kpi, value: val };
        if (!lowest || val < lowest.value) lowest = { kpi, value: val };
      }
    }
    return { total: kpis.length, recorded, highest, lowest };
  }, [kpis, records, activePeriod]);

  const overallAverage = useMemo(
    () => computePeriodOverallAverage(kpis, activePeriod, records),
    [kpis, activePeriod, records]
  );

  const prevOverallAverage = useMemo(
    () => computePeriodOverallAverage(kpis, previousPeriod, records),
    [kpis, previousPeriod, records]
  );

  const overallDelta =
    overallAverage !== null && prevOverallAverage !== null
      ? overallAverage - prevOverallAverage
      : null;

  const overallSparkValues = useMemo(
    () => last6Periods.map((p) => computePeriodOverallAverage(kpis, p, records)),
    [kpis, last6Periods, records]
  );

  const overallAverageExtremes = useMemo(() => {
    const vals = availablePeriods
      .map((p) => computePeriodOverallAverage(kpis, p, records))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return { min: null as number | null, max: null as number | null };
    return { min: Math.min(...vals), max: Math.max(...vals) };
  }, [kpis, availablePeriods, records]);

  const featuredKpi = kpis.find((k) => k.id === featuredKpiId) || kpis[0];

  const completionPct =
    summary.total > 0 ? Math.round((summary.recorded / summary.total) * 100) : 0;

  const handleSelectKpiCard = (id: string, scrollToChart = false) => {
    setFeaturedKpiId(id);
    if (scrollToChart) {
      setTimeout(() => {
        spotlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  };

  if (kpis.length === 0) {
    return (
      <div className="clinical-card p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
        <h2 className="text-xl font-bold text-slate-900 mb-2">
          لم يتم تعريف أي مؤشرات أداء بعد
        </h2>
        <p className="text-sm text-slate-600 mb-6">
          ابدأ بإضافة مؤشرات الأداء في صفحة الإعدادات مع كود السياسة وتعريف المؤشر والمعادلة الحسابية الخاصة به.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="touch-target inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] transition-colors"
        >
          <Settings className="w-4 h-4" />
          <span>إعداد المؤشرات الآن</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Period Selector & Quick Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            ملخص الأداء الشهري
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            متابعة نسب الإنجاز والأداء الشهري لفترة{' '}
            <span className="font-semibold text-slate-700">{formatPeriodLabel(activePeriod)}</span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="dash-period" className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              فترة العرض:
            </label>
            <select
              id="dash-period"
              value={activePeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-[40px] bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-900 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20 focus:border-[#0D9488]"
            >
              {[...availablePeriods].reverse().map((p) => (
                <option key={p} value={p}>
                  {formatPeriodLabel(p)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectEntryPeriod(activePeriod);
              onNavigate('entry');
            }}
            className="touch-target inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0D9488] text-white text-sm font-semibold rounded-xl hover:bg-[#0F766E] transition-colors whitespace-nowrap shrink-0 shadow-2xs"
          >
            <ClipboardEdit className="w-4 h-4" />
            <span>إدخال / تعديل نسب الشهر</span>
          </button>
        </div>
      </div>

      {/* Bento Grid Summary Cards (4 clean target-free metric cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Overall Performance Average Card */}
        <div className="clinical-card clinical-card-interactive p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3 border-[#0D9488]/30 bg-gradient-to-b from-teal-50/45 to-white">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] sm:text-xs font-bold text-teal-900 leading-tight">
              متوسط الأداء العام
            </span>
            <span className="card-icon-badge inline-flex items-center justify-center w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-[#0D9488] text-white shrink-0 shadow-2xs">
              <Gauge className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-icon-float" />
            </span>
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="font-num text-xl sm:text-3xl font-bold text-[#0D9488]">
                {overallAverage !== null ? `${formatNumber(overallAverage, 1)}%` : '—'}
              </span>
              {overallDelta !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 font-num text-[11px] font-semibold ${
                    overallDelta >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                  }`}
                >
                  {overallDelta >= 0 ? '+' : ''}
                  {formatNumber(overallDelta, 1)}%
                </span>
              )}
            </div>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-500">
                <span className="truncate">متوسط المؤشرات</span>
                <span className="font-num font-semibold text-teal-800 shrink-0">
                  {summary.recorded} مؤشر
                </span>
              </div>
              <div className="h-1.5 bg-teal-100/80 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0D9488] rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, overallAverage ?? 0))}%`,
                  }}
                />
              </div>
              {overallAverageExtremes.min !== null && overallAverageExtremes.max !== null && (
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 pt-0.5 text-[10px] sm:text-[11px] text-slate-600">
                  <span className="whitespace-nowrap">
                    <span className="sm:hidden">الأدنى: </span>
                    <span className="hidden sm:inline">أدنى متوسط: </span>
                    <strong className="font-num text-rose-700">
                      {formatNumber(overallAverageExtremes.min, 1)}%
                    </strong>
                  </span>
                  <span className="whitespace-nowrap">
                    <span className="sm:hidden">الأعلى: </span>
                    <span className="hidden sm:inline">أعلى متوسط: </span>
                    <strong className="font-num text-emerald-700">
                      {formatNumber(overallAverageExtremes.max, 1)}%
                    </strong>
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Total KPIs Card */}
        <div className="clinical-card clinical-card-interactive p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">
              إجمالي المؤشرات
            </span>
            <span className="card-icon-badge inline-flex items-center justify-center w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-sky-50 text-[#0284C7] shrink-0">
              <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-icon-heartbeat" />
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-1.5 sm:gap-2">
              <span className="font-num text-xl sm:text-3xl font-bold text-slate-900">
                {summary.total}
              </span>
              <span className="text-[11px] sm:text-xs text-slate-500">مؤشر</span>
            </div>
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-500">
                <span className="truncate">اكتمال الشهر</span>
                <span className="font-num font-semibold text-slate-700 shrink-0">
                  {summary.recorded}/{summary.total}
                </span>
              </div>
              <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0284C7] rounded-full transition-all duration-300"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Highest Recorded Percentage Card */}
        <div className="clinical-card clinical-card-interactive p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">
              أعلى نسبة محققة
            </span>
            <span className="card-icon-badge inline-flex items-center justify-center w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-[#DCFCE7] text-[#10B981] shrink-0">
              <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-icon-float" />
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-1.5 sm:gap-2">
              <span className="font-num text-xl sm:text-3xl font-bold text-[#10B981]">
                {summary.highest
                  ? `${formatNumber(summary.highest.value, 1)}${summary.highest.kpi.unit}`
                  : '—'}
              </span>
            </div>
            <div className="mt-2 text-[10px] sm:text-[11px] text-slate-600 line-clamp-2 sm:truncate">
              {summary.highest
                ? `${summary.highest.kpi.policyCode} · ${summary.highest.kpi.name}`
                : 'لا توجد بيانات مسجلة'}
            </div>
          </div>
        </div>

        {/* Lowest Recorded Percentage Card */}
        <div className="clinical-card clinical-card-interactive p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">
              أدنى نسبة محققة
            </span>
            <span className="card-icon-badge inline-flex items-center justify-center w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-amber-50 text-[#F59E0B] shrink-0">
              <TrendingDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-icon-sway" />
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-1.5 sm:gap-2">
              <span className="font-num text-xl sm:text-3xl font-bold text-slate-900">
                {summary.lowest
                  ? `${formatNumber(summary.lowest.value, 1)}${summary.lowest.kpi.unit}`
                  : '—'}
              </span>
            </div>
            <div className="mt-2 text-[10px] sm:text-[11px] text-slate-600 line-clamp-2 sm:truncate">
              {summary.lowest
                ? `${summary.lowest.kpi.policyCode} · ${summary.lowest.kpi.name}`
                : 'لا توجد بيانات مسجلة'}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Bento Split: Performance Matrix (Desktop Table / Mobile Cards) + Spotlight Trend */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 md:gap-4 items-start">
        {/* KPI Performance List */}
        <div className="xl:col-span-7 clinical-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                سجل المؤشرات — {formatPeriodLabel(activePeriod)}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                اضغط على أي مؤشر لمعاينة اتجاهه البياني لآخر 6 أشهر
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="touch-target inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#0D9488] hover:text-[#0F766E] rounded-lg whitespace-nowrap transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>التحليل التفصيلي</span>
            </button>
          </div>

          {/* Mobile Touch-First Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {kpis.map((kpi) => {
              const rec = records[activePeriod]?.[kpi.id];
              const prevRec = records[previousPeriod]?.[kpi.id];
              const val = rec?.value;
              const prevVal = prevRec?.value;
              const delta =
                val !== undefined && prevVal !== undefined ? val - prevVal : null;
              const isSelected = featuredKpi?.id === kpi.id;
              const sparkValues = last6Periods.map(
                (p) => records[p]?.[kpi.id]?.value ?? null
              );
              const isPositiveDelta =
                delta !== null &&
                ((kpi.polarity === 'higher_better' && delta >= 0) ||
                  (kpi.polarity === 'lower_better' && delta <= 0));

              return (
                <button
                  key={kpi.id}
                  type="button"
                  onClick={() => handleSelectKpiCard(kpi.id, true)}
                  className={`w-full text-right p-4 transition-colors block ${
                    isSelected ? 'bg-teal-50/55' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="font-mono font-bold text-[#0D9488]">
                          {kpi.policyCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{kpi.department}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-1 leading-snug">
                        {kpi.name}
                      </div>
                    </div>

                    <div className="text-left shrink-0">
                      <div className="font-num text-lg font-bold text-slate-900">
                        {val !== undefined ? `${formatNumber(val, 1)}${kpi.unit}` : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {delta !== null ? (
                        <span
                          className={`inline-flex items-center gap-0.5 font-num text-xs font-semibold ${
                            isPositiveDelta ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }`}
                        >
                          {delta >= 0 ? (
                            <ArrowUpRight className="w-3.5 h-3.5 animate-arrow-up" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5 animate-arrow-down" />
                          )}
                          {delta > 0 ? '+' : ''}
                          {formatNumber(delta, 1)} عن السابق
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </div>
                    <MiniSparkline values={sparkValues} color="#0284C7" />
                  </div>
                </button>
              );
            })}

            {/* Mobile Overall Average Summary Footer */}
            <div className="p-4 bg-teal-50/60 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-teal-950">
                  متوسط الأداء العام للمؤشرات
                </div>
                <div className="text-[11px] text-teal-800/80 mt-0.5">
                  متوسط نسب {summary.recorded} مؤشر في {formatPeriodLabel(activePeriod)}
                </div>
              </div>
              <div className="text-left">
                <div className="font-num text-lg font-bold text-[#0D9488]">
                  {overallAverage !== null ? `${formatNumber(overallAverage, 1)}%` : '—'}
                </div>
                {overallDelta !== null && (
                  <div
                    className={`font-num text-[11px] font-semibold ${
                      overallDelta >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                    }`}
                  >
                    {overallDelta >= 0 ? '+' : ''}
                    {formatNumber(overallDelta, 1)}% عن السابق
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Desktop Data Table (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4 font-semibold">كود السياسة / المؤشر</th>
                  <th className="py-3 px-3 font-semibold text-left">النسبة المحققة</th>
                  <th className="py-3 px-3 font-semibold text-left">التغير الشهري</th>
                  <th className="py-3 px-3 font-semibold text-center">الاتجاه (6 أشهر)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kpis.map((kpi) => {
                  const rec = records[activePeriod]?.[kpi.id];
                  const prevRec = records[previousPeriod]?.[kpi.id];
                  const val = rec?.value;
                  const prevVal = prevRec?.value;
                  const delta =
                    val !== undefined && prevVal !== undefined ? val - prevVal : null;
                  const isSelected = featuredKpi?.id === kpi.id;
                  const sparkValues = last6Periods.map(
                    (p) => records[p]?.[kpi.id]?.value ?? null
                  );
                  const isPositiveDelta =
                    delta !== null &&
                    ((kpi.polarity === 'higher_better' && delta >= 0) ||
                      (kpi.polarity === 'lower_better' && delta <= 0));

                  return (
                    <tr
                      key={kpi.id}
                      onClick={() => handleSelectKpiCard(kpi.id, false)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-teal-50/55' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900 leading-snug">
                          {kpi.name}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-[#0D9488]">
                            {kpi.policyCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{kpi.department}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-left font-num font-bold text-slate-900 whitespace-nowrap">
                        {val !== undefined ? `${formatNumber(val, 1)}${kpi.unit}` : '—'}
                      </td>
                      <td className="py-3.5 px-3 text-left font-num text-xs whitespace-nowrap">
                        {delta !== null ? (
                          <span
                            className={`inline-flex items-center gap-0.5 font-semibold ${
                              isPositiveDelta ? 'text-[#10B981]' : 'text-[#EF4444]'
                            }`}
                          >
                            {delta >= 0 ? (
                              <ArrowUpRight className="w-3.5 h-3.5 animate-arrow-up" />
                            ) : (
                              <ArrowDownRight className="w-3.5 h-3.5 animate-arrow-down" />
                            )}
                            {delta > 0 ? '+' : ''}
                            {formatNumber(delta, 1)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <MiniSparkline values={sparkValues} color="#0284C7" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-teal-200/80 bg-teal-50/60">
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-teal-950">متوسط الأداء العام للمؤشرات</div>
                    <div className="text-[11px] text-teal-800/80 mt-0.5">
                      متوسط نسب المؤشرات المسجلة ({summary.recorded} مؤشر)
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-left font-num text-base font-bold text-[#0D9488] whitespace-nowrap">
                    {overallAverage !== null ? `${formatNumber(overallAverage, 1)}%` : '—'}
                  </td>
                  <td className="py-3.5 px-3 text-left font-num text-xs whitespace-nowrap">
                    {overallDelta !== null ? (
                      <span
                        className={`inline-flex items-center gap-0.5 font-semibold ${
                          overallDelta >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {overallDelta >= 0 ? (
                          <ArrowUpRight className="w-3.5 h-3.5 animate-arrow-up" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5 animate-arrow-down" />
                        )}
                        {overallDelta > 0 ? '+' : ''}
                        {formatNumber(overallDelta, 1)}%
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3.5 px-3 text-center">
                    <MiniSparkline values={overallSparkValues} color="#0D9488" />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Spotlight Chart Bento Card */}
        {featuredKpi && (
          <div ref={spotlightRef} className="xl:col-span-5 xl:sticky xl:top-20 clinical-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span className="font-mono font-bold text-[#0D9488]">
                    {featuredKpi.policyCode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredKpi.department}</span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-1 leading-snug">
                  {featuredKpi.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSendToPrint({
                    selectedKpiIds: [featuredKpi.id],
                    startPeriod: last6Periods[0],
                    endPeriod: last6Periods[last6Periods.length - 1],
                    chartType: 'area',
                  })
                }
                className="touch-target inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0284C7] bg-sky-50 hover:bg-sky-100 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة المؤشر</span>
              </button>
            </div>

            <SingleKpiChart
              key={`${featuredKpi.id}-${activePeriod}`}
              kpi={featuredKpi}
              periods={last6Periods}
              records={records}
              chartType="area"
              showTargetLine={false}
              showValueLabels={true}
              height={235}
              compact={true}
              accentColor="#0284C7"
            />

            <div className="pt-3 border-t border-slate-100 space-y-2.5 text-xs">
              <div>
                <span className="font-semibold text-slate-700">تعريف المؤشر: </span>
                <span className="text-slate-600 leading-relaxed">{featuredKpi.definition}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">المعادلة الحسابية: </span>
                <span className="text-slate-700 bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-1.5 rounded-xl inline-block mt-1">
                  {featuredKpi.formula}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
