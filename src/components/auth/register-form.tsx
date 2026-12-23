"use client";

import Link from "next/link";
import { useActionState } from "react";
import { registerAction } from "@/actions/auth";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";

export function RegisterForm() {
  const [state, formAction] = useActionState(registerAction, initialFormState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not create your account">
          <p>{state.message}</p>
          {state.code === "email_exists" ? (
            <p className="mt-1">
              <Link
                href="/login"
                className="font-semibold underline underline-offset-2"
              >
                Sign in to your existing account
              </Link>
            </p>
          ) : null}
        </Alert>
      ) : null}

      <Field label="Full name" htmlFor="register-name" error={errors.fullName}>
        <Input
          id="register-name"
          name="fullName"
          autoComplete="name"
          placeholder="e.g. Aline Uwase"
          required
          maxLength={160}
        />
      </Field>

      <Field label="Work email" htmlFor="register-email" error={errors.email}>
        <Input
          id="register-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@business.com"
          required
          maxLength={320}
        />
      </Field>

      <Field
        label="Password"
        htmlFor="register-password"
        error={errors.password}
        hint="At least 10 characters, with a letter and a number."
      >
        <PasswordInput
          id="register-password"
          name="password"
          autoComplete="new-password"
          placeholder="Create a strong password"
          required
          minLength={10}
          maxLength={128}
        />
      </Field>

      <Field label="Confirm password" htmlFor="register-confirm" error={errors.confirmPassword}>
        <PasswordInput
          id="register-confirm"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Repeat your password"
          required
          maxLength={128}
        />
      </Field>

      <SubmitButton className="w-full" pendingText="Creating account…">
        Create account
      </SubmitButton>

      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
          Sign in
        </Link>
      </p>

      <p className="text-center text-xs leading-relaxed text-slate-500">
        By creating an account you agree to use BizPilot AI lawfully and keep your login details secure.
      </p>
    </form>
  );
}
