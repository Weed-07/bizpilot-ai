"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { withUserContext, type DbTransaction } from "@/lib/db/tenant";
import { LogoStorageError } from "@/lib/storage";
import {
  deleteProductImage,
  uploadProductImage,
  type UploadedProductImage,
} from "@/lib/storage/product-images";
import {
  categorySchema,
  categoryUpdateSchema,
  idActionSchema,
  productSchema,
  stockAdjustmentSchema,
  stockPurchaseSchema,
  supplierSchema,
  supplierUpdateSchema,
  toggleActiveSchema,
} from "@/lib/validation/operations";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import { ActionError, roundMoney, toErrorFormState } from "./errors";
import type { FormState } from "./state";

type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  quantity: string | number;
  cost_price: string | number;
  track_inventory: boolean;
  image_url: string | null;
};

function parseJsonArray(raw: string): unknown {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function localProductImageFromUrl(url: string | null, businessId: string): UploadedProductImage | null {
  if (!url) return null;
  const prefix = `/api/uploads/products/${businessId}/`;
  if (!url.startsWith(prefix)) return null;
  const filename = url.slice(prefix.length);
  if (!filename) return null;
  return { url, key: `${businessId}/${filename}`, provider: "local" };
}

async function readUploadedImage(
  formData: FormData,
  businessId: string,
): Promise<{ uploaded: UploadedProductImage | null; error?: string }> {
  const entry = formData.get("image");
  if (!(entry instanceof File) || entry.size === 0) return { uploaded: null };
  try {
    return { uploaded: await uploadProductImage({ file: entry, businessId }) };
  } catch (error) {
    if (error instanceof LogoStorageError) return { uploaded: null, error: error.message };
    return { uploaded: null, error: "Could not process the image upload." };
  }
}

function mapInventoryError(error: unknown, duplicateMessage: string): FormState {
  if (error instanceof Error && error.message.includes("product_plan_limit")) {
    return {
      status: "error",
      code: "plan_limit",
      message:
        "Your current plan's product limit has been reached. Archive unused products or upgrade your plan in Subscription settings.",
    };
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String((error as { code?: unknown }).code ?? "");
    if (code === "23505") {
      return { status: "error", message: duplicateMessage, code: "duplicate" };
    }
    if (code === "23503") {
      return {
        status: "error",
        message: "This record is referenced by other records. Archive it instead of deleting.",
        code: "reference",
      };
    }
  }
  return toErrorFormState(error, "We could not complete that inventory change. Please try again.", "inventory");
}

async function insertInventoryMovement(
  tx: DbTransaction,
  input: {
    businessId: string;
    productId: string;
    movementType: "opening_balance" | "purchase" | "sale" | "return" | "adjustment" | "transfer_in" | "transfer_out";
    quantity: number;
    sign: 1 | -1;
    unitCost: number | null;
    referenceType: string | null;
    referenceId: string | null;
    notes: string | null;
    occurredAt?: Date;
    createdBy: string;
  },
) {
  await tx`
    insert into public.inventory_movements (
      business_id, product_id, movement_type, quantity, sign, unit_cost,
      reference_type, reference_id, notes, occurred_at, created_by
    )
    values (
      ${input.businessId}::uuid,
      ${input.productId}::uuid,
      ${input.movementType}::public.inventory_movement_type,
      ${input.quantity},
      ${input.sign},
      ${input.unitCost},
      ${input.referenceType},
      ${input.referenceId}::uuid,
      ${input.notes},
      ${input.occurredAt ?? new Date()},
      ${input.createdBy}::uuid
    )
  `;
}

export async function createProductAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("products.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage products." };
  }

  const parsed = productSchema.safeParse({
    name: readString(formData, "name"),
    sku: readString(formData, "sku") || undefined,
    barcode: readString(formData, "barcode") || undefined,
    categoryId: readString(formData, "categoryId") || undefined,
    description: readString(formData, "description") || undefined,
    unit: readString(formData, "unit") || "unit",
    costPrice: readString(formData, "costPrice") || "0",
    sellingPrice: readString(formData, "sellingPrice") || "0",
    taxRate: readString(formData, "taxRate") || "0",
    reorderLevel: readString(formData, "reorderLevel") || "0",
    quantity: readString(formData, "quantity") || "0",
    trackInventory: formData.get("trackInventory") === "on",
    isActive: true,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted product fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;

  const upload = await readUploadedImage(formData, businessId);
  if (upload.error) {
    return { status: "error", message: upload.error, fieldErrors: { image: upload.error } };
  }

  let productId: string | null = null;
  try {
    productId = await withUserContext(user.id, async (tx) => {
      if (input.categoryId) {
        const categoryRows = await tx<{ id: string }[]>`
          select id from public.categories
          where business_id = ${access.business.id}::uuid and id = ${input.categoryId}::uuid
          limit 1
        `;
        if (!categoryRows[0]) {
          throw new ActionError("The selected category was not found in this business.", {
            fieldErrors: { categoryId: "Choose a category from this business." },
          });
        }
      }
      const limitRows = await tx<Array<{ limit: number; used: number }>>`
        select
          public.get_plan_limit(${access.business.id}::uuid, 'max_products') as "limit",
          (select count(*)::int from public.products p where p.business_id = ${access.business.id}::uuid) as used
      `;
      const productLimit = Number(limitRows[0]?.limit ?? 0);
      const productUsed = Number(limitRows[0]?.used ?? 0);
      if (productLimit > 0 && productUsed >= productLimit) {
        throw new ActionError(
          `Your plan allows up to ${productLimit} products and you currently have ${productUsed}. Upgrade your plan in Subscription settings to add more.`,
          { code: "plan_limit" },
        );
      }

      const openingQty = input.trackInventory ? input.quantity : 0;
      const rows = await tx<{ id: string }[]>`
        insert into public.products (
          business_id, category_id, sku, barcode, name, description, unit,
          cost_price, selling_price, tax_rate, track_inventory, reorder_level,
          quantity, is_active, image_url
        )
        values (
          ${access.business.id}::uuid,
          ${input.categoryId ?? null}::uuid,
          ${input.sku ?? null},
          ${input.barcode ?? null},
          ${input.name},
          ${input.description ?? null},
          ${input.unit},
          ${roundMoney(input.costPrice)},
          ${roundMoney(input.sellingPrice)},
          ${input.taxRate},
          ${input.trackInventory},
          ${input.reorderLevel},
          ${openingQty},
          true,
          ${upload.uploaded?.url ?? null}
        )
        returning id
      `;
      const createdId = rows[0].id;
      if (input.trackInventory && openingQty > 0) {
        await insertInventoryMovement(tx, {
          businessId: access.business.id,
          productId: createdId,
          movementType: "opening_balance",
          quantity: openingQty,
          sign: 1,
          unitCost: roundMoney(input.costPrice),
          referenceType: "product",
          referenceId: createdId,
          notes: "Opening stock",
          createdBy: user.id,
        });
      }
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "product.created",
        entityType: "product",
        entityId: createdId,
        metadata: { name: input.name, opening_stock: openingQty },
      });
      return createdId;
    });
  } catch (error) {
    if (upload.uploaded) await deleteProductImage(upload.uploaded);
    return mapInventoryError(error, "A product with this SKU or barcode already exists.");
  }

  if (!productId) {
    if (upload.uploaded) await deleteProductImage(upload.uploaded);
    return { status: "error", message: "Could not create the product right now." };
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  redirect(`/app/${access.business.id}/inventory/${productId}?created=1`);
}

