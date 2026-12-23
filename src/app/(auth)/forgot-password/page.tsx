import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { isAuthConfigError } from "@/lib/auth";
import { resolveAuthConfig } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  try {
    resolveAuthConfig();
  } catch (error) {
    if (isAuthConfigError(error)) {
      return <ConfigErrorPanel message={error.message} />;
    }
    throw error;
  }

  return (
    <AuthCard
      title="Reset your password"
      description="We will email you a secure, single-use link to choose a new password."
    >
      <ForgotPasswordForm />
    </AuthCard>
  );
}
