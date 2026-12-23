import "server-only";
import postgres from "postgres";
import { AuthConfigError, getDatabaseSslSetting } from "@/lib/env";

type SqlClient = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as { __bizpilotSql?: SqlClient };

export function getDbUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new AuthConfigError(
      "missing_database_url",
      "DATABASE_URL is required. Use the non-owner bizpilot_app database role.",
    );
  }
  return url;
}

/**
 * Server-only pooled connection. `prepare: false` keeps compatibility with
 * Supabase's transaction pooler. The connection role must be bizpilot_app
 * (NOSUPERUSER NOBYPASSRLS, not a table owner) so RLS is always enforced.
 */
export function getSql(): SqlClient {
  if (!globalForDb.__bizpilotSql) {
    globalForDb.__bizpilotSql = postgres(getDbUrl(), {
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
      ssl: getDatabaseSslSetting(),
      onnotice: () => {},
    });
  }
  return globalForDb.__bizpilotSql;
}

export type DbClient = SqlClient;
