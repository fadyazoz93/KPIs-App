import dns from 'dns/promises';
import net from 'net';
import { getTursoClient, isTursoConfigured } from './_turso.js';

export interface ExternalSourceConfig {
  type: 'url' | 'turso_table';
  appUrl?: string;
  tableName?: string;
  indicatorKey: string;
  indicatorLabel?: string;
}

export interface DiscoveredIndicator {
  key: string;
  label: string;
  value: number;
  matchedPeriod: string | null;
  detail?: string;
}

export interface InspectResult {
  ok: boolean;
  status: number;
  error?: string;
  resolvedUrl?: string;
  tables?: string[];
  indicators?: DiscoveredIndicator[];
  tursoConfigured?: boolean;
  authRequired?: boolean;
  suggestTurso?: boolean;
}

export interface SyncTarget {
  kpiId: string;
  source: ExternalSourceConfig;
}

export interface SyncItemResult {
  kpiId: string;
  ok: boolean;
  value?: number;
  matchedPeriod?: string | null;
  indicatorLabel?: string;
  error?: string;
}

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB cap
const FETCH_TIMEOUT_MS = 8000;
const PROBE_TIMEOUT_MS = 4500;
const MAX_REDIRECTS = 2;
const MAX_TURSO_ROWS_PER_TABLE = 1000;
const TABLE_NAME_REGEX = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const PERIOD_REGEX = /^\d{4}-\d{2}$/;

const COMMON_API_ENDPOINTS = [
  '/api/kpis',
  '/api/compliance',
  '/api/summary',
  '/api/metrics',
  '/api/stats',
  '/api/dashboard',
  '/api/data',
  '/api/observations',
  '/api/records',
  '/api/turso/state',
  '/api?action=getObservationData',
  '/api?action=exportAllData',
];

const COMPLIANCE_FIELD_PRIORITY = [
  'final_compliance',
  'finalcompliance',
  'final_compliance_rate',
  'finalcompliancerate',
  'compliance_rate',
  'compliancerate',
  'compliance_percentage',
  'compliancepercentage',
  'compliance_pct',
  'compliancepct',
  'compliance',
  'adherence_rate',
  'adherencerate',
  'adherence',
  'percentage',
  'percent',
  'pct',
  'rate',
  'score',
  'value',
  'result',
  'average',
  'avg',
];

const INDICATOR_KEY_FIELDS = [
  'kpi_code',
  'policy_code',
  'policycode',
  'indicator_code',
  'indicator_id',
  'kpi_id',
  'kpiid',
  'code',
  'indicator_name',
  'indicator',
  'kpi_name',
  'kpiname',
  'kpi',
  'metric_name',
  'metric',
  'name',
  'title',
  'category',
  'section',
  'department',
];

const INDICATOR_LABEL_FIELDS = [
  'indicator_name',
  'kpi_name',
  'kpiname',
  'name',
  'title',
  'indicator',
  'kpi',
  'metric_name',
  'metric',
  'category',
  'label',
];

const PERIOD_FIELDS = [
  'period',
  'month',
  'year_month',
  'yearmonth',
  'month_key',
  'period_key',
  'period_number',
  'periodnumber',
  'session_date',
  'observation_date',
  'obs_date',
  'date',
  'audit_date',
  'recorded_at',
  'updated_at',
  'created_at',
];

const NUMERATOR_FIELDS = [
  'numerator',
  'compliant_count',
  'compliantcount',
  'compliant',
  'passed',
  'yes_count',
  'achieved',
  'met_count',
  'met',
  'done',
];

const DENOMINATOR_FIELDS = [
  'denominator',
  'total_count',
  'totalcount',
  'total',
  'opportunities',
  'audited',
  'observations',
  'sample_size',
  'count',
  'expected',
];

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const family = net.isIP(normalized);
  if (family === 4) {
    return isPrivateOrReservedIpv4(normalized);
  }
  if (family === 6) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('::ffff:')) {
      const mappedV4 = normalized.slice(7);
      if (net.isIP(mappedV4) === 4) return isPrivateOrReservedIpv4(mappedV4);
      return true;
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // link-local fe80::/10
    }
    if (normalized.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('رابط التطبيق الخارجي غير صالح.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('صيغة رابط التطبيق الخارجي غير صحيحة.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('يجب أن يبدأ رابط التطبيق الخارجي بـ https:// لأغراض الأمان.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('لا يُسمح بتضمين بيانات دخول داخل الرابط.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.arpa')
  ) {
    throw new Error('لا يُسمح بالاتصال بعناوين محلية أو داخلية.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('لا يُسمح بالاتصال بعناوين شبكة خاصة أو محجوزة.');
    }
    return parsed;
  }

  let resolved: { address: string }[];
  try {
    resolved = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error('تعذر الوصول إلى نطاق التطبيق الخارجي. تحقق من صحة الرابط.');
  }

  if (!resolved || resolved.length === 0) {
    throw new Error('تعذر تحديد عنوان التطبيق الخارجي.');
  }

  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('لا يُسمح بالاتصال بعناوين شبكة خاصة أو داخلية.');
    }
  }

  return parsed;
}

