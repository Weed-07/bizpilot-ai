import { redirect } from "next/navigation";
import { getAuthAdapter } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage() {
  let user = null;
  try {
    user = await getAuthAdapter().getCurrentUser();
  } catch {
    user = null;
  }

  redirect(user ? "/onboarding" : "/login");
}
