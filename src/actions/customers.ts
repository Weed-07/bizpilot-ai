"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { withUserContext } from "@/lib/db/tenant";
import { customerInteractionSchema, customerSchema } from "@/lib/validation/operations";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import { ActionError, toErrorFormState } from "./errors";
import type { FormState } from "./state";

function mapCustomerError(error: unknown): FormState {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String((error as { code?: unknown }).code ?? "");
    if (code === "23505") {
      return {
        status: "error",
        message: "A customer with this email or reference already exists in this business.",
        code: "duplicate",
      };
    }
  }
  return toErrorFormState(error, "We could not save the customer right now. Please try again.", "customers");
}

export async function createCustomerAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("customers.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage customers." };
  }
  const parsed = customerSchema.safeParse({
    name: readString(formData, "name"),
    phone: readString(formData, "phone") || undefined,
    email: readString(formData, "email") || undefined,
    address: readString(formData, "address") || undefined,
    city: readString(formData, "city") || undefined,
    country: readString(formData, "country") || undefined,
    customerReference: readString(formData, "customerReference") || undefined,
    notes: readString(formData, "notes") || undefined,
    isActive: true,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted customer fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;

  let customerId: string;
  try {
    customerId = await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string }[]>`
        insert into public.customers (
          business_id, name, email, phone, address, city, country,
          customer_reference, notes, is_active
        )
        values (
          ${access.business.id}::uuid,
          ${input.name},
          ${input.email ?? null},
          ${input.phone ?? null},
          ${input.address ?? null},
          ${input.city ?? null},
          ${input.country ?? null},
          ${input.customerReference ?? null},
          ${input.notes ?? null},
          true
        )
        returning id
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "customer.created",
        entityType: "customer",
        entityId: rows[0].id,
        metadata: { name: input.name, reference: input.customerReference ?? null },
      });
      return rows[0].id;
    });
  } catch (error) {
    return mapCustomerError(error);
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  redirect(`/app/${access.business.id}/customers/${customerId}?created=1`);
}

export async function updateCustomerAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const customerId = readString(formData, "customerId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("customers.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage customers." };
  }
  const parsed = customerSchema.safeParse({
    name: readString(formData, "name"),
    phone: readString(formData, "phone") || undefined,
    email: readString(formData, "email") || undefined,
    address: readString(formData, "address") || undefined,
    city: readString(formData, "city") || undefined,
    country: readString(formData, "country") || undefined,
    customerReference: readString(formData, "customerReference") || undefined,
    notes: readString(formData, "notes") || undefined,
    isActive: readString(formData, "isActive") === "on",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted customer fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(customerId)) {
    return { status: "error", message: "Invalid customer." };
  }
  const input = parsed.data;

  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string }[]>`
        update public.customers
        set name = ${input.name},
            email = ${input.email ?? null},
            phone = ${input.phone ?? null},
            address = ${input.address ?? null},
            city = ${input.city ?? null},
            country = ${input.country ?? null},
            customer_reference = ${input.customerReference ?? null},
            notes = ${input.notes ?? null},
            is_active = ${input.isActive}
        where business_id = ${access.business.id}::uuid and id = ${customerId}::uuid
        returning id
      `;
      if (!rows[0]) throw new ActionError("Customer not found in this business.");
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "customer.updated",
        entityType: "customer",
        entityId: customerId,
        metadata: { name: input.name, is_active: input.isActive },
      });
    });
  } catch (error) {
    return mapCustomerError(error);
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Customer profile updated." };
}

export async function recordCustomerInteractionAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("customers.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to record interactions." };
  }
  const parsed = customerInteractionSchema.safeParse({
    customerId: readString(formData, "customerId"),
    interactionType: readString(formData, "interactionType") || "note",
    subject: readString(formData, "subject") || undefined,
    notes: readString(formData, "notes"),
    occurredAt: readString(formData, "occurredAt") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the interaction details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    return {
      status: "error",
      message: "Enter a valid interaction date.",
      fieldErrors: { occurredAt: "Invalid date and time." },
    };
  }

  try {
    await withUserContext(user.id, async (tx) => {
      const customerRows = await tx<{ id: string }[]>`
        select id from public.customers
        where business_id = ${access.business.id}::uuid and id = ${input.customerId}::uuid
        limit 1
      `;
      if (!customerRows[0]) throw new ActionError("Customer not found in this business.");
      const rows = await tx<{ id: string }[]>`
        insert into public.customer_interactions (
          business_id, customer_id, interaction_type, subject, notes, occurred_at, created_by
        )
        values (
          ${access.business.id}::uuid,
          ${input.customerId}::uuid,
          ${input.interactionType},
          ${input.subject ?? null},
          ${input.notes},
          ${occurredAt},
          ${user.id}::uuid
        )
        returning id
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "customer.interaction_recorded",
        entityType: "customer",
        entityId: input.customerId,
        metadata: { interaction_id: rows[0].id, interaction_type: input.interactionType },
      });
    });
  } catch (error) {
    return mapCustomerError(error);
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Interaction recorded." };
}
