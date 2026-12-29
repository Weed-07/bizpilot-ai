import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Bell, CheckCheck, Settings2 } from "lucide-react";
import {
  markAllNotificationsReadFormAction,
  markNotificationFormAction,
} from "@/actions/notifications";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { notificationTypeLabel } from "@/lib/notifications/catalog";
import { listNotifications } from "@/lib/notifications/queries";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;

  if (!access.can("notifications.view")) {
    return (
      <EmptyState
        title="Notifications are not available for your role"
        description="Ask the business owner or an administrator if you need access to workspace notifications."
        action={
          <Link href={basePath} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Back to dashboard
          </Link>
        }
      />
    );
  }

  const notifications = await listNotifications(user.id, businessId, { limit: 100 });
  const unreadCount = notifications.filter((item) => !item.readAt).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Workspace</p>
          <h1 className="mt-1.5 flex items-center gap-2 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            <Bell aria-hidden="true" className="h-6 w-6 text-brand-600" />
            Notifications
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Low inventory alerts, new sales, overdue invoices, account updates, and subscription changes for{" "}
            {access.business.name}.{" "}
            {unreadCount > 0 ? `${unreadCount} unread.` : "You are all caught up."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={basePath} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Dashboard
          </Link>
          <Link
            href={`${basePath}/settings/notifications`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Settings2 aria-hidden="true" className="h-4 w-4" />
            Preferences
          </Link>
          {unreadCount > 0 ? (
            <form action={markAllNotificationsReadFormAction}>
              <input type="hidden" name="businessId" value={businessId} />
              <input type="hidden" name="action" value="mark_all_read" />
              <SubmitButton size="sm" pendingText="Marking…">
                <CheckCheck aria-hidden="true" className="h-4 w-4" />
                Mark all read
              </SubmitButton>
            </form>
          ) : null}
        </div>
      </div>

      <Alert variant="info">
        Notifications are stored in the database per business and per user. Overdue invoice alerts are
        refreshed when this page loads.
      </Alert>

      {notifications.length === 0 ? (
        <EmptyState
          icon={<Bell aria-hidden="true" className="h-5 w-5" />}
          title="No notifications yet"
          description="When stock runs low, a sale is recorded by a teammate, an invoice becomes overdue, or your subscription changes, notifications will appear here."
        />
      ) : (
        <ul className="space-y-3">
          {notifications.map((item) => {
            const unread = !item.readAt;
            return (
              <li key={item.id}>
                <Card className={unread ? "border-brand-200 bg-brand-50/30" : undefined}>
                  <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                          unread ? "bg-brand-500" : "bg-slate-200"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-navy-900">{item.title}</p>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {notificationTypeLabel(item.type)}
                          </span>
                          {unread ? (
                            <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-800">
                              Unread
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.body}</p>
                        <p className="mt-1.5 text-xs text-slate-400">{formatDateTime(item.createdAt)}</p>
                      </div>
                    </div>
                    <form action={markNotificationFormAction} className="shrink-0">
                      <input type="hidden" name="businessId" value={businessId} />
                      <input type="hidden" name="notificationId" value={item.id} />
                      <input type="hidden" name="action" value={unread ? "read" : "unread"} />
                      <SubmitButton
                        variant="outline"
                        size="sm"
                        pendingText="Saving…"
                      >
                        {unread ? "Mark read" : "Mark unread"}
                      </SubmitButton>
                    </form>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
