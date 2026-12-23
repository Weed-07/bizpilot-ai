"use server";

import { redirect } from "next/navigation";
import { getAuthAdapter, isAuthConfigError } from "@/lib/auth";
import { getPostAuthDestination, sanitizeNextPath } from "@/lib/auth/guards";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "@/lib/validation/auth";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import type { FormState } from "./state";

function configFailure(error: unknown): FormState {
  if (isAuthConfigError(error)) {
    return { status: "error", code: "not_configured", message: error.message };
  }
  console.error("[bizpilot:auth] unexpected configuration error");
  return {
    status: "error",
    code: "not_configured",
    message: "Authentication is not available right now. Check the server configuration.",
  };
}

export async function registerAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = registerSchema.safeParse({
    fullName: readString(formData, "fullName"),
    email: readString(formData, "email"),
    password: readString(formData, "password"),
    confirmPassword: readString(formData, "confirmPassword"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  let result;
  try {
    const adapter = getAuthAdapter();
    result = await adapter.signUp({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      password: parsed.data.password,
    });
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:auth] sign-up failed unexpectedly", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not create your account right now. Please try again shortly.",
    };
  }

  if (!result.ok) {
    return {
      status: "error",
      code: result.code,
      message: result.message,
      fieldErrors: result.fieldErrors,
    };
  }

  redirect(`/verify-email?email=${encodeURIComponent(result.email)}&sent=1`);
}

export async function loginAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: readString(formData, "email"),
    password: readString(formData, "password"),
    next: readString(formData, "next") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  let result;
  try {
    const adapter = getAuthAdapter();
    result = await adapter.signIn({ email: parsed.data.email, password: parsed.data.password });
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:auth] sign-in failed unexpectedly", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not sign you in right now. Please try again shortly.",
    };
  }

  if (!result.ok) {
    return {
      status: "error",
      code: result.code,
      message: result.message,
      email: parsed.data.email,
      fieldErrors: result.fieldErrors,
    };
  }

  let destination: string;
  try {
    destination = await getPostAuthDestination(result.user.id);
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:auth] post-login destination lookup failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "You are signed in, but your workspace could not be loaded. Please try again.",
    };
  }

  const requested = sanitizeNextPath(parsed.data.next, "");
  const canHonorNext =
    requested.startsWith("/") &&
    requested !== "/app" &&
    !requested.startsWith("/app/") &&
    !requested.startsWith("/onboarding");

  redirect(canHonorNext ? requested : destination);
}

export async function logoutAction(): Promise<void> {
  try {
    const adapter = getAuthAdapter();
    await adapter.signOut();
  } catch (error) {
    if (!isAuthConfigError(error)) {
      console.error("[bizpilot:auth] sign-out failed", {
        message: error instanceof Error ? error.message : "unknown",
      });
    }
  }
  redirect("/login?logged_out=1");
}

export async function forgotPasswordAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse({ email: readString(formData, "email") });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Enter a valid email address.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  try {
    const adapter = getAuthAdapter();
    const result = await adapter.requestPasswordReset(parsed.data.email);
    if (!result.ok) {
      return { status: "error", code: result.code, message: result.message };
    }
    return { status: "success", message: result.message, email: parsed.data.email };
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:auth] password reset request failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not send a reset link right now. Please try again shortly.",
    };
  }
}

export async function resetPasswordAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = resetPasswordSchema.safeParse({
    token: readString(formData, "token") || undefined,
    password: readString(formData, "password"),
    confirmPassword: readString(formData, "confirmPassword"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  let result;
  try {
    const adapter = getAuthAdapter();
    result = await adapter.resetPassword({
      password: parsed.data.password,
      token: parsed.data.token,
    });
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:auth] password reset failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not reset your password right now. Please try again shortly.",
    };
  }

  if (!result.ok) {
    return {
      status: "error",
      code: result.code,
      message: result.message,
      fieldErrors: result.fieldErrors,
    };
  }

  redirect("/login?reset=1");
}

export async function verifyEmailAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = verifyEmailSchema.safeParse({ token: readString(formData, "token") });
  if (!parsed.success) {
    return {
      status: "error",
      message: "This verification link is invalid. Request a new one.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  let result;
  try {
    const adapter = getAuthAdapter();
    result = await adapter.verifyEmail(parsed.data.token);
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:auth] email verification failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not verify your email right now. Please try again shortly.",
    };
  }

  if (!result.ok) {
    return { status: "error", code: result.code, message: result.message };
  }

  redirect("/login?verified=1");
}

export async function resendVerificationAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = resendVerificationSchema.safeParse({
    email: readString(formData, "email"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Enter a valid email address.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  try {
    const adapter = getAuthAdapter();
    const result = await adapter.resendVerification(parsed.data.email);
    if (!result.ok) {
      return {
        status: "error",
        code: result.code,
        message: result.message,
        fieldErrors: result.fieldErrors,
        email: parsed.data.email,
      };
    }
    return { status: "success", message: result.message, email: parsed.data.email };
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:auth] resend verification failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not resend the verification email right now. Please try again shortly.",
    };
  }
}
