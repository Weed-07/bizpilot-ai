import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NotificationPreferencesForm } from "@/components/notifications/notification-preferences-form";
import { buttonVariants } from "@/components/ui/button";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { getNotificationChannelStatuses } from "@/lib/notifications/channels";
import { getNotificationPreferences } from "@/lib/notifications/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Notification preferences" };

export default async function NotificationPreferencesPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;
  const [preferences, channelStatuses] = await Promise.all([
    getNotificationPreferences(user.id, businessId),
    Promise.resolve(getNotificationChannelStatuses()),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Settings</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Notification preferences
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Choose how {access.business.name} notifies you. Preferences are stored per user and per
            workspace. In-app notifications are active; email, SMS, and WhatsApp are integration-ready
            stubs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`${basePath}/notifications`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Notifications
          </Link>
        </div>
      </div>

      <NotificationPreferencesForm
        businessId={businessId}
        preferences={preferences}
        channelStatuses={channelStatuses.map((status) => ({
          channel: status.channel,
          active: status.active,
          message: status.message,
        }))}
      />
    </div>
  );
}