export async function updateProductAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const productId = readString(formData, "productId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("products.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage products." };
  }

  const parsed = productSchema.safeParse({
    name: readString(formData, "name"),
    sku: readString(formData, "sku") || undefined,
    barcode: readString(formData, "barcode") || undefined,
    categoryId: readString(formData, "categoryId") || undefined,
    description: readString(formData, "description") || undefined,
    unit: readString(formData, "unit") || "unit",
    costPrice: readString(formData, "costPrice") || "0",
    sellingPrice: readString(formData, "sellingPrice") || "0",
    taxRate: readString(formData, "taxRate") || "0",
    reorderLevel: readString(formData, "reorderLevel") || "0",
    quantity: readString(formData, "quantity") || "0",
    trackInventory: formData.get("trackInventory") === "on",
    isActive: formData.get("isActive") === "on",
  });
  const idParsed = idActionSchema.safeParse({ businessId, id: productId });
  if (!parsed.success || !idParsed.success) {
    const fieldErrors = parsed.success ? {} : fieldErrorsFromZod(parsed.error);
    if (!idParsed.success) fieldErrors.productId = "Invalid product.";
    return {
      status: "error",
      message: "Please review the highlighted product fields.",
      fieldErrors,
    };
  }
  const input = parsed.data;

  const removeImage = formData.get("removeImage") === "on";
  const upload = await readUploadedImage(formData, businessId);
  if (upload.error) {
    return { status: "error", message: upload.error, fieldErrors: { image: upload.error } };
  }

  let oldLocalImage: UploadedProductImage | null = null;
  try {
    await withUserContext(user.id, async (tx) => {
      const existingRows = await tx<ProductRow[]>`
        select id, name, sku, quantity, cost_price, track_inventory, image_url
        from public.products
        where business_id = ${access.business.id}::uuid and id = ${productId}::uuid
        limit 1
        for update
      `;
      const existing = existingRows[0];
      if (!existing) throw new ActionError("Product not found in this business.");

      if (input.categoryId) {
        const categoryRows = await tx<{ id: string }[]>`
          select id from public.categories
          where business_id = ${access.business.id}::uuid and id = ${input.categoryId}::uuid
          limit 1
        `;
        if (!categoryRows[0]) {
          throw new ActionError("The selected category was not found in this business.", {
            fieldErrors: { categoryId: "Choose a category from this business." },
          });
        }
      }

      const oldQuantity = Number(existing.quantity);
      const targetQuantity = input.trackInventory ? input.quantity : 0;
      const delta = roundMoney(targetQuantity - oldQuantity);
      const newImageUrl = upload.uploaded
        ? upload.uploaded.url
        : removeImage
          ? null
          : existing.image_url;

      await tx`
        update public.products
        set category_id = ${input.categoryId ?? null}::uuid,
            sku = ${input.sku ?? null},
            barcode = ${input.barcode ?? null},
            name = ${input.name},
            description = ${input.description ?? null},
            unit = ${input.unit},
            cost_price = ${roundMoney(input.costPrice)},
            selling_price = ${roundMoney(input.sellingPrice)},
            tax_rate = ${input.taxRate},
            track_inventory = ${input.trackInventory},
            reorder_level = ${input.reorderLevel},
            quantity = ${targetQuantity},
            is_active = ${input.isActive},
            image_url = ${newImageUrl}
        where business_id = ${access.business.id}::uuid and id = ${productId}::uuid
      `;

      if (delta !== 0) {
        await insertInventoryMovement(tx, {
          businessId: access.business.id,
          productId,
          movementType: "adjustment",
          quantity: Math.abs(delta),
          sign: delta > 0 ? 1 : -1,
          unitCost: roundMoney(input.costPrice),
          referenceType: "product_edit",
          referenceId: productId,
          notes: `Quantity changed from ${oldQuantity} to ${targetQuantity}`,
          createdBy: user.id,
        });
      }

      if (existing.image_url && existing.image_url !== newImageUrl) {
        oldLocalImage = localProductImageFromUrl(existing.image_url, access.business.id);
      }

      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "product.updated",
        entityType: "product",
        entityId: productId,
        metadata: {
          name: input.name,
          previous_quantity: oldQuantity,
          new_quantity: targetQuantity,
          is_active: input.isActive,
        },
      });
    });
  } catch (error) {
    if (upload.uploaded) await deleteProductImage(upload.uploaded);
    return mapInventoryError(error, "A product with this SKU or barcode already exists.");
  }

  if (oldLocalImage) await deleteProductImage(oldLocalImage);
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Product updated." };
}