async function fetchJsonSafely(
  rawUrl: string,
  timeoutMs: number = FETCH_TIMEOUT_MS
): Promise<
  | { ok: true; data: unknown; finalUrl: string }
  | { ok: false; isHtml: boolean; httpStatus?: number; error: string }
> {
  let currentUrl = await assertSafeExternalUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: 'application/json, text/plain;q=0.9, */*;q=0.1',
          'User-Agent': 'Mizan-Al-Adaa-KPI-Sync/1.0',
        },
      });
    } catch {
      return {
        ok: false,
        isHtml: false,
        error: 'تعذر الاتصال بالتطبيق الخارجي أو انتهت مهلة الانتظار.',
      };
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        return { ok: false, isHtml: false, error: 'تعذر متابعة التحويل من رابط التطبيق الخارجي.' };
      }
      try {
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await assertSafeExternalUrl(nextUrl);
      } catch (err) {
        return {
          ok: false,
          isHtml: false,
          error:
            err instanceof Error
              ? err.message
              : 'تعذر متابعة التحويل من رابط التطبيق الخارجي.',
        };
      }
      continue;
    }

    if (!response.ok) {
      return {
        ok: false,
        isHtml: false,
        httpStatus: response.status,
        error: `أعاد التطبيق الخارجي رمز خطأ (${response.status}).`,
      };
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_RESPONSE_BYTES) {
      return {
        ok: false,
        isHtml: false,
        error: 'حجم استجابة التطبيق الخارجي أكبر من الحد المسموح به.',
      };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const rawText = await response.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_RESPONSE_BYTES) {
      return {
        ok: false,
        isHtml: false,
        error: 'حجم استجابة التطبيق الخارجي أكبر من الحد المسموح به.',
      };
    }

    const trimmed = rawText.trim();
    const looksLikeHtml =
      contentType.includes('text/html') ||
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<html');

    if (looksLikeHtml) {
      return {
        ok: false,
        isHtml: true,
        error: 'الرابط يعيد صفحة ويب (HTML) وليس بيانات JSON.',
      };
    }

    try {
      const parsed = JSON.parse(trimmed) as unknown;
      return { ok: true, data: parsed, finalUrl: currentUrl.toString() };
    } catch {
      return {
        ok: false,
        isHtml: false,
        error: 'البيانات العائدة من الرابط ليست بصيغة JSON صالحة.',
      };
    }
  }

  return { ok: false, isHtml: false, error: 'تعذر جلب البيانات من الرابط.' };
}

function roundPct(val: number): number {
  return Number(val.toFixed(2));
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/%$/, '').trim();
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toBooleanCompliance(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
  }
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    if (
      [
        'true',
        'yes',
        'compliant',
        'pass',
        'passed',
        '1',
        'hr',
        'hw',
        'hand_rub',
        'hand_wash',
        'handrub',
        'handwash',
        'rub',
        'wash',
        'ملتزم',
        'نعم',
        'مطابق',
      ].includes(low)
    ) {
      return true;
    }
    if (
      [
        'false',
        'no',
        'non-compliant',
        'non_compliant',
        'fail',
        'failed',
        '0',
        'missed',
        'none',
        'no_action',
        'noaction',
        'gloves',
        'gloves_only',
        'غير ملتزم',
        'لا',
      ].includes(low)
    ) {
      return false;
    }
  }
  return null;
}

