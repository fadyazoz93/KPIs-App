import React, { useMemo, useState } from 'react';
import { ChartVisualType, KpiDefinition, MonthlyRecordsMap } from '../types/kpi';
import {
  computePeriodOverallAverage,
  formatNumber,
  formatPeriodLabel,
  SERIES_PALETTE,
} from '../utils/kpiHelpers';

interface SingleKpiChartProps {
  kpi: KpiDefinition;
  periods: string[];
  records: MonthlyRecordsMap;
  chartType?: ChartVisualType;
  showTargetLine?: boolean;
  showAverageLine?: boolean;
  showValueLabels?: boolean;
  height?: number;
  compact?: boolean;
  accentColor?: string;
}

export const SingleKpiChart: React.FC<SingleKpiChartProps> = ({
  kpi,
  periods,
  records,
  chartType = 'line',
  showTargetLine = false,
  showAverageLine = true,
  showValueLabels = true,
  height = 240,
  compact = false,
  accentColor = '#0D9488',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const dataPoints = useMemo(() => {
    return periods.map((period) => {
      const rec = records[period]?.[kpi.id];
      return {
        period,
        label: formatPeriodLabel(period, true),
        value: rec !== undefined && !Number.isNaN(rec.value) ? rec.value : null,
        numerator: rec?.numerator,
        denominator: rec?.denominator,
        note: rec?.note,
      };
    });
  }, [kpi.id, periods, records]);

  const validValues = dataPoints
    .map((d) => d.value)
    .filter((v): v is number => v !== null);

  const overallAverage = useMemo(() => {
    if (validValues.length === 0) return null;
    const sum = validValues.reduce((acc, v) => acc + v, 0);
    return Number((sum / validValues.length).toFixed(1));
  }, [validValues]);

  const { yMin, yMax, ticks } = useMemo(() => {
    const allNums = [...validValues];
    if (showTargetLine) allNums.push(kpi.target);

    if (allNums.length === 0) {
      return { yMin: 0, yMax: 100, ticks: [0, 25, 50, 75, 100] };
    }

    const rawMin = Math.min(...allNums);
    const rawMax = Math.max(...allNums);

    if (chartType === 'bar') {
      const top = Math.min(
        kpi.unit === '%' ? 100 : Math.ceil(rawMax * 1.15),
        rawMax <= 10 ? Math.ceil(rawMax + 2) : Math.ceil((rawMax + 5) / 5) * 5
      );
      const finalMax = Math.max(top, rawMax, showTargetLine ? kpi.target : 0, 5);
      const step = finalMax / 4;
      return {
        yMin: 0,
        yMax: finalMax,
        ticks: [0, step, step * 2, step * 3, finalMax].map((t) => Number(t.toFixed(1))),
      };
    }

    const spread = Math.max(rawMax - rawMin, rawMax <= 10 ? 2 : 8);
    const pad = spread * 0.25;
    let min = Math.max(0, Math.floor((rawMin - pad) / 2) * 2);
    let max = Math.ceil((rawMax + pad) / 2) * 2;
    if (kpi.unit === '%' && max > 100) max = 100;
    if (max <= min) max = min + 10;

    const step = (max - min) / 4;
    return {
      yMin: min,
      yMax: max,
      ticks: [0, 1, 2, 3, 4].map((i) => Number((min + step * i).toFixed(1))),
    };
  }, [validValues, kpi.target, kpi.unit, showTargetLine, chartType]);

  const width = compact ? 520 : 720;
  const padTop = compact ? 22 : 28;
  const padBottom = compact ? 36 : 44;
  const padLeft = 46;
  const padRight = 24;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const getX = (idx: number) => {
    if (dataPoints.length <= 1) return padLeft + innerW / 2;
    if (chartType === 'bar') {
      const slot = innerW / dataPoints.length;
      return padLeft + slot * idx + slot / 2;
    }
    return padLeft + (innerW / (dataPoints.length - 1)) * idx;
  };

  const getY = (val: number) => {
    const ratio = (val - yMin) / (yMax - yMin || 1);
    return padTop + innerH - ratio * innerH;
  };

  const lineSegments = useMemo(() => {
    const segs: { x: number; y: number; idx: number; val: number }[][] = [];
    let current: { x: number; y: number; idx: number; val: number }[] = [];
    dataPoints.forEach((pt, idx) => {
      if (pt.value !== null) {
        current.push({ x: getX(idx), y: getY(pt.value), idx, val: pt.value });
      } else if (current.length > 0) {
        segs.push(current);
        current = [];
      }
    });
    if (current.length > 0) segs.push(current);
    return segs;
  }, [dataPoints, yMin, yMax, innerW, innerH, chartType]);

  const barWidth = useMemo(() => {
    const slot = innerW / Math.max(dataPoints.length, 1);
    return Math.min(compact ? 26 : 36, Math.max(10, slot * 0.56));
  }, [innerW, dataPoints.length, compact]);

  const targetY = getY(kpi.target);
  const averageY = overallAverage !== null ? getY(overallAverage) : null;
  const labelStride =
    dataPoints.length > 10 ? 2 : dataPoints.length > 18 ? 3 : 1;

  if (validValues.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50/60 text-slate-500 text-sm"
        style={{ height }}
      >
        <span>لا توجد بيانات مدخلة لهذا المؤشر في الفترة المحددة</span>
      </div>
    );
  }

  const hoveredPoint = hoveredIdx !== null ? dataPoints[hoveredIdx] : null;

  return (
    <div className="relative w-full select-none" dir="ltr">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block overflow-visible"
        role="img"
        aria-label={`رسم بياني لمؤشر ${kpi.name}`}
      >
        <defs>
          <linearGradient id={`area-${kpi.id}-${compact ? 'c' : 'f'}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines & Y ticks */}
        {ticks.map((t, i) => {
          const y = getY(t);
          return (
            <g key={i}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="#e2e8f0"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#64748b"
                fontSize={compact ? '10' : '11'}
                className="font-mono tabular-nums"
              >
                {formatNumber(t, 1)}
                {kpi.unit}
              </text>
            </g>
          );
        })}

        {/* Target reference line */}
        {showTargetLine && targetY >= padTop - 4 && targetY <= padTop + innerH + 4 && (
          <g>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={targetY}
              y2={targetY}
              stroke="#b45309"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <rect
              x={width - padRight - 76}
              y={targetY - 17}
              width="76"
              height="15"
              rx="3"
              fill="#fffbeb"
              stroke="#fcd34d"
              strokeWidth="0.8"
            />
            <text
              x={width - padRight - 38}
              y={targetY - 6.5}
              textAnchor="middle"
              fill="#92400e"
              fontSize="9.5"
              fontWeight="600"
            >
              المستهدف {kpi.target}{kpi.unit}
            </text>
          </g>
        )}

        {/* Bar Mode */}
        {chartType === 'bar' &&
          dataPoints.map((pt, idx) => {
            if (pt.value === null) return null;
            const cx = getX(idx);
            const y = getY(pt.value);
            const barH = Math.max(2, padTop + innerH - y);
            const fill = accentColor;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={pt.period}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={cx - barWidth / 2}
                  y={y}
                  width={barWidth}
                  height={barH}
                  rx="3"
                  fill={fill}
                  opacity={hoveredIdx === null || isHovered ? 0.92 : 0.45}
                />
                {showValueLabels && (
                  <text
                    x={cx}
                    y={y - 6}
                    textAnchor="middle"
                    fill="#1e293b"
                    fontSize={compact ? '9.5' : '10.5'}
                    fontWeight="600"
                    className="font-mono tabular-nums"
                  >
                    {formatNumber(pt.value, 1)}
                  </text>
                )}
              </g>
            );
          })}

        {/* Area / Line Mode */}
        {chartType !== 'bar' &&
          lineSegments.map((seg, segIdx) => {
            const pathD = seg
              .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
              .join(' ');
            const areaD = `${pathD} L ${seg[seg.length - 1].x.toFixed(1)} ${(
              padTop + innerH
            ).toFixed(1)} L ${seg[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

            return (
              <g key={segIdx}>
                {chartType === 'area' && seg.length > 1 && (
                  <path
                    d={areaD}
                    fill={`url(#area-${kpi.id}-${compact ? 'c' : 'f'})`}
                  />
                )}
                {seg.length > 1 && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={accentColor}
                    strokeWidth={compact ? '2.2' : '2.5'}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    pathLength={100}
                    className="animate-chart-line"
                  />
                )}
              </g>
            );
          })}

        {/* Points for Line/Area */}
        {chartType !== 'bar' &&
          dataPoints.map((pt, idx) => {
            if (pt.value === null) return null;
            const cx = getX(idx);
            const cy = getY(pt.value);
            const dotColor = accentColor;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={pt.period}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {isHovered && (
                  <line
                    x1={cx}
                    x2={cx}
                    y1={padTop}
                    y2={padTop + innerH}
                    stroke="#cbd5e1"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered ? 5.5 : compact ? 3.5 : 4}
                  fill="#ffffff"
                  stroke={dotColor}
                  strokeWidth="2.2"
                />
                {/* Larger invisible hit area */}
                <circle cx={cx} cy={cy} r="14" fill="transparent" />
                {showValueLabels && (dataPoints.length <= 12 || idx % 2 === 0 || isHovered) && (
                  <text
                    x={cx}
                    y={cy - 9}
                    textAnchor="middle"
                    fill="#0f172a"
                    fontSize={compact ? '9' : '10'}
                    fontWeight="600"
                    className="font-mono tabular-nums"
                  >
                    {formatNumber(pt.value, 1)}
                  </text>
                )}
              </g>
            );
          })}

        {/* Overall Average Trend Line */}
        {showAverageLine &&
          overallAverage !== null &&
          averageY !== null &&
          averageY >= padTop - 4 &&
          averageY <= padTop + innerH + 4 && (
            <g className="pointer-events-none">
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={averageY}
                y2={averageY}
                stroke="#ffffff"
                strokeWidth="3.6"
                strokeOpacity="0.82"
              />
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={averageY}
                y2={averageY}
                stroke="#0F172A"
                strokeWidth="1.9"
                strokeDasharray="6 4"
                strokeLinecap="round"
              />
              <rect
                x={width - padRight - 108}
                y={Math.max(padTop + 1, averageY - 19)}
                width="108"
                height="16.5"
                rx="4"
                fill="#F8FAFC"
                stroke="#0F172A"
                strokeWidth="0.9"
              />
              <text
                x={width - padRight - 54}
                y={Math.max(padTop + 1, averageY - 19) + 11.2}
                textAnchor="middle"
                fill="#0F172A"
                fontSize="9.5"
                fontWeight="700"
              >
                المتوسط العام {formatNumber(overallAverage, 1)}
                {kpi.unit}
              </text>
            </g>
          )}

        {/* X Axis baseline & labels */}
        <line
          x1={padLeft}
          x2={width - padRight}
          y1={padTop + innerH}
          y2={padTop + innerH}
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        {dataPoints.map((pt, idx) => {
          if (idx % labelStride !== 0 && idx !== dataPoints.length - 1) return null;
          const x = getX(idx);
          return (
            <text
              key={pt.period}
              x={x}
              y={padTop + innerH + 18}
              textAnchor="middle"
              fill="#475569"
              fontSize={compact ? '9.5' : '10.5'}
            >
              {pt.label}
            </text>
          );
        })}
      </svg>

      {/* Interactive Tooltip (screen only) */}
      {hoveredPoint && hoveredPoint.value !== null && (
        <div
          dir="rtl"
          className="no-print pointer-events-none absolute top-2 left-3 z-20 bg-slate-900 text-white rounded-lg px-3 py-2 text-xs shadow-lg max-w-[230px]"
        >
          <div className="font-semibold text-slate-100 mb-1">{hoveredPoint.label}</div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-300">النسبة المحققة:</span>
            <span className="font-mono font-semibold tabular-nums">
              {formatNumber(hoveredPoint.value, 1)}
              {kpi.unit}
            </span>
          </div>
          {showAverageLine && overallAverage !== null && (
            <div className="flex items-center justify-between gap-4 mt-1 pt-1 border-t border-slate-700 text-[11px]">
              <span className="text-slate-300">المتوسط العام:</span>
              <span className="font-mono font-semibold text-teal-300 tabular-nums">
                {formatNumber(overallAverage, 1)}
                {kpi.unit}
              </span>
            </div>
          )}
          {hoveredPoint.numerator !== undefined && hoveredPoint.denominator !== undefined && (
            <div className="text-[11px] text-slate-300 mt-1 pt-1 border-t border-slate-700 font-mono tabular-nums">
              {hoveredPoint.numerator} ÷ {hoveredPoint.denominator}
            </div>
          )}
          {hoveredPoint.note && (
            <div className="text-[11px] text-amber-200 mt-1">{hoveredPoint.note}</div>
          )}
        </div>
      )}
    </div>
  );
};

