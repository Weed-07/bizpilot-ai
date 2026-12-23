import "server-only";

export class ActionError extends Error {
  fieldErrors?: Record<string, string>;
  code?: string;

  constructor(message: string, options?: { fieldErrors?: Record<string, string>; code?: string }) {
    super(message);
    this.name = "ActionError";
    this.fieldErrors = options?.fieldErrors;
    this.code = options?.code;
  }
}

export function toErrorFormState(
  error: unknown,
  fallbackMessage: string,
  logLabel: string,
): { status: "error"; message: string; fieldErrors?: Record<string, string>; code?: string } {
  if (error instanceof ActionError) {
    return {
      status: "error",
      message: error.message,
      fieldErrors: error.fieldErrors,
      code: error.code,
    };
  }
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  if (code === "23505") {
    return {
      status: "error",
      message: "A record with the same unique value already exists.",
      code: "duplicate",
    };
  }
  if (code === "23503") {
    return {
      status: "error",
      message: "This change references a record that no longer exists.",
      code: "reference",
    };
  }
  console.error(`[bizpilot:${logLabel}] action failed`, {
    message: error instanceof Error ? error.message : "unknown",
    code,
  });
  return { status: "error", message: fallbackMessage };
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
