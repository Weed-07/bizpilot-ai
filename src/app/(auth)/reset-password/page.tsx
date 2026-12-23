import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { AuthCard } from "@/components/auth/auth-card";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getAuthAdapter, isAuthConfigError } from "@/lib/auth";
import { verifyEmailSchema } from "@/lib/validation/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Choose a new password" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : undefined;

  let adapter;
  try {
    adapter = getAuthAdapter();
  } catch (error) {
    if (isAuthConfigError(error)) return <ConfigErrorPanel message={error.message} />;
    throw error;
  }

  let valid = false;
  let lookupFailed = false;
  try {
    if (adapter.provider === "local") {
      valid = Boolean(token) && verifyEmailSchema.safeParse({ token }).success
        ? await adapter.isPasswordResetTokenValid(token!)
        : false;
    } else {
      valid = (await adapter.getCurrentUser()) !== null;
    }
  } catch {
    lookupFailed = true;
  }

  if (lookupFailed) {
    return (
      <AuthCard title="Choose a new password">
        <Alert variant="error" title="We could not check this reset link">
          The authentication service is unavailable right now. Please try again in a moment.
        </Alert>
      </AuthCard>
    );
  }

  if (!valid) {
    return (
      <AuthCard title="Choose a new password">
        <EmptyState
          icon={<KeyRound aria-hidden="true" className="h-5 w-5" />}
          title="This reset link is invalid or has expired"
          description="Reset links can only be used once and expire after one hour. Request a fresh link to continue."
          action={
            <Link href="/forgot-password" className={buttonVariants({ variant: "primary" })}>
              Request a new link
            </Link>
          }
        />
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      description="Use at least 10 characters, including a letter and a number. All other sessions will be signed out."
    >
      <ResetPasswordForm token={adapter.provider === "local" ? token : undefined} />
    </AuthCard>
  );
}
