import { createClient, Client } from '@libsql/client';

const STATE_ROW_ID = 'primary';

export interface PersistedAppPayload {
  kpis: unknown[];
  records: Record<string, Record<string, unknown>>;
  organization: Record<string, unknown>;
}

export interface CachedSnapshot {
  exists: boolean;
  data: PersistedAppPayload | null;
  version: number;
  updatedAt: string | null;
}

let tursoClient: Client | null = null;
let schemaInitialized = false;
let memoryCache: CachedSnapshot | null = null;

export function isTursoConfigured(): boolean {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  const token = process.env.TURSO_AUTH_TOKEN?.trim();
  return Boolean(url && token);
}

export function getTursoClient(): Client | null {
  if (!isTursoConfigured()) return null;
  if (!tursoClient) {
    tursoClient = createClient({
      url: process.env.TURSO_DATABASE_URL!.trim(),
      authToken: process.env.TURSO_AUTH_TOKEN!.trim(),
    });
  }
  return tursoClient;
}

async function ensureSchema(client: Client): Promise<void> {
  if (schemaInitialized) return;
  await client.execute(`
    CREATE TABLE IF NOT EXISTS kpi_app_state (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    )
  `);
  schemaInitialized = true;
}

function isSafeHttpUrlOrEmpty(val: unknown): boolean {
  if (val === undefined || val === null || val === '') return true;
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validatePayload(
  body: unknown
): { ok: true; data: PersistedAppPayload } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'صيغة البيانات غير صالحة.' };
  }

  const raw = body as Record<string, unknown>;

  if (!Array.isArray(raw.kpis)) {
    return { ok: false, error: 'قائمة المؤشرات غير صالحة.' };
  }
  if (raw.kpis.length > 500) {
    return { ok: false, error: 'تجاوز عدد المؤشرات الحد الأقصى المسموح به.' };
  }

  for (const item of raw.kpis) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'أحد عناصر المؤشرات غير صالح.' };
    }
    const kpi = item as Record<string, unknown>;
    if (
      typeof kpi.id !== 'string' ||
      kpi.id.trim().length === 0 ||
      kpi.id.length > 120 ||
      typeof kpi.name !== 'string' ||
      kpi.name.length > 300 ||
      typeof kpi.policyCode !== 'string' ||
      kpi.policyCode.length > 80
    ) {
      return { ok: false, error: 'بيانات أحد المؤشرات غير مكتملة أو غير صالحة.' };
    }

    if (
      kpi.receiveMode !== undefined &&
      kpi.receiveMode !== 'manual' &&
      kpi.receiveMode !== 'auto_push'
    ) {
      return { ok: false, error: 'وضع استقبال بيانات المؤشر غير صالح.' };
    }
    if (
      kpi.sourceAppName !== undefined &&
      (typeof kpi.sourceAppName !== 'string' || kpi.sourceAppName.length > 120)
    ) {
      return { ok: false, error: 'اسم التطبيق المصدر غير صالح.' };
    }
  }

  if (!raw.records || typeof raw.records !== 'object' || Array.isArray(raw.records)) {
    return { ok: false, error: 'سجلات القيم الشهرية غير صالحة.' };
  }

  const recordsObj = raw.records as Record<string, unknown>;
  const periodKeys = Object.keys(recordsObj);
  if (periodKeys.length > 240) {
    return { ok: false, error: 'تجاوز عدد الأشهر المسجلة الحد المسموح به.' };
  }

  for (const periodKey of periodKeys) {
    if (!/^\d{4}-\d{2}$/.test(periodKey)) {
      return { ok: false, error: 'صيغة مفتاح الشهر غير صالحة.' };
    }
    const monthMap = recordsObj[periodKey];
    if (!monthMap || typeof monthMap !== 'object' || Array.isArray(monthMap)) {
      return { ok: false, error: 'بيانات أحد الأشهر غير صالحة.' };
    }
    for (const entryVal of Object.values(monthMap as Record<string, unknown>)) {
      if (!entryVal || typeof entryVal !== 'object' || Array.isArray(entryVal)) {
        return { ok: false, error: 'أحد سجلات القيم الشهرية غير صالح.' };
      }
      const entry = entryVal as Record<string, unknown>;
      if (typeof entry.value !== 'number' || !Number.isFinite(entry.value)) {
        return { ok: false, error: 'قيمة أحد المؤشرات ليست رقماً صالحاً.' };
      }
    }
  }

  if (
    !raw.organization ||
    typeof raw.organization !== 'object' ||
    Array.isArray(raw.organization)
  ) {
    return { ok: false, error: 'بيانات ترويسة المستشفى غير صالحة.' };
  }

  const org = raw.organization as Record<string, unknown>;
  if (!isSafeHttpUrlOrEmpty(org.rightLogoUrl) || !isSafeHttpUrlOrEmpty(org.leftLogoUrl)) {
    return { ok: false, error: 'رابط الشعار يجب أن يكون رابط http أو https صالح.' };
  }

  return {
    ok: true,
    data: {
      kpis: raw.kpis,
      records: raw.records as Record<string, Record<string, unknown>>,
      organization: org,
    },
  };
}

