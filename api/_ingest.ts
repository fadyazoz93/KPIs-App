import type { ServerResponse } from 'http';
import { getTursoState, isTursoConfigured, saveTursoState } from './_turso.js';

interface RawIngestItem {
  kpiId?: unknown;
  kpi_id?: unknown;
  id?: unknown;
  policyCode?: unknown;
  policy_code?: unknown;
  kpiCode?: unknown;
  kpi_code?: unknown;
  code?: unknown;
  kpiName?: unknown;
  kpi_name?: unknown;
  name?: unknown;
  period?: unknown;
  month?: unknown;
  date?: unknown;
  value?: unknown;
  compliance?: unknown;
  complianceRate?: unknown;
  compliance_rate?: unknown;
  percentage?: unknown;
  rate?: unknown;
  score?: unknown;
  numerator?: unknown;
  denominator?: unknown;
  note?: unknown;
  notes?: unknown;
  sourceApp?: unknown;
  source_app?: unknown;
  source?: unknown;
  app?: unknown;
}

interface StoredKpiSummary {
  id: string;
  policyCode: string;
  name: string;
  department: string;
  receiveMode: 'manual' | 'auto_push';
  sourceAppName?: string;
}

export interface IngestAppliedItem {
  kpiId: string;
  policyCode: string;
  name: string;
  period: string;
  value: number;
  sourceApp?: string;
}

export interface IngestRejectedItem {
  index: number;
  identifier: string;
  error: string;
}

const MAX_BATCH_ITEMS = 100;

export function applyIngestCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val
      .trim()
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[٫,]/g, '.')
      .replace(/%$/, '')
      .trim();
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizePeriod(val: unknown): string | null {
  if (typeof val !== 'string' && typeof val !== 'number') return null;
  const str = String(val)
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

  // YYYY-MM or YYYY-MM-DD or YYYY/MM/DD
  const ymd = str.match(/^(\d{4})[-/](\d{1,2})/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    const a = Number(dmy[1]);
    const b = Number(dmy[2]);
    const year = Number(dmy[3]);
    const month = b >= 1 && b <= 12 ? b : a >= 1 && a <= 12 ? a : 0;
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
  }

  return null;
}

function firstNonEmptyString(...values: unknown[]): string {
  for (const val of values) {
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

function extractStoredKpis(rawKpis: unknown[]): StoredKpiSummary[] {
  const list: StoredKpiSummary[] = [];
  for (const item of rawKpis) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const policyCode = typeof obj.policyCode === 'string' ? obj.policyCode.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const department = typeof obj.department === 'string' ? obj.department.trim() : '';
    if (!id) continue;
    list.push({
      id,
      policyCode,
      name,
      department,
      receiveMode: obj.receiveMode === 'auto_push' ? 'auto_push' : 'manual',
      sourceAppName: typeof obj.sourceAppName === 'string' ? obj.sourceAppName.trim() : undefined,
    });
  }
  return list;
}

export async function handleIngestDirectory(): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  if (!isTursoConfigured()) {
    return {
      status: 503,
      body: {
        ok: false,
        error: 'قاعدة بيانات Turso غير مفعّلة على الخادم لاستقبال البيانات.',
      },
    };
  }

  const stateRes = await getTursoState(true);
  if (stateRes.status !== 200) {
    return { status: stateRes.status, body: stateRes.body };
  }

  const kpis = stateRes.snapshot.exists && stateRes.snapshot.data
    ? extractStoredKpis(stateRes.snapshot.data.kpis)
    : [];

  return {
    status: 200,
    body: {
      ok: true,
      endpoint: '/api/ingest',
      kpis,
    },
  };
}

