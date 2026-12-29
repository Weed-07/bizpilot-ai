"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusinessAccess, requireUser } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { withUserContext } from "@/lib/db/tenant";
import { notifyUser } from "@/lib/notifications/create";
import { recordPlatformError } from "@/lib/platform/errors";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import {
  invitationActionSchema,
  teamAddMemberSchema,
  teamMemberRoleSchema,
  teamMemberStatusSchema,
} from "@/lib/validation/stage5";
import { ActionError, toErrorFormState } from "./errors";
import { readString } from "./helpers";
import type { FormState } from "./state";

type MemberInfoRow = {
  member_id: string;
  user_id: string;
  email: string;
  full_name: string;
  role_id: string;
  role_key: string;
  role_name: string;
  status: "invited" | "active" | "suspended" | "removed";
  is_owner: boolean;
};

function friendlyTeamError(error: unknown): unknown {
  if (error instanceof ActionError) return error;
  const message = error instanceof Error ? error.message : "";
  if (message.includes("plan_staff_limit")) {
    return new ActionError(
      "Your current plan does not allow more staff accounts. Upgrade the plan in Subscription settings to add more staff.",
      { code: "plan_limit" },
    );
  }
  if (message.includes("already_member")) {
    return new ActionError("That person is already an active member of this workspace.", {
      code: "duplicate",
    });
  }
  if (message.includes("invitation_exists")) {
    return new ActionError("There is already a pending invitation for that email address.", {
      code: "duplicate",
    });
  }
  if (message.includes("owner_role_protected")) {
    return new ActionError("The owner role is protected and cannot be assigned or changed here.", {
      code: "owner_protected",
    });
  }
  if (message.includes("invalid_role")) {
    return new ActionError("Choose a valid role for this workspace.", {
      fieldErrors: { roleId: "Choose a valid role." },
    });
  }
  if (message.includes("invitation_not_found")) {
    return new ActionError("That invitation is no longer available, was already used, or has expired.");
  }
  if (message.includes("email_not_verified")) {
    return new ActionError("Verify your email address before accepting an invitation.");
  }
  if (message.includes("forbidden")) {
    return new ActionError("You do not have permission to manage team members.", {
      code: "forbidden",
    });
  }
  return error;
}

function revalidateTeam(businessId: string) {
  revalidatePath(`/app/${businessId}`, "layout");
  revalidatePath(`/app/${businessId}/settings/team`);
  revalidatePath("/invitations");
  revalidatePath("/admin", "layout");
}

export async function addTeamMemberAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = teamAddMemberSchema.safeParse({
    businessId: readString(formData, "businessId"),
    email: readString(formData, "email"),
    roleId: readString(formData, "roleId"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId, email, roleId } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("members.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Your role does not include permission to manage team members.",
    };
  }

  try {
    const result = await withUserContext(user.id, async (tx) => {
      const rows = await tx<
        Array<{ result_kind: "member_added" | "invited"; member_id: string | null; invitation_id: string | null }>
      >`
        select result_kind, member_id, invitation_id
        from public.team_add_member_by_email(
          ${businessId}::uuid,
          ${email},
          ${roleId}::uuid
        )
      `;
      const row = rows[0];
      if (!row) throw new ActionError("Could not add or invite that person.");

      const roleRows = await tx<Array<{ name: string }>>`
        select name from public.roles
        where id = ${roleId}::uuid and business_id = ${businessId}::uuid
        limit 1
      `;
      const roleName = roleRows[0]?.name ?? "Staff";

      if (row.result_kind === "member_added" && row.member_id) {
        const targetRows = await tx<Array<{ user_id: string }>>`
          select user_id from public.business_members
          where id = ${row.member_id}::uuid and business_id = ${businessId}::uuid
          limit 1
        `;
        const targetUserId = targetRows[0]?.user_id;
        if (targetUserId) {
          await notifyUser(tx, {
            businessId,
            userId: targetUserId,
            type: "account_update",
            title: "Added to workspace",
            body: `You were added to ${access.business.name} as ${roleName}.`,
            data: { role_id: roleId, role_name: roleName },
          });
        }
        await writeAuditLog(tx, {
          businessId,
          actorUserId: user.id,
          action: "member.added",
          entityType: "business_member",
          entityId: row.member_id,
          metadata: { email, role_id: roleId, role_name: roleName },
        });
        return { kind: "member_added" as const, roleName };
      }

      await writeAuditLog(tx, {
        businessId,
        actorUserId: user.id,
        action: "member.invited",
        entityType: "team_invitation",
        entityId: row.invitation_id,
        metadata: { email, role_id: roleId, role_name: roleName },
      });
      return { kind: "invited" as const, roleName };
    });

    revalidateTeam(businessId);
    return {
      status: "success",
      message:
        result.kind === "member_added"
          ? `${email} was added to the workspace as ${result.roleName}.`
          : `Invitation created for ${email} as ${result.roleName}. They can accept it after signing in with that verified email.`,
    };
  } catch (error) {
    const friendly = friendlyTeamError(error);
    if (!(friendly instanceof ActionError)) {
      await recordPlatformError({ source: "action.team.addMember", error, businessId });
    }
    return toErrorFormState(friendly, "Could not add that team member right now.", "team");
  }
}

