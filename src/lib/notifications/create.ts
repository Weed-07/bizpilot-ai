import "server-only";
import type { DbTransaction } from "@/lib/db/tenant";

type NotifyBusinessInput = {
  businessId: string;
  permission: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  excludeUserId?: string | null;
};

export async function notifyMembersWithPermission(
  tx: DbTransaction,
  input: NotifyBusinessInput,
): Promise<void> {
  await tx`
    select public.notify_business_permission(
      ${input.businessId}::uuid,
      ${input.permission},
      ${input.type},
      ${input.title},
      ${input.body},
      ${JSON.stringify(input.data ?? {})}::jsonb,
      ${input.excludeUserId ?? null}::uuid
    )
  `;
}

export async function notifyUser(
  tx: DbTransaction,
  input: {
    businessId: string;
    userId: string;
    type: string;
    title: string;
    body: string;
    data?: Record<string, unknown>;
  },
): Promise<void> {
  await tx`
    select public.notify_user(
      ${input.businessId}::uuid,
      ${input.userId}::uuid,
      ${input.type},
      ${input.title},
      ${input.body},
      ${JSON.stringify(input.data ?? {})}::jsonb
    )
  `;
}