export async function handleIngestPush(rawBody: unknown): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  if (!isTursoConfigured()) {
    return {
      status: 503,
      body: {
        ok: false,
        error: 'قاعدة بيانات Turso غير مفعّلة على الخادم لحفظ النتائج المستلمة.',
      },
    };
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return {
      status: 400,
      body: {
        ok: false,
        error: 'صيغة الطلب غير صالحة. يجب إرسال كائن JSON يحتوي بيانات المؤشر والشهر والنسبة.',
      },
    };
  }

  const root = rawBody as Record<string, unknown>;
  const rootPeriod = normalizePeriod(root.period ?? root.month ?? root.date);
  const rootSourceApp = firstNonEmptyString(root.sourceApp, root.source_app, root.source, root.app);

  let rawItems: RawIngestItem[];
  if (Array.isArray(root.items)) {
    rawItems = root.items.filter(
      (x): x is RawIngestItem => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    );
  } else if (Array.isArray(root.results)) {
    rawItems = root.results.filter(
      (x): x is RawIngestItem => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    );
  } else {
    rawItems = [root as RawIngestItem];
  }

  if (rawItems.length === 0) {
    return {
      status: 400,
      body: { ok: false, error: 'لا توجد نتائج مؤشرات داخل الطلب.' },
    };
  }
  if (rawItems.length > MAX_BATCH_ITEMS) {
    return {
      status: 400,
      body: { ok: false, error: `الحد الأقصى للدفعة الواحدة هو ${MAX_BATCH_ITEMS} مؤشر.` },
    };
  }

  const stateRes = await getTursoState(true);
  if (stateRes.status !== 200) {
    return { status: stateRes.status, body: stateRes.body };
  }
  if (!stateRes.snapshot.exists || !stateRes.snapshot.data) {
    return {
      status: 409,
      body: {
        ok: false,
        error:
          'لم يتم حفظ بطاقات المؤشرات في قاعدة البيانات بعد. افتح تطبيق ميزان الأداء واضغط «حفظ في Turso» مرة واحدة أولاً.',
      },
    };
  }

  const currentData = stateRes.snapshot.data;
  const storedKpis = extractStoredKpis(currentData.kpis);

  const nextRecords: Record<string, Record<string, unknown>> = { ...currentData.records };
  const applied: IngestAppliedItem[] = [];
  const rejected: IngestRejectedItem[] = [];
  const now = new Date().toISOString();

  for (let idx = 0; idx < rawItems.length; idx++) {
    const item = rawItems[idx];
    const reqId = firstNonEmptyString(item.kpiId, item.kpi_id, item.id);
    const reqCode = firstNonEmptyString(
      item.policyCode,
      item.policy_code,
      item.kpiCode,
      item.kpi_code,
      item.code
    );
    const reqName = firstNonEmptyString(item.kpiName, item.kpi_name, item.name);
    const identifier = reqCode || reqId || reqName || `#${idx + 1}`;

    // Match KPI card: exact id -> case-insensitive policyCode -> exact trimmed name
    let matched: StoredKpiSummary | undefined;
    if (reqId) {
      matched = storedKpis.find((k) => k.id === reqId);
    }
    if (!matched && reqCode) {
      const codeLower = reqCode.toLowerCase();
      matched = storedKpis.find((k) => k.policyCode.toLowerCase() === codeLower);
    }
    if (!matched && reqName) {
      const nameLower = reqName.toLowerCase();
      matched = storedKpis.find((k) => k.name.toLowerCase() === nameLower);
    }

    if (!matched) {
      rejected.push({
        index: idx,
        identifier,
        error: `لم يتم العثور على كارت مؤشر مطابق لـ "${identifier}" في ميزان الأداء.`,
      });
      continue;
    }

    const period = normalizePeriod(item.period ?? item.month ?? item.date) || rootPeriod;
    if (!period) {
      rejected.push({
        index: idx,
        identifier,
        error: 'صيغة الشهر مطلوبة (مثال: 2026-04 أو 2026-04-15).',
      });
      continue;
    }

    const numerator = toFiniteNumber(item.numerator);
    const denominator = toFiniteNumber(item.denominator);
    let value = toFiniteNumber(
      item.value ??
        item.compliance ??
        item.complianceRate ??
        item.compliance_rate ??
        item.percentage ??
        item.rate ??
        item.score
    );

    if (value === null && numerator !== null && denominator !== null && denominator > 0) {
      value = (numerator / denominator) * 100;
    }

    if (value === null || value < 0 || value > 1000) {
      rejected.push({
        index: idx,
        identifier,
        error: 'قيمة نسبة الالتزام غير صالحة أو مفقودة.',
      });
      continue;
    }

    const roundedValue = Number(value.toFixed(2));
    const sourceApp =
      firstNonEmptyString(item.sourceApp, item.source_app, item.source, item.app) ||
      rootSourceApp ||
      matched.sourceAppName ||
      undefined;
    const incomingNote = firstNonEmptyString(item.note, item.notes);

    const existingMonth = { ...(nextRecords[period] || {}) };
    const existingEntry = (existingMonth[matched.id] || {}) as Record<string, unknown>;
    const finalNote =
      incomingNote || (typeof existingEntry.note === 'string' ? existingEntry.note : undefined);

    const nextEntry: Record<string, unknown> = {
      kpiId: matched.id,
      value: roundedValue,
      updatedAt: now,
      autoReceived: true,
    };
    if (numerator !== null) nextEntry.numerator = numerator;
    if (denominator !== null) nextEntry.denominator = denominator;
    if (finalNote) nextEntry.note = finalNote.slice(0, 500);
    if (sourceApp) nextEntry.sourceApp = sourceApp.slice(0, 120);

    existingMonth[matched.id] = nextEntry;
    nextRecords[period] = existingMonth;

    applied.push({
      kpiId: matched.id,
      policyCode: matched.policyCode,
      name: matched.name,
      period,
      value: roundedValue,
      sourceApp,
    });
  }

  if (applied.length === 0) {
    return {
      status: 400,
      body: {
        ok: false,
        error: rejected[0]?.error || 'لم يتم تسكين أي مؤشر من الطلب المرسل.',
        rejected,
      },
    };
  }

  const saveRes = await saveTursoState({
    kpis: currentData.kpis,
    records: nextRecords,
    organization: currentData.organization,
  });

  if (saveRes.status !== 200) {
    return { status: saveRes.status, body: saveRes.body };
  }

  return {
    status: 200,
    body: {
      ok: true,
      appliedCount: applied.length,
      rejectedCount: rejected.length,
      applied,
      rejected,
      updatedAt: saveRes.body.updatedAt ?? now,
    },
  };
}
