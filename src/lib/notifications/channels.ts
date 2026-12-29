import "server-only";
import type { NotificationChannel } from "@/lib/validation/stage5";

/**
 * Notification channel boundary.
 *
 * In-app notifications are backed by the notifications table. Email, SMS, and
 * WhatsApp are integration-ready stubs: preferences can be stored now, but no
 * message is ever sent and no provider is pretended to be configured.
 */

export type NotificationChannelStatus = {
  channel: NotificationChannel;
  active: boolean;
  requiredEnv: string[];
  message: string;
};

const CHANNEL_DEFINITIONS: Array<{
  channel: NotificationChannel;
  requiredEnv: string[];
}> = [
  { channel: "in_app", requiredEnv: [] },
  { channel: "email", requiredEnv: ["RESEND_API_KEY", "EMAIL_FROM_ADDRESS"] },
  { channel: "sms", requiredEnv: ["SMS_PROVIDER_API_KEY", "SMS_SENDER_ID"] },
  {
    channel: "whatsapp",
    requiredEnv: ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"],
  },
];

function readEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

export function getNotificationChannelStatuses(): NotificationChannelStatus[] {
  return CHANNEL_DEFINITIONS.map((definition) => {
    if (definition.channel === "in_app") {
      return {
        channel: "in_app",
        active: true,
        requiredEnv: [],
        message: "Active. Delivered to the notification bell and notifications page.",
      };
    }
    const missing = definition.requiredEnv.filter((name) => !readEnv(name));
    const configured = missing.length === 0;
    return {
      channel: definition.channel,
      active: false,
      requiredEnv: definition.requiredEnv,
      message: configured
        ? "Credentials detected, but outbound delivery is not implemented in this build. Preferences are saved for a future integration."
        : `Not configured. Missing: ${missing.join(", ")}. Preferences are saved for a future integration; nothing is sent.`,
    };
  });
}
