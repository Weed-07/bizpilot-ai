"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction } from "@/actions/auth";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(loginAction, initialFormState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not sign in">
          <p>{state.message}</p>
          {state.code === "email_not_verified" && state.email ? (
            <p className="mt-1">
              <Link
                href={`/verify-email?email=${encodeURIComponent(state.email)}`}
                className="font-semibold underline underline-offset-2"
              >
                Resend verification email
              </Link>
            </p>
          ) : null}
        </Alert>
      ) : null}

      {next ? <input type="hidden" name="next" value={next} /> : null}

      <Field label="Email" htmlFor="login-email" error={errors.email}>
        <Input
          id="login-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@business.com"
          required
          defaultValue={state.email ?? ""}
        />
      </Field>

      <Field label="Password" htmlFor="login-password" error={errors.password}>
        <PasswordInput
          id="login-password"
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          required
        />
      </Field>

      <div className="flex items-center justify-between gap-3 text-sm">
        <Link href="/forgot-password" className="font-medium text-brand-700 hover:text-brand-800">
          Forgot password?
        </Link>
        <Link href="/register" className="text-slate-600 hover:text-navy-900">
          Need an account?
        </Link>
      </div>

      <SubmitButton className="w-full" pendingText="Signing in…">
        Sign in
      </SubmitButton>

      <p className="text-center text-xs leading-relaxed text-slate-500">
        Protected by server-side sessions. BizPilot never trusts a role sent from the browser.
      </p>

      <noscript>
        <p className="text-center text-xs text-amber-700">
          JavaScript is required to sign in securely on this page.
        </p>
      </noscript>
    </form>
  );
}
