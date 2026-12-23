import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { AuthCard } from "@/components/auth/auth-card";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import {
  ResendVerificationForm,
  VerifyEmailTokenForm,
} from "@/components/auth/verify-email-forms";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getAuthAdapter, isAuthConfigError } from "@/lib/auth";
import { verifyEmailSchema } from "@/lib/validation/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verify email" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function param(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function VerifyEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const token = param(params.token);
  const email = param(params.email);
  const sent = param(params.sent) === "1";

  let adapter;
  try {
    adapter = getAuthAdapter();
  } catch (error) {
    if (isAuthConfigError(error)) return <ConfigErrorPanel message={error.message} />;
    throw error;
  }

  if (token) {
    if (adapter.provider === "supabase") {
      return (
        <AuthCard title="Verify your email">
          <EmptyState
            icon={<MailCheck aria-hidden="true" className="h-5 w-5" />}
            title="Use the verification link from your inbox"
            description="Supabase Auth completes verification through its secure callback. If you already confirmed your email, sign in to continue."
            action={
              <Link href="/login" className={buttonVariants({ variant: "primary" })}>
                Go to sign in
              </Link>
            }
          />
        </AuthCard>
      );
    }

    if (!verifyEmailSchema.safeParse({ token }).success) {
      return (
        <AuthCard title="Verify your email">
          <EmptyState
            icon={<MailCheck aria-hidden="true" className="h-5 w-5" />}
            title="This verification link is not valid"
            description="The link is incomplete or malformed. Request a new verification email to continue."
            action={
              <Link href="/verify-email" className={buttonVariants({ variant: "primary" })}>
                Request a new link
              </Link>
            }
          />
        </AuthCard>
      );
    }

    return (
      <AuthCard
        title="Confirm your email"
        description="One click activates your account so you can sign in and set up your business."
      >
        <VerifyEmailTokenForm token={token} />
      </AuthCard>
    );
  }

  const safeEmail = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;

  return (
    <AuthCard
      title={sent ? "Check your inbox" : "Verify your email"}
      description={
        sent
          ? "We sent a verification link so we can be sure this inbox belongs to you."
          : "Enter your email to receive a fresh verification link."
      }
    >
      <div className="space-y-5">
        {sent ? (
          <Alert variant="success" title="Verification email sent">
            {safeEmail ? (
              <p>
                Look for a message addressed to <span className="font-semibold">{safeEmail}</span>. The link expires in 24 hours.
              </p>
            ) : (
              <p>The link expires in 24 hours.</p>
            )}
          </Alert>
        ) : null}

        <ResendVerificationForm defaultEmail={safeEmail} />

        <p className="text-center text-sm text-slate-600">
          Already verified?{" "}
          <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
            Sign in
          </Link>
        </p>
      </div>
    </AuthCard>
  );
}