export async function toggleProductActiveAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("products.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage products." };
  }
  const parsed = toggleActiveSchema.safeParse({
    businessId,
    id: readString(formData, "id"),
    active: readString(formData, "active") === "true",
  });
  if (!parsed.success) {
    return { status: "error", message: "Invalid product selection." };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string; name: string }[]>`
        update public.products
        set is_active = ${parsed.data.active}
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.id}::uuid
        returning id, name
      `;
      if (!rows[0]) throw new ActionError("Product not found in this business.");
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: parsed.data.active ? "product.restored" : "product.archived",
        entityType: "product",
        entityId: parsed.data.id,
        metadata: { name: rows[0].name },
      });
    });
  } catch (error) {
    return mapInventoryError(error, "Could not update the product.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return {
    status: "success",
    message: parsed.data.active ? "Product restored." : "Product archived.",
  };
}

export async function deleteProductAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("products.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage products." };
  }
  const parsed = idActionSchema.safeParse({ businessId, id: readString(formData, "id") });
  if (!parsed.success) return { status: "error", message: "Invalid product selection." };
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string; name: string }[]>`
        delete from public.products
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.id}::uuid
        returning id, name
      `;
      if (!rows[0]) throw new ActionError("Product not found in this business.");
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "product.deleted",
        entityType: "product",
        entityId: parsed.data.id,
        metadata: { name: rows[0].name },
      });
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && String((error as { code?: unknown }).code) === "23503") {
      return {
        status: "error",
        message: "This product has sales, purchases, or stock history and cannot be deleted. Archive it instead.",
        code: "reference",
      };
    }
    return mapInventoryError(error, "Could not delete the product.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  redirect(`/app/${access.business.id}/inventory?deleted=1`);
}

