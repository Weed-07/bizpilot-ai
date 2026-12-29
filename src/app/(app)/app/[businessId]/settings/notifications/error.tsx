"use client";

import { RouteError } from "@/components/ui/route-error";

export default function NotificationPreferencesError({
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
      logLabel="notification-preferences"
      title="We could not load notification preferences"
      description="Your notification preferences could not be loaded right now. No changes were made. Please try again."
    />
  );
}