function extractPeriodKey(val: unknown): string | null {
  if (typeof val !== 'string' && typeof val !== 'number') return null;
  const str = String(val).trim();
  const match = str.match(/^(\d{4})[-/](\d{1,2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return `${year}-${String(month).padStart(2, '0')}`;
}

function getRowFieldByLowerName(
  row: Record<string, unknown>,
  candidates: string[]
): { key: string; value: unknown } | null {
  const entries = Object.entries(row);
  for (const candidate of candidates) {
    const hit = entries.find(([k]) => k.toLowerCase() === candidate);
    if (hit && hit[1] !== undefined && hit[1] !== null && hit[1] !== '') {
      return { key: hit[0], value: hit[1] };
    }
  }
  return null;
}

function extractFromSnapshotObject(
  obj: Record<string, unknown>,
  targetPeriod?: string
): DiscoveredIndicator[] {
  const results: DiscoveredIndicator[] = [];
  const kpisRaw = obj.kpis;
  const recordsRaw = obj.records;

  if (!Array.isArray(kpisRaw) || !recordsRaw || typeof recordsRaw !== 'object' || Array.isArray(recordsRaw)) {
    return results;
  }

  const recordsMap = recordsRaw as Record<string, Record<string, unknown>>;
  const availablePeriods = Object.keys(recordsMap)
    .filter((p) => PERIOD_REGEX.test(p))
    .sort();

  for (const item of kpisRaw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const kpi = item as Record<string, unknown>;
    const id = typeof kpi.id === 'string' ? kpi.id.trim() : '';
    const name = typeof kpi.name === 'string' ? kpi.name.trim() : id;
    const code = typeof kpi.policyCode === 'string' ? kpi.policyCode.trim() : '';
    if (!id) continue;

    let chosenPeriod: string | null = null;
    let chosenValue: number | null = null;

    if (targetPeriod && recordsMap[targetPeriod]?.[id]) {
      const entry = recordsMap[targetPeriod][id] as Record<string, unknown>;
      const num = toFiniteNumber(entry?.value);
      if (num !== null) {
        chosenPeriod = targetPeriod;
        chosenValue = num;
      }
    }

    if (chosenValue === null) {
      for (let i = availablePeriods.length - 1; i >= 0; i--) {
        const p = availablePeriods[i];
        const entry = recordsMap[p]?.[id] as Record<string, unknown> | undefined;
        const num = toFiniteNumber(entry?.value);
        if (num !== null) {
          chosenPeriod = p;
          chosenValue = num;
          break;
        }
      }
    }

    if (chosenValue !== null) {
      results.push({
        key: `kpi:${id}`,
        label: code ? `[${code}] ${name}` : name,
        value: roundPct(chosenValue),
        matchedPeriod: chosenPeriod,
      });
    }
  }

  return results;
}

function tryParseJsonValue(val: unknown): unknown {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return val;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return val;
  }
}

function tallyHandHygieneRow(row: Record<string, unknown>): { compliant: number; total: number } | null {
  let compliant = 0;
  let total = 0;

  const processOpportunities = (opps: unknown) => {
    if (!Array.isArray(opps)) return;
    for (const rawOpp of opps) {
      if (!rawOpp || typeof rawOpp !== 'object' || Array.isArray(rawOpp)) continue;
      const opp = rawOpp as Record<string, unknown>;
      const indications = Array.isArray(opp.indications) ? opp.indications : [];
      const action = typeof opp.action === 'string' ? opp.action.trim().toUpperCase() : '';
      if (indications.length === 0 && !action) continue;
      total += 1;
      if (action === 'HR' || action === 'HW') {
        compliant += 1;
      }
    }
  };

  const professionalsRaw = tryParseJsonValue(
    getRowFieldByLowerName(row, ['professionals', 'columns', 'hcw_columns'])?.value
  );
  if (Array.isArray(professionalsRaw)) {
    for (const prof of professionalsRaw) {
      if (prof && typeof prof === 'object' && !Array.isArray(prof)) {
        processOpportunities((prof as Record<string, unknown>).opportunities);
      }
    }
  }

  const directOpps = tryParseJsonValue(
    getRowFieldByLowerName(row, ['opportunities', 'observations'])?.value
  );
  if (Array.isArray(directOpps)) {
    processOpportunities(directOpps);
  }

  if (total > 0) {
    return { compliant, total };
  }

  // Summary HR + HW / Opportunities row columns
  const hrField = getRowFieldByLowerName(row, ['hr', 'hr_count', 'hrcount', 'hand_rub', 'handrub']);
  const hwField = getRowFieldByLowerName(row, ['hw', 'hw_count', 'hwcount', 'hand_wash', 'handwash']);
  const oppField = getRowFieldByLowerName(row, [
    'opp',
    'opps',
    'total_opps',
    'totalopps',
    'complete_opps',
    'completeopps',
    'opportunities',
    'total_opportunities',
  ]);
  if ((hrField || hwField) && oppField) {
    const hr = hrField ? toFiniteNumber(hrField.value) ?? 0 : 0;
    const hw = hwField ? toFiniteNumber(hwField.value) ?? 0 : 0;
    const opp = toFiniteNumber(oppField.value);
    if (opp !== null && opp > 0) {
      return { compliant: hr + hw, total: opp };
    }
  }

  return null;
}

function getRowPeriodKey(row: Record<string, unknown>): string | null {
  const direct = getRowFieldByLowerName(row, PERIOD_FIELDS);
  if (direct) {
    const key = extractPeriodKey(direct.value);
    if (key) return key;
  }

  const sessionInfoRaw = tryParseJsonValue(
    getRowFieldByLowerName(row, ['sessioninfo', 'session_info', 'meta'])?.value
  );
  if (sessionInfoRaw && typeof sessionInfoRaw === 'object' && !Array.isArray(sessionInfoRaw)) {
    const infoObj = sessionInfoRaw as Record<string, unknown>;
    const nestedPeriod = getRowFieldByLowerName(infoObj, PERIOD_FIELDS);
    if (nestedPeriod) {
      const key = extractPeriodKey(nestedPeriod.value);
      if (key) return key;
    }
  }

  return null;
}

function computeComplianceFromRows(rows: Record<string, unknown>[]): number | null {
  if (rows.length === 0) return null;

  // 0. WHO Hand Hygiene nested session opportunities or HR+HW summary counts
  let hhCompliant = 0;
  let hhTotal = 0;
  for (const row of rows) {
    const hh = tallyHandHygieneRow(row);
    if (hh) {
      hhCompliant += hh.compliant;
      hhTotal += hh.total;
    }
  }
  if (hhTotal > 0) {
    return roundPct((hhCompliant / hhTotal) * 100);
  }

  // 1. Direct percentage / compliance column
  const directVals: number[] = [];
  for (const row of rows) {
    const field = getRowFieldByLowerName(row, COMPLIANCE_FIELD_PRIORITY);
    if (field) {
      const num = toFiniteNumber(field.value);
      if (num !== null) {
        directVals.push(num);
      }
    }
  }
  if (directVals.length > 0) {
    const avg = directVals.reduce((s, v) => s + v, 0) / directVals.length;
    return roundPct(avg);
  }

  // 2. Numerator / denominator aggregation
  let numSum = 0;
  let denSum = 0;
  for (const row of rows) {
    const numField = getRowFieldByLowerName(row, NUMERATOR_FIELDS);
    const denField = getRowFieldByLowerName(row, DENOMINATOR_FIELDS);
    if (numField && denField) {
      const n = toFiniteNumber(numField.value);
      const d = toFiniteNumber(denField.value);
      if (n !== null && d !== null && d > 0) {
        numSum += n;
        denSum += d;
      }
    }
  }
  if (denSum > 0) {
    return roundPct((numSum / denSum) * 100);
  }

  // 3. Boolean / WHO action compliance observation rows (e.g., compliant = 1/0, action = HR/HW/missed)
  let boolCompliant = 0;
  let boolTotal = 0;
  for (const row of rows) {
    const flagField = getRowFieldByLowerName(row, [
      'is_compliant',
      'iscompliant',
      'compliant',
      'passed',
      'adherent',
      'hh_action',
      'hand_hygiene_action',
      'action',
      'status',
    ]);
    if (flagField) {
      const b = toBooleanCompliance(flagField.value);
      if (b !== null) {
        boolTotal++;
        if (b) boolCompliant++;
      }
    }
  }
  if (boolTotal > 0) {
    return roundPct((boolCompliant / boolTotal) * 100);
  }

  return null;
}

function extractFromRowArray(
  rows: Record<string, unknown>[],
  targetPeriod?: string
): DiscoveredIndicator[] {
  const results: DiscoveredIndicator[] = [];
  if (rows.length === 0) return results;

  // Check if rows contain embedded JSON snapshot payloads (like another app's single-row state table)
  if (rows.length <= 5) {
    for (const row of rows) {
      const jsonField = getRowFieldByLowerName(row, [
        'payload',
        'state',
        'data',
        'data_json',
        'json',
        'content',
      ]);
      if (jsonField && typeof jsonField.value === 'string') {
        const trimmed = jsonField.value.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed) as unknown;
            const nested = extractIndicatorsFromData(parsed, targetPeriod);
            if (nested.length > 0) {
              return nested;
            }
          } catch {
            // Not JSON, continue scanning columns
          }
        }
      }
    }
  }

  // Filter rows by targetPeriod when period columns exist
  const rowsWithPeriod = rows.map((row) => ({
    row,
    periodKey: getRowPeriodKey(row),
  }));

  const hasAnyPeriod = rowsWithPeriod.some((r) => r.periodKey !== null);
  let activeRows = rows;
  let matchedPeriod: string | null = null;

  if (hasAnyPeriod) {
    if (targetPeriod) {
      const exact = rowsWithPeriod.filter((r) => r.periodKey === targetPeriod);
      if (exact.length > 0) {
        activeRows = exact.map((r) => r.row);
        matchedPeriod = targetPeriod;
      }
    }
    if (matchedPeriod === null) {
      const sortedPeriods = Array.from(
        new Set(rowsWithPeriod.map((r) => r.periodKey).filter((p): p is string => p !== null))
      ).sort();
      const latest = sortedPeriods[sortedPeriods.length - 1] || null;
      if (latest) {
        activeRows = rowsWithPeriod.filter((r) => r.periodKey === latest).map((r) => r.row);
        matchedPeriod = latest;
      }
    }
  }

  // Group rows by indicator identifier so multi-KPI tables/apps expose each KPI separately
  const grouped = new Map<string, { label: string; rows: Record<string, unknown>[] }>();
  for (const row of activeRows) {
    const keyField = getRowFieldByLowerName(row, INDICATOR_KEY_FIELDS);
    if (!keyField) continue;
    const rawKey = String(keyField.value).trim();
    if (!rawKey) continue;

    const labelField = getRowFieldByLowerName(row, INDICATOR_LABEL_FIELDS);
    const labelStr = labelField ? String(labelField.value).trim() : rawKey;
    const combinedLabel =
      labelStr !== rawKey && rawKey.length <= 24 ? `[${rawKey}] ${labelStr}` : labelStr;

    const existing = grouped.get(rawKey);
    if (existing) {
      existing.rows.push(row);
    } else {
      grouped.set(rawKey, { label: combinedLabel, rows: [row] });
    }
  }

  // Always compute overall aggregate compliance first so single-KPI observation apps put it first
  const overallPct = computeComplianceFromRows(activeRows);
  const perGroupResults: DiscoveredIndicator[] = [];

  for (const [groupKey, group] of grouped.entries()) {
    const pct = computeComplianceFromRows(group.rows);
    if (pct !== null) {
      perGroupResults.push({
        key: `row:${groupKey}`,
        label: group.label,
        value: pct,
        matchedPeriod,
      });
    }
  }

  if (overallPct !== null && (perGroupResults.length === 0 || perGroupResults.length > 1)) {
    results.push({
      key: 'summary:overall',
      label: 'نسبة الالتزام النهائية الإجمالية للمصدر',
      value: overallPct,
      matchedPeriod,
    });
  }
  results.push(...perGroupResults);

  return results;
}

