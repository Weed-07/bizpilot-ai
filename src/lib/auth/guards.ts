import "server-only";
import { notFound, redirect } from "next/navigation";
import { withUserContext } from "@/lib/db/tenant";
import { UUID_REGEX } from "@/lib/validation/common";
import { getAuthAdapter } from "./index";
import { sanitizeNextPath } from "./redirect";
import type { AuthUser } from "./types";

export { sanitizeNextPath };

export type MembershipSummary = {
  businessId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  category: string;
  currency: string;
  roleName: string;
  isOwner: boolean;
};

export type BusinessAccess = {
  business: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    category: string;
    currency: string;
    country: string;
    language: string;
    timezone: string;
  };
  membership: {
    id: string;
    roleId: string;
    roleKey: string;
    roleName: string;
    isOwner: boolean;
  };
  permissions: string[];
  can: (permission: string) => boolean;
};

type MembershipRow = {
  business_id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  category: string;
  currency: string;
  role_name: string;
  is_owner: boolean;
};

type AccessRow = {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  category: string;
  currency: string;
  country: string;
  language: string;
  timezone: string;
  membership_id: string;
  role_id: string;
  role_key: string;
  role_name: string;
  is_owner: boolean;
  permissions: string[] | null;
};

export async function getCurrentUser(): Promise<AuthUser | null> {
  const adapter = getAuthAdapter();
  return adapter.getCurrentUser();
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function getMembershipsForUser(userId: string): Promise<MembershipSummary[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<MembershipRow[]>`
      select b.id as business_id, b.name, b.slug, b.logo_url, b.category::text as category,
             b.currency, r.name as role_name, bm.is_owner
      from public.business_members bm
      join public.businesses b on b.id = bm.business_id
      join public.roles r on r.id = bm.role_id and r.business_id = bm.business_id
      where bm.user_id = ${userId}::uuid
        and bm.status = 'active'
      order by bm.joined_at nulls last, b.created_at asc
    `;
    return rows.map((row) => ({
      businessId: row.business_id,
      name: row.name,
      slug: row.slug,
      logoUrl: row.logo_url,
      category: row.category,
      currency: row.currency,
      roleName: row.role_name,
      isOwner: row.is_owner,
    }));
  });
}

export async function getBusinessAccess(
  userId: string,
  businessId: string,
): Promise<BusinessAccess | null> {
  if (!UUID_REGEX.test(businessId)) return null;
  return withUserContext(userId, async (tx) => {
    const rows = await tx<AccessRow[]>`
      select b.id, b.name, b.slug, b.logo_url, b.category::text as category,
             b.currency, b.country::text as country, b.language, b.timezone,
             bm.id as membership_id, bm.role_id, bm.is_owner,
             r.key as role_key, r.name as role_name,
             (
               select coalesce(array_agg(p.key order by p.key), '{}'::text[])
               from public.role_permissions rp
               join public.permissions p on p.id = rp.permission_id
               where rp.role_id = bm.role_id
                 and rp.business_id = bm.business_id
             ) as permissions
      from public.business_members bm
      join public.businesses b on b.id = bm.business_id
      join public.roles r on r.id = bm.role_id and r.business_id = bm.business_id
      where bm.business_id = ${businessId}::uuid
        and bm.user_id = ${userId}::uuid
        and bm.status = 'active'
      limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    const permissions = row.permissions ?? [];
    return {
      business: {
        id: row.id,
        name: row.name,
        slug: row.slug,
        logoUrl: row.logo_url,
        category: row.category,
        currency: row.currency,
        country: row.country,
        language: row.language,
        timezone: row.timezone,
      },
      membership: {
        id: row.membership_id,
        roleId: row.role_id,
        roleKey: row.role_key,
        roleName: row.role_name,
        isOwner: row.is_owner,
      },
      permissions,
      can: (permission: string) => row.is_owner || permissions.includes(permission),
    };
  });
}

export async function requireBusinessAccess(businessId: string): Promise<{
  user: AuthUser;
  access: BusinessAccess;
}> {
  const user = await requireUser();
  const access = await getBusinessAccess(user.id, businessId);
  if (!access) notFound();
  return { user, access };
}

export async function requireBusinessPermission(
  businessId: string,
  permission: string,
): Promise<{
  user: AuthUser;
  access: BusinessAccess;
}> {
  const result = await requireBusinessAccess(businessId);
  if (!result.access.can(permission)) notFound();
  return result;
}

export async function getPostAuthDestination(userId: string): Promise<string> {
  const memberships = await getMembershipsForUser(userId);
  if (memberships.length === 0) return "/onboarding";
  if (memberships.length === 1) return `/app/${memberships[0].businessId}`;
  return "/app";
}
