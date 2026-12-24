"use client";

import { RouteError } from "@/components/ui/route-error";

export default function ExpensesError({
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
      logLabel="expenses"
      title="We could not load expenses"
      description="The expenses view failed to load. No expense or receipt data was changed. Please try again."
    />
  );
}
