import "server-only";
import { writeAuditLog } from "@/lib/audit";
import { withUserContext } from "@/lib/db/tenant";

export async function logAiAudit(input: {
  userId: string;
  businessId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await withUserContext(input.userId, async (tx) => {
    await writeAuditLog(tx, {
      businessId: input.businessId,
      actorUserId: input.userId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? {},
    });
  });
}
