import {
  KpiDefinition,
  MonthlyRecordsMap,
  OrganizationSettings,
} from '../types/kpi';

export interface TursoAppState {
  kpis: KpiDefinition[];
  records: MonthlyRecordsMap;
  organization: OrganizationSettings;
}

export interface TursoLoadResult {
  configured: boolean;
  exists: boolean;
  notModified?: boolean;
  data: TursoAppState | null;
  version: number;
  updatedAt: string | null;
  error?: string;
}

export interface TursoMutationResult {
  ok: boolean;
  configured?: boolean;
  version?: number;
  updatedAt?: string;
  error?: string;
}

let lastKnownEtag: string | null = null;

export async function loadStateFromTurso(fresh = false): Promise<TursoLoadResult> {
  try {
    const headers: Record<string, string> = {};
    if (!fresh && lastKnownEtag) {
      headers['If-None-Match'] = lastKnownEtag;
    }

    const url = fresh ? '/api/turso/state?fresh=1' : '/api/turso/state';
    const response = await fetch(url, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });

    if (response.status === 304) {
      return {
        configured: true,
        exists: true,
        notModified: true,
        data: null,
        version: 0,
        updatedAt: null,
      };
    }

    const etag = response.headers.get('ETag');
    if (etag) {
      lastKnownEtag = etag;
    }

    const body = await response.json().catch(() => ({}));

    if (response.status === 503 && body.configured === false) {
      return {
        configured: false,
        exists: false,
        data: null,
        version: 0,
        updatedAt: null,
        error: body.error,
      };
    }

    if (!response.ok) {
      return {
        configured: true,
        exists: false,
        data: null,
        version: 0,
        updatedAt: null,
        error: body.error || 'تعذر تحميل البيانات من قاعدة بيانات Turso.',
      };
    }

    return {
      configured: Boolean(body.configured),
      exists: Boolean(body.exists),
      data: body.data ?? null,
      version: Number(body.version ?? 0),
      updatedAt: body.updatedAt ?? null,
    };
  } catch {
    return {
      configured: false,
      exists: false,
      data: null,
      version: 0,
      updatedAt: null,
      error: 'تعذر الاتصال بالخادم.',
    };
  }
}

export async function saveStateToTurso(state: TursoAppState): Promise<TursoMutationResult> {
  try {
    const response = await fetch('/api/turso/state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(state),
    });

    const body = await response.json().catch(() => ({}));

    if (response.status === 503 && body.configured === false) {
      return {
        ok: false,
        configured: false,
        error: body.error,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        error: body.error || 'تعذر حفظ البيانات على قاعدة بيانات Turso.',
      };
    }

    if (body.version && body.updatedAt) {
      lastKnownEtag = `"turso-v${body.version}-${body.updatedAt}"`;
    }

    return {
      ok: true,
      configured: true,
      version: body.version,
      updatedAt: body.updatedAt,
    };
  } catch {
    return {
      ok: false,
      configured: false,
      error: 'تعذر الاتصال بالخادم لحفظ البيانات.',
    };
  }
}

export async function deleteStateFromTurso(): Promise<TursoMutationResult> {
  try {
    const response = await fetch('/api/turso/state', {
      method: 'DELETE',
    });

    const body = await response.json().catch(() => ({}));

    if (response.status === 503 && body.configured === false) {
      return {
        ok: false,
        configured: false,
        error: body.error,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        error: body.error || 'تعذر حذف البيانات من قاعدة بيانات Turso.',
      };
    }

    lastKnownEtag = null;

    return {
      ok: true,
      configured: true,
    };
  } catch {
    return {
      ok: false,
      configured: false,
      error: 'تعذر الاتصال بالخادم لحذف البيانات.',
    };
  }
}
