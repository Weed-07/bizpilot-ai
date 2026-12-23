"use client";

import Link from "next/link";
import { useActionState } from "react";
import { forgotPasswordAction } from "@/actions/auth";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState(forgotPasswordAction, initialFormState);
  const errors = state.fieldErrors ?? {};

  if (state.status === "success") {
    return (
      <div className="space-y-5">
        <Alert variant="success" title="Reset link requested">
          {state.message}
        </Alert>
        <p className="text-sm leading-relaxed text-slate-600">
          The link expires in one hour. If it does not arrive, check spam or request another link.
        </p>
        <div className="flex flex-col gap-3">
          <Link href="/login" className="text-sm font-semibold text-brand-700 hover:text-brand-800">
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not send a reset link">
          {state.message}
        </Alert>
      ) : null}

      <p className="text-sm leading-relaxed text-slate-600">
        Enter your account email and we will send a single-use link to choose a new password.
      </p>

      <Field label="Email" htmlFor="forgot-email" error={errors.email}>
        <Input
          id="forgot-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@business.com"
          required
          maxLength={320}
        />
      </Field>

      <SubmitButton className="w-full" pendingText="Sending link…">
        Send reset link
      </SubmitButton>

      <p className="text-center text-sm text-slate-600">
        Remembered it?{" "}
        <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
          Sign in
        </Link>
      </p>
    </form>
  );
}
