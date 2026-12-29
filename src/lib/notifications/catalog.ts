import type { NotificationChannel, NotificationEventType } from "@/lib/validation/stage5";

export const NOTIFICATION_EVENT_META: Array<{
  eventType: NotificationEventType;
  label: string;
  description: string;
}> = [
  {
    eventType: "low_inventory",
    label: "Low inventory alerts",
    description: "When a tracked product falls to or below its reorder level.",
  },
  {
    eventType: "new_sale",
    label: "New sales",
    description: "When another workspace member records a completed sale.",
  },
  {
    eventType: "invoice_overdue",
    label: "Overdue invoices",
    description: "When an unpaid invoice passes its due date.",
  },
  {
    eventType: "account_update",
    label: "Account & team updates",
    description: "Role changes, deactivation, and team membership updates.",
  },
  {
    eventType: "subscription_change",
    label: "Subscription changes",
    description: "Plan changes, renewals, and cancellation updates.",
  },
  {
    eventType: "support_request",
    label: "Support request updates",
    description: "Status updates on support requests you submitted.",
  },
];

export const NOTIFICATION_CHANNEL_META: Array<{
  channel: NotificationChannel;
  label: string;
  description: string;
}> = [
  {
    channel: "in_app",
    label: "In-app",
    description: "Delivered to the notification bell and notifications page.",
  },
  {
    channel: "email",
    label: "Email",
    description: "Integration-ready stub. Delivery is not active until an email provider is configured.",
  },
  {
    channel: "sms",
    label: "SMS",
    description: "Integration-ready stub. Delivery is not active until an SMS provider is configured.",
  },
  {
    channel: "whatsapp",
    label: "WhatsApp",
    description: "Integration-ready stub. Delivery is not active until a WhatsApp Business provider is configured.",
  },
];

export function notificationTypeLabel(type: string): string {
  return NOTIFICATION_EVENT_META.find((item) => item.eventType === type)?.label ?? "Notification";
}