export async function createCategoryAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("categories.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage categories." };
  }
  const parsed = categorySchema.safeParse({
    name: readString(formData, "name"),
    description: readString(formData, "description") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the category details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string }[]>`
        insert into public.categories (business_id, name, description)
        values (${access.business.id}::uuid, ${parsed.data.name}, ${parsed.data.description ?? null})
        returning id
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "category.created",
        entityType: "category",
        entityId: rows[0].id,
        metadata: { name: parsed.data.name },
      });
    });
  } catch (error) {
    return mapInventoryError(error, "A category with this name already exists.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Category created." };
}

export async function updateCategoryAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("categories.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage categories." };
  }
  const parsed = categoryUpdateSchema.safeParse({
    categoryId: readString(formData, "categoryId"),
    name: readString(formData, "name"),
    description: readString(formData, "description") || undefined,
    isActive: readString(formData, "isActive") === "true",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the category details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string }[]>`
        update public.categories
        set name = ${parsed.data.name},
            description = ${parsed.data.description ?? null},
            is_active = ${parsed.data.isActive}
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.categoryId}::uuid
        returning id
      `;
      if (!rows[0]) throw new ActionError("Category not found in this business.");
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "category.updated",
        entityType: "category",
        entityId: parsed.data.categoryId,
        metadata: { name: parsed.data.name, is_active: parsed.data.isActive },
      });
    });
  } catch (error) {
    return mapInventoryError(error, "A category with this name already exists.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Category updated." };
}

export async function createSupplierAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("suppliers.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage suppliers." };
  }
  const parsed = supplierSchema.safeParse({
    name: readString(formData, "name"),
    contactName: readString(formData, "contactName") || undefined,
    email: readString(formData, "email") || undefined,
    phone: readString(formData, "phone") || undefined,
    address: readString(formData, "address") || undefined,
    notes: readString(formData, "notes") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the supplier details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string }[]>`
        insert into public.suppliers (
          business_id, name, contact_name, email, phone, address, notes
        )
        values (
          ${access.business.id}::uuid,
          ${parsed.data.name},
          ${parsed.data.contactName ?? null},
          ${parsed.data.email ?? null},
          ${parsed.data.phone ?? null},
          ${parsed.data.address ?? null},
          ${parsed.data.notes ?? null}
        )
        returning id
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "supplier.created",
        entityType: "supplier",
        entityId: rows[0].id,
        metadata: { name: parsed.data.name },
      });
    });
  } catch (error) {
    return mapInventoryError(error, "A supplier with this name already exists.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Supplier added." };
}

