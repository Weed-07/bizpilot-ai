"use client";

import { useActionState } from "react";
import { changeMemberRoleAction, setMemberStatusAction } from "@/actions/team";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDate, initials } from "@/lib/utils";

const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  invited: "Invited",
  suspended: "Deactivated",
  removed: "Removed",
};

export function TeamMemberRow({
  businessId,
  member,
  roles,
  canManage,
  currentUserId,
}: {
  businessId: string;
  member: {
    memberId: string;
    userId: string;
    email: string;
    fullName: string;
    roleId: string;
    roleKey: string;
    roleName: string;
    status: string;
    isOwner: boolean;
    joinedAt: string | Date | null;
  };
  roles: Array<{ id: string; key: string; name: string; description: string }>;
  canManage: boolean;
  currentUserId: string;
}) {
  const [roleState, roleAction] = useActionState(changeMemberRoleAction, initialFormState);
  const [statusState, statusAction] = useActionState(setMemberStatusAction, initialFormState);

  const editable = canManage && !member.isOwner && member.userId !== currentUserId;
  const active = member.status === "active";

  return (
    <li className="p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-semibold text-white">
            {initials(member.fullName) || "?"}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-navy-900">{member.fullName}</p>
              {member.isOwner ? (
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                  Owner
                </span>
              ) : null}
              <span
                className={
                  active
                    ? "rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                    : member.status === "removed"
                      ? "rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600"
                      : "rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
                }
              >
                {STATUS_LABELS[member.status] ?? member.status}
              </span>
            </div>
            <p className="truncate text-xs text-slate-500">{member.email}</p>
            <p className="mt-1 text-xs text-slate-500">
              Role: <span className="font-medium text-slate-700">{member.roleName}</span>
              {member.joinedAt ? ` · Joined ${formatDate(member.joinedAt)}` : ""}
            </p>
          </div>
        </div>

        {editable ? (
          <div className="flex flex-col gap-3 lg:items-end">
            <form action={roleAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="businessId" value={businessId} />
              <input type="hidden" name="memberId" value={member.memberId} />
              <label htmlFor={`role-${member.memberId}`} className="sr-only">
                Role for {member.fullName}
              </label>
              <Select
                id={`role-${member.memberId}`}
                name="roleId"
                defaultValue={member.roleId}
                className="h-9 w-44 text-xs"
              >
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </Select>
              <SubmitButton variant="outline" size="sm" pendingText="Saving…">
                Change role
              </SubmitButton>
            </form>

            <form action={statusAction} className="flex flex-wrap items-center justify-end gap-2">
              <input type="hidden" name="businessId" value={businessId} />
              <input type="hidden" name="memberId" value={member.memberId} />
              {!active ? (
                <SubmitButton name="status" value="active" size="sm" pendingText="Updating…">
                  Reactivate
                </SubmitButton>
              ) : null}
              {active ? (
                <SubmitButton
                  name="status"
                  value="suspended"
                  variant="outline"
                  size="sm"
                  pendingText="Updating…"
                >
                  Deactivate
                </SubmitButton>
              ) : null}
              {member.status !== "removed" ? (
                <SubmitButton
                  name="status"
                  value="removed"
                  variant="danger"
                  size="sm"
                  pendingText="Removing…"
                >
                  Remove
                </SubmitButton>
              ) : null}
            </form>
          </div>
        ) : null}
      </div>

      {roleState.status !== "idle" && roleState.message ? (
        <div className="mt-3">
          <Alert variant={roleState.status === "success" ? "success" : "error"}>
            {roleState.message}
          </Alert>
        </div>
      ) : null}
      {statusState.status !== "idle" && statusState.message ? (
        <div className="mt-3">
          <Alert variant={statusState.status === "success" ? "success" : "error"}>
            {statusState.message}
          </Alert>
        </div>
      ) : null}
    </li>
  );
}
