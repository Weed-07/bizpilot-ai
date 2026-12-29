import { Skeleton } from "@/components/ui/skeleton";

export default function InvitationsLoading() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-5 py-10 sm:px-8" aria-busy="true" aria-label="Loading invitations">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-9 w-72 max-w-full" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <Skeleton className="h-28 rounded-2xl" />
      <Skeleton className="h-28 rounded-2xl" />
    </div>
  );
}
