import "server-only";
import { createHmac, randomBytes, randomUUID } from "crypto";

export const SESSION_COOKIE_NAME = "bp_session";
export const SESSION_TTL_DAYS = 30;
export const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Tokens are stored as keyed hashes. A leaked database row alone is not enough
 * to use a session, verification, or password-reset token.
 */
export function hashOpaqueToken(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token).digest("hex");
}

export function hashRateLimitKey(value: string, secret: string): string {
  return createHmac("sha256", secret).update(`rate:${value}`).digest("hex");
}

export function newId(): string {
  return randomUUID();
}

export function expiryFromNow(ttlMs: number): Date {
  return new Date(Date.now() + ttlMs);
}

export function sessionExpiry(): Date {
  return expiryFromNow(SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
}
