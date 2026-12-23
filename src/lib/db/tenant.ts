import "server-only";
import type { TransactionSql } from "postgres";
import { getSql } from "./client";
import { UUID_REGEX } from "@/lib/validation/common";

export type DbTransaction = TransactionSql;

/**
 * Runs a query inside a transaction with app.current_user_id set locally.
 * RLS policies read this through public.current_user_id(). The GUC is
 * transaction-local and always derived from a server-verified user id.
 */
export async function withUserContext<T>(
  userId: string,
  callback: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  if (!UUID_REGEX.test(userId)) {
    throw new Error("withUserContext requires a valid user UUID");
  }
  const sql = getSql();
  return sql.begin(async (tx) => {
    await tx`select set_config('app.current_user_id', ${userId}, true)`;
    return callback(tx as unknown as DbTransaction);
  }) as Promise<T>;
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export function postgresErrorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

export function postgresErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Unexpected database error";
}