function walkNestedObject(
  obj: unknown,
  prefix: string,
  depth: number,
  out: DiscoveredIndicator[],
  targetPeriod?: string
): void {
  if (depth > 4 || out.length >= 120 || !obj || typeof obj !== 'object') return;

  if (Array.isArray(obj)) {
    const objectRows = obj.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    );
    if (objectRows.length > 0) {
      const fromArr = extractFromRowArray(objectRows, targetPeriod);
      for (const item of fromArr) {
        if (out.length < 120) {
          out.push({
            ...item,
            key: prefix ? `${prefix}.${item.key}` : item.key,
          });
        }
      }
    }
    return;
  }

  const record = obj as Record<string, unknown>;
  const snap = extractFromSnapshotObject(record, targetPeriod);
  if (snap.length > 0) {
    for (const item of snap) {
      if (out.length < 120) out.push(item);
    }
    return;
  }

  for (const [key, value] of Object.entries(record)) {
    if (out.length >= 120) break;
    const nextPath = prefix ? `${prefix}.${key}` : key;
    const lowKey = key.toLowerCase();

    // Skip metadata numbers like status codes, counts, versions, timestamps
    if (
      ['version', 'status', 'code', 'id', 'year', 'month', 'day', 'timestamp', 'total_rows'].includes(
        lowKey
      )
    ) {
      continue;
    }

    const num = toFiniteNumber(value);
    if (num !== null && typeof value !== 'boolean') {
      out.push({
        key: `path:${nextPath}`,
        label: nextPath,
        value: roundPct(num),
        matchedPeriod: null,
      });
    } else if (value && typeof value === 'object') {
      walkNestedObject(value, nextPath, depth + 1, out, targetPeriod);
    }
  }
}

