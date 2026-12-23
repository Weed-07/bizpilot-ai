"use client";

import Link from "next/link";
import { useActionState } from "react";
import { resetPasswordAction } from "@/actions/auth";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";

export function ResetPasswordForm({ token }: { token?: string }) {
  const [state, formAction] = useActionState(resetPasswordAction, initialFormState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not reset password">
          <p>{state.message}</p>
          {state.code === "invalid_token" || state.code === "invalid_session" ? (
            <p className="mt-1">
              <Link href="/forgot-password" className="font-semibold underline underline-offset-2">
                Request a new reset link
              </Link>
            </p>
          ) : null}
        </Alert>
      ) : null}

      {token ? <input type="hidden" name="token" value={token} /> : null}

      <Field
        label="New password"
        htmlFor="reset-password"
        error={errors.password}
        hint="At least 10 characters, with a letter and a number."
      >
        <PasswordInput
          id="reset-password"
          name="password"
          autoComplete="new-password"
          placeholder="Choose a new password"
          required
          minLength={10}
          maxLength={128}
        />
      </Field>

      <Field label="Confirm new password" htmlFor="reset-confirm" error={errors.confirmPassword}>
        <PasswordInput
          id="reset-confirm"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Repeat the new password"
          required
          maxLength={128}
        />
      </Field>

      <SubmitButton className="w-full" pendingText="Updating password…">
        Update password
      </SubmitButton>

      <p className="text-center text-sm text-slate-600">
        <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
