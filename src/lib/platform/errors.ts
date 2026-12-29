import "server-only";
import { getCurrentUser } from "@/lib/auth/guards";
import { withUserContext } from "@/lib/db/tenant";
import { UUID_REGEX } from "@/lib/validation/common";

export type RecordPlatformErrorInput = {
  source: string;
  error: unknown;
  businessId?: string | null;
  userId?: string | null;
  severity?: "warning" | "error" | "critical";
  errorCode?: string | null;
  details?: Record<string, unknown>;
};

/**
 * Best-effort persistence of unexpected server errors for the platform admin
 * error review screen. It never throws to callers.
 */
export async function recordPlatformError(input: RecordPlatformErrorInput): Promise<void> {
  try {
    const message =
      input.error instanceof Error
        ? input.error.message
        : typeof input.error === "string"
          ? input.error
          : "Unexpected server error";
    const code =
      input.errorCode ??
      (typeof input.error === "object" && input.error !== null && "code" in input.error
        ? String((input.error as { code?: unknown }).code ?? "")
        : null);

    console.error(`[bizpilot:${input.source}]`, { message, code });

    let userId = input.userId ?? null;
    if (!userId) {
      const user = await getCurrentUser().catch(() => null);
      userId = user?.id ?? null;
    }
    if (!userId || !UUID_REGEX.test(userId)) return;

    const businessId =
      input.businessId && UUID_REGEX.test(input.businessId) ? input.businessId : null;

    await withUserContext(userId, async (tx) => {
      await tx`
        insert into public.platform_errors (
          business_id, user_id, source, error_code, message, details, severity
        )
        values (
          ${businessId}::uuid,
          ${userId}::uuid,
          ${input.source.slice(0, 120)},
          ${code ? code.slice(0, 80) : null},
          ${message.slice(0, 2000)},
          ${JSON.stringify(input.details ?? {})}::jsonb,
          ${input.severity ?? "error"}
        )
      `;
    });
  } catch (reportError) {
    console.error("[bizpilot:platform-error-report] failed to persist error", {
      message: reportError instanceof Error ? reportError.message : "unknown",
    });
  }
}