export function extractIndicatorsFromData(
  data: unknown,
  targetPeriod?: string
): DiscoveredIndicator[] {
  if (!data || typeof data !== 'object') return [];

  // Unwrap common API envelope `{ data: ... }` or `{ result: ... }`
  const root = data as Record<string, unknown>;
  const candidates: DiscoveredIndicator[] = [];

  if (Array.isArray(data)) {
    const rows = data.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    );
    return extractFromRowArray(rows, targetPeriod);
  }

  // 1. Direct snapshot object `{ kpis, records }`
  const directSnap = extractFromSnapshotObject(root, targetPeriod);
  if (directSnap.length > 0) return directSnap;

  // 2. Unwrap `.data` if it contains snapshot or array
  if (root.data && typeof root.data === 'object') {
    const inner = extractIndicatorsFromData(root.data, targetPeriod);
    if (inner.length > 0) return inner;
  }

  // 3. Common array container keys
  for (const arrKey of ['indicators', 'kpis', 'metrics', 'items', 'rows', 'results', 'records']) {
    const maybeArr = root[arrKey];
    if (Array.isArray(maybeArr)) {
      const rows = maybeArr.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object' && !Array.isArray(item)
      );
      const extracted = extractFromRowArray(rows, targetPeriod);
      if (extracted.length > 0) return extracted;
    }
  }

  // 4. Generic nested JSON walk
  walkNestedObject(root, '', 0, candidates, targetPeriod);

  // Deduplicate by key and prioritize compliance-like keys first
  const seen = new Set<string>();
  const unique = candidates.filter((item) => {
    if (seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });

  unique.sort((a, b) => {
    const aScore = COMPLIANCE_FIELD_PRIORITY.some((k) => a.key.toLowerCase().includes(k)) ? 0 : 1;
    const bScore = COMPLIANCE_FIELD_PRIORITY.some((k) => b.key.toLowerCase().includes(k)) ? 0 : 1;
    return aScore - bScore;
  });

  return unique;
}

