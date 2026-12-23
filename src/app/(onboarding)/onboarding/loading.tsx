import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function OnboardingLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading workspace setup">
      <div className="space-y-3">
        <Skeleton className="h-4 w-36 bg-white/20" />
        <Skeleton className="h-10 w-2/3 bg-white/20" />
        <Skeleton className="h-4 w-1/2 bg-white/15" />
      </div>
      <Card>
        <CardContent className="space-y-6 p-8">
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-10" />
            ))}
          </div>
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-11 w-full" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
          <div className="flex justify-end">
            <Skeleton className="h-11 w-28" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
