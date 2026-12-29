"use server";

import { revalidatePath } from "next/cache";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { withUserContext } from "@/lib/db/tenant";
import { preferenceKey } from "@/lib/notifications/queries";
import { recordPlatformError } from "@/lib/platform/errors";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENT_TYPES,
  notificationActionSchema,
  notificationBulkSchema,
  notificationPreferencesSchema,
} from "@/lib/validation/stage5";
import { toErrorFormState } from "./errors";
import { readString } from "./helpers";
import type { FormState } from "./state";

function revalidateNotifications(businessId: string) {
  revalidatePath(`/app/${businessId}`, "layout");
  revalidatePath(`/app/${businessId}/notifications`);
  revalidatePath(`/app/${businessId}/settings/notifications`);
}

async function setNotificationReadState(
  userId: string,
  businessId: string,
  notificationId: string,
  action: "read" | "unread",
): Promise<boolean> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<Array<{ id: string }>>`
      update public.notifications
      set read_at = case when ${action} = 'read' then now() else null end
      where id = ${notificationId}::uuid
        and business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
      returning id
    `;
    return rows.length > 0;
  });
}

/** FormData-only action used by the notification bell and drawer. */
export async function markNotificationFormAction(formData: FormData): Promise<void> {
  const parsed = notificationActionSchema.safeParse({
    businessId: readString(formData, "businessId"),
    notificationId: readString(formData, "notificationId"),
    action: readString(formData, "action"),
  });
  if (!parsed.success) return;
  const { businessId, notificationId, action } = parsed.data;

  try {
    const { user, access } = await requireBusinessAccess(businessId);
    if (!access.can("notifications.view")) return;
    await setNotificationReadState(user.id, businessId, notificationId, action);
    revalidateNotifications(businessId);
  } catch (error) {
    await recordPlatformError({ source: "action.notifications.mark", error, businessId });
  }
}

/** FormData-only action used by the notification bell and drawer. */
export async function markAllNotificationsReadFormAction(formData: FormData): Promise<void> {
  const parsed = notificationBulkSchema.safeParse({
    businessId: readString(formData, "businessId"),
    action: readString(formData, "action"),
  });
  if (!parsed.success) return;
  const { businessId } = parsed.data;

  try {
    const { user, access } = await requireBusinessAccess(businessId);
    if (!access.can("notifications.view")) return;
    await withUserContext(user.id, async (tx) => {
      await tx`
        update public.notifications
        set read_at = now()
        where business_id = ${businessId}::uuid
          and user_id = ${user.id}::uuid
          and read_at is null
      `;
    });
    revalidateNotifications(businessId);
  } catch (error) {
    await recordPlatformError({ source: "action.notifications.markAll", error, businessId });
  }
}

export async function markNotificationAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = notificationActionSchema.safeParse({
    businessId: readString(formData, "businessId"),
    notificationId: readString(formData, "notificationId"),
    action: readString(formData, "action"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Invalid notification update.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId, notificationId, action } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("notifications.view")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Your role does not include access to notifications.",
    };
  }
  try {
    const updated = await setNotificationReadState(user.id, businessId, notificationId, action);
    if (!updated) {
      return { status: "error", message: "That notification was not found." };
    }
    revalidateNotifications(businessId);
    return { status: "success", message: action === "read" ? "Marked as read." : "Marked as unread." };
  } catch (error) {
    await recordPlatformError({ source: "action.notifications.mark", error, businessId });
    return toErrorFormState(error, "Could not update the notification right now.", "notifications");
  }
}

export async function markAllNotificationsReadAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = notificationBulkSchema.safeParse({
    businessId: readString(formData, "businessId"),
    action: readString(formData, "action"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Invalid notification update.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("notifications.view")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Your role does not include access to notifications.",
    };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      await tx`
        update public.notifications
        set read_at = now()
        where business_id = ${businessId}::uuid
          and user_id = ${user.id}::uuid
          and read_at is null
      `;
    });
    revalidateNotifications(businessId);
    return { status: "success", message: "All notifications marked as read." };
  } catch (error) {
    await recordPlatformError({ source: "action.notifications.markAll", error, businessId });
    return toErrorFormState(error, "Could not mark notifications as read right now.", "notifications");
  }
}

export async function updateNotificationPreferencesAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const preferences: Record<string, boolean> = {};
  for (const channel of NOTIFICATION_CHANNELS) {
    for (const eventType of NOTIFICATION_EVENT_TYPES) {
      const key = preferenceKey(channel, eventType);
      preferences[key] = readString(formData, `pref_${channel}_${eventType}`) === "true";
    }
  }

  const parsed = notificationPreferencesSchema.safeParse({
    businessId: readString(formData, "businessId"),
    preferences,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Could not read the notification preferences.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);

  try {
    await withUserContext(user.id, async (tx) => {
      for (const channel of NOTIFICATION_CHANNELS) {
        for (const eventType of NOTIFICATION_EVENT_TYPES) {
          const enabled = parsed.data.preferences[preferenceKey(channel, eventType)] ?? false;
          await tx`
            insert into public.notification_preferences (
              business_id, user_id, channel, event_type, enabled
            )
            values (
              ${businessId}::uuid,
              ${user.id}::uuid,
              ${channel},
              ${eventType},
              ${enabled}
            )
            on conflict (business_id, user_id, channel, event_type)
            do update set enabled = excluded.enabled, updated_at = now()
          `;
        }
      }
      await writeAuditLog(tx, {
        businessId,
        actorUserId: user.id,
        action: "notification.preferences_updated",
        entityType: "notification_preferences",
        metadata: { business_name: access.business.name },
      });
    });
    revalidateNotifications(businessId);
    return {
      status: "success",
      message:
        "Notification preferences saved. In-app notifications are active; email, SMS, and WhatsApp remain integration-ready stubs.",
    };
  } catch (error) {
    await recordPlatformError({
      source: "action.notifications.preferences",
      error,
      businessId,
    });
    return toErrorFormState(error, "Could not save notification preferences right now.", "notifications");
  }
}
