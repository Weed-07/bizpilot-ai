import Link from "next/link";
import { Building2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function WorkspaceNotFound() {
  return (
    <div className="mx-auto max-w-xl py-10">
      <EmptyState
        icon={<Building2 aria-hidden="true" className="h-5 w-5" />}
        title="Workspace not found"
        description="This workspace does not exist, or your account is not an active member. For security, BizPilot does not reveal which."
        action={
          <Link href="/app" className={buttonVariants({ variant: "primary" })}>
            Back to my workspaces
          </Link>
        }
      />
    </div>
  );
}