async function fetchExternalAppIndicators(
  rawAppUrl: string,
  period?: string
): Promise<
  | {
      ok: true;
      resolvedUrl: string;
      indicators: DiscoveredIndicator[];
    }
  | { ok: false; error: string; authRequired?: boolean; suggestTurso?: boolean }
> {
  const effectivePeriod = period && PERIOD_REGEX.test(period) ? period : undefined;
  const substitutedUrl = effectivePeriod
    ? rawAppUrl.trim().replace(/\{period\}/gi, encodeURIComponent(effectivePeriod))
    : rawAppUrl.trim();

  let validatedOrigin: string;
  try {
    const parsed = await assertSafeExternalUrl(substitutedUrl);
    validatedOrigin = parsed.origin;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'رابط التطبيق الخارجي غير صالح.',
    };
  }

  const direct = await fetchJsonSafely(substitutedUrl);
  if (direct.ok) {
    const indicators = extractIndicatorsFromData(direct.data, effectivePeriod);
    if (indicators.length === 0) {
      return {
        ok: false,
        error: 'تم الوصول للرابط لكن لم يتم العثور على نسب التزام رقمية داخل البيانات.',
      };
    }
    return { ok: true, resolvedUrl: direct.finalUrl, indicators };
  }

  if (direct.httpStatus === 401 || direct.httpStatus === 403) {
    return {
      ok: false,
      authRequired: true,
      suggestTurso: true,
      error:
        'هذا التطبيق محمي بتسجيل دخول ولا يسمح بقراءة بياناته عبر الرابط مباشرة بدون صلاحية. إذا كان التطبيق مشتركاً معك في نفس قاعدة بيانات Turso، استخدم خيار «قاعدة Turso المشتركة» لجلب النسبة تلقائياً.',
    };
  }

  // If user pasted the root web app URL (HTML), probe standard same-origin JSON API routes in parallel
  if (direct.isHtml) {
    const probeResults = await Promise.all(
      COMMON_API_ENDPOINTS.map(async (endpoint) => {
        const candidateUrl = `${validatedOrigin}${endpoint}`;
        const attempt = await fetchJsonSafely(candidateUrl, PROBE_TIMEOUT_MS);
        return { endpoint, candidateUrl, attempt };
      })
    );

    for (const { attempt } of probeResults) {
      if (attempt.ok) {
        const indicators = extractIndicatorsFromData(attempt.data, effectivePeriod);
        if (indicators.length > 0) {
          return { ok: true, resolvedUrl: attempt.finalUrl, indicators };
        }
      }
    }

    const authHit = probeResults.find(
      ({ attempt }) => !attempt.ok && (attempt.httpStatus === 401 || attempt.httpStatus === 403)
    );
    if (authHit) {
      return {
        ok: false,
        authRequired: true,
        suggestTurso: true,
        error:
          'تم اكتشاف واجهة البيانات داخل هذا التطبيق، لكنها محمية بتسجيل دخول (401) ولا تقبل القراءة العامة عبر الرابط. للربط المباشر والتلقائي بدون تسجيل دخول، اختر «قاعدة Turso المشتركة» أدناه.',
      };
    }

    return {
      ok: false,
      suggestTurso: true,
      error:
        'الرابط يفتح واجهة ويب (HTML) بدون نقطة API عامة للبيانات. أدخل رابط الـ API بصيغة JSON مباشرة، أو اختر الربط عبر «قاعدة Turso المشتركة».',
    };
  }

  return { ok: false, error: direct.error };
}

