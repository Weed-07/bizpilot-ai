import "server-only";
import { cookies, headers } from "next/headers";
import { getSql } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/tenant";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  isEmailDeliveryConfigured,
  sendEmail,
} from "@/lib/email";
import type { LocalAuthConfig } from "@/lib/env";
import { hashPassword, verifyPassword } from "./password";
import {
  expiryFromNow,
  generateOpaqueToken,
  hashOpaqueToken,
  hashRateLimitKey,
  newId,
  RESET_TOKEN_TTL_MS,
  SESSION_COOKIE_NAME,
  SESSION_TTL_DAYS,
  sessionExpiry,
  VERIFICATION_TOKEN_TTL_MS,
} from "./tokens";
import type { AuthAdapter, AuthFailure, AuthResult, AuthUser, SessionInfo } from "./types";

type LoginRow = {
  user_id: string;
  password_hash: string;
  email_verified_at: Date | string | null;
  email: string;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  locale: string;
  timezone: string;
};

type SessionRow = {
  session_id: string;
  user_id: string;
  email: string;
  email_verified_at: Date | string | null;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  locale: string;
  timezone: string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
};

type LocalSessionListRow = {
  id: string;
  user_agent: string | null;
  ip: string | null;
  last_used_at: Date | string;
  created_at: Date | string;
  expires_at: Date | string;
  is_current: boolean;
};

const LOGIN_MAX_FAILURES = 8;
const LOGIN_IP_MAX_FAILURES = 25;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const EMAIL_MAX_REQUESTS = 5;
const EMAIL_WINDOW_SECONDS = 60 * 60;

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function isExpired(value: Date | string): boolean {
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(time) || time <= Date.now();
}

function mapRow(row: Omit<SessionRow, "session_id" | "expires_at" | "revoked_at">): AuthUser {
  return {
    id: row.user_id,
    email: row.email,
    emailVerified: Boolean(row.email_verified_at),
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    phone: row.phone,
    locale: row.locale,
    timezone: row.timezone,
  };
}

function isVerified(row: { email_verified_at: Date | string | null }): boolean {
  return Boolean(row.email_verified_at);
}

async function requestMeta(): Promise<{ userAgent: string | null; ip: string | null }> {
  const store = await headers();
  const userAgent = store.get("user-agent")?.slice(0, 400) ?? null;
  const forwarded = store.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = store.get("x-real-ip")?.trim();
  const candidate = forwarded || realIp || null;
  const ip = candidate && /^[0-9a-fA-F:.]{3,45}$/.test(candidate) ? candidate : null;
  return { userAgent, ip };
}

