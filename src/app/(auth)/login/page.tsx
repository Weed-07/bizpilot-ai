import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import { LoginForm } from "@/components/auth/login-form";
import { Alert } from "@/components/ui/alert";
import { resolveAuthConfig } from "@/lib/env";
import { isAuthConfigError } from "@/lib/auth";
import { sanitizeNextPath } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function param(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;

  try {
    resolveAuthConfig();
  } catch (error) {
    if (isAuthConfigError(error)) {
      return <ConfigErrorPanel message={error.message} />;
    }
    throw error;
  }

  const nextRaw = param(params.next);
  const next = nextRaw ? sanitizeNextPath(nextRaw, "") || undefined : undefined;
  const emailRaw = param(params.email);
  const defaultEmail =
    emailRaw && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) ? emailRaw.toLowerCase().slice(0, 320) : undefined;

  let notice: { variant: "success" | "info" | "error"; message: string } | null = null;
  if (param(params.reset) === "1") {
    notice = { variant: "success", message: "Password updated. Sign in with your new password." };
  } else if (param(params.logged_out) === "1") {
    notice = { variant: "info", message: "You have been signed out securely." };
  } else if (param(params.error) === "auth_callback") {
    notice = {
      variant: "error",
      message: "We could not complete that sign-in link. It may have expired. Please try again.",
    };
  }

  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to manage your business workspace and continue where you left off."
    >
      <div className="space-y-5">
        {notice ? <Alert variant={notice.variant}>{notice.message}</Alert> : null}
        <LoginForm next={next} defaultEmail={defaultEmail} />
      </div>
    </AuthCard>
  );
}