interface MultiKpiChartProps {
  kpis: KpiDefinition[];
  periods: string[];
  records: MonthlyRecordsMap;
  chartType?: ChartVisualType;
  showAverageTrendLine?: boolean;
  height?: number;
}

export const MultiKpiChart: React.FC<MultiKpiChartProps> = ({
  kpis,
  periods,
  records,
  chartType = 'line',
  showAverageTrendLine = true,
  height = 310,
}) => {
  const [hoveredPeriodIdx, setHoveredPeriodIdx] = useState<number | null>(null);

  const allValues = useMemo(() => {
    const vals: number[] = [];
    for (const k of kpis) {
      for (const p of periods) {
        const v = records[p]?.[k.id]?.value;
        if (v !== undefined && !Number.isNaN(v)) vals.push(v);
      }
    }
    return vals;
  }, [kpis, periods, records]);

  const overallAvgPoints = useMemo(() => {
    return periods.map((period, idx) => ({
      period,
      idx,
      value: computePeriodOverallAverage(kpis, period, records),
    }));
  }, [kpis, periods, records]);

  const { overallSummaryAvg, overallSummaryMin, overallSummaryMax } = useMemo(() => {
    const valid = overallAvgPoints
      .map((pt) => pt.value)
      .filter((v): v is number => v !== null);
    if (valid.length === 0) {
      return {
        overallSummaryAvg: null as number | null,
        overallSummaryMin: null as number | null,
        overallSummaryMax: null as number | null,
      };
    }
    return {
      overallSummaryAvg: Number((valid.reduce((s, v) => s + v, 0) / valid.length).toFixed(1)),
      overallSummaryMin: Number(Math.min(...valid).toFixed(1)),
      overallSummaryMax: Number(Math.max(...valid).toFixed(1)),
    };
  }, [overallAvgPoints]);

  const { yMin, yMax, ticks } = useMemo(() => {
    if (allValues.length === 0) {
      return { yMin: 0, yMax: 100, ticks: [0, 25, 50, 75, 100] };
    }
    const rawMin = Math.min(...allValues);
    const rawMax = Math.max(...allValues);
    const min = chartType === 'bar' || rawMin < 20 ? 0 : Math.max(0, Math.floor((rawMin - 6) / 5) * 5);
    const max = Math.min(100, Math.max(Math.ceil((rawMax + 4) / 5) * 5, min + 10));
    const step = (max - min) / 4;
    return {
      yMin: min,
      yMax: max,
      ticks: [0, 1, 2, 3, 4].map((i) => Number((min + step * i).toFixed(1))),
    };
  }, [allValues, chartType]);

  const width = 820;
  const padTop = 24;
  const padBottom = 42;
  const padLeft = 48;
  const padRight = 24;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const getX = (idx: number) => {
    if (periods.length <= 1) return padLeft + innerW / 2;
    if (chartType === 'bar') {
      const slot = innerW / periods.length;
      return padLeft + slot * idx + slot / 2;
    }
    return padLeft + (innerW / (periods.length - 1)) * idx;
  };

  const getY = (val: number) => {
    const ratio = (val - yMin) / (yMax - yMin || 1);
    return padTop + innerH - ratio * innerH;
  };

  const avgTrendSegments = useMemo(() => {
    const segs: { x: number; y: number; idx: number; val: number }[][] = [];
    let current: { x: number; y: number; idx: number; val: number }[] = [];
    overallAvgPoints.forEach((pt) => {
      if (pt.value !== null) {
        current.push({ x: getX(pt.idx), y: getY(pt.value), idx: pt.idx, val: pt.value });
      } else if (current.length > 0) {
        segs.push(current);
        current = [];
      }
    });
    if (current.length > 0) segs.push(current);
    return segs;
  }, [overallAvgPoints, yMin, yMax, innerW, innerH, chartType]);

  if (kpis.length === 0 || allValues.length === 0) {
    return (
      <div
        className="flex items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50 text-slate-500 text-sm"
        style={{ height }}
      >
        اختر مؤشراً واحداً على الأقل لعرض المقارنة البيانية
      </div>
    );
  }

  const labelStride = periods.length > 10 ? 2 : 1;
  const groupSlot = innerW / Math.max(periods.length, 1);
  const singleBarW = Math.min(18, Math.max(5, (groupSlot * 0.72) / Math.max(kpis.length, 1)));
  const validAvgCount = overallAvgPoints.filter((p) => p.value !== null).length;

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700">
        {kpis.map((kpi, i) => {
          const color = SERIES_PALETTE[i % SERIES_PALETTE.length];
          return (
            <div key={kpi.id} className="flex items-center gap-2">
              <span
                className="inline-block w-3 h-3 rounded-xs shrink-0"
                style={{ backgroundColor: color }}
              />
              <span className="font-mono text-slate-500">{kpi.policyCode}</span>
              <span className="font-medium text-slate-800">{kpi.name}</span>
            </div>
          );
        })}

        {showAverageTrendLine && overallSummaryAvg !== null && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 bg-slate-100/90 border border-slate-300/80 rounded-md px-2.5 py-0.5">
            <div className="flex items-center gap-2">
              <svg width="24" height="10" viewBox="0 0 24 10" className="shrink-0 overflow-visible">
                <line
                  x1="0"
                  y1="5"
                  x2="24"
                  y2="5"
                  stroke="#0F172A"
                  strokeWidth="2.4"
                  strokeDasharray="5 3"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="5" r="3" fill="#0F172A" stroke="#ffffff" strokeWidth="1.2" />
              </svg>
              <span className="font-bold text-slate-900">متوسط الأداء العام (خط الاتجاه)</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {formatNumber(overallSummaryAvg, 1)}%
              </span>
            </div>
            {overallSummaryMin !== null && overallSummaryMax !== null && validAvgCount > 1 && (
              <div className="flex items-center gap-2 text-[11px] text-slate-600">
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span>
                  أدنى متوسط:{' '}
                  <strong className="font-mono text-rose-800 tabular-nums">
                    {formatNumber(overallSummaryMin, 1)}%
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span>
                  أعلى متوسط:{' '}
                  <strong className="font-mono text-emerald-800 tabular-nums">
                    {formatNumber(overallSummaryMax, 1)}%
                  </strong>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="relative w-full select-none" dir="ltr">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block overflow-visible">
          {ticks.map((t, i) => {
            const y = getY(t);
            return (
              <g key={i}>
                <line x1={padLeft} x2={width - padRight} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="11"
                  className="font-mono tabular-nums"
                >
                  {formatNumber(t, 0)}%
                </text>
              </g>
            );
          })}

          {/* Hover vertical band */}
          {hoveredPeriodIdx !== null && (
            <line
              x1={getX(hoveredPeriodIdx)}
              x2={getX(hoveredPeriodIdx)}
              y1={padTop}
              y2={padTop + innerH}
              stroke="#94a3b8"
              strokeDasharray="3 3"
            />
          )}

          {/* Grouped Bars */}
          {chartType === 'bar' &&
            periods.map((period, pIdx) => {
              const cx = getX(pIdx);
              const totalGroupW = singleBarW * kpis.length + (kpis.length - 1) * 2;
              const startX = cx - totalGroupW / 2;

              return (
                <g
                  key={period}
                  onMouseEnter={() => setHoveredPeriodIdx(pIdx)}
                  onMouseLeave={() => setHoveredPeriodIdx(null)}
                  className="cursor-pointer"
                >
                  {kpis.map((kpi, kIdx) => {
                    const val = records[period]?.[kpi.id]?.value;
                    if (val === undefined) return null;
                    const y = getY(val);
                    const h = Math.max(2, padTop + innerH - y);
                    const color = SERIES_PALETTE[kIdx % SERIES_PALETTE.length];
                    return (
                      <rect
                        key={kpi.id}
                        x={startX + kIdx * (singleBarW + 2)}
                        y={y}
                        width={singleBarW}
                        height={h}
                        rx="2"
                        fill={color}
                        opacity={hoveredPeriodIdx === null || hoveredPeriodIdx === pIdx ? 0.9 : 0.45}
                      />
                    );
                  })}
                </g>
              );
            })}

          {/* Multi Line / Area */}
          {chartType !== 'bar' &&
            kpis.map((kpi, kIdx) => {
              const color = SERIES_PALETTE[kIdx % SERIES_PALETTE.length];
              const segs: { x: number; y: number }[][] = [];
              let cur: { x: number; y: number }[] = [];
              periods.forEach((p, pIdx) => {
                const v = records[p]?.[kpi.id]?.value;
                if (v !== undefined && !Number.isNaN(v)) {
                  cur.push({ x: getX(pIdx), y: getY(v) });
                } else if (cur.length > 0) {
                  segs.push(cur);
                  cur = [];
                }
              });
              if (cur.length > 0) segs.push(cur);

              return (
                <g key={kpi.id}>
                  {segs.map((seg, sIdx) => {
                    if (seg.length <= 1) return null;
                    const pathD = seg
                      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                      .join(' ');
                    const areaD = `${pathD} L ${seg[seg.length - 1].x.toFixed(1)} ${(
                      padTop + innerH
                    ).toFixed(1)} L ${seg[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

                    return (
                      <g key={sIdx}>
                        {chartType === 'area' && (
                          <path d={areaD} fill={color} fillOpacity="0.1" />
                        )}
                        <path
                          d={pathD}
                          fill="none"
                          stroke={color}
                          strokeWidth="2.3"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          pathLength={100}
                          className="animate-chart-line"
                        />
                      </g>
                    );
                  })}
                  {periods.map((p, pIdx) => {
                    const v = records[p]?.[kpi.id]?.value;
                    if (v === undefined || Number.isNaN(v)) return null;
                    return (
                      <circle
                        key={p}
                        cx={getX(pIdx)}
                        cy={getY(v)}
                        r={hoveredPeriodIdx === pIdx ? 4.8 : 3.2}
                        fill="#ffffff"
                        stroke={color}
                        strokeWidth="2"
                      />
                    );
                  })}
                </g>
              );
            })}

          {/* Overall Average Trend Line Overlay (drawn cleanly on top of bars & lines) */}
          {showAverageTrendLine && validAvgCount > 0 && (
            <g className="pointer-events-none">
              {validAvgCount === 1 && overallSummaryAvg !== null ? (
                <>
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={getY(overallSummaryAvg)}
                    y2={getY(overallSummaryAvg)}
                    stroke="#ffffff"
                    strokeWidth="4.2"
                    strokeOpacity="0.85"
                  />
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={getY(overallSummaryAvg)}
                    y2={getY(overallSummaryAvg)}
                    stroke="#0F172A"
                    strokeWidth="2.4"
                    strokeDasharray="7 4"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                avgTrendSegments.map((seg, sIdx) => {
                  if (seg.length <= 1) return null;
                  const pathD = seg
                    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                    .join(' ');
                  return (
                    <g key={sIdx}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="4.8"
                        strokeOpacity="0.85"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                      <path
                        d={pathD}
                        fill="none"
                        stroke="#0F172A"
                        strokeWidth="2.6"
                        strokeDasharray="7 4"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })
              )}

              {overallAvgPoints.map((pt) => {
                if (pt.value === null) return null;
                const cx = getX(pt.idx);
                const cy = getY(pt.value);
                const isHovered = hoveredPeriodIdx === pt.idx;
                const showVal = periods.length <= 12 || pt.idx % 2 === 0 || isHovered;
                return (
                  <g key={`avg-${pt.period}`}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 5.4 : 4}
                      fill="#0F172A"
                      stroke="#ffffff"
                      strokeWidth="1.8"
                    />
                    {showVal && (
                      <text
                        x={cx}
                        y={Math.max(padTop + 10, cy - 9)}
                        textAnchor="middle"
                        fill="#0F172A"
                        fontSize="10"
                        fontWeight="700"
                        stroke="#ffffff"
                        strokeWidth="3"
                        paintOrder="stroke"
                        className="font-mono tabular-nums"
                      >
                        {formatNumber(pt.value, 1)}%
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* Invisible hover columns for line/area mode */}
          {chartType !== 'bar' &&
            periods.map((p, pIdx) => {
              const x = getX(pIdx);
              const colW = innerW / Math.max(periods.length, 1);
              return (
                <rect
                  key={p}
                  x={x - colW / 2}
                  y={padTop}
                  width={colW}
                  height={innerH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredPeriodIdx(pIdx)}
                  onMouseLeave={() => setHoveredPeriodIdx(null)}
                />
              );
            })}

          {/* X Axis */}
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={padTop + innerH}
            y2={padTop + innerH}
            stroke="#cbd5e1"
          />
          {periods.map((p, idx) => {
            if (idx % labelStride !== 0 && idx !== periods.length - 1) return null;
            return (
              <text
                key={p}
                x={getX(idx)}
                y={padTop + innerH + 18}
                textAnchor="middle"
                fill="#475569"
                fontSize="10.5"
              >
                {formatPeriodLabel(p, true)}
              </text>
            );
          })}
        </svg>

        {hoveredPeriodIdx !== null && (
          <div
            dir="rtl"
            className="no-print pointer-events-none absolute top-2 left-3 z-20 bg-slate-900 text-white rounded-lg px-3.5 py-2.5 text-xs shadow-lg min-w-[215px]"
          >
            <div className="font-semibold text-slate-100 pb-1.5 mb-1.5 border-b border-slate-700">
              {formatPeriodLabel(periods[hoveredPeriodIdx])}
            </div>
            <div className="space-y-1">
              {kpis.map((kpi, i) => {
                const v = records[periods[hoveredPeriodIdx]]?.[kpi.id]?.value;
                return (
                  <div key={kpi.id} className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-slate-200 truncate max-w-[160px]">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: SERIES_PALETTE[i % SERIES_PALETTE.length] }}
                      />
                      <span className="font-mono text-[11px] text-slate-400">{kpi.policyCode}</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {v !== undefined ? `${formatNumber(v, 1)}${kpi.unit}` : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
            {showAverageTrendLine && overallAvgPoints[hoveredPeriodIdx]?.value !== null && (
              <div className="flex items-center justify-between gap-4 mt-2 pt-1.5 border-t border-slate-700">
                <span className="flex items-center gap-1.5 font-semibold text-teal-300">
                  <span className="inline-block w-3.5 border-t-2 border-dashed border-teal-300" />
                  <span>المتوسط العام</span>
                </span>
                <span className="font-mono font-bold text-teal-300 tabular-nums">
                  {formatNumber(overallAvgPoints[hoveredPeriodIdx].value!, 1)}%
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface PeriodCompareItem {
  kpi: KpiDefinition;
  avgA: number | null;
  avgB: number | null;
}

interface PeriodComparisonChartProps {
  items: PeriodCompareItem[];
  labelA: string;
  labelB: string;
  height?: number;
}

export const PeriodComparisonChart: React.FC<PeriodComparisonChartProps> = ({
  items,
  labelA,
  labelB,
  height = 300,
}) => {
  const width = 820;
  const padTop = 30;
  const padBottom = 46;
  const padLeft = 48;
  const padRight = 24;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxVal = useMemo(() => {
    const vals = items.flatMap((it) => [it.avgA ?? 0, it.avgB ?? 0]);
    const highest = Math.max(...vals, 10);
    return highest > 50 ? 100 : Math.ceil((highest * 1.2) / 5) * 5;
  }, [items]);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Number((maxVal * r).toFixed(1)));
  const getY = (val: number) => padTop + innerH - (val / (maxVal || 1)) * innerH;
  const slot = innerW / Math.max(items.length, 1);
  const barW = Math.min(28, Math.max(12, slot * 0.28));

  const overallAvgA = useMemo(() => {
    const vals = items.map((i) => i.avgA).filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return Number((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1));
  }, [items]);

  const overallAvgB = useMemo(() => {
    const vals = items.map((i) => i.avgB).filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return Number((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1));
  }, [items]);

  const avgYA = overallAvgA !== null ? getY(overallAvgA) : null;
  const avgYB = overallAvgB !== null ? getY(overallAvgB) : null;
  const badgesOverlap = avgYA !== null && avgYB !== null && Math.abs(avgYA - avgYB) < 20;

  if (items.length === 0) {
    return (
      <div
        className="flex items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50 text-slate-500 text-sm"
        style={{ height }}
      >
        اختر مؤشرات لمقارنة الأداء بين الفترتين
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700">
        <div className="flex items-center gap-2">
          <span className="inline-block w-3 h-3 rounded-xs bg-[#0284C7]/65" />
          <span>الفترة الأولى: {labelA}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block w-3 h-3 rounded-xs bg-[#0D9488]" />
          <span>الفترة الثانية: {labelB}</span>
        </div>
        {overallAvgA !== null && (
          <div className="flex items-center gap-1.5 text-sky-800">
            <span className="inline-block w-5 border-t-2 border-dashed border-[#0284C7]" />
            <span className="font-semibold">
              المتوسط العام (الأولى):{' '}
              <span className="font-mono tabular-nums">{formatNumber(overallAvgA, 1)}%</span>
            </span>
          </div>
        )}
        {overallAvgB !== null && (
          <div className="flex items-center gap-1.5 text-slate-900">
            <span className="inline-block w-5 border-t-2 border-dashed border-[#0F172A]" />
            <span className="font-semibold">
              المتوسط العام (الثانية):{' '}
              <span className="font-mono tabular-nums">{formatNumber(overallAvgB, 1)}%</span>
            </span>
          </div>
        )}
      </div>

      <div className="w-full select-none" dir="ltr">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block overflow-visible">
          {ticks.map((t, i) => {
            const y = getY(t);
            return (
              <g key={i}>
                <line x1={padLeft} x2={width - padRight} y1={y} y2={y} stroke="#e2e8f0" />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="11"
                  className="font-mono tabular-nums"
                >
                  {formatNumber(t, 0)}%
                </text>
              </g>
            );
          })}

          {items.map((item, idx) => {
            const cx = padLeft + slot * idx + slot / 2;
            const xA = cx - barW - 3;
            const xB = cx + 3;

            return (
              <g key={item.kpi.id}>
                {item.avgA !== null && (
                  <>
                    <rect
                      x={xA}
                      y={getY(item.avgA)}
                      width={barW}
                      height={Math.max(2, padTop + innerH - getY(item.avgA))}
                      rx="3"
                      fill="#0284C7"
                      opacity="0.7"
                    />
                    <text
                      x={xA + barW / 2}
                      y={getY(item.avgA) - 6}
                      textAnchor="middle"
                      fill="#475569"
                      fontSize="10"
                      fontWeight="600"
                      className="font-mono tabular-nums"
                    >
                      {formatNumber(item.avgA, 1)}
                    </text>
                  </>
                )}

                {item.avgB !== null && (
                  <>
                    <rect
                      x={xB}
                      y={getY(item.avgB)}
                      width={barW}
                      height={Math.max(2, padTop + innerH - getY(item.avgB))}
                      rx="3"
                      fill="#0D9488"
                    />
                    <text
                      x={xB + barW / 2}
                      y={getY(item.avgB) - 6}
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize="10"
                      fontWeight="600"
                      className="font-mono tabular-nums"
                    >
                      {formatNumber(item.avgB, 1)}
                    </text>
                  </>
                )}

                <text
                  x={cx}
                  y={padTop + innerH + 18}
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize="11"
                  fontWeight="600"
                  className="font-mono"
                >
                  {item.kpi.policyCode}
                </text>
                <text
                  x={cx}
                  y={padTop + innerH + 33}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="9.5"
                >
                  {item.kpi.department}
                </text>
              </g>
            );
          })}

          {/* Overall Average Trend Lines for Period A and Period B */}
          {overallAvgA !== null && avgYA !== null && (
            <g className="pointer-events-none">
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={avgYA}
                y2={avgYA}
                stroke="#ffffff"
                strokeWidth="3.6"
                strokeOpacity="0.8"
              />
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={avgYA}
                y2={avgYA}
                stroke="#0284C7"
                strokeWidth="1.9"
                strokeDasharray="6 4"
                strokeLinecap="round"
              />
              <rect
                x={badgesOverlap ? width - padRight - 188 : width - padRight - 90}
                y={Math.max(padTop + 1, avgYA - 18)}
                width="90"
                height="16"
                rx="4"
                fill="#F0F9FF"
                stroke="#0284C7"
                strokeWidth="0.9"
              />
              <text
                x={(badgesOverlap ? width - padRight - 188 : width - padRight - 90) + 45}
                y={Math.max(padTop + 1, avgYA - 18) + 11}
                textAnchor="middle"
                fill="#0369A1"
                fontSize="9.2"
                fontWeight="700"
              >
                متوسط 1: {formatNumber(overallAvgA, 1)}%
              </text>
            </g>
          )}

          {overallAvgB !== null && avgYB !== null && (
            <g className="pointer-events-none">
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={avgYB}
                y2={avgYB}
                stroke="#ffffff"
                strokeWidth="3.8"
                strokeOpacity="0.85"
              />
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={avgYB}
                y2={avgYB}
                stroke="#0F172A"
                strokeWidth="2.1"
                strokeDasharray="7 4"
                strokeLinecap="round"
              />
              <rect
                x={width - padRight - 92}
                y={Math.max(padTop + 1, avgYB - 18)}
                width="92"
                height="16"
                rx="4"
                fill="#F8FAFC"
                stroke="#0F172A"
                strokeWidth="0.9"
              />
              <text
                x={width - padRight - 46}
                y={Math.max(padTop + 1, avgYB - 18) + 11}
                textAnchor="middle"
                fill="#0F172A"
                fontSize="9.2"
                fontWeight="700"
              >
                متوسط 2: {formatNumber(overallAvgB, 1)}%
              </text>
            </g>
          )}

          <line
            x1={padLeft}
            x2={width - padRight}
            y1={padTop + innerH}
            y2={padTop + innerH}
            stroke="#cbd5e1"
          />
        </svg>
      </div>
    </div>
  );
};

interface MiniSparklineProps {
  values: (number | null)[];
  color?: string;
}

export const MiniSparkline: React.FC<MiniSparklineProps> = ({ values, color = '#0284C7' }) => {
  const valid = values.filter((v): v is number => v !== null);
  if (valid.length < 2) {
    return <span className="text-xs text-slate-400">—</span>;
  }

  const w = 96;
  const h = 28;
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = max - min || 1;

  const pts = values
    .map((v, i) => {
      if (v === null) return null;
      const x = 4 + ((w - 8) / (values.length - 1)) * i;
      const y = h - 4 - ((v - min) / range) * (h - 8);
      return { x, y };
    })
    .filter((p): p is { x: number; y: number } => p !== null);

  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="inline-block overflow-visible">
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
        className="animate-chart-line"
      />
      <circle cx={last.x} cy={last.y} r="2.8" fill={color} />
    </svg>
  );
};

interface SingleMonthComparisonChartProps {
  kpis: KpiDefinition[];
  period: string;
  records: MonthlyRecordsMap;
  showTargetMarkers?: boolean;
  height?: number;
}

export const SingleMonthComparisonChart: React.FC<SingleMonthComparisonChartProps> = ({
  kpis,
  period,
  records,
  showTargetMarkers = false,
  height = 250,
}) => {
  const width = 760;
  const padTop = 28;
  const padBottom = 46;
  const padLeft = 46;
  const padRight = 24;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const entries = kpis.map((kpi) => {
    const rec = records[period]?.[kpi.id];
    return {
      kpi,
      value: rec !== undefined && !Number.isNaN(rec.value) ? rec.value : null,
    };
  });

  const maxVal = useMemo(() => {
    const nums = entries.flatMap((e) => [
      e.value ?? 0,
      showTargetMarkers ? e.kpi.target : 0,
    ]);
    const highest = Math.max(...nums, 10);
    return highest > 50 ? 100 : Math.ceil((highest * 1.15) / 5) * 5;
  }, [entries, showTargetMarkers]);

  const overallAverage = useMemo(
    () => computePeriodOverallAverage(kpis, period, records),
    [kpis, period, records]
  );

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Number((maxVal * r).toFixed(1)));
  const getY = (v: number) => padTop + innerH - (v / (maxVal || 1)) * innerH;
  const slot = innerW / Math.max(entries.length, 1);
  const barW = Math.min(44, Math.max(18, slot * 0.48));
  const avgY = overallAverage !== null ? getY(overallAverage) : null;

  if (entries.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-700">
        {entries.map((item, idx) => {
          const color = SERIES_PALETTE[idx % SERIES_PALETTE.length];
          return (
            <span key={item.kpi.id} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: color }}
              />
              <span className="font-mono text-slate-500">{item.kpi.policyCode}</span>
              <span className="font-medium text-slate-800">{item.kpi.name}</span>
            </span>
          );
        })}
        {overallAverage !== null && (
          <span className="inline-flex items-center gap-1.5 bg-slate-100 border border-slate-300/80 rounded px-2 py-0.5 text-slate-900 font-bold">
            <span className="inline-block w-4 border-t-2 border-dashed border-[#0F172A]" />
            <span>
              المتوسط العام (خط الاتجاه):{' '}
              <span className="font-mono tabular-nums">{formatNumber(overallAverage, 1)}%</span>
            </span>
          </span>
        )}
        {showTargetMarkers && (
          <span className="inline-flex items-center gap-1.5 text-amber-800">
            <span className="inline-block w-4 border-t-2 border-dashed border-amber-700" />
            <span>المستهدف</span>
          </span>
        )}
      </div>

      <div className="w-full select-none" dir="ltr">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block overflow-visible">
          {ticks.map((t, i) => {
            const y = getY(t);
            return (
              <g key={i}>
                <line x1={padLeft} x2={width - padRight} y1={y} y2={y} stroke="#e2e8f0" />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="10.5"
                  className="font-mono tabular-nums"
                >
                  {formatNumber(t, 0)}%
                </text>
              </g>
            );
          })}

          {entries.map((item, idx) => {
            const cx = padLeft + slot * idx + slot / 2;
            const fill = SERIES_PALETTE[idx % SERIES_PALETTE.length];
            const targetY = getY(item.kpi.target);

            return (
              <g key={item.kpi.id}>
                {item.value !== null ? (
                  <>
                    <rect
                      x={cx - barW / 2}
                      y={getY(item.value)}
                      width={barW}
                      height={Math.max(2, padTop + innerH - getY(item.value))}
                      rx="4"
                      fill={fill}
                      opacity="0.92"
                    />
                    <text
                      x={cx}
                      y={getY(item.value) - 6}
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize="10.5"
                      fontWeight="700"
                      className="font-mono tabular-nums"
                    >
                      {formatNumber(item.value, 1)}
                      {item.kpi.unit}
                    </text>
                  </>
                ) : (
                  <text
                    x={cx}
                    y={padTop + innerH - 12}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="10"
                  >
                    غير مدخل
                  </text>
                )}

                {showTargetMarkers && (
                  <line
                    x1={cx - barW / 2 - 5}
                    x2={cx + barW / 2 + 5}
                    y1={targetY}
                    y2={targetY}
                    stroke="#b45309"
                    strokeWidth="2"
                    strokeDasharray="4 2"
                  />
                )}

                <text
                  x={cx}
                  y={padTop + innerH + 17}
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize="10.5"
                  fontWeight="700"
                  className="font-mono"
                >
                  {item.kpi.policyCode}
                </text>
                <text
                  x={cx}
                  y={padTop + innerH + 31}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="9.5"
                >
                  {item.kpi.department}
                </text>
              </g>
            );
          })}

          {/* Overall Average Trend Line */}
          {overallAverage !== null && avgY !== null && (
            <g className="pointer-events-none">
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={avgY}
                y2={avgY}
                stroke="#ffffff"
                strokeWidth="4.2"
                strokeOpacity="0.85"
              />
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={avgY}
                y2={avgY}
                stroke="#0F172A"
                strokeWidth="2.2"
                strokeDasharray="7 4"
                strokeLinecap="round"
              />
              <rect
                x={width - padRight - 112}
                y={Math.max(padTop + 1, avgY - 19)}
                width="112"
                height="17"
                rx="4"
                fill="#F8FAFC"
                stroke="#0F172A"
                strokeWidth="0.95"
              />
              <text
                x={width - padRight - 56}
                y={Math.max(padTop + 1, avgY - 19) + 11.5}
                textAnchor="middle"
                fill="#0F172A"
                fontSize="9.5"
                fontWeight="700"
              >
                المتوسط العام {formatNumber(overallAverage, 1)}%
              </text>
            </g>
          )}

          <line
            x1={padLeft}
            x2={width - padRight}
            y1={padTop + innerH}
            y2={padTop + innerH}
            stroke="#cbd5e1"
          />
        </svg>
      </div>
    </div>
  );
};

