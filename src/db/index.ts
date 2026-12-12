import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getSqlPort(): number {
  const parsedPort = Number(process.env.SQL_PORT);
  return Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5432;
}

export function isSqlConfigured(): boolean {
  return Boolean(
    (process.env.SQL_HOST ?? '').trim() &&
      (process.env.SQL_DB_NAME ?? '').trim(),
  );
}

/**
 * Checks whether the configured SQL endpoint is actually reachable.
 * For Cloud SQL unix sockets (SQL_HOST starting with `/`), verifies that
 * `.s.PGSQL.<port>` currently exists on disk so missing/restarting proxies fail fast without EPIPE/ENOENT spam.
 */
export function isCloudSqlSocketAvailable(): boolean {
  if (!isSqlConfigured()) return false;
  const host = (process.env.SQL_HOST ?? '').trim();
  if (host.startsWith('/')) {
    const socketPath = path.join(host, `.s.PGSQL.${getSqlPort()}`);
    try {
      return fs.existsSync(socketPath);
    } catch {
      return false;
    }
  }
  return true;
}

const TRANSIENT_PG_CODES = new Set([
  'ENOENT',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (starting up / proxy restarting)
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08006', // connection_failure
]);

export function isTransientPgError(err: unknown): boolean {
  const visited = new Set<unknown>();
  let current: unknown = err;
  let depth = 0;
  while (current && depth < 6 && !visited.has(current)) {
    visited.add(current);
    if (typeof current === 'object') {
      const rec = current as { code?: unknown; errno?: unknown; message?: unknown; cause?: unknown };
      const code = typeof rec.code === 'string' ? rec.code : '';
      const errno = typeof rec.errno === 'string' ? rec.errno : '';
      if (TRANSIENT_PG_CODES.has(code) || TRANSIENT_PG_CODES.has(errno)) {
        return true;
      }
      if (typeof rec.message === 'string') {
        const lower = rec.message.toLowerCase();
        if (
          lower.includes('connect enoent') ||
          lower.includes('econnrefused') ||
          lower.includes('econnreset') ||
          lower.includes('connection terminated unexpectedly') ||
          lower.includes('the database system is starting up') ||
          lower.includes('timeout exceeded when trying to connect')
        ) {
          return true;
        }
      }
      current = rec.cause;
    } else {
      break;
    }
    depth += 1;
  }
  return false;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      port: getSqlPort(),
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 5000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err) => {
      if (isTransientPgError(err)) {
        return;
      }
      console.warn('Idle SQL pool client warning:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

let schemaReadyPromise: Promise<boolean> | null = null;
let kvTableReady = false;

const CORE_SCHEMA_DDL = `
  CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    uid TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS lcw_api_profiles (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    encrypted_api_key TEXT NOT NULL,
    key_hash TEXT NOT NULL,
    masked_key TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    priority INTEGER NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'READY',
    daily_credit_limit INTEGER,
    remaining_credits INTEGER,
    used_credits INTEGER NOT NULL DEFAULT 0,
    requests_today INTEGER NOT NULL DEFAULT 0,
    usage_date TEXT NOT NULL DEFAULT '',
    total_response_time_ms INTEGER NOT NULL DEFAULT 0,
    response_count INTEGER NOT NULL DEFAULT 0,
    last_success_at TIMESTAMP,
    last_error TEXT,
    last_error_at TIMESTAMP,
    rate_limited_until TIMESTAMP,
    last_checked_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS lcw_control_config (
    id INTEGER PRIMARY KEY DEFAULT 1,
    selection_mode TEXT NOT NULL DEFAULT 'automatic',
    active_profile_id INTEGER REFERENCES lcw_api_profiles(id) ON DELETE SET NULL,
    sync_running BOOLEAN NOT NULL DEFAULT TRUE,
    refresh_interval_seconds INTEGER NOT NULL DEFAULT 30,
    max_requests_per_minute INTEGER NOT NULL DEFAULT 40,
    max_requests_per_hour INTEGER NOT NULL DEFAULT 1200,
    max_requests_per_day INTEGER NOT NULL DEFAULT 9000,
    daily_credit_reserve INTEGER NOT NULL DEFAULT 500,
    max_simultaneous_requests INTEGER NOT NULL DEFAULT 4,
    request_timeout_ms INTEGER NOT NULL DEFAULT 10000,
    retry_count INTEGER NOT NULL DEFAULT 2,
    retry_delay_ms INTEGER NOT NULL DEFAULT 1000,
    admin_preferences TEXT NOT NULL DEFAULT '{}',
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS lcw_activity_logs (
    id SERIAL PRIMARY KEY,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    profile_id INTEGER REFERENCES lcw_api_profiles(id) ON DELETE SET NULL,
    profile_name TEXT,
    actor TEXT,
    message TEXT NOT NULL,
    metadata TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS lcw_usage_stats (
    id SERIAL PRIMARY KEY,
    bucket_hour TEXT NOT NULL,
    profile_id INTEGER REFERENCES lcw_api_profiles(id) ON DELETE SET NULL,
    requests_count INTEGER NOT NULL DEFAULT 0,
    credits_consumed INTEGER NOT NULL DEFAULT 0,
    error_count INTEGER NOT NULL DEFAULT 0,
    total_latency_ms INTEGER NOT NULL DEFAULT 0,
    failover_count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS alarmview_kv_store (
    store_key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
`;

/**
 * Verifies or creates required PostgreSQL tables.
 * Uses read-only existence check first so restricted runtime users (e.g. Cloud SQL app user)
 * never trigger `permission denied for schema public`, and uses SQL_ADMIN_USER when DDL is needed.
 */
export async function ensurePostgresSchema(): Promise<boolean> {
  if (!isSqlConfigured() || !isCloudSqlSocketAvailable()) return false;
  if (schemaReadyPromise) return schemaReadyPromise;

  schemaReadyPromise = (async () => {
    try {
      const checkRes = await pool.query<{
        core_exists: string | null;
        kv_exists: string | null;
      }>(
        `SELECT to_regclass('public.lcw_control_config') AS core_exists,
                to_regclass('public.alarmview_kv_store') AS kv_exists`,
      );
      const coreExists = Boolean(checkRes.rows[0]?.core_exists);
      const kvExists = Boolean(checkRes.rows[0]?.kv_exists);
      if (coreExists && kvExists) {
        kvTableReady = true;
        return true;
      }

      const adminUser = (
        process.env.SQL_ADMIN_USER ||
        process.env.SQL_USER ||
        ''
      ).trim();
      const adminPassword =
        process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '';

      const ddlPool =
        adminUser && adminUser !== process.env.SQL_USER
          ? new Pool({
              host: process.env.SQL_HOST,
              port: getSqlPort(),
              user: adminUser,
              password: adminPassword,
              database: process.env.SQL_DB_NAME,
              max: 1,
              connectionTimeoutMillis: 5000,
            })
          : pool;

      try {
        await ddlPool.query(CORE_SCHEMA_DDL);
        if (ddlPool !== pool && process.env.SQL_USER) {
          await ddlPool
            .query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE alarmview_kv_store TO "${process.env.SQL_USER.replace(/"/g, '')}"`,
            )
            .catch(() => {});
        }
        kvTableReady = true;
        return true;
      } catch (err) {
        // If DDL failed transiently, clear schemaReadyPromise so we retry later
        if (isTransientPgError(err) || !coreExists) {
          schemaReadyPromise = null;
        }
        kvTableReady = kvExists;
        return coreExists;
      } finally {
        if (ddlPool !== pool) {
          await ddlPool.end().catch(() => {});
        }
      }
    } catch {
      schemaReadyPromise = null;
      return false;
    }
  })();

  return schemaReadyPromise;
}

export async function syncKvToPostgres(
  storeKey: string,
  payloadJson: string,
): Promise<void> {
  if (!isSqlConfigured() || !isCloudSqlSocketAvailable()) return;
  try {
    const schemaOk = await ensurePostgresSchema();
    if (!schemaOk || !kvTableReady) return;
    await pool.query(
      `INSERT INTO alarmview_kv_store (store_key, payload_json, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (store_key)
       DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = NOW()`,
      [storeKey, payloadJson],
    );
  } catch {
    // Silent fallback to local data/ directory
  }
}

export async function loadKvFromPostgres(
  storeKey: string,
): Promise<string | null> {
  if (!isSqlConfigured() || !isCloudSqlSocketAvailable()) return null;
  try {
    const schemaOk = await ensurePostgresSchema();
    if (!schemaOk || !kvTableReady) return null;
    const res = await pool.query<{ payload_json: string }>(
      `SELECT payload_json FROM alarmview_kv_store WHERE store_key = $1 LIMIT 1`,
      [storeKey],
    );
    return res.rows[0]?.payload_json ?? null;
  } catch {
    return null;
  }
}


