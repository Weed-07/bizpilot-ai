import "server-only";

export class AuthConfigError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AuthConfigError";
    this.code = code;
  }
}

export type SupabaseAuthConfig = {
  provider: "supabase";
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey?: string;
  databaseUrl: string;
  appUrl: string;
};

export type LocalAuthConfig = {
  provider: "local";
  databaseUrl: string;
  authSecret: string;
  appUrl: string;
};

export type AuthConfig = SupabaseAuthConfig | LocalAuthConfig;

const CONFIG_MESSAGE =
  "Authentication is not configured. Add Supabase environment variables, or set AUTH_PROVIDER=local with DATABASE_URL and AUTH_SECRET.";

function read(name: string): string | undefined {
  const raw = process.env[name];
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getAppUrl(): string {
  const configured = read("NEXT_PUBLIC_APP_URL");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("bad protocol");
      return parsed.origin;
    } catch {
      throw new AuthConfigError("invalid_app_url", "NEXT_PUBLIC_APP_URL must be a valid http(s) URL.");
    }
  }
  if (process.env.NODE_ENV !== "production") {
    return "http://localhost:3000";
  }
  throw new AuthConfigError("missing_app_url", "NEXT_PUBLIC_APP_URL is required in production.");
}

function requireDatabaseUrl(): string {
  const databaseUrl = read("DATABASE_URL");
  if (!databaseUrl) {
    throw new AuthConfigError(
      "missing_database_url",
      "DATABASE_URL is required. Connect as the non-owner bizpilot_app role so RLS is enforced.",
    );
  }
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    throw new AuthConfigError("invalid_database_url", "DATABASE_URL must be a PostgreSQL connection string.");
  }
  return databaseUrl;
}

/**
 * Provider selection is intentionally strict:
 * - Supabase wins whenever both public Supabase variables are present.
 * - A partial Supabase configuration is an error, never a silent local fallback.
 * - Local auth requires an explicit AUTH_PROVIDER=local, DATABASE_URL and a 32+ char AUTH_SECRET.
 * - If neither is configured, callers receive AuthConfigError (no demo fallback login).
 */
export function resolveAuthConfig(): AuthConfig {
  const supabaseUrl = read("NEXT_PUBLIC_SUPABASE_URL");
  const supabaseAnonKey = read("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const databaseUrl = read("DATABASE_URL");
  const appUrl = getAppUrl();

  if (supabaseUrl || supabaseAnonKey) {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new AuthConfigError(
        "partial_supabase_config",
        "Supabase auth requires both NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      );
    }
    try {
      const parsed = new URL(supabaseUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("bad protocol");
    } catch {
      throw new AuthConfigError("invalid_supabase_url", "NEXT_PUBLIC_SUPABASE_URL must be a valid URL.");
    }
    if (supabaseAnonKey.length < 20) {
      throw new AuthConfigError("invalid_supabase_key", "NEXT_PUBLIC_SUPABASE_ANON_KEY looks invalid.");
    }
    return {
      provider: "supabase",
      supabaseUrl,
      supabaseAnonKey,
      serviceRoleKey: read("SUPABASE_SERVICE_ROLE_KEY"),
      databaseUrl: databaseUrl ?? requireDatabaseUrl(),
      appUrl,
    };
  }

  if (read("AUTH_PROVIDER") === "local") {
    if (!databaseUrl) {
      throw new AuthConfigError(
        "missing_database_url",
        "DATABASE_URL is required for local authentication.",
      );
    }
    if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
      throw new AuthConfigError("invalid_database_url", "DATABASE_URL must be a PostgreSQL connection string.");
    }
    const authSecret = read("AUTH_SECRET");
    if (!authSecret || authSecret.length < 32) {
      throw new AuthConfigError(
        "missing_auth_secret",
        "AUTH_SECRET must be set to a random value of at least 32 characters for local authentication.",
      );
    }
    return { provider: "local", databaseUrl, authSecret, appUrl };
  }

  throw new AuthConfigError("not_configured", CONFIG_MESSAGE);
}

export function isAuthConfigured(): boolean {
  try {
    resolveAuthConfig();
    return true;
  } catch {
    return false;
  }
}

export function getDatabaseSslSetting(): false | "require" | { rejectUnauthorized: false } {
  const setting = read("DATABASE_SSL")?.toLowerCase();
  if (setting === "disable" || setting === "false") return false;
  if (setting === "no-verify") return { rejectUnauthorized: false };
  return "require";
}
