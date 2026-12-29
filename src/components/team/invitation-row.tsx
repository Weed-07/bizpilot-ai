"use client";

import { useActionState } from "react";
import { revokeInvitationAction } from "@/actions/team";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDate } from "@/lib/utils";

const INVITATION_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  accepted: "Accepted",
  revoked: "Revoked",
  expired: "Expired",
};

export function InvitationRow({
  businessId,
  invitation,
  canManage,
}: {
  businessId: string;
  invitation: {
    id: string;
    email: string;
    roleName: string;
    status: string;
    invitedByName: string | null;
    expiresAt: string | Date;
    createdAt: string | Date;
  };
  canManage: boolean;
}) {
  const [state, formAction] = useActionState(revokeInvitationAction, initialFormState);

  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold text-navy-900">{invitation.email}</p>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {invitation.roleName}
          </span>
          <span
            className={
              invitation.status === "pending"
                ? "rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
                : invitation.status === "accepted"
                  ? "rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                  : "rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500"
            }
          >
            {INVITATION_STATUS_LABELS[invitation.status] ?? invitation.status}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Invited {formatDate(invitation.createdAt)}
          {invitation.invitedByName ? ` by ${invitation.invitedByName}` : ""}
          {invitation.status === "pending" ? ` · Expires ${formatDate(invitation.expiresAt)}` : ""}
        </p>
        {state.status === "error" && state.message ? (
          <div className="mt-2">
            <Alert variant="error">{state.message}</Alert>
          </div>
        ) : null}
        {state.status === "success" && state.message ? (
          <div className="mt-2">
            <Alert variant="success">{state.message}</Alert>
          </div>
        ) : null}
      </div>

      {canManage && invitation.status === "pending" ? (
        <form action={formAction}>
          <input type="hidden" name="businessId" value={businessId} />
          <input type="hidden" name="invitationId" value={invitation.id} />
          <SubmitButton variant="outline" size="sm" pendingText="Revoking…">
            Revoke invitation
          </SubmitButton>
        </form>
      ) : null}
    </li>
  );
}
