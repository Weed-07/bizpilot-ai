"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CheckCheck, Inbox } from "lucide-react";
import {
  markAllNotificationsReadFormAction,
  markNotificationFormAction,
} from "@/actions/notifications";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn, formatDateTime } from "@/lib/utils";

export type ShellNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
};

export function NotificationBell({
  businessId,
  initialNotifications,
  initialUnreadCount,
}: {
  businessId: string;
  initialNotifications: ShellNotification[];
  initialUnreadCount: number;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const base = `/app/${businessId}`;

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={
          initialUnreadCount > 0
            ? `Notifications, ${initialUnreadCount} unread`
            : "Notifications"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl text-navy-800 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <Bell aria-hidden="true" className="h-5 w-5" />
        {initialUnreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-[1.15rem] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-5 text-white">
            {initialUnreadCount > 99 ? "99+" : initialUnreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
            tabIndex={-1}
          />
          <div
            role="dialog"
            aria-label="Notifications"
            className="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lift"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-navy-900">Notifications</p>
                <p className="text-xs text-slate-500">
                  {initialUnreadCount > 0 ? `${initialUnreadCount} unread` : "You are all caught up"}
                </p>
              </div>
              {initialUnreadCount > 0 ? (
                <form action={markAllNotificationsReadFormAction}>
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="action" value="mark_all_read" />
                  <SubmitButton variant="ghost" size="sm" pendingText="Marking…">
                    <CheckCheck aria-hidden="true" className="h-4 w-4" />
                    Mark all read
                  </SubmitButton>
                </form>
              ) : null}
            </div>

            <div className="max-h-[26rem] overflow-y-auto">
              {initialNotifications.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-10 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                    <Inbox aria-hidden="true" className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-navy-900">No notifications yet</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    Low stock alerts, new sales, overdue invoices, and account updates will appear here.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {initialNotifications.map((item) => {
                    const unread = !item.readAt;
                    return (
                      <li key={item.id} className={cn("px-4 py-3", unread && "bg-brand-50/40")}>
                        <div className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                              unread ? "bg-brand-500" : "bg-slate-200",
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-navy-900">{item.title}</p>
                            <p className="mt-0.5 line-clamp-3 text-xs leading-relaxed text-slate-600">{item.body}</p>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-[11px] text-slate-400">{formatDateTime(item.createdAt)}</span>
                              <form action={markNotificationFormAction}>
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="notificationId" value={item.id} />
                                <input
                                  type="hidden"
                                  name="action"
                                  value={unread ? "read" : "unread"}
                                />
                                <SubmitButton
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  pendingText="Saving…"
                                >
                                  {unread ? "Mark read" : "Mark unread"}
                                </SubmitButton>
                              </form>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-semibold">
              <Link href={`${base}/notifications`} className="text-brand-700 hover:text-brand-800">
                View all notifications
              </Link>
              <Link
                href={`${base}/settings/notifications`}
                className="text-slate-600 hover:text-navy-900"
              >
                Preferences
              </Link>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
