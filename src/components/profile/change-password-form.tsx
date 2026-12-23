"use client";

import { useActionState, useEffect, useRef } from "react";
import { changePasswordAction } from "@/actions/profile";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";

export function ChangePasswordForm({ requireCurrentPassword }: { requireCurrentPassword: boolean }) {
  const [state, formAction] = useActionState(changePasswordAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} noValidate className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not update password">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      {requireCurrentPassword ? (
        <Field label="Current password" htmlFor="profile-current-password" error={errors.currentPassword}>
          <PasswordInput
            id="profile-current-password"
            name="currentPassword"
            autoComplete="current-password"
            required
            maxLength={128}
          />
        </Field>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="New password"
          htmlFor="profile-new-password"
          error={errors.password}
          hint="At least 10 characters, with a letter and a number."
        >
          <PasswordInput
            id="profile-new-password"
            name="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
          />
        </Field>

        <Field label="Confirm new password" htmlFor="profile-confirm-password" error={errors.confirmPassword}>
          <PasswordInput
            id="profile-confirm-password"
            name="confirmPassword"
            autoComplete="new-password"
            required
            maxLength={128}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-slate-500">
          Changing your password signs out every other session.
        </p>
        <SubmitButton pendingText="Updating…">Update password</SubmitButton>
      </div>
    </form>
  );
}
