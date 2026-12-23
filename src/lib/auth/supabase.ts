import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { AuthError, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { withUserContext } from "@/lib/db/tenant";
import type { SupabaseAuthConfig } from "@/lib/env";
import type {
  AuthAdapter,
  AuthFailure,
  AuthResult,
  AuthUser,
  SessionInfo,
} from "./types";

type UserRow = {
  id: string;
  email: string;
  email_verified_at: string | Date | null;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  locale: string;
  timezone: string;
};

async function getSupabaseServerClient(config: SupabaseAuthConfig) {
  const cookieStore = await cookies();
  return createServerClient(config.supabaseUrl, config.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. middleware.ts refreshes the session.
        }
      },
    },
  });
}

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    emailVerified: Boolean(row.email_verified_at),
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    phone: row.phone,
    locale: row.locale,
    timezone: row.timezone,
  };
}

function providerFullName(user: User): string {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const candidate = meta?.full_name ?? meta?.name;
  if (typeof candidate === "string" && candidate.trim().length > 0) return candidate.trim().slice(0, 160);
  return (user.email ?? "New user").split("@")[0].slice(0, 160);
}

async function syncProfileFromAuthUser(user: User): Promise<AuthUser> {
  if (!user.email) throw new Error("Auth user has no email address");
  const fullName = providerFullName(user);
  const verified = Boolean(user.email_confirmed_at);
  return withUserContext(user.id, async (tx) => {
    await tx`
      select public.ensure_current_user(
        ${user.email!}::text,
        ${fullName}::text,
        ${verified}::boolean
      )
    `;
    const rows = await tx<UserRow[]>`
      select id, email, email_verified_at, full_name, avatar_url, phone, locale, timezone
      from public.users
      where id = ${user.id}::uuid
      limit 1
    `;
    const row = rows[0];
    if (!row) throw new Error("Profile row was not created");
    return toAuthUser(row);
  });
}

function mapProviderError(error: AuthError): AuthFailure {
  const code = error.code ?? "";
  if (code === "invalid_credentials") {
    return { ok: false, code, message: "Email or password is incorrect." };
  }
  if (code === "email_not_confirmed") {
    return {
      ok: false,
      code: "email_not_verified",
      message: "Verify your email address before signing in.",
    };
  }
  if (code === "user_already_exists" || code === "email_exists") {
    return {
      ok: false,
      code,
      message: "An account with this email already exists. Try signing in.",
      fieldErrors: { email: "An account with this email already exists." },
    };
  }
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit") {
    return {
      ok: false,
      code: "rate_limited",
      message: "Too many email requests. Please wait a few minutes and try again.",
    };
  }
  if (code === "weak_password") {
    return { ok: false, code, message: "Choose a stronger password and try again." };
  }
  if (code === "same_password") {
    return { ok: false, code, message: "Choose a password you have not used before." };
  }
  if (code === "session_not_found" || code === "bad_code_verifier") {
    return {
      ok: false,
      code: "invalid_session",
      message: "This link or session has expired. Please start again.",
    };
  }
  return {
    ok: false,
    code: code || "auth_error",
    message: "We could not complete that request. Please try again.",
  };
}

export function createSupabaseAuthAdapter(config: SupabaseAuthConfig): AuthAdapter {
  const callbackUrl = (next: string) =>
    `${config.appUrl}/auth/callback?next=${encodeURIComponent(next)}`;

  return {
    provider: "supabase",

    async signUp({ fullName, email, password }) {
      const supabase = await getSupabaseServerClient(config);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
          emailRedirectTo: callbackUrl("/onboarding"),
        },
      });
      if (error) return mapProviderError(error);
      if (!data.user) {
        return { ok: false, message: "We could not create your account. Please try again." };
      }
      if (data.user.identities && data.user.identities.length === 0) {
        return {
          ok: false,
          code: "email_exists",
          message: "An account with this email already exists. Try signing in.",
          fieldErrors: { email: "An account with this email already exists." },
        };
      }
      // Do not leave an auto-confirmed session signed in from a signup action;
      // the user signs in explicitly after the verification step.
      if (data.session) {
        await supabase.auth.signOut({ scope: "local" });
      }
      return {
        ok: true,
        email,
        message: "Check your email to verify your account, then sign in.",
      };
    },

    async signIn({ email, password }) {
      const supabase = await getSupabaseServerClient(config);
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return mapProviderError(error);
      if (!data.user) return { ok: false, message: "Email or password is incorrect." };
      if (!data.user.email_confirmed_at) {
        await supabase.auth.signOut({ scope: "local" });
        return {
          ok: false,
          code: "email_not_verified",
          message: "Verify your email address before signing in.",
        };
      }
      try {
        const user = await syncProfileFromAuthUser(data.user);
        return { ok: true, message: "Signed in.", user };
      } catch {
        return {
          ok: false,
          code: "profile_sync_failed",
          message: "Signed in, but we could not load your profile. Check the database connection and try again.",
        };
      }
    },

    async signOut() {
      const supabase = await getSupabaseServerClient(config);
      await supabase.auth.signOut({ scope: "local" });
    },

    async getCurrentUser() {
      const supabase = await getSupabaseServerClient(config);
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return null;
      return syncProfileFromAuthUser(data.user);
    },

    async requestPasswordReset(email) {
      const supabase = await getSupabaseServerClient(config);
      try {
        await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: callbackUrl("/reset-password"),
        });
      } catch (error) {
        console.warn("[bizpilot:auth] password reset request failed", {
          message: error instanceof Error ? error.message : "unknown",
        });
      }
      return {
        ok: true,
        message: "If an account exists for that email, we sent a password reset link.",
      };
    },

    async resetPassword({ password }) {
      const supabase = await getSupabaseServerClient(config);
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        return {
          ok: false,
          code: "invalid_session",
          message: "This reset link is invalid or has expired. Request a new one.",
        };
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return mapProviderError(error);
      // Keep the user's other devices signed out, then end this recovery session.
      await supabase.auth.signOut({ scope: "others" });
      await supabase.auth.signOut({ scope: "local" });
      return { ok: true, message: "Password updated. Sign in with your new password." };
    },

    async isPasswordResetTokenValid() {
      // Supabase recovery links establish a session through /auth/callback;
      // validity is checked when the reset form is submitted.
      return false;
    },

    async verifyEmail() {
      return {
        ok: false,
        message: "Use the verification link from your email. It is handled by Supabase Auth.",
      };
    },

    async resendVerification(email) {
      const supabase = await getSupabaseServerClient(config);
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: callbackUrl("/onboarding") },
      });
      if (error) {
        const mapped = mapProviderError(error);
        if (mapped.code === "rate_limited") return mapped;
      }
      return {
        ok: true,
        message: "If that account still needs verification, a new link is on its way.",
      };
    },

    async changePassword({ newPassword }) {
      const supabase = await getSupabaseServerClient(config);
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        return { ok: false, code: "not_authenticated", message: "Your session has expired. Sign in again." };
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return mapProviderError(error);
      await supabase.auth.signOut({ scope: "others" });
      return { ok: true, message: "Password updated. Other sessions have been signed out." };
    },

    async listSessions(): Promise<SessionInfo[]> {
      // Supabase's anon client does not expose a session list. The profile page
      // shows provider-specific guidance and supports signing out other sessions.
      return [];
    },

    async revokeOtherSessions(): Promise<AuthResult> {
      const supabase = await getSupabaseServerClient(config);
      const { error } = await supabase.auth.signOut({ scope: "others" });
      if (error) return mapProviderError(error);
      return { ok: true, message: "Other sessions have been signed out." };
    },
  };
}
