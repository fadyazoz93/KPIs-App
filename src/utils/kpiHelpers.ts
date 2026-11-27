import { ARABIC_MONTHS } from '../data/seedData';
import { KpiDefinition, MonthlyRecordsMap } from '../types/kpi';

export function formatPeriodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function parsePeriodKey(period: string): { year: number; month: number } {
  const [y, m] = period.split('-').map(Number);
  return { year: y || 2026, month: m || 1 };
}

export function formatPeriodLabel(period: string, short = false): string {
  const { year, month } = parsePeriodKey(period);
  const monthObj = ARABIC_MONTHS.find((m) => m.value === month);
  if (!monthObj) return period;
  return short ? `${monthObj.short} ${year}` : `${monthObj.name} ${year}`;
}

export function periodStartDate(period: string): string {
  const { year, month } = parsePeriodKey(period);
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

export function periodEndDate(period: string): string {
  const { year, month } = parsePeriodKey(period);
  const lastDay = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function dateToPeriodKey(dateStr: string): string {
  if (!dateStr || dateStr.length < 7) return '2026-01';
  const [y, m] = dateStr.split('-').map(Number);
  if (!y || !m) return '2026-01';
  return formatPeriodKey(y, m);
}

export function formatDateArabic(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const [year, month, day] = parts;
  const monthObj = ARABIC_MONTHS.find((m) => m.value === month);
  if (!monthObj) return dateStr;
  return `${day} ${monthObj.name} ${year}`;
}

export function getPreviousPeriod(period: string): string {
  const { year, month } = parsePeriodKey(period);
  if (month === 1) {
    return formatPeriodKey(year - 1, 12);
  }
  return formatPeriodKey(year, month - 1);
}

export function generatePeriodRange(startPeriod: string, endPeriod: string): string[] {
  const start = parsePeriodKey(startPeriod);
  const end = parsePeriodKey(endPeriod);
  const startTotal = start.year * 12 + (start.month - 1);
  const endTotal = end.year * 12 + (end.month - 1);

  if (endTotal < startTotal) {
    return [startPeriod];
  }

  const maxSpan = 36;
  const periods: string[] = [];
  for (let t = startTotal; t <= Math.min(endTotal, startTotal + maxSpan - 1); t++) {
    const y = Math.floor(t / 12);
    const m = (t % 12) + 1;
    periods.push(formatPeriodKey(y, m));
  }
  return periods;
}

export type ComplianceStatus = 'met' | 'near' | 'missed' | 'none';

export function evaluateCompliance(
  value: number | undefined,
  kpi: KpiDefinition
): ComplianceStatus {
  if (value === undefined || Number.isNaN(value)) return 'none';

  if (kpi.polarity === 'higher_better') {
    if (value >= kpi.target) return 'met';
    if (value >= kpi.target - 5) return 'near';
    return 'missed';
  } else {
    if (value <= kpi.target) return 'met';
    if (value <= kpi.target + 1.5) return 'near';
    return 'missed';
  }
}

export function getComplianceText(status: ComplianceStatus): string {
  switch (status) {
    case 'met':
      return 'مطابق للمستهدف';
    case 'near':
      return 'قريب من المستهدف';
    case 'missed':
      return 'دون المستهدف';
    default:
      return 'غير مدخل';
  }
}

export function getComplianceColorClass(status: ComplianceStatus): string {
  switch (status) {
    case 'met':
      return 'text-emerald-700';
    case 'near':
      return 'text-amber-700';
    case 'missed':
      return 'text-rose-700';
    default:
      return 'text-slate-400';
  }
}

export function formatNumber(value: number | undefined, decimals = 1): string {
  if (value === undefined || Number.isNaN(value)) return '—';
  const rounded = Number(value.toFixed(decimals));
  return rounded.toLocaleString('en-US', {
    minimumFractionDigits: decimals === 0 ? 0 : rounded % 1 === 0 ? 0 : 1,
    maximumFractionDigits: decimals,
  });
}

export interface KpiPeriodStats {
  count: number;
  average: number | null;
  min: number | null;
  max: number | null;
  latest: number | null;
  first: number | null;
  change: number | null;
  metCount: number;
}

export function computeKpiStats(
  kpi: KpiDefinition,
  periods: string[],
  records: MonthlyRecordsMap
): KpiPeriodStats {
  const vals: number[] = [];
  let metCount = 0;

  for (const p of periods) {
    const rec = records[p]?.[kpi.id];
    if (rec !== undefined && !Number.isNaN(rec.value)) {
      vals.push(rec.value);
      if (evaluateCompliance(rec.value, kpi) === 'met') {
        metCount++;
      }
    }
  }

  if (vals.length === 0) {
    return {
      count: 0,
      average: null,
      min: null,
      max: null,
      latest: null,
      first: null,
      change: null,
      metCount: 0,
    };
  }

  const sum = vals.reduce((acc, v) => acc + v, 0);
  const first = vals[0];
  const latest = vals[vals.length - 1];

  return {
    count: vals.length,
    average: sum / vals.length,
    min: Math.min(...vals),
    max: Math.max(...vals),
    latest,
    first,
    change: vals.length > 1 ? latest - first : null,
    metCount,
  };
}

/**
 * Computes the overall performance average across the given KPIs for a single period
 * (arithmetic mean of all recorded KPI percentages in that period).
 */
export function computePeriodOverallAverage(
  kpis: KpiDefinition[],
  period: string,
  records: MonthlyRecordsMap
): number | null {
  const vals: number[] = [];
  for (const kpi of kpis) {
    const rec = records[period]?.[kpi.id];
    if (rec !== undefined && !Number.isNaN(rec.value)) {
      vals.push(rec.value);
    }
  }
  if (vals.length === 0) return null;
  return vals.reduce((acc, v) => acc + v, 0) / vals.length;
}

/**
 * Computes the overall performance average across the given KPIs over a period range
 * (mean of each KPI's period average so it matches the average column directly).
 */
export function computeOverallPerformanceAverage(
  kpis: KpiDefinition[],
  periods: string[],
  records: MonthlyRecordsMap
): number | null {
  const kpiAverages: number[] = [];
  for (const kpi of kpis) {
    const stats = computeKpiStats(kpi, periods, records);
    if (stats.average !== null) {
      kpiAverages.push(stats.average);
    }
  }
  if (kpiAverages.length === 0) return null;
  return kpiAverages.reduce((acc, v) => acc + v, 0) / kpiAverages.length;
}

export function getAllAvailablePeriods(records: MonthlyRecordsMap): string[] {
  const keys = Object.keys(records).filter(
    (k) => Object.keys(records[k] || {}).length > 0
  );
  return keys.sort();
}

export function getLatestRecordedPeriod(records: MonthlyRecordsMap): string {
  const sorted = getAllAvailablePeriods(records);
  if (sorted.length > 0) return sorted[sorted.length - 1];
  return '2026-11';
}

export const SERIES_PALETTE = [
  '#0D9488', // Medical Teal
  '#0284C7', // Calm Clinical Blue
  '#F59E0B', // Clinical Amber
  '#10B981', // Compliant Green
  '#EF4444', // Critical Red
  '#6366F1', // Soft Indigo
  '#0F766E', // Deep Teal
  '#475569', // Clinical Slate
];

export function exportReportCsv(
  kpis: KpiDefinition[],
  periods: string[],
  records: MonthlyRecordsMap,
  filename: string
): void {
  const header = [
    'كود السياسة',
    'اسم المؤشر',
    'القسم',
    ...periods.map((p) => formatPeriodLabel(p)),
    'المتوسط',
  ];

  const rows = kpis.map((kpi) => {
    const stats = computeKpiStats(kpi, periods, records);
    const periodCells = periods.map((p) => {
      const val = records[p]?.[kpi.id]?.value;
      return val !== undefined ? `${val}${kpi.unit}` : '';
    });
    return [
      kpi.policyCode,
      kpi.name,
      kpi.department,
      ...periodCells,
      stats.average !== null ? `${stats.average.toFixed(1)}${kpi.unit}` : '',
    ];
  });

  const overallAvg = computeOverallPerformanceAverage(kpis, periods, records);
  const overallRow = [
    '',
    'متوسط الأداء العام للمؤشرات',
    '',
    ...periods.map((p) => {
      const pAvg = computePeriodOverallAverage(kpis, p, records);
      return pAvg !== null ? `${pAvg.toFixed(1)}%` : '';
    }),
    overallAvg !== null ? `${overallAvg.toFixed(1)}%` : '',
  ];

  const csvContent =
    '\uFEFF' +
    [header, ...rows, overallRow]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Extracts a Google Drive file ID from common share/view/open/uc/thumbnail URLs.
 */
export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const url = rawUrl.trim();
  if (!url) return null;

  // Match /file/d/<ID> or /d/<ID>
  const pathMatch = url.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch?.[1]) return pathMatch[1];

  // Match ?id=<ID> or &id=<ID>
  const queryMatch = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch?.[1]) return queryMatch[1];

  return null;
}

/**
 * Converts a Google Drive sharing link into a reliable embeddable image URL,
 * or returns a validated direct http(s)/data:image URL.
 */
export function resolveDriveImageUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  const isSafeScheme =
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/');
  if (!isSafeScheme) return '';

  if (trimmed.includes('drive.google.com') || trimmed.includes('docs.google.com')) {
    const fileId = extractGoogleDriveFileId(trimmed);
    if (fileId) {
      return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1000`;
    }
  }

  return trimmed;
}

/**
 * Secondary Googleusercontent direct image fallback for Google Drive links.
 */
export function getDriveFallbackUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const fileId = extractGoogleDriveFileId(rawUrl);
  if (!fileId) return '';
  return `https://lh3.googleusercontent.com/d/${fileId}`;
}

