"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  resendVerificationAction,
  verifyEmailAction,
} from "@/actions/auth";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function VerifyEmailTokenForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(verifyEmailAction, initialFormState);

  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Verification failed">
          <p>{state.message}</p>
          <p className="mt-2">
            <Link href="/verify-email" className="font-semibold underline underline-offset-2">
              Request a new verification link
            </Link>
          </p>
        </Alert>
      ) : null}

      <input type="hidden" name="token" value={token} />
      <p className="text-sm leading-relaxed text-slate-600">
        Confirm this email address to activate your BizPilot AI account. The link can only be used once.
      </p>
      <SubmitButton className="w-full" pendingText="Verifying email…">
        Verify my email
      </SubmitButton>
      <p className="text-center text-sm text-slate-600">
        <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}

export function ResendVerificationForm({ defaultEmail }: { defaultEmail?: string }) {
  const [state, formAction] = useActionState(resendVerificationAction, initialFormState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.status === "success" && state.message ? (
        <Alert variant="success" title="Request received">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not resend email">
          {state.message}
        </Alert>
      ) : null}

      <Field label="Email" htmlFor="verify-email-address" error={errors.email}>
        <Input
          id="verify-email-address"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@business.com"
          required
          maxLength={320}
          defaultValue={state.email ?? defaultEmail ?? ""}
        />
      </Field>

      <SubmitButton className="w-full" variant="outline" pendingText="Sending…">
        Resend verification email
      </SubmitButton>
    </form>
  );
}
