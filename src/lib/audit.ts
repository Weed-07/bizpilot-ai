import "server-only";
import type { DbTransaction } from "@/lib/db/tenant";

export async function writeAuditLog(
  tx: DbTransaction,
  input: {
    businessId: string;
    actorUserId: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await tx`
    insert into public.audit_logs (
      business_id, actor_user_id, action, entity_type, entity_id, metadata
    )
    values (
      ${input.businessId}::uuid,
      ${input.actorUserId}::uuid,
      ${input.action},
      ${input.entityType},
      ${input.entityId ?? null}::uuid,
      ${JSON.stringify(input.metadata ?? {})}::jsonb
    )
  `;
}