export async function listSharedTursoTables(): Promise<
  { ok: true; tables: string[] } | { ok: false; error: string }
> {
  const client = getTursoClient();
  if (!client) {
    return {
      ok: false,
      error: 'متغيرات قاعدة بيانات Turso غير مفعّلة على الخادم.',
    };
  }

  try {
    const res = await client.execute(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'kpi_app_state' ORDER BY name ASC`
    );
    const tables = res.rows
      .map((r) => String(r.name ?? '').trim())
      .filter((name) => TABLE_NAME_REGEX.test(name));
    return { ok: true, tables };
  } catch {
    return { ok: false, error: 'تعذر قراءة قائمة الجداول من قاعدة بيانات Turso.' };
  }
}

async function fetchSharedTursoTableIndicators(
  tableName: string,
  period?: string
): Promise<{ ok: true; indicators: DiscoveredIndicator[] } | { ok: false; error: string }> {
  const trimmedTable = tableName.trim();
  if (!TABLE_NAME_REGEX.test(trimmedTable)) {
    return { ok: false, error: 'اسم الجدول غير صالح.' };
  }

  const tablesRes = await listSharedTursoTables();
  if (!tablesRes.ok) {
    return { ok: false, error: tablesRes.error };
  }
  if (!tablesRes.tables.includes(trimmedTable)) {
    return { ok: false, error: 'الجدول المحدد غير موجود في قاعدة بيانات Turso.' };
  }

  const client = getTursoClient();
  if (!client) {
    return { ok: false, error: 'متغيرات قاعدة بيانات Turso غير مفعّلة.' };
  }

  try {
    // Allowlisted table identifier strictly verified against sqlite_master + regex; fetch newest rows first
    let queryRes;
    try {
      queryRes = await client.execute(
        `SELECT * FROM "${trimmedTable}" ORDER BY rowid DESC LIMIT ${MAX_TURSO_ROWS_PER_TABLE}`
      );
    } catch {
      queryRes = await client.execute(
        `SELECT * FROM "${trimmedTable}" LIMIT ${MAX_TURSO_ROWS_PER_TABLE}`
      );
    }
    const plainRows: Record<string, unknown>[] = queryRes.rows.map((row) => {
      const obj: Record<string, unknown> = {};
      for (const col of queryRes.columns) {
        obj[col] = (row as Record<string, unknown>)[col];
      }
      return obj;
    });

    const effectivePeriod = period && PERIOD_REGEX.test(period) ? period : undefined;
    const indicators = extractFromRowArray(plainRows, effectivePeriod);
    if (indicators.length === 0) {
      return {
        ok: false,
        error: 'تمت قراءة الجدول لكن لم يتم العثور على أعمدة نسبة التزام رقمية قابلة للاستخراج.',
      };
    }

    return { ok: true, indicators };
  } catch {
    return { ok: false, error: 'تعذر قراءة بيانات الجدول من قاعدة بيانات Turso.' };
  }
}

export async function inspectExternalSource(rawBody: unknown): Promise<InspectResult> {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, status: 400, error: 'بيانات الطلب غير صالحة.' };
  }

  const body = rawBody as Record<string, unknown>;
  const mode = body.mode;
  const period = typeof body.period === 'string' ? body.period.trim() : undefined;

  if (mode === 'turso_tables') {
    const listed = await listSharedTursoTables();
    if (!listed.ok) {
      return {
        ok: false,
        status: isTursoConfigured() ? 502 : 503,
        error: listed.error,
        tursoConfigured: isTursoConfigured(),
      };
    }
    return {
      ok: true,
      status: 200,
      tables: listed.tables,
      tursoConfigured: true,
    };
  }

  if (mode === 'turso_table') {
    const tableName = typeof body.tableName === 'string' ? body.tableName : '';
    const fetched = await fetchSharedTursoTableIndicators(tableName, period);
    if (!fetched.ok) {
      return { ok: false, status: 400, error: fetched.error };
    }
    return {
      ok: true,
      status: 200,
      indicators: fetched.indicators,
      tursoConfigured: true,
    };
  }

  if (mode === 'url') {
    const appUrl = typeof body.appUrl === 'string' ? body.appUrl : '';
    const fetched = await fetchExternalAppIndicators(appUrl, period);
    if (!fetched.ok) {
      return {
        ok: false,
        status: 400,
        error: fetched.error,
        authRequired: fetched.authRequired,
        suggestTurso: fetched.suggestTurso,
      };
    }
    return {
      ok: true,
      status: 200,
      resolvedUrl: fetched.resolvedUrl,
      indicators: fetched.indicators,
    };
  }

  return { ok: false, status: 400, error: 'نوع الفحص غير مدعوم.' };
}

function matchIndicator(
  indicators: DiscoveredIndicator[],
  requestedKey: string
): DiscoveredIndicator | null {
  const exact = indicators.find((i) => i.key === requestedKey);
  if (exact) return exact;

  const normalized = requestedKey.trim().toLowerCase();
  const fuzzy = indicators.find(
    (i) =>
      i.key.toLowerCase() === normalized ||
      i.key.toLowerCase().endsWith(`:${normalized}`) ||
      i.key.toLowerCase().endsWith(`.${normalized}`) ||
      i.label.toLowerCase() === normalized
  );
  return fuzzy || null;
}

export async function syncExternalSources(rawBody: unknown): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { status: 400, body: { error: 'بيانات طلب المزامنة غير صالحة.' } };
  }

  const body = rawBody as Record<string, unknown>;
  const period = typeof body.period === 'string' ? body.period.trim() : '';
  if (!PERIOD_REGEX.test(period)) {
    return { status: 400, body: { error: 'صيغة الشهر المطلوب غير صالحة (YYYY-MM).' } };
  }

  if (!Array.isArray(body.targets) || body.targets.length === 0) {
    return { status: 400, body: { error: 'لا توجد مؤشرات مرتبطة للمزامنة.' } };
  }
  if (body.targets.length > 100) {
    return { status: 400, body: { error: 'تجاوز عدد المؤشرات الحد الأقصى للمزامنة.' } };
  }

  const urlCache = new Map<
    string,
    Promise<
      | { ok: true; resolvedUrl: string; indicators: DiscoveredIndicator[] }
      | { ok: false; error: string }
    >
  >();
  const tableCache = new Map<
    string,
    Promise<{ ok: true; indicators: DiscoveredIndicator[] } | { ok: false; error: string }>
  >();

  const results: SyncItemResult[] = [];

  for (const rawTarget of body.targets) {
    if (!rawTarget || typeof rawTarget !== 'object' || Array.isArray(rawTarget)) {
      continue;
    }
    const target = rawTarget as Record<string, unknown>;
    const kpiId = typeof target.kpiId === 'string' ? target.kpiId.trim() : '';
    const source = target.source as ExternalSourceConfig | undefined;
    if (!kpiId || !source || typeof source !== 'object') {
      continue;
    }

    if (source.type === 'url' && typeof source.appUrl === 'string' && source.appUrl.trim()) {
      const cacheKey = source.appUrl.trim();
      let promise = urlCache.get(cacheKey);
      if (!promise) {
        promise = fetchExternalAppIndicators(cacheKey, period);
        urlCache.set(cacheKey, promise);
      }
      const fetched = await promise;
      if (!fetched.ok) {
        results.push({ kpiId, ok: false, error: fetched.error });
        continue;
      }
      const matched = matchIndicator(fetched.indicators, source.indicatorKey || '');
      if (!matched) {
        results.push({
          kpiId,
          ok: false,
          error: 'لم يتم العثور على المؤشر المحدد داخل بيانات الرابط الخارجي.',
        });
        continue;
      }
      results.push({
        kpiId,
        ok: true,
        value: matched.value,
        matchedPeriod: matched.matchedPeriod,
        indicatorLabel: matched.label,
      });
    } else if (
      source.type === 'turso_table' &&
      typeof source.tableName === 'string' &&
      source.tableName.trim()
    ) {
      const cacheKey = source.tableName.trim();
      let promise = tableCache.get(cacheKey);
      if (!promise) {
        promise = fetchSharedTursoTableIndicators(cacheKey, period);
        tableCache.set(cacheKey, promise);
      }
      const fetched = await promise;
      if (!fetched.ok) {
        results.push({ kpiId, ok: false, error: fetched.error });
        continue;
      }
      const matched = matchIndicator(fetched.indicators, source.indicatorKey || '');
      if (!matched) {
        results.push({
          kpiId,
          ok: false,
          error: 'لم يتم العثور على المؤشر المحدد داخل جدول Turso.',
        });
        continue;
      }
      results.push({
        kpiId,
        ok: true,
        value: matched.value,
        matchedPeriod: matched.matchedPeriod,
        indicatorLabel: matched.label,
      });
    } else {
      results.push({ kpiId, ok: false, error: 'إعدادات المصدر الخارجي غير مكتملة.' });
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      period,
      results,
      uniqueSourcesFetched: urlCache.size + tableCache.size,
    },
  };
}
