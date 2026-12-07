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
  monthly?: unknown;
  months?: unknown;
  records?: unknown;
  entries?: unknown;
  values?: unknown;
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

const MAX_BATCH_ITEMS = 2000;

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

function expandNestedItems(candidates: RawIngestItem[]): RawIngestItem[] {
  const expanded: RawIngestItem[] = [];

  for (const item of candidates) {
    const nestedArray =
      (Array.isArray(item.monthly) && item.monthly) ||
      (Array.isArray(item.months) && item.months) ||
      (Array.isArray(item.records) && item.records) ||
      (Array.isArray(item.entries) && item.entries) ||
      null;

    if (nestedArray) {
      for (const sub of nestedArray) {
        if (!sub || typeof sub !== 'object' || Array.isArray(sub)) continue;
        const subObj = sub as RawIngestItem;
        expanded.push({
          ...item,
          ...subObj,
          monthly: undefined,
          months: undefined,
          records: undefined,
          entries: undefined,
          values: undefined,
        });
      }
      continue;
    }

    if (item.values && typeof item.values === 'object' && !Array.isArray(item.values)) {
      const valueMap = item.values as Record<string, unknown>;
      for (const [periodKey, periodVal] of Object.entries(valueMap)) {
        if (periodVal && typeof periodVal === 'object' && !Array.isArray(periodVal)) {
          expanded.push({
            ...item,
            ...(periodVal as RawIngestItem),
            period: periodKey,
            values: undefined,
          });
        } else {
          expanded.push({
            ...item,
            period: periodKey,
            value: periodVal,
            values: undefined,
          });
        }
      }
      continue;
    }

    expanded.push(item);
  }

  return expanded;
}

function matchStoredKpi(
  storedKpis: StoredKpiSummary[],
  reqId: string,
  reqCode: string,
  reqName: string
): StoredKpiSummary | undefined {
  if (reqId) {
    const byId = storedKpis.find((k) => k.id === reqId);
    if (byId) return byId;
  }
  if (reqCode) {
    const codeLower = reqCode.toLowerCase();
    const byCode = storedKpis.find((k) => k.policyCode.toLowerCase() === codeLower);
    if (byCode) return byCode;
  }
  if (reqName) {
    const nameLower = reqName.toLowerCase();
    const byName = storedKpis.find((k) => k.name.toLowerCase() === nameLower);
    if (byName) return byName;
  }
  return undefined;
}

