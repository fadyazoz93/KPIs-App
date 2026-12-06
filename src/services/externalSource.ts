import { KpiExternalSource } from '../types/kpi';

export interface DiscoveredIndicatorOption {
  key: string;
  label: string;
  value: number;
  matchedPeriod: string | null;
}

export interface InspectExternalUrlResponse {
  ok: boolean;
  resolvedUrl?: string;
  indicators?: DiscoveredIndicatorOption[];
  error?: string;
  authRequired?: boolean;
  suggestTurso?: boolean;
}

export interface ListTursoTablesResponse {
  ok: boolean;
  tables?: string[];
  error?: string;
}

export interface SyncComplianceTarget {
  kpiId: string;
  source: KpiExternalSource;
}

export interface SyncComplianceItem {
  kpiId: string;
  ok: boolean;
  value?: number;
  matchedPeriod?: string | null;
  indicatorLabel?: string;
  error?: string;
}

export interface SyncComplianceResponse {
  ok: boolean;
  period?: string;
  results?: SyncComplianceItem[];
  uniqueSourcesFetched?: number;
  error?: string;
}

export async function inspectExternalAppUrl(
  appUrl: string,
  period?: string
): Promise<InspectExternalUrlResponse> {
  try {
    const res = await fetch('/api/external-source/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'url', appUrl, period }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      return {
        ok: false,
        error: body.error || 'تعذر فحص رابط التطبيق الخارجي.',
        authRequired: Boolean(body.authRequired),
        suggestTurso: Boolean(body.suggestTurso),
      };
    }
    return {
      ok: true,
      resolvedUrl: body.resolvedUrl,
      indicators: Array.isArray(body.indicators) ? body.indicators : [],
    };
  } catch {
    return {
      ok: false,
      error: 'تعذر الاتصال بالخادم لفحص الرابط الخارجي.',
    };
  }
}

export async function listSharedTursoTablesClient(): Promise<ListTursoTablesResponse> {
  try {
    const res = await fetch('/api/external-source/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'turso_tables' }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      return {
        ok: false,
        error: body.error || 'تعذر استعراض جداول قاعدة بيانات Turso.',
      };
    }
    return {
      ok: true,
      tables: Array.isArray(body.tables) ? body.tables : [],
    };
  } catch {
    return {
      ok: false,
      error: 'تعذر الاتصال بالخادم لقراءة جداول Turso.',
    };
  }
}

export async function inspectSharedTursoTable(
  tableName: string,
  period?: string
): Promise<InspectExternalUrlResponse> {
  try {
    const res = await fetch('/api/external-source/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'turso_table', tableName, period }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      return {
        ok: false,
        error: body.error || 'تعذر قراءة المؤشرات من الجدول المحدد.',
      };
    }
    return {
      ok: true,
      indicators: Array.isArray(body.indicators) ? body.indicators : [],
    };
  } catch {
    return {
      ok: false,
      error: 'تعذر الاتصال بالخادم لفحص جدول Turso.',
    };
  }
}

export async function syncExternalComplianceRates(
  period: string,
  targets: SyncComplianceTarget[]
): Promise<SyncComplianceResponse> {
  try {
    const res = await fetch('/api/external-source/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ period, targets }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      return {
        ok: false,
        error: body.error || 'تعذر جلب نسب الالتزام من المصادر الخارجية.',
      };
    }
    return {
      ok: true,
      period: body.period,
      results: Array.isArray(body.results) ? body.results : [],
      uniqueSourcesFetched: body.uniqueSourcesFetched,
    };
  } catch {
    return {
      ok: false,
      error: 'تعذر الاتصال بالخادم لجلب نسب الالتزام.',
    };
  }
}
