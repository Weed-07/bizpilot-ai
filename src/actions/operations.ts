"use server";

import { revalidatePath } from "next/cache";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { withUserContext } from "@/lib/db/tenant";
import {
  paymentMethodsConfigSchema,
  taskSchema,
  taskUpdateSchema,
} from "@/lib/validation/operations";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import { ActionError, toErrorFormState } from "./errors";
import type { FormState } from "./state";

export async function updatePaymentMethodsAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("business.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to change business payment settings.",
    };
  }
  const methods = formData
    .getAll("methods")
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  const parsed = paymentMethodsConfigSchema.safeParse({ methods });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Choose at least one valid payment method.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      await tx`
        update public.businesses
        set enabled_payment_methods = (
          select array_agg(value::public.payment_method)
          from unnest(${parsed.data.methods}::text[]) as value
        )
        where id = ${access.business.id}::uuid
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "business.payment_methods_updated",
        entityType: "business",
        entityId: access.business.id,
        metadata: { methods: parsed.data.methods },
      });
    });
  } catch (error) {
    return toErrorFormState(error, "Could not update payment methods.", "operations");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Payment methods updated." };
}

export async function createTaskAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("business.view")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to add tasks." };
  }
  const parsed = taskSchema.safeParse({
    businessId,
    title: readString(formData, "title"),
    description: readString(formData, "description") || undefined,
    dueDate: readString(formData, "dueDate") || undefined,
    priority: readString(formData, "priority") || "normal",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the task details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string }[]>`
        insert into public.tasks (
          business_id, title, description, due_date, priority, created_by
        )
        values (
          ${access.business.id}::uuid,
          ${input.title},
          ${input.description ?? null},
          ${input.dueDate ?? null}::date,
          ${input.priority},
          ${user.id}::uuid
        )
        returning id
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "task.created",
        entityType: "task",
        entityId: rows[0].id,
        metadata: { title: input.title, priority: input.priority },
      });
    });
  } catch (error) {
    return toErrorFormState(error, "Could not create the task.", "operations");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Task added." };
}

export async function updateTaskStatusAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("business.view")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to update tasks." };
  }
  const parsed = taskUpdateSchema.safeParse({
    businessId,
    taskId: readString(formData, "taskId"),
    status: readString(formData, "status"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Invalid task update." };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const completed = parsed.data.status === "completed";
      const rows = await tx<{ id: string; title: string }[]>`
        update public.tasks
        set status = ${parsed.data.status},
            completed_at = ${completed ? new Date() : null},
            completed_by = ${completed ? user.id : null}::uuid
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.taskId}::uuid
        returning id, title
      `;
      if (!rows[0]) throw new ActionError("Task not found in this business.");
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: completed ? "task.completed" : "task.reopened",
        entityType: "task",
        entityId: parsed.data.taskId,
        metadata: { title: rows[0].title },
      });
    });
  } catch (error) {
    return toErrorFormState(error, "Could not update the task.", "operations");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return {
    status: "success",
    message: parsed.data.status === "completed" ? "Task completed." : "Task reopened.",
  };
}
