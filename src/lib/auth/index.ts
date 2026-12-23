import "server-only";
import { resolveAuthConfig, type AuthConfig } from "@/lib/env";
import { createLocalAuthAdapter } from "./local";
import { createSupabaseAuthAdapter } from "./supabase";
import type { AuthAdapter, AuthProviderName } from "./types";

export function getAuthConfigOrThrow(): AuthConfig {
  return resolveAuthConfig();
}

export function getAuthAdapter(): AuthAdapter {
  const config = resolveAuthConfig();
  if (config.provider === "supabase") return createSupabaseAuthAdapter(config);
  return createLocalAuthAdapter(config);
}

export function getConfiguredProvider(): AuthProviderName | null {
  try {
    return resolveAuthConfig().provider;
  } catch {
    return null;
  }
}

export function isAuthConfigError(error: unknown): error is Error & { code: string } {
  return error instanceof Error && error.name === "AuthConfigError";
}
