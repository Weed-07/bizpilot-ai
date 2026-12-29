import "server-only";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guards";
import type { AuthUser } from "@/lib/auth/types";
import { withUserContext } from "@/lib/db/tenant";

/**
 * Server-side platform administrator check. Relies on public.users.is_platform_admin,
 * which the application role can only read (never update). Business roles alone
 * never grant platform admin access.
 */
export async function isPlatformAdminUser(userId: string): Promise<boolean> {
  try {
    return await withUserContext(userId, async (tx) => {
      const rows = await tx<Array<{ is_platform_admin: boolean }>>`
        select is_platform_admin
        from public.users
        where id = ${userId}::uuid
        limit 1
      `;
      return Boolean(rows[0]?.is_platform_admin);
    });
  } catch {
    return false;
  }
}

export async function getPlatformAdminUser(): Promise<AuthUser | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const isAdmin = await isPlatformAdminUser(user.id);
  return isAdmin ? user : null;
}

export async function requirePlatformAdmin(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  const isAdmin = await isPlatformAdminUser(user.id);
  if (!isAdmin) notFound();
  return user;
}
