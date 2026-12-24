"use client";

import { RouteError } from "@/components/ui/route-error";

export default function InvoicesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteError
      error={error}
      reset={reset}
      logLabel="invoices"
      title="We could not load invoices"
      description="The invoices view failed to load. No invoice or payment data was changed. Please try again."
    />
  );
}