async function setSessionCookie(token: string) {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

async function clearSessionCookie() {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

const INVALID_CREDENTIALS: AuthFailure = {
  ok: false,
  code: "invalid_credentials",
  message: "Email or password is incorrect.",
};

export function createLocalAuthAdapter(config: LocalAuthConfig): AuthAdapter {
  const secret = config.authSecret;

  async function sessionTokenHash(): Promise<string | null> {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return hashOpaqueToken(token, secret);
  }

  async function loadCurrentUser(): Promise<AuthUser | null> {
    const tokenHash = await sessionTokenHash();
    if (!tokenHash) return null;
    const sql = getSql();
    const rows = await sql<SessionRow[]>`
      select * from private.local_get_session(${tokenHash})
    `;
    const row = rows[0];
    if (!row || row.revoked_at || isExpired(row.expires_at)) return null;
    await sql`select private.local_touch_session(${tokenHash})`;
    return mapRow(row);
  }

  async function recordAttempt(action: string, key: string, success: boolean) {
    const sql = getSql();
    const keyHash = hashRateLimitKey(key, secret);
    await sql`select private.local_record_attempt(${action}, ${keyHash}, ${success})`;
  }

  async function countFailures(action: string, key: string, windowSeconds: number): Promise<number> {
    const sql = getSql();
    const keyHash = hashRateLimitKey(key, secret);
    const rows = await sql<{ count: number }[]>`
      select private.local_count_failures(${action}, ${keyHash}, ${windowSeconds}) as count
    `;
    return Number(rows[0]?.count ?? 0);
  }

  return {
    provider: "local",

    async signUp({ fullName, email, password }) {
      if (!isEmailDeliveryConfigured()) {
        return {
          ok: false,
          code: "email_not_configured",
          message:
            "Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM before creating accounts.",
        };
      }

      const userId = newId();
      const passwordHash = await hashPassword(password);
      const token = generateOpaqueToken();
      const tokenHash = hashOpaqueToken(token, secret);
      const expiresAt = expiryFromNow(VERIFICATION_TOKEN_TTL_MS);
      const sql = getSql();

      try {
        await sql`
          select private.local_register_user(
            ${userId}::uuid,
            ${email},
            ${fullName},
            ${passwordHash},
            ${tokenHash},
            ${expiresAt}::timestamptz
          )
        `;
      } catch (error) {
        if (isUniqueViolation(error)) {
          return {
            ok: false,
            code: "email_exists",
            message: "An account with this email already exists. Try signing in.",
            fieldErrors: { email: "An account with this email already exists." },
          };
        }
        throw error;
      }

      try {
        await sendEmail(buildVerificationEmail({ to: email, name: fullName, token }));
        return {
          ok: true,
          email,
          message: "Check your email to verify your account, then sign in.",
        };
      } catch {
        return {
          ok: true,
          email,
          message:
            "Account created, but the verification email could not be sent. Use the resend option to try again.",
        };
      }
    },

    async signIn({ email, password }) {
      const meta = await requestMeta();
      const emailKey = `login:${email}`;
      const ipKey = meta.ip ? `login-ip:${meta.ip}` : null;

      try {
        const failures = await countFailures("login", emailKey, LOGIN_WINDOW_SECONDS);
        const ipFailures = ipKey ? await countFailures("login", ipKey, LOGIN_WINDOW_SECONDS) : 0;
        if (failures >= LOGIN_MAX_FAILURES || ipFailures >= LOGIN_IP_MAX_FAILURES) {
          return {
            ok: false,
            code: "rate_limited",
            message: "Too many sign-in attempts. Please wait a few minutes and try again.",
          };
        }
      } catch {
        return {
          ok: false,
          code: "db_unavailable",
          message: "We could not reach the authentication database. Please try again shortly.",
        };
      }

      const sql = getSql();
      const rows = await sql<LoginRow[]>`select * from private.local_get_login(${email})`;
      const row = rows[0];

      if (!row) {
        // Equalize timing so unknown emails do not return noticeably faster.
        await hashPassword(password);
        await recordAttempt("login", emailKey, false);
        if (ipKey) await recordAttempt("login", ipKey, false);
        return INVALID_CREDENTIALS;
      }

      const valid = await verifyPassword(password, row.password_hash);
      if (!valid) {
        await recordAttempt("login", emailKey, false);
        if (ipKey) await recordAttempt("login", ipKey, false);
        return INVALID_CREDENTIALS;
      }

      if (!isVerified(row)) {
        return {
          ok: false,
          code: "email_not_verified",
          message: "Verify your email address before signing in.",
        };
      }

      await recordAttempt("login", emailKey, true);
      if (ipKey) await recordAttempt("login", ipKey, true);

      const token = generateOpaqueToken();
      const tokenHash = hashOpaqueToken(token, secret);
      const expiresAt = sessionExpiry();
      await sql`
        select private.local_create_session(
          ${row.user_id}::uuid,
          ${tokenHash},
          ${expiresAt}::timestamptz,
          ${meta.userAgent}::text,
          ${meta.ip}::inet
        )
      `;
      await setSessionCookie(token);

      return {
        ok: true,
        message: "Signed in.",
        user: mapRow({
          user_id: row.user_id,
          email: row.email,
          email_verified_at: row.email_verified_at,
          full_name: row.full_name,
          avatar_url: row.avatar_url,
          phone: row.phone,
          locale: row.locale,
          timezone: row.timezone,
        }),
      };
    },

    async signOut() {
      const tokenHash = await sessionTokenHash();
      if (tokenHash) {
        const sql = getSql();
        await sql`select private.local_revoke_session(${tokenHash})`;
      }
      await clearSessionCookie();
    },

    async getCurrentUser() {
      return loadCurrentUser();
    },

    async requestPasswordReset(email) {
      const result: AuthResult = {
        ok: true,
        message: "If an account exists for that email, we sent a password reset link.",
      };
      if (!isEmailDeliveryConfigured()) {
        return {
          ok: false,
          code: "email_not_configured",
          message: "Password reset email delivery is not configured. Contact your administrator.",
        };
      }

      try {
        const failures = await countFailures("password_reset", email, EMAIL_WINDOW_SECONDS);
        if (failures >= EMAIL_MAX_REQUESTS) return result;
        await recordAttempt("password_reset", email, false);
      } catch {
        return result;
      }

      const sql = getSql();
      const token = generateOpaqueToken();
      const tokenHash = hashOpaqueToken(token, secret);
      const expiresAt = expiryFromNow(RESET_TOKEN_TTL_MS);
      const created = await sql<{ ok: boolean }[]>`
        select private.local_request_password_reset(${email}, ${tokenHash}, ${expiresAt}::timestamptz) as ok
      `;
      if (created[0]?.ok) {
        try {
          await sendEmail(buildPasswordResetEmail({ to: email, name: "there", token }));
        } catch (error) {
          console.warn("[bizpilot:auth] password reset email failed", {
            message: error instanceof Error ? error.message : "unknown",
          });
        }
      }
      return result;
    },

    async resetPassword({ password, token }) {
      if (!token) {
        return {
          ok: false,
          code: "invalid_token",
          message: "This reset link is invalid or has expired. Request a new one.",
        };
      }
      const tokenHash = hashOpaqueToken(token, secret);
      const passwordHash = await hashPassword(password);
      const sql = getSql();
      const rows = await sql<{ user_id: string | null }[]>`
        select private.local_reset_password(${tokenHash}, ${passwordHash}) as user_id
      `;
      if (!rows[0]?.user_id) {
        return {
          ok: false,
          code: "invalid_token",
          message: "This reset link is invalid or has expired. Request a new one.",
        };
      }
      return { ok: true, message: "Password updated. Sign in with your new password." };
    },

    async isPasswordResetTokenValid(token) {
      if (!token) return false;
      const tokenHash = hashOpaqueToken(token, secret);
      const sql = getSql();
      const rows = await sql<{ valid: boolean }[]>`
        select private.local_find_valid_reset_token(${tokenHash}) as valid
      `;
      return Boolean(rows[0]?.valid);
    },

    async verifyEmail(token) {
      const tokenHash = hashOpaqueToken(token, secret);
      const sql = getSql();
      const rows = await sql<{ user_id: string; email: string }[]>`
        select * from private.local_consume_email_token(${tokenHash})
      `;
      const row = rows[0];
      if (!row) {
        return {
          ok: false,
          code: "invalid_token",
          message: "This verification link is invalid or has expired. Request a new one.",
        };
      }
      return { ok: true, email: row.email, message: "Email verified. You can sign in now." };
    },

    async resendVerification(email) {
      if (!isEmailDeliveryConfigured()) {
        return {
          ok: false,
          code: "email_not_configured",
          message: "Email delivery is not configured. Contact your administrator.",
        };
      }
      const result: AuthResult = {
        ok: true,
        message: "If that account still needs verification, a new link is on its way.",
      };
      try {
        const failures = await countFailures("verification", email, EMAIL_WINDOW_SECONDS);
        if (failures >= EMAIL_MAX_REQUESTS) return result;
        await recordAttempt("verification", email, false);
      } catch {
        return result;
      }

      const token = generateOpaqueToken();
      const tokenHash = hashOpaqueToken(token, secret);
      const expiresAt = expiryFromNow(VERIFICATION_TOKEN_TTL_MS);
      const sql = getSql();
      const rows = await sql<{ ok: boolean }[]>`
        select private.local_resend_verification(${email}, ${tokenHash}, ${expiresAt}::timestamptz) as ok
      `;
      if (rows[0]?.ok) {
        try {
          await sendEmail(buildVerificationEmail({ to: email, name: "there", token }));
        } catch (error) {
          console.warn("[bizpilot:auth] verification email failed", {
            message: error instanceof Error ? error.message : "unknown",
          });
        }
      }
      return result;
    },

    async changePassword({ currentPassword, newPassword }) {
      const user = await loadCurrentUser();
      if (!user) {
        return { ok: false, code: "not_authenticated", message: "Your session has expired. Sign in again." };
      }
      if (!currentPassword) {
        const failure: AuthFailure = {
          ok: false,
          fieldErrors: { currentPassword: "Enter your current password." },
          message: "Enter your current password.",
        };
        return failure;
      }
      const sql = getSql();
      const rows = await sql<LoginRow[]>`select * from private.local_get_login(${user.email})`;
      const row = rows[0];
      if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
        const failure: AuthFailure = {
          ok: false,
          fieldErrors: { currentPassword: "Current password is incorrect." },
          message: "Current password is incorrect.",
        };
        return failure;
      }
      if (await verifyPassword(newPassword, row.password_hash)) {
        const failure: AuthFailure = {
          ok: false,
          fieldErrors: { password: "Choose a password you have not used before." },
          message: "Choose a password you have not used before.",
        };
        return failure;
      }
      const currentTokenHash = await sessionTokenHash();
      const passwordHash = await hashPassword(newPassword);
      await sql`
        select private.local_update_password(${user.id}::uuid, ${passwordHash}, ${currentTokenHash})
      `;
      return { ok: true, message: "Password updated. Other sessions have been signed out." };
    },

    async listSessions(): Promise<SessionInfo[]> {
      const user = await loadCurrentUser();
      const currentTokenHash = await sessionTokenHash();
      if (!user || !currentTokenHash) return [];
      const sql = getSql();
      const rows = await sql<LocalSessionListRow[]>`
        select * from private.local_list_sessions(${user.id}::uuid, ${currentTokenHash})
      `;
      return rows.map((row) => ({
        id: row.id,
        userAgent: row.user_agent,
        ip: row.ip,
        lastUsedAt: toIso(row.last_used_at),
        createdAt: toIso(row.created_at),
        expiresAt: toIso(row.expires_at),
        isCurrent: Boolean(row.is_current),
      }));
    },

    async revokeOtherSessions(): Promise<AuthResult> {
      const user = await loadCurrentUser();
      const currentTokenHash = await sessionTokenHash();
      if (!user || !currentTokenHash) {
        return { ok: false, code: "not_authenticated", message: "Your session has expired. Sign in again." };
      }
      const sql = getSql();
      await sql`select private.local_revoke_other_sessions(${user.id}::uuid, ${currentTokenHash})`;
      return { ok: true, message: "Other sessions have been signed out." };
    },
  };
}
