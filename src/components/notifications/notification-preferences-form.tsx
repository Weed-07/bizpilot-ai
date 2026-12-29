"use client";

import { useActionState } from "react";
import { updateNotificationPreferencesAction } from "@/actions/notifications";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  NOTIFICATION_CHANNEL_META,
  NOTIFICATION_EVENT_META,
} from "@/lib/notifications/catalog";

type ChannelStatus = {
  channel: string;
  active: boolean;
  message: string;
};

export function NotificationPreferencesForm({
  businessId,
  preferences,
  channelStatuses,
}: {
  businessId: string;
  preferences: Record<string, boolean>;
  channelStatuses: ChannelStatus[];
}) {
  const [state, formAction] = useActionState(updateNotificationPreferencesAction, initialFormState);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="businessId" value={businessId} />

      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not save preferences">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success" title="Preferences saved">
          {state.message}
        </Alert>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {NOTIFICATION_CHANNEL_META.map((channelMeta) => {
          const status = channelStatuses.find((item) => item.channel === channelMeta.channel);
          const active = status?.active ?? channelMeta.channel === "in_app";
          return (
            <Card key={channelMeta.channel}>
              <CardHeader className="p-4 pb-0">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">{channelMeta.label}</CardTitle>
                  <span
                    className={
                      active
                        ? "rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                        : "rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
                    }
                  >
                    {active ? "Active" : "Stub"}
                  </span>
                </div>
                <CardDescription className="text-xs">{channelMeta.description}</CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-3">
                <p className="text-xs leading-relaxed text-slate-500">
                  {status?.message ?? channelMeta.description}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Events</CardTitle>
          <CardDescription>
            Choose which events notify you on each channel for this workspace. Email, SMS, and WhatsApp
            preferences are stored for a future integration but nothing is sent in this build.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-y border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3 font-semibold">
                  Event
                </th>
                {NOTIFICATION_CHANNEL_META.map((channel) => (
                  <th key={channel.channel} scope="col" className="px-4 py-3 text-center font-semibold">
                    {channel.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {NOTIFICATION_EVENT_META.map((event) => (
                <tr key={event.eventType}>
                  <th scope="row" className="px-5 py-4 align-top font-medium text-navy-900">
                    <span className="block">{event.label}</span>
                    <span className="mt-0.5 block max-w-md text-xs font-normal leading-relaxed text-slate-500">
                      {event.description}
                    </span>
                  </th>
                  {NOTIFICATION_CHANNEL_META.map((channel) => {
                    const key = `${channel.channel}:${event.eventType}`;
                    const inputName = `pref_${channel.channel}_${event.eventType}`;
                    return (
                      <td key={channel.channel} className="px-4 py-4 text-center">
                        <input
                          type="checkbox"
                          name={inputName}
                          value="true"
                          defaultChecked={preferences[key] ?? channel.channel === "in_app"}
                          aria-label={`${channel.label} — ${event.label}`}
                          className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <SubmitButton pendingText="Saving preferences…">Save preferences</SubmitButton>
      </div>
    </form>
  );
}
