import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import { RegisterForm } from "@/components/auth/register-form";
import { isAuthConfigError } from "@/lib/auth";
import { resolveAuthConfig } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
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
      title="Create your account"
      description="Create your account and go straight to setting up your business workspace."
    >
      <RegisterForm />
    </AuthCard>
  );
}