export async function updateSupplierAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("suppliers.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to manage suppliers." };
  }
  const parsed = supplierUpdateSchema.safeParse({
    supplierId: readString(formData, "supplierId"),
    name: readString(formData, "name"),
    contactName: readString(formData, "contactName") || undefined,
    email: readString(formData, "email") || undefined,
    phone: readString(formData, "phone") || undefined,
    address: readString(formData, "address") || undefined,
    notes: readString(formData, "notes") || undefined,
    isActive: readString(formData, "isActive") === "true",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the supplier details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<{ id: string }[]>`
        update public.suppliers
        set name = ${parsed.data.name},
            contact_name = ${parsed.data.contactName ?? null},
            email = ${parsed.data.email ?? null},
            phone = ${parsed.data.phone ?? null},
            address = ${parsed.data.address ?? null},
            notes = ${parsed.data.notes ?? null},
            is_active = ${parsed.data.isActive}
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.supplierId}::uuid
        returning id
      `;
      if (!rows[0]) throw new ActionError("Supplier not found in this business.");
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "supplier.updated",
        entityType: "supplier",
        entityId: parsed.data.supplierId,
        metadata: { name: parsed.data.name, is_active: parsed.data.isActive },
      });
    });
  } catch (error) {
    return mapInventoryError(error, "A supplier with this name already exists.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Supplier updated." };
}

export async function createStockPurchaseAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("inventory.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to record stock purchases." };
  }
  const parsed = stockPurchaseSchema.safeParse({
    supplierId: readString(formData, "supplierId") || undefined,
    reference: readString(formData, "reference") || undefined,
    notes: readString(formData, "notes") || undefined,
    purchasedAt: readString(formData, "purchasedAt") || undefined,
    items: parseJsonArray(readString(formData, "items")),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted purchase details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;
  const purchasedAt = input.purchasedAt ? new Date(input.purchasedAt) : new Date();
  if (Number.isNaN(purchasedAt.getTime())) {
    return { status: "error", message: "Enter a valid purchase date.", fieldErrors: { purchasedAt: "Invalid date." } };
  }

  try {
    await withUserContext(user.id, async (tx) => {
      if (input.supplierId) {
        const supplierRows = await tx<{ id: string }[]>`
          select id from public.suppliers
          where business_id = ${access.business.id}::uuid and id = ${input.supplierId}::uuid
          limit 1
        `;
        if (!supplierRows[0]) {
          throw new ActionError("The selected supplier was not found in this business.", {
            fieldErrors: { supplierId: "Choose a supplier from this business." },
          });
        }
      }

      const productIds = Array.from(new Set(input.items.map((item) => item.productId))).sort();
      const products = await tx<ProductRow[]>`
        select id, name, sku, quantity, cost_price, track_inventory, image_url
        from public.products
        where business_id = ${access.business.id}::uuid
          and id = any(${productIds}::uuid[])
        order by id
        for update
      `;
      const productMap = new Map(products.map((product) => [product.id, product]));
      if (productMap.size !== productIds.length) {
        throw new ActionError("One or more selected products could not be found.", {
          fieldErrors: { items: "Choose products that belong to this business." },
        });
      }

      const purchaseId = randomUUID();
      let total = 0;
      const computedItems = input.items.map((item) => {
        const lineTotal = roundMoney(item.quantity * item.unitCost);
        total = roundMoney(total + lineTotal);
        return { ...item, lineTotal };
      });

      await tx`
        insert into public.stock_purchases (
          id, business_id, supplier_id, reference, total, notes, purchased_at, created_by
        )
        values (
          ${purchaseId}::uuid,
          ${access.business.id}::uuid,
          ${input.supplierId ?? null}::uuid,
          ${input.reference ?? null},
          ${total},
          ${input.notes ?? null},
          ${purchasedAt},
          ${user.id}::uuid
        )
      `;

      for (const item of computedItems) {
        await tx`
          insert into public.stock_purchase_items (
            business_id, purchase_id, product_id, quantity, unit_cost, line_total
          )
          values (
            ${access.business.id}::uuid,
            ${purchaseId}::uuid,
            ${item.productId}::uuid,
            ${item.quantity},
            ${roundMoney(item.unitCost)},
            ${item.lineTotal}
          )
        `;
      }

      const aggregate = new Map<string, { quantity: number; costTotal: number }>();
      for (const item of computedItems) {
        const current = aggregate.get(item.productId) ?? { quantity: 0, costTotal: 0 };
        current.quantity += item.quantity;
        current.costTotal += item.quantity * item.unitCost;
        aggregate.set(item.productId, current);
      }

      for (const [productId, totals] of aggregate) {
        const product = productMap.get(productId);
        if (!product) continue;
        const averageCost = totals.quantity > 0 ? roundMoney(totals.costTotal / totals.quantity) : Number(product.cost_price);
        if (product.track_inventory) {
          await tx`
            update public.products
            set quantity = quantity + ${totals.quantity},
                cost_price = ${averageCost}
            where business_id = ${access.business.id}::uuid and id = ${productId}::uuid
          `;
          await insertInventoryMovement(tx, {
            businessId: access.business.id,
            productId,
            movementType: "purchase",
            quantity: totals.quantity,
            sign: 1,
            unitCost: averageCost,
            referenceType: "stock_purchase",
            referenceId: purchaseId,
            notes: input.reference ?? "Stock purchase",
            occurredAt: purchasedAt,
            createdBy: user.id,
          });
        } else {
          await tx`
            update public.products
            set cost_price = ${averageCost}
            where business_id = ${access.business.id}::uuid and id = ${productId}::uuid
          `;
        }
      }

      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "stock_purchase.created",
        entityType: "stock_purchase",
        entityId: purchaseId,
        metadata: {
          total,
          item_count: computedItems.length,
          supplier_id: input.supplierId ?? null,
          reference: input.reference ?? null,
        },
      });
    });
  } catch (error) {
    return mapInventoryError(error, "Could not record the stock purchase. Please try again.");
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  redirect(`/app/${access.business.id}/inventory/purchases?created=1`);
}