export async function handleIngestDirectory(lockedKpiTarget?: string): Promise<{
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

  const kpis =
    stateRes.snapshot.exists && stateRes.snapshot.data
      ? extractStoredKpis(stateRes.snapshot.data.kpis)
      : [];

  const target = (lockedKpiTarget || '').trim();
  if (target) {
    const matched = matchStoredKpi(kpis, target, target, target);
    if (!matched) {
      return {
        status: 404,
        body: {
          ok: false,
          error: `لم يتم العثور على كارت مؤشر مطابق لـ "${target}" في ميزان الأداء.`,
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        locked: true,
        endpoint: `/api/ingest/${encodeURIComponent(matched.id)}`,
        kpi: matched,
        kpis: [matched],
      },
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      locked: false,
      endpoint: '/api/ingest',
      kpis,
    },
  };
}

export async function handleIngestPush(
  rawBody: unknown,
  lockedKpiTarget?: string
): Promise<{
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
        error: 'صيغة الطلب غير صالحة. يجب إرسال كائن JSON يحتوي بيانات المؤشر والأشهر والنسب.',
      },
    };
  }

  const root = rawBody as Record<string, unknown>;
  const rootPeriod = normalizePeriod(root.period ?? root.month ?? root.date);
  const rootSourceApp = firstNonEmptyString(root.sourceApp, root.source_app, root.source, root.app);
  // Default to full replacement of any previously saved/manual values for the exported KPIs
  const replaceExisting = root.replaceExisting !== false && root.clearManual !== false;

  let baseItems: RawIngestItem[];
  if (Array.isArray(root.items)) {
    baseItems = root.items.filter(
      (x): x is RawIngestItem => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    );
  } else if (Array.isArray(root.results)) {
    baseItems = root.results.filter(
      (x): x is RawIngestItem => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    );
  } else if (Array.isArray(root.records)) {
    baseItems = root.records.filter(
      (x): x is RawIngestItem => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    );
  } else {
    baseItems = [root as RawIngestItem];
  }

  const rawItems = expandNestedItems(baseItems);

  const lockedTarget = (lockedKpiTarget || '').trim();

  const explicitClearCodes: string[] = [];
  if (!lockedTarget && Array.isArray(root.clearPolicyCodes)) {
    for (const c of root.clearPolicyCodes) {
      if (typeof c === 'string' && c.trim()) explicitClearCodes.push(c.trim());
    }
  }
  const explicitClearIds: string[] = [];
  if (!lockedTarget && Array.isArray(root.clearKpiIds)) {
    for (const id of root.clearKpiIds) {
      if (typeof id === 'string' && id.trim()) explicitClearIds.push(id.trim());
    }
  }

  if (
    !lockedTarget &&
    rawItems.length === 0 &&
    explicitClearCodes.length === 0 &&
    explicitClearIds.length === 0
  ) {
    return {
      status: 400,
      body: { ok: false, error: 'لا توجد نتائج مؤشرات داخل الطلب.' },
    };
  }
  if (rawItems.length > MAX_BATCH_ITEMS) {
    return {
      status: 400,
      body: { ok: false, error: `الحد الأقصى للدفعة الواحدة هو ${MAX_BATCH_ITEMS} سجل شهري.` },
    };
  }

  const MAX_CAS_RETRIES = 6;
  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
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
  const now = new Date().toISOString();

  let lockedKpi: StoredKpiSummary | undefined;
  if (lockedTarget) {
    lockedKpi = matchStoredKpi(storedKpis, lockedTarget, lockedTarget, lockedTarget);
    if (!lockedKpi) {
      return {
        status: 404,
        body: {
          ok: false,
          error: `رابط الاستقبال يشير إلى مؤشر غير موجود ("${lockedTarget}"). تأكد من نسخ الرابط الصحيح من إعدادات ميزان الأداء وحفظ البطاقات في Turso.`,
        },
      };
    }
  }

  interface PreparedWrite {
    matched: StoredKpiSummary;
    period: string;
    roundedValue: number;
    numerator: number | null;
    denominator: number | null;
    sourceApp?: string;
    incomingNote: string;
  }

  const preparedWrites: PreparedWrite[] = [];
  const rejected: IngestRejectedItem[] = [];
  const affectedKpiIds = new Set<string>();
  const sourceAppByKpiId = new Map<string, string>();

  if (lockedKpi) {
    // Strictly lock all clears & writes to this single KPI card only (zero overlap with other cards)
    affectedKpiIds.add(lockedKpi.id);
    if (rootSourceApp) {
      sourceAppByKpiId.set(lockedKpi.id, rootSourceApp);
    }
  } else {
    // Resolve explicit clear targets (if an external app links a KPI that currently has 0 months)
    for (const code of explicitClearCodes) {
      const matched = matchStoredKpi(storedKpis, '', code, '');
      if (matched) {
        affectedKpiIds.add(matched.id);
        if (rootSourceApp) sourceAppByKpiId.set(matched.id, rootSourceApp);
      }
    }
    for (const id of explicitClearIds) {
      const matched = matchStoredKpi(storedKpis, id, '', '');
      if (matched) {
        affectedKpiIds.add(matched.id);
        if (rootSourceApp) sourceAppByKpiId.set(matched.id, rootSourceApp);
      }
    }
  }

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
    const identifier = lockedKpi
      ? lockedKpi.policyCode || lockedKpi.id
      : reqCode || reqId || reqName || `#${idx + 1}`;

    const matched = lockedKpi || matchStoredKpi(storedKpis, reqId, reqCode, reqName);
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
        error: 'صيغة الشهر مطلوبة لكل سجل (مثال: 2026-04 أو 2026-04-15).',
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

    affectedKpiIds.add(matched.id);
    if (sourceApp) {
      sourceAppByKpiId.set(matched.id, sourceApp);
    }

    preparedWrites.push({
      matched,
      period,
      roundedValue,
      numerator,
      denominator,
      sourceApp,
      incomingNote,
    });
  }

  if (preparedWrites.length === 0 && affectedKpiIds.size === 0) {
    return {
      status: 400,
      body: {
        ok: false,
        error: rejected[0]?.error || 'لم يتم تسكين أي مؤشر من الطلب المرسل.',
        rejected,
      },
    };
  }

  // Deep-clone month buckets we touch
  const nextRecords: Record<string, Record<string, unknown>> = {};
  for (const [periodKey, monthBucket] of Object.entries(currentData.records)) {
    nextRecords[periodKey] = { ...monthBucket };
  }

  // Clear ALL previously saved/manual values across ALL months for every exported KPI card
  let clearedEntriesCount = 0;
  if (replaceExisting && affectedKpiIds.size > 0) {
    for (const periodKey of Object.keys(nextRecords)) {
      const monthBucket = nextRecords[periodKey];
      for (const kpiId of affectedKpiIds) {
        if (Object.prototype.hasOwnProperty.call(monthBucket, kpiId)) {
          delete monthBucket[kpiId];
          clearedEntriesCount++;
        }
      }
      if (Object.keys(monthBucket).length === 0) {
        delete nextRecords[periodKey];
      }
    }
  }

  const applied: IngestAppliedItem[] = [];
  for (const write of preparedWrites) {
    const existingMonth = nextRecords[write.period] ? { ...nextRecords[write.period] } : {};
    const existingEntry = (existingMonth[write.matched.id] || {}) as Record<string, unknown>;
    const finalNote =
      write.incomingNote ||
      (!replaceExisting && typeof existingEntry.note === 'string' ? existingEntry.note : undefined);

    const nextEntry: Record<string, unknown> = {
      kpiId: write.matched.id,
      value: write.roundedValue,
      updatedAt: now,
      autoReceived: true,
    };
    if (write.numerator !== null) nextEntry.numerator = write.numerator;
    if (write.denominator !== null) nextEntry.denominator = write.denominator;
    if (finalNote) nextEntry.note = finalNote.slice(0, 500);
    if (write.sourceApp) nextEntry.sourceApp = write.sourceApp.slice(0, 120);

    existingMonth[write.matched.id] = nextEntry;
    nextRecords[write.period] = existingMonth;

    applied.push({
      kpiId: write.matched.id,
      policyCode: write.matched.policyCode,
      name: write.matched.name,
      period: write.period,
      value: write.roundedValue,
      sourceApp: write.sourceApp,
    });
  }

  // Automatically mark exported KPI cards as auto_push so manual values won't override them
  const nextKpis = currentData.kpis.map((rawKpi) => {
    if (!rawKpi || typeof rawKpi !== 'object' || Array.isArray(rawKpi)) return rawKpi;
    const obj = rawKpi as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    if (!id || !affectedKpiIds.has(id)) return rawKpi;
    const nextSourceApp =
      sourceAppByKpiId.get(id) ||
      (typeof obj.sourceAppName === 'string' ? obj.sourceAppName.trim() : undefined);
    return {
      ...obj,
      receiveMode: 'auto_push',
      ...(nextSourceApp ? { sourceAppName: nextSourceApp.slice(0, 120) } : {}),
    };
  });

  const saveRes = await saveTursoState(
    {
      kpis: nextKpis,
      records: nextRecords,
      organization: currentData.organization,
    },
    stateRes.snapshot.version
  );

  if (
    saveRes.status === 409 &&
    saveRes.body.conflict === true &&
    attempt < MAX_CAS_RETRIES - 1
  ) {
    await new Promise((resolve) => setTimeout(resolve, 40 + attempt * 60));
    continue;
  }

  if (saveRes.status !== 200) {
    return { status: saveRes.status, body: saveRes.body };
  }

  return {
    status: 200,
    body: {
      ok: true,
      ...(lockedKpi
        ? {
            lockedKpi: {
              id: lockedKpi.id,
              policyCode: lockedKpi.policyCode,
              name: lockedKpi.name,
            },
          }
        : {}),
      replaceExisting,
      clearedKpisCount: affectedKpiIds.size,
      clearedEntriesCount,
      appliedCount: applied.length,
      rejectedCount: rejected.length,
      applied,
      rejected,
      updatedAt: saveRes.body.updatedAt ?? now,
    },
  };
  }

  return {
    status: 409,
    body: {
      ok: false,
      error: 'تعذر إتمام الحفظ بسبب تزامن عدة طلبات تصدير في نفس اللحظة. يرجى إعادة المحاولة.',
    },
  };
}
