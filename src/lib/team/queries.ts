import "server-only";
import { withUserContext } from "@/lib/db/tenant";
import type { MemberStatus } from "./types";

export type { MemberStatus } from "./types";

export type TeamMember = {
  memberId: string;
  userId: string;
  email: string;
  fullName: string;
  roleId: string;
  roleKey: string;
  roleName: string;
  status: MemberStatus;
  isOwner: boolean;
  joinedAt: string | Date | null;
  createdAt: string | Date;
};

export type AssignableRole = {
  id: string;
  key: string;
  name: string;
  description: string;
};

export type TeamInvitation = {
  id: string;
  email: string;
  roleId: string;
  roleName: string;
  roleKey: string;
  status: "pending" | "accepted" | "revoked" | "expired";
  invitedByName: string | null;
  expiresAt: string | Date;
  createdAt: string | Date;
};

export type MyPendingInvitation = {
  invitationId: string;
  businessId: string;
  businessName: string;
  roleName: string;
  roleKey: string;
  invitedByName: string;
  expiresAt: string | Date;
  createdAt: string | Date;
};

export type TeamCapacity = {
  staffLimit: number;
  staffUsed: number;
};

type MemberRow = {
  member_id: string;
  user_id: string;
  email: string;
  full_name: string;
  role_id: string;
  role_key: string;
  role_name: string;
  status: MemberStatus;
  is_owner: boolean;
  joined_at: string | Date | null;
  created_at: string | Date;
};

type RoleRow = {
  id: string;
  key: string;
  name: string;
  description: string;
};

type InvitationRow = {
  id: string;
  email: string;
  role_id: string;
  role_name: string;
  role_key: string;
  status: "pending" | "accepted" | "revoked" | "expired";
  invited_by_name: string | null;
  expires_at: string | Date;
  created_at: string | Date;
};

type PendingInvitationRow = {
  invitation_id: string;
  business_id: string;
  business_name: string;
  role_name: string;
  role_key: string;
  invited_by_name: string;
  expires_at: string | Date;
  created_at: string | Date;
};

export async function listTeamMembers(userId: string, businessId: string): Promise<TeamMember[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<MemberRow[]>`
      select member_id, user_id, email, full_name, role_id, role_key, role_name,
             status, is_owner, joined_at, created_at
      from public.list_business_members(${businessId}::uuid)
    `;
    return rows.map((row) => ({
      memberId: row.member_id,
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      roleId: row.role_id,
      roleKey: row.role_key,
      roleName: row.role_name,
      status: row.status,
      isOwner: row.is_owner,
      joinedAt: row.joined_at,
      createdAt: row.created_at,
    }));
  });
}

export async function listAssignableRoles(userId: string, businessId: string): Promise<AssignableRole[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<RoleRow[]>`
      select id, key, name, description
      from public.roles
      where business_id = ${businessId}::uuid
        and key <> 'owner'
      order by array_position(
        array['owner','admin','manager','accountant','sales_staff','inventory_staff','cashier','viewer']::text[],
        key
      ) nulls last, name asc
    `;
    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
    }));
  });
}

export async function listTeamInvitations(userId: string, businessId: string): Promise<TeamInvitation[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<InvitationRow[]>`
      select ti.id, ti.email, ti.role_id, r.name as role_name, r.key as role_key,
             ti.status,
             coalesce(u.full_name, u.email) as invited_by_name,
             ti.expires_at, ti.created_at
      from public.team_invitations ti
      join public.roles r on r.id = ti.role_id and r.business_id = ti.business_id
      left join public.users u on u.id = ti.invited_by
      where ti.business_id = ${businessId}::uuid
      order by ti.created_at desc
      limit 50
    `;
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      roleId: row.role_id,
      roleName: row.role_name,
      roleKey: row.role_key,
      status: row.status,
      invitedByName: row.invited_by_name,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));
  });
}

export async function getTeamCapacity(userId: string, businessId: string): Promise<TeamCapacity> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<Array<{ staff_cap: number; staff_used: number }>>`
      select staff_cap, staff_used
      from public.team_staff_capacity(${businessId}::uuid)
    `;
    const row = rows[0];
    return {
      staffLimit: Number(row?.staff_cap ?? 0),
      staffUsed: Number(row?.staff_used ?? 0),
    };
  });
}

export async function listMyPendingInvitations(userId: string): Promise<MyPendingInvitation[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<PendingInvitationRow[]>`
      select invitation_id, business_id, business_name, role_name, role_key,
             invited_by_name, expires_at, created_at
      from public.list_my_pending_invitations()
    `;
    return rows.map((row) => ({
      invitationId: row.invitation_id,
      businessId: row.business_id,
      businessName: row.business_name,
      roleName: row.role_name,
      roleKey: row.role_key,
      invitedByName: row.invited_by_name,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));
  });
}

export async function countMyPendingInvitations(userId: string): Promise<number> {
  try {
    const rows = await withUserContext(userId, async (tx) => {
      const result = await tx<Array<{ count: number }>>`
        select count(*)::int as count
        from public.list_my_pending_invitations()
      `;
      return result;
    });
    return Number(rows[0]?.count ?? 0);
  } catch {
    return 0;
  }
}