export async function adjustStockAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("inventory.manage")) {
    return { status: "error", code: "forbidden", message: "You do not have permission to adjust stock." };
  }
  const parsed = stockAdjustmentSchema.safeParse({
    productId: readString(formData, "productId"),
    movementType: readString(formData, "movementType") || "adjustment",
    direction: readString(formData, "direction"),
    quantity: readString(formData, "quantity"),
    reason: readString(formData, "reason"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the stock adjustment details.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;
  if (
    (input.movementType === "return" || input.movementType === "transfer_in") &&
    input.direction !== "in"
  ) {
    return {
      status: "error",
      message: "Returns and transfers in must increase stock.",
      fieldErrors: { direction: "Choose an increase." },
    };
  }
  if (input.movementType === "transfer_out" && input.direction !== "out") {
    return {
      status: "error",
      message: "Transfers out must decrease stock.",
      fieldErrors: { direction: "Choose a decrease." },
    };
  }

  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<ProductRow[]>`
        select id, name, sku, quantity, cost_price, track_inventory, image_url
        from public.products
        where business_id = ${access.business.id}::uuid and id = ${input.productId}::uuid
        limit 1
        for update
      `;
      const product = rows[0];
      if (!product) throw new ActionError("Product not found in this business.");
      if (!product.track_inventory) {
        throw new ActionError("This product does not track inventory.");
      }
      const currentQty = Number(product.quantity);
      const sign = input.direction === "in" ? 1 : -1;
      if (sign === -1 && input.quantity > currentQty) {
        throw new ActionError(`Cannot reduce stock below zero. Only ${currentQty} available.`, {
          fieldErrors: { quantity: "Quantity is larger than current stock." },
        });
      }
      await tx`
        update public.products
        set quantity = ${
          Math.round((currentQty + sign * input.quantity) * 1000) / 1000
        }
        where business_id = ${access.business.id}::uuid and id = ${input.productId}::uuid
      `;
      await insertInventoryMovement(tx, {
        businessId: access.business.id,
        productId: input.productId,
        movementType: input.movementType,
        quantity: input.quantity,
        sign,
        unitCost: Number(product.cost_price),
        referenceType: "manual_adjustment",
        referenceId: null,
        notes: input.reason,
        createdBy: user.id,
      });
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "inventory.adjusted",
        entityType: "product",
        entityId: input.productId,
        metadata: {
          movement_type: input.movementType,
          direction: input.direction,
          quantity: input.quantity,
          reason: input.reason,
        },
      });
    });
  } catch (error) {
    return mapInventoryError(error, "Could not adjust stock. Please try again.");
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Stock adjusted and movement recorded." };
}