export async function changeMemberRoleAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = teamMemberRoleSchema.safeParse({
    businessId: readString(formData, "businessId"),
    memberId: readString(formData, "memberId"),
    roleId: readString(formData, "roleId"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Choose a valid member and role.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId, memberId, roleId } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("members.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Your role does not include permission to change member roles.",
    };
  }

  try {
    const message = await withUserContext(user.id, async (tx) => {
      const memberRows = await tx<MemberInfoRow[]>`
        select member_id, user_id, email, full_name, role_id, role_key, role_name,
               status, is_owner
        from public.list_business_members(${businessId}::uuid)
        where member_id = ${memberId}::uuid
      `;
      const target = memberRows[0];
      if (!target) throw new ActionError("That team member was not found in this workspace.");
      if (target.is_owner) {
        throw new ActionError("The workspace owner's role cannot be changed.", {
          code: "owner_protected",
        });
      }
      if (target.user_id === user.id) {
        throw new ActionError("You cannot change your own role.", { code: "self_protected" });
      }
      if (target.role_id === roleId) {
        throw new ActionError("That member already has this role.");
      }

      const roleRows = await tx<Array<{ id: string; name: string; key: string }>>`
        select id, name, key from public.roles
        where id = ${roleId}::uuid and business_id = ${businessId}::uuid
        limit 1
      `;
      const role = roleRows[0];
      if (!role) {
        throw new ActionError("Choose a valid role for this workspace.", {
          fieldErrors: { roleId: "Choose a valid role." },
        });
      }
      if (role.key === "owner") {
        throw new ActionError("The owner role cannot be assigned from team management.", {
          code: "owner_protected",
        });
      }

      await tx`
        update public.business_members
        set role_id = ${role.id}::uuid, updated_at = now()
        where id = ${memberId}::uuid
          and business_id = ${businessId}::uuid
          and is_owner = false
      `;

      await writeAuditLog(tx, {
        businessId,
        actorUserId: user.id,
        action: "member.role_changed",
        entityType: "business_member",
        entityId: memberId,
        metadata: {
          email: target.email,
          from_role_id: target.role_id,
          from_role_key: target.role_key,
          to_role_id: role.id,
          to_role_key: role.key,
        },
      });

      await notifyUser(tx, {
        businessId,
        userId: target.user_id,
        type: "account_update",
        title: "Workspace role updated",
        body: `Your role in ${access.business.name} changed from ${target.role_name} to ${role.name}.`,
        data: { role_id: role.id, role_name: role.name },
      });

      return `${target.full_name} is now ${role.name}.`;
    });

    revalidateTeam(businessId);
    return { status: "success", message };
  } catch (error) {
    const friendly = friendlyTeamError(error);
    if (!(friendly instanceof ActionError)) {
      await recordPlatformError({ source: "action.team.changeRole", error, businessId });
    }
    return toErrorFormState(friendly, "Could not change the member role right now.", "team");
  }
}

