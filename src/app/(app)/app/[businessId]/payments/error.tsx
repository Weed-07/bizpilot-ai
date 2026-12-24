"use client";

import { RouteError } from "@/components/ui/route-error";

export default function PaymentsError({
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
      logLabel="payments"
      title="We could not load payments"
      description="The payments view failed to load. No payment records were changed. Please try again."
    />
  );
}
