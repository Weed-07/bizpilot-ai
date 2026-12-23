"use client";

import { useActionState } from "react";
import { Laptop, ShieldCheck } from "lucide-react";
import { revokeOtherSessionsAction } from "@/actions/profile";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import type { SessionInfo } from "@/lib/auth/types";
import { formatDateTime } from "@/lib/utils";

function describeAgent(userAgent: string | null) {
  if (!userAgent) return "Unknown device";
  const browser = /Edg\//.test(userAgent)
    ? "Microsoft Edge"
    : /Chrome\//.test(userAgent)
      ? "Chrome"
      : /Safari\//.test(userAgent) && !/Chrome\//.test(userAgent)
        ? "Safari"
        : /Firefox\//.test(userAgent)
          ? "Firefox"
          : "Browser";
  const os = /Android/.test(userAgent)
    ? "Android"
    : /iPhone|iPad|iPod/.test(userAgent)
      ? "iOS"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

export function SessionsPanel({
  provider,
  sessions,
  loadFailed,
}: {
  provider: "local" | "supabase";
  sessions: SessionInfo[];
  loadFailed: boolean;
}) {
  const [state, formAction] = useActionState(revokeOtherSessionsAction, initialFormState);

  return (
    <div className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not sign out other sessions">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      {loadFailed ? (
        <Alert variant="warning" title="Session list unavailable">
          We could not load your active sessions right now. You can still sign out other sessions below.
        </Alert>
      ) : null}

      {provider === "local" ? (
        sessions.length > 0 ? (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {sessions.map((session) => (
              <li key={session.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                    <Laptop aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-navy-900">
                      <span className="truncate">{describeAgent(session.userAgent)}</span>
                      {session.isCurrent ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          This device
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {session.ip ? `${session.ip} · ` : ""}Last active {formatDateTime(session.lastUsedAt)}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">Expires {formatDateTime(session.expiresAt)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : !loadFailed ? (
          <p className="text-sm text-slate-500">No active sessions were returned.</p>
        ) : null
      ) : (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3.5">
          <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <p className="text-sm leading-relaxed text-slate-600">
            Supabase Auth manages your sessions on the provider. You can still sign out every other device below.
          </p>
        </div>
      )}

      <form action={formAction} className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-slate-500">
          Sign out every session except this one. Use this if you signed in on a shared or lost device.
        </p>
        <SubmitButton variant="outline" size="sm" pendingText="Signing out…">
          Sign out other sessions
        </SubmitButton>
      </form>
    </div>
  );
}
