"use client";

import { RouteError } from "@/components/ui/route-error";

export default function NotificationsError({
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
      logLabel="notifications"
      title="We could not load notifications"
      description="Your notifications could not be loaded right now. No changes were made. Please try again."
    />
  );
}
