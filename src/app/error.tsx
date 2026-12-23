"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";
import { Button, buttonVariants } from "@/components/ui/button";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[bizpilot] page error", { digest: error.digest });
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="flex h-16 items-center border-b border-slate-200/70 bg-white px-5 sm:px-8">
        <Link href="/" aria-label="BizPilot AI home">
          <BrandLogo />
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-card">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <AlertTriangle aria-hidden="true" className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-navy-900">Something went wrong</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            An unexpected error interrupted this page. No data was changed. Try again, or return home.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button onClick={reset}>
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Try again
            </Button>
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              Back to home
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
