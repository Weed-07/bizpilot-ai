import "server-only";
import { withUserContext } from "@/lib/db/tenant";
import { NOTIFICATION_EVENT_TYPES, NOTIFICATION_CHANNELS } from "@/lib/validation/stage5";
import type { NotificationChannel, NotificationEventType } from "@/lib/validation/stage5";

export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | Date | null;
  createdAt: string | Date;
};

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: unknown;
  read_at: string | Date | null;
  created_at: string | Date;
};

type PreferenceRow = {
  channel: NotificationChannel;
  event_type: NotificationEventType;
  enabled: boolean;
};

function toDataRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function mapNotification(row: NotificationRow): NotificationItem {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: toDataRecord(row.data),
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export async function syncOverdueInvoiceNotifications(userId: string, businessId: string): Promise<number> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<Array<{ inserted: number }>>`
      select public.sync_overdue_invoice_notifications(${businessId}::uuid) as inserted
    `;
    return Number(rows[0]?.inserted ?? 0);
  });
}

export async function listNotifications(
  userId: string,
  businessId: string,
  options: { limit?: number; unreadOnly?: boolean } = {},
): Promise<NotificationItem[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  return withUserContext(userId, async (tx) => {
    await tx`select public.sync_overdue_invoice_notifications(${businessId}::uuid)`;
    const rows = options.unreadOnly
      ? await tx<NotificationRow[]>`
          select id, type, title, body, data, read_at, created_at
          from public.notifications
          where business_id = ${businessId}::uuid
            and user_id = ${userId}::uuid
            and read_at is null
          order by created_at desc
          limit ${limit}
        `
      : await tx<NotificationRow[]>`
          select id, type, title, body, data, read_at, created_at
          from public.notifications
          where business_id = ${businessId}::uuid
            and user_id = ${userId}::uuid
          order by created_at desc
          limit ${limit}
        `;
    return rows.map(mapNotification);
  });
}

export async function getUnreadNotificationCount(userId: string, businessId: string): Promise<number> {
  return withUserContext(userId, async (tx) => {
    await tx`select public.sync_overdue_invoice_notifications(${businessId}::uuid)`;
    const rows = await tx<Array<{ count: number }>>`
      select count(*)::int as count
      from public.notifications
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and read_at is null
    `;
    return Number(rows[0]?.count ?? 0);
  });
}

export type NotificationPreferenceMap = Record<string, boolean>;

export function preferenceKey(channel: NotificationChannel, eventType: NotificationEventType): string {
  return `${channel}:${eventType}`;
}

export async function getNotificationPreferences(
  userId: string,
  businessId: string,
): Promise<NotificationPreferenceMap> {
  const rows = await withUserContext(userId, async (tx) => {
    return tx<PreferenceRow[]>`
      select channel, event_type, enabled
      from public.notification_preferences
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
    `;
  });

  const map: NotificationPreferenceMap = {};
  for (const channel of NOTIFICATION_CHANNELS) {
    for (const eventType of NOTIFICATION_EVENT_TYPES) {
      map[preferenceKey(channel, eventType)] = channel === "in_app";
    }
  }
  for (const row of rows) {
    map[preferenceKey(row.channel, row.event_type)] = row.enabled;
  }
  return map;
}