export async function setMemberStatusAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = teamMemberStatusSchema.safeParse({
    businessId: readString(formData, "businessId"),
    memberId: readString(formData, "memberId"),
    status: readString(formData, "status"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Choose a valid member status.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { businessId, memberId, status } = parsed.data;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("members.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Your role does not include permission to manage team members.",
    };
  }

  try {
    const message = await withUserContext(user.id, async (tx) => {
      const memberRows = await tx<MemberInfoRow[]>`
        select member_id, user_id, email, full_name, role_id, role_key, role_name,
               status, is_owner
        from public.list_business_members(${businessId}::uuid)
        where member_id = ${memberId}::uuid
      `;
      const target = memberRows[0];
      if (!target) throw new ActionError("That team member was not found in this workspace.");
      if (target.is_owner) {
        throw new ActionError("The workspace owner cannot be deactivated or removed.", {
          code: "owner_protected",
        });
      }
      if (target.user_id === user.id) {
        throw new ActionError("You cannot deactivate or remove your own account.", {
          code: "self_protected",
        });
      }
      if (target.status === status) {
        throw new ActionError(`That member is already ${status}.`);
      }

      if (status === "active") {
        const handleRows = await tx<
          Array<{ plan_feature: boolean; max_users: number; used_members: number; used_invites: number }>
        >`
          select
            public.has_plan_feature(${businessId}::uuid, 'multiple_staff_accounts') as plan_feature,
            public.get_plan_limit(${businessId}::uuid, 'max_users') as max_users,
            (
              select count(*)::int from public.business_members bm
              where bm.business_id = ${businessId}::uuid
                and bm.is_owner = false
                and bm.status in ('active', 'invited')
            ) as used_members,
            (
              select count(*)::int from public.team_invitations ti
              where ti.business_id = ${businessId}::uuid
                and ti.status = 'pending'
                and ti.expires_at > now()
            ) as used_invites
        `;
        const handle = handleRows[0];
        const maxUsers = Number(handle?.max_users ?? 0);
        const cap = handle?.plan_feature
          ? Math.max(0, maxUsers - 1)
          : Math.min(1, Math.max(0, maxUsers - 1));
        const used = Number(handle?.used_members ?? 0) + Number(handle?.used_invites ?? 0);
        if (used >= cap) {
          throw new ActionError(
            "Your current plan does not allow reactivating this member. Upgrade the plan to add more staff accounts.",
            { code: "plan_limit" },
          );
        }
      }

      await tx`
        update public.business_members
        set status = ${status}::public.member_status,
            joined_at = case
              when ${status} = 'active' and joined_at is null then now()
              else joined_at
            end,
            updated_at = now()
        where id = ${memberId}::uuid
          and business_id = ${businessId}::uuid
          and is_owner = false
      `;

      const actionName =
        status === "suspended"
          ? "member.deactivated"
          : status === "removed"
            ? "member.removed"
            : "member.reactivated";
      await writeAuditLog(tx, {
        businessId,
        actorUserId: user.id,
        action: actionName,
        entityType: "business_member",
        entityId: memberId,
        metadata: {
          email: target.email,
          from_status: target.status,
          to_status: status,
        },
      });

      const verb =
        status === "suspended" ? "deactivated" : status === "removed" ? "removed" : "reactivated";
      await notifyUser(tx, {
        businessId,
        userId: target.user_id,
        type: "account_update",
        title: "Workspace access updated",
        body: `Your membership in ${access.business.name} was ${verb}.`,
        data: { status },
      });

      return `${target.full_name} was ${verb}.`;
    });

    revalidateTeam(businessId);
    return { status: "success", message };
  } catch (error) {
    const friendly = friendlyTeamError(error);
    if (!(friendly instanceof ActionError)) {
      await recordPlatformError({ source: "action.team.setStatus", error, businessId });
    }
    return toErrorFormState(friendly, "Could not update the member status right now.", "team");
  }
}

export async function revokeInvitationAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const rawBusinessId = readString(formData, "businessId");
  const parsed = invitationActionSchema.safeParse({
    invitationId: readString(formData, "invitationId"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Invalid invitation.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const { user: actor, access } = await requireBusinessAccess(rawBusinessId);
  const businessId = access.business.id;
  if (!access.can("members.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Your role does not include permission to revoke invitations.",
    };
  }

  try {
    await withUserContext(actor.id, async (tx) => {
      const rows = await tx<Array<{ id: string; email: string }>>`
        update public.team_invitations
        set status = 'revoked', updated_at = now()
        where id = ${parsed.data.invitationId}::uuid
          and business_id = ${businessId}::uuid
          and status = 'pending'
        returning id, email
      `;
      const row = rows[0];
      if (!row) {
        throw new ActionError("That pending invitation was not found.");
      }
      await writeAuditLog(tx, {
        businessId,
        actorUserId: actor.id,
        action: "invitation.revoked",
        entityType: "team_invitation",
        entityId: row.id,
        metadata: { email: row.email },
      });
    });
    revalidateTeam(businessId);
    return { status: "success", message: "Invitation revoked." };
  } catch (error) {
    const friendly = friendlyTeamError(error);
    if (!(friendly instanceof ActionError)) {
      await recordPlatformError({ source: "action.team.revokeInvitation", error, businessId });
    }
    return toErrorFormState(friendly, "Could not revoke the invitation right now.", "team");
  }
}

export async function acceptInvitationAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = invitationActionSchema.safeParse({
    invitationId: readString(formData, "invitationId"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Invalid invitation.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  const user = await requireUser();
  let businessId: string;
  try {
    businessId = await withUserContext(user.id, async (tx) => {
      const rows = await tx<Array<{ business_id: string }>>`
        select public.team_accept_invitation(${parsed.data.invitationId}::uuid) as business_id
      `;
      const id = rows[0]?.business_id;
      if (!id) throw new ActionError("That invitation is no longer available.");
      return id;
    });
  } catch (error) {
    const friendly = friendlyTeamError(error);
    if (!(friendly instanceof ActionError)) {
      await recordPlatformError({ source: "action.team.acceptInvitation", error });
    }
    return toErrorFormState(friendly, "Could not accept the invitation right now.", "team");
  }

  revalidatePath("/app", "layout");
  revalidatePath("/invitations");
  redirect(`/app/${businessId}`);
}