export function getTursoStatusSnapshot() {
  return {
    configured: isTursoConfigured(),
    hasCache: memoryCache !== null,
    version: memoryCache?.version ?? null,
    updatedAt: memoryCache?.updatedAt ?? null,
  };
}

export async function getTursoState(_forceFresh = true): Promise<
  | { status: 503; body: Record<string, unknown> }
  | { status: 502; body: Record<string, unknown> }
  | { status: 200; etag: string; snapshot: CachedSnapshot }
> {
  const client = getTursoClient();
  if (!client) {
    return {
      status: 503,
      body: {
        configured: false,
        error:
          'لم يتم إعداد متغيرات قاعدة بيانات Turso (TURSO_DATABASE_URL و TURSO_AUTH_TOKEN).',
      },
    };
  }

  try {
    await ensureSchema(client);
    // Single primary-key lookup (1 row read) guarantees consistency across all serverless instances
    const result = await client.execute({
      sql: 'SELECT payload, version, updated_at FROM kpi_app_state WHERE id = ? LIMIT 1',
      args: [STATE_ROW_ID],
    });

    if (result.rows.length === 0) {
      memoryCache = {
        exists: false,
        data: null,
        version: 0,
        updatedAt: null,
      };
    } else {
      const row = result.rows[0];
      const rawPayload = String(row.payload ?? '');
      memoryCache = {
        exists: true,
        data: JSON.parse(rawPayload) as PersistedAppPayload,
        version: Number(row.version ?? 1),
        updatedAt: row.updated_at ? String(row.updated_at) : null,
      };
    }

    const etag = `"turso-v${memoryCache.version}-${memoryCache.updatedAt || 'empty'}"`;
    return {
      status: 200,
      etag,
      snapshot: memoryCache,
    };
  } catch {
    return {
      status: 502,
      body: {
        configured: true,
        error:
          'تعذر الاتصال بقاعدة بيانات Turso لاستعادة البيانات. تحقق من صلاحية الرابط والمفتاح.',
      },
    };
  }
}

export async function saveTursoState(
  rawBody: unknown,
  expectedVersion?: number
): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  const client = getTursoClient();
  if (!client) {
    return {
      status: 503,
      body: {
        configured: false,
        error:
          'لم يتم إعداد متغيرات قاعدة بيانات Turso (TURSO_DATABASE_URL و TURSO_AUTH_TOKEN).',
      },
    };
  }

  const validated = validatePayload(rawBody);
  if (!validated.ok) {
    return { status: 400, body: { error: validated.error } };
  }

  try {
    await ensureSchema(client);
    const now = new Date().toISOString();
    const serialized = JSON.stringify(validated.data);

    if (typeof expectedVersion === 'number' && expectedVersion > 0) {
      // Optimistic concurrency update: prevents parallel /api/ingest calls from clobbering each other
      const updateRes = await client.execute({
        sql: `
          UPDATE kpi_app_state
          SET payload = ?, version = version + 1, updated_at = ?
          WHERE id = ? AND version = ?
        `,
        args: [serialized, now, STATE_ROW_ID, expectedVersion],
      });

      if (updateRes.rowsAffected === 0) {
        return {
          status: 409,
          body: {
            conflict: true,
            error: 'تم تحديث البيانات من طلب آخر متزامن، جاري إعادة المحاولة تلقائياً.',
          },
        };
      }

      const nextVersion = expectedVersion + 1;
      memoryCache = {
        exists: true,
        data: validated.data,
        version: nextVersion,
        updatedAt: now,
      };

      return {
        status: 200,
        body: {
          ok: true,
          version: nextVersion,
          updatedAt: now,
        },
      };
    }

    const nextVersion = (memoryCache?.version ?? 0) + 1;

    await client.execute({
      sql: `
        INSERT INTO kpi_app_state (id, payload, version, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          payload = excluded.payload,
          version = kpi_app_state.version + 1,
          updated_at = excluded.updated_at
      `,
      args: [STATE_ROW_ID, serialized, nextVersion, now],
    });

    memoryCache = {
      exists: true,
      data: validated.data,
      version: nextVersion,
      updatedAt: now,
    };

    return {
      status: 200,
      body: {
        ok: true,
        version: memoryCache.version,
        updatedAt: now,
      },
    };
  } catch {
    return {
      status: 502,
      body: {
        error: 'تعذر حفظ البيانات على قاعدة بيانات Turso. يرجى المحاولة مرة أخرى.',
      },
    };
  }
}

export async function deleteTursoState(): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  const client = getTursoClient();
  if (!client) {
    return {
      status: 503,
      body: {
        configured: false,
        error:
          'لم يتم إعداد متغيرات قاعدة بيانات Turso (TURSO_DATABASE_URL و TURSO_AUTH_TOKEN).',
      },
    };
  }

  try {
    await ensureSchema(client);
    await client.execute({
      sql: 'DELETE FROM kpi_app_state WHERE id = ?',
      args: [STATE_ROW_ID],
    });

    memoryCache = {
      exists: false,
      data: null,
      version: 0,
      updatedAt: null,
    };

    return {
      status: 200,
      body: { ok: true },
    };
  } catch {
    return {
      status: 502,
      body: {
        error: 'تعذر حذف البيانات من قاعدة بيانات Turso.',
      },
    };
  }
}
