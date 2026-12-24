"use client";

import { RouteError } from "@/components/ui/route-error";

export default function ReportsError({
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
      logLabel="reports"
      title="We could not load reports"
      description="The reports view failed to load. No business data was changed. Please try again."
    />
  );
}
