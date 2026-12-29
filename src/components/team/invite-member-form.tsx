"use client";

import { useActionState } from "react";
import { addTeamMemberAction } from "@/actions/team";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function InviteMemberForm({
  businessId,
  roles,
}: {
  businessId: string;
  roles: Array<{ id: string; key: string; name: string; description: string }>;
}) {
  const [state, formAction] = useActionState(addTeamMemberAction, initialFormState);

  return (
    <form action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="businessId" value={businessId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not add team member">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-[1.2fr_1fr]">
        <Field
          label="Email address"
          htmlFor="teamEmail"
          error={state.fieldErrors?.email}
          hint="Existing accounts are added immediately. New emails receive a pending invitation they can accept after registering with that verified address."
        >
          <Input
            id="teamEmail"
            name="email"
            type="email"
            autoComplete="off"
            placeholder="staff@example.com"
            aria-invalid={state.fieldErrors?.email ? true : undefined}
          />
        </Field>

        <Field label="Role" htmlFor="teamRole" error={state.fieldErrors?.roleId}>
          <Select
            id="teamRole"
            name="roleId"
            defaultValue={roles.find((role) => role.key === "sales_staff")?.id ?? roles[0]?.id ?? ""}
            aria-invalid={state.fieldErrors?.roleId ? true : undefined}
          >
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <p className="text-xs leading-relaxed text-slate-500">
        Email delivery is not configured in this build, so no invitation email is sent. Pending invitations
        appear in the invitee&apos;s workspace after they sign in with the invited address.
      </p>

      <SubmitButton pendingText="Adding…">Add or invite staff</SubmitButton>
    </form>
  );
}
