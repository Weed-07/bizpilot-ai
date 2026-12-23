"use server";

import { randomBytes, randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { withUserContext, isUniqueViolation, postgresErrorCode } from "@/lib/db/tenant";
import {
  saleSchema,
  saleUpdateSchema,
  voidSaleSchema,
} from "@/lib/validation/operations";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import { ActionError, roundMoney, toErrorFormState } from "./errors";
import type { FormState } from "./state";

type ProductRow = {
  id: string;
  name: string;
  selling_price: string | number;
  cost_price: string | number;
  tax_rate: string | number;
  track_inventory: boolean;
  quantity: string | number;
  is_active: boolean;
};

type ExistingSaleRow = {
  id: string;
  sale_number: string;
  status: string;
  total: string | number;
};

type BusinessConfigRow = {
  currency: string;
  enabled_payment_methods: string[];
};

type SaleItemRow = {
  product_id: string | null;
  description: string;
  quantity: string | number;
  unit_price: string | number;
  discount: string | number;
  tax_rate: string | number;
};

type ComputedLine = {
  productId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  lineTotal: number;
};

function parseItemsJson(raw: string): unknown {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function generateSaleNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `SALE-${date}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

function computeLines(
  items: Array<{ productId: string; quantity: number; discount: number; unitPrice?: number }>,
  products: Map<string, ProductRow>,
  allowInactiveIds: Set<string> = new Set(),
): { lines: ComputedLine[]; subtotal: number; itemDiscounts: number; taxTotal: number } {
  const lines: ComputedLine[] = [];
  let subtotal = 0;
  let itemDiscounts = 0;
  let taxTotal = 0;

  for (const item of items) {
    const product = products.get(item.productId);
    if (!product) {
      throw new ActionError("One of the selected products is not available in this business.", {
        fieldErrors: { items: "Select products from this business catalog." },
      });
    }
    if (!product.is_active && !allowInactiveIds.has(product.id)) {
      throw new ActionError(`"${product.name}" is archived and cannot be sold.`, {
        fieldErrors: { items: `Restore ${product.name} before selling it.` },
      });
    }
    const unitPrice = roundMoney(
      item.unitPrice !== undefined ? item.unitPrice : Number(product.selling_price),
    );
    const base = roundMoney(item.quantity * unitPrice);
    const discount = roundMoney(Math.min(Math.max(item.discount, 0), base));
    const taxable = roundMoney(base - discount);
    const taxRate = Number(product.tax_rate);
    const lineTax = roundMoney((taxable * taxRate) / 100);
    const lineTotal = roundMoney(taxable + lineTax);
    subtotal = roundMoney(subtotal + base);
    itemDiscounts = roundMoney(itemDiscounts + discount);
    taxTotal = roundMoney(taxTotal + lineTax);
    lines.push({
      productId: product.id,
      description: product.name,
      quantity: item.quantity,
      unitPrice,
      discount,
      taxRate,
      lineTotal,
    });
  }

  return { lines, subtotal, itemDiscounts, taxTotal };
}

function aggregateQuantities(lines: Array<{ productId: string; quantity: number }>): Map<string, number> {
  const map = new Map<string, number>();
  for (const line of lines) {
    map.set(line.productId, (map.get(line.productId) ?? 0) + line.quantity);
  }
  return map;
}

function mapSaleError(error: unknown): FormState {
  const code = postgresErrorCode(error);
  if (code === "23503") {
    return {
      status: "error",
      message: "A selected customer or product no longer exists in this business.",
      code: "reference",
    };
  }
  return toErrorFormState(error, "We could not save the sale right now. Please try again.", "sales");
}

export async function createSaleAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("sales.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to record sales in this workspace.",
    };
  }

  const parsed = saleSchema.safeParse({
    businessId,
    customerId: readString(formData, "customerId") || undefined,
    notes: readString(formData, "notes") || undefined,
    discountTotal: readString(formData, "discountTotal") || "0",
    paidAmount: readString(formData, "paidAmount") || "0",
    paymentMethod: readString(formData, "paymentMethod") || undefined,
    paymentReference: readString(formData, "paymentReference") || undefined,
    idempotencyKey: readString(formData, "idempotencyKey"),
    items: parseItemsJson(readString(formData, "items")),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted sale details and try again.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;

  let saleId: string | null = null;
  try {
    saleId = await withUserContext(user.id, async (tx) => {
      const existing = await tx<{ id: string }[]>`
        select id from public.sales
        where business_id = ${access.business.id}::uuid
          and idempotency_key = ${input.idempotencyKey}::uuid
        limit 1
      `;
      if (existing[0]) return existing[0].id;

      const businessRows = await tx<BusinessConfigRow[]>`
        select currency, enabled_payment_methods::text[] as enabled_payment_methods
        from public.businesses
        where id = ${access.business.id}::uuid
        limit 1
      `;
      const businessConfig = businessRows[0];
      if (!businessConfig) throw new ActionError("This business could not be loaded.");

      const productIds = Array.from(new Set(input.items.map((item) => item.productId))).sort();
      const products = await tx<ProductRow[]>`
        select id, name, selling_price, cost_price, tax_rate, track_inventory, quantity, is_active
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

      const { lines, subtotal, itemDiscounts, taxTotal } = computeLines(input.items, productMap);
      const orderDiscount = roundMoney(input.discountTotal);
      const maxOrderDiscount = roundMoney(subtotal - itemDiscounts);
      if (orderDiscount > maxOrderDiscount) {
        throw new ActionError("The order discount cannot exceed the remaining sale subtotal.", {
          fieldErrors: { discountTotal: "Discount is larger than the discounted subtotal." },
        });
      }
      const discountTotal = roundMoney(itemDiscounts + orderDiscount);
      const total = roundMoney(subtotal - discountTotal + taxTotal);

      const paidAmount = roundMoney(input.paidAmount);
      if (paidAmount > total) {
        throw new ActionError("Amount paid cannot be greater than the sale total.", {
          fieldErrors: { paidAmount: "Reduce the paid amount or increase the items." },
        });
      }
      if (paidAmount < total && !input.customerId) {
        throw new ActionError("Choose a customer for unpaid or partially paid sales so the balance can be tracked.", {
          fieldErrors: { customerId: "A customer is required when a balance remains." },
        });
      }
      if (paidAmount > 0) {
        if (!input.paymentMethod) {
          throw new ActionError("Choose a payment method for the amount received.", {
            fieldErrors: { paymentMethod: "Payment method is required." },
          });
        }
        if (!businessConfig.enabled_payment_methods.includes(input.paymentMethod)) {
          throw new ActionError("That payment method is disabled for this business.", {
            fieldErrors: { paymentMethod: "Choose an enabled payment method." },
          });
        }
      }
      if (input.customerId) {
        const customerRows = await tx<{ id: string; is_active: boolean }[]>`
          select id, is_active from public.customers
          where business_id = ${access.business.id}::uuid and id = ${input.customerId}::uuid
          limit 1
        `;
        if (!customerRows[0]) {
          throw new ActionError("The selected customer was not found in this business.", {
            fieldErrors: { customerId: "Choose a customer from this business." },
          });
        }
      }

      const aggregate = aggregateQuantities(lines);
      for (const [productId, qty] of aggregate) {
        const product = productMap.get(productId);
        if (product?.track_inventory && qty > Number(product.quantity)) {
          throw new ActionError(`Insufficient stock for ${product.name}. Only ${Number(product.quantity)} available.`, {
            fieldErrors: { items: `Insufficient stock for ${product.name}.` },
          });
        }
      }

      const newSaleId = randomUUID();
      const saleNumber = generateSaleNumber();
      const soldAt = new Date();

      await tx`
        insert into public.sales (
          id, business_id, customer_id, sale_number, status, subtotal, discount_total,
          tax_total, total, notes, sold_at, created_by, idempotency_key
        )
        values (
          ${newSaleId}::uuid,
          ${access.business.id}::uuid,
          ${input.customerId ?? null}::uuid,
          ${saleNumber},
          'completed',
          ${subtotal},
          ${discountTotal},
          ${taxTotal},
          ${total},
          ${input.notes ?? null},
          ${soldAt},
          ${user.id}::uuid,
          ${input.idempotencyKey}::uuid
        )
      `;

      for (const line of lines) {
        await tx`
          insert into public.sale_items (
            business_id, sale_id, product_id, description, quantity, unit_price,
            discount, tax_rate, line_total
          )
          values (
            ${access.business.id}::uuid,
            ${newSaleId}::uuid,
            ${line.productId}::uuid,
            ${line.description},
            ${line.quantity},
            ${line.unitPrice},
            ${line.discount},
            ${line.taxRate},
            ${line.lineTotal}
          )
        `;
      }

      for (const [productId, qty] of aggregate) {
        const product = productMap.get(productId);
        if (!product?.track_inventory) continue;
        const updated = await tx<{ id: string }[]>`
          update public.products
          set quantity = quantity - ${qty}
          where business_id = ${access.business.id}::uuid
            and id = ${productId}::uuid
            and quantity >= ${qty}
          returning id
        `;
        if (!updated[0]) {
          throw new ActionError(`Insufficient stock for ${product.name}.`, {
            fieldErrors: { items: `Insufficient stock for ${product.name}.` },
          });
        }
        await tx`
          insert into public.inventory_movements (
            business_id, product_id, movement_type, quantity, sign, unit_cost,
            reference_type, reference_id, notes, occurred_at, created_by
          )
          values (
            ${access.business.id}::uuid,
            ${productId}::uuid,
            'sale',
            ${qty},
            -1,
            ${Number(product.cost_price)},
            'sale',
            ${newSaleId}::uuid,
            ${saleNumber},
            ${soldAt},
            ${user.id}::uuid
          )
        `;
      }

      if (paidAmount > 0) {
        await tx`
          insert into public.payments (
            business_id, sale_id, customer_id, amount, currency, method, reference,
            notes, paid_at, created_by
          )
          values (
            ${access.business.id}::uuid,
            ${newSaleId}::uuid,
            ${input.customerId ?? null}::uuid,
            ${paidAmount},
            ${businessConfig.currency.trim()},
            ${input.paymentMethod!}::public.payment_method,
            ${input.paymentReference ?? null},
            ${"Payment for " + saleNumber},
            ${soldAt},
            ${user.id}::uuid
          )
        `;
      }

      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "sale.created",
        entityType: "sale",
        entityId: newSaleId,
        metadata: {
          sale_number: saleNumber,
          total,
          paid_amount: paidAmount,
          payment_method: input.paymentMethod ?? null,
          item_count: lines.length,
        },
      });

      return newSaleId;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      try {
        const existingId = await withUserContext(user.id, async (tx) => {
          const rows = await tx<{ id: string }[]>`
            select id from public.sales
            where business_id = ${access.business.id}::uuid
              and idempotency_key = ${input.idempotencyKey}::uuid
            limit 1
          `;
          return rows[0]?.id ?? null;
        });
        if (existingId) saleId = existingId;
        else return mapSaleError(error);
      } catch (lookupError) {
        return mapSaleError(lookupError);
      }
    } else {
      return mapSaleError(error);
    }
  }

  if (!saleId) {
    return { status: "error", message: "We could not save the sale right now. Please try again." };
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  redirect(`/app/${access.business.id}/sales/${saleId}?created=1`);
}

export async function updateSaleAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("sales.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to edit sales in this workspace.",
    };
  }

  const parsed = saleUpdateSchema.safeParse({
    businessId,
    saleId: readString(formData, "saleId"),
    customerId: readString(formData, "customerId") || undefined,
    notes: readString(formData, "notes") || undefined,
    discountTotal: readString(formData, "discountTotal") || "0",
    items: parseItemsJson(readString(formData, "items")),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted sale details and try again.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;

  try {
    await withUserContext(user.id, async (tx) => {
      const saleRows = await tx<ExistingSaleRow[]>`
        select id, sale_number, status, total
        from public.sales
        where business_id = ${access.business.id}::uuid and id = ${input.saleId}::uuid
        limit 1
        for update
      `;
      const sale = saleRows[0];
      if (!sale) throw new ActionError("Sale not found in this business.");
      if (sale.status !== "completed") {
        throw new ActionError("Only completed sales can be edited. Voided sales are read-only.");
      }

      const oldItems = await tx<SaleItemRow[]>`
        select product_id, description, quantity, unit_price, discount, tax_rate
        from public.sale_items
        where business_id = ${access.business.id}::uuid and sale_id = ${input.saleId}::uuid
      `;

      const oldQty = new Map<string, number>();
      for (const item of oldItems) {
        if (item.product_id) {
          oldQty.set(item.product_id, (oldQty.get(item.product_id) ?? 0) + Number(item.quantity));
        }
      }
      const newQtyInput = aggregateQuantities(
        input.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      );
      const affectedIds = Array.from(new Set([...oldQty.keys(), ...newQtyInput.keys()])).sort();

      const products = await tx<ProductRow[]>`
        select id, name, selling_price, cost_price, tax_rate, track_inventory, quantity, is_active
        from public.products
        where business_id = ${access.business.id}::uuid
          and id = any(${affectedIds}::uuid[])
        order by id
        for update
      `;
      const productMap = new Map(products.map((product) => [product.id, product]));
      for (const item of input.items) {
        if (!productMap.has(item.productId)) {
          throw new ActionError("One or more selected products could not be found.", {
            fieldErrors: { items: "Choose products that belong to this business." },
          });
        }
      }

      if (input.customerId) {
        const customerRows = await tx<{ id: string }[]>`
          select id from public.customers
          where business_id = ${access.business.id}::uuid and id = ${input.customerId}::uuid
          limit 1
        `;
        if (!customerRows[0]) {
          throw new ActionError("The selected customer was not found in this business.", {
            fieldErrors: { customerId: "Choose a customer from this business." },
          });
        }
      }

      const { lines, subtotal, itemDiscounts, taxTotal } = computeLines(
        input.items,
        productMap,
        new Set(oldQty.keys()),
      );
      const orderDiscount = roundMoney(input.discountTotal);
      const maxOrderDiscount = roundMoney(subtotal - itemDiscounts);
      if (orderDiscount > maxOrderDiscount) {
        throw new ActionError("The order discount cannot exceed the remaining sale subtotal.", {
          fieldErrors: { discountTotal: "Discount is larger than the discounted subtotal." },
        });
      }
      const discountTotal = roundMoney(itemDiscounts + orderDiscount);
      const total = roundMoney(subtotal - discountTotal + taxTotal);

      const paymentRows = await tx<{ paid: string | number }[]>`
        select coalesce(sum(amount), 0) as paid
        from public.payments
        where business_id = ${access.business.id}::uuid and sale_id = ${input.saleId}::uuid
      `;
      const alreadyPaid = roundMoney(Number(paymentRows[0]?.paid ?? 0));
      if (total < alreadyPaid) {
        throw new ActionError(
          `The new total (${total.toFixed(2)}) is lower than payments already recorded (${alreadyPaid.toFixed(2)}).`,
          { fieldErrors: { items: "Increase the sale total or keep existing payments in mind." } },
        );
      }
      if (total > alreadyPaid && !input.customerId) {
        throw new ActionError("Choose a customer for sales with an unpaid balance so it can be tracked.", {
          fieldErrors: { customerId: "A customer is required when a balance remains." },
        });
      }

      for (const productId of affectedIds) {
        const product = productMap.get(productId);
        if (!product) continue;
        const before = oldQty.get(productId) ?? 0;
        const after = newQtyInput.get(productId) ?? 0;
        if (!product.track_inventory) continue;
        const diff = roundMoney(before - after);
        if (diff === 0) continue;
        if (diff > 0) {
          await tx`
            update public.products
            set quantity = quantity + ${diff}
            where business_id = ${access.business.id}::uuid and id = ${productId}::uuid
          `;
          await tx`
            insert into public.inventory_movements (
              business_id, product_id, movement_type, quantity, sign, unit_cost,
              reference_type, reference_id, notes, occurred_at, created_by
            )
            values (
              ${access.business.id}::uuid,
              ${productId}::uuid,
              'return',
              ${diff},
              1,
              ${Number(product.cost_price)},
              'sale_edit',
              ${input.saleId}::uuid,
              ${`Sale ${sale.sale_number} edited — stock returned`},
              now(),
              ${user.id}::uuid
            )
          `;
        } else {
          const needed = Math.abs(diff);
          if (needed > Number(product.quantity)) {
            throw new ActionError(`Insufficient stock for ${product.name} to apply this edit.`, {
              fieldErrors: { items: `Insufficient stock for ${product.name}.` },
            });
          }
          const updated = await tx<{ id: string }[]>`
            update public.products
            set quantity = quantity - ${needed}
            where business_id = ${access.business.id}::uuid
              and id = ${productId}::uuid
              and quantity >= ${needed}
            returning id
          `;
          if (!updated[0]) {
            throw new ActionError(`Insufficient stock for ${product.name} to apply this edit.`, {
              fieldErrors: { items: `Insufficient stock for ${product.name}.` },
            });
          }
          await tx`
            insert into public.inventory_movements (
              business_id, product_id, movement_type, quantity, sign, unit_cost,
              reference_type, reference_id, notes, occurred_at, created_by
            )
            values (
              ${access.business.id}::uuid,
              ${productId}::uuid,
              'sale',
              ${needed},
              -1,
              ${Number(product.cost_price)},
              'sale_edit',
              ${input.saleId}::uuid,
              ${`Sale ${sale.sale_number} edited — additional stock sold`},
              now(),
              ${user.id}::uuid
            )
          `;
        }
      }

      await tx`
        update public.sales
        set customer_id = ${input.customerId ?? null}::uuid,
            subtotal = ${subtotal},
            discount_total = ${discountTotal},
            tax_total = ${taxTotal},
            total = ${total},
            notes = ${input.notes ?? null}
        where business_id = ${access.business.id}::uuid and id = ${input.saleId}::uuid
      `;

      await tx`
        delete from public.sale_items
        where business_id = ${access.business.id}::uuid and sale_id = ${input.saleId}::uuid
      `;
      for (const line of lines) {
        await tx`
          insert into public.sale_items (
            business_id, sale_id, product_id, description, quantity, unit_price,
            discount, tax_rate, line_total
          )
          values (
            ${access.business.id}::uuid,
            ${input.saleId}::uuid,
            ${line.productId}::uuid,
            ${line.description},
            ${line.quantity},
            ${line.unitPrice},
            ${line.discount},
            ${line.taxRate},
            ${line.lineTotal}
          )
        `;
      }

      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "sale.updated",
        entityType: "sale",
        entityId: input.saleId,
        metadata: {
          sale_number: sale.sale_number,
          previous_total: Number(sale.total),
          new_total: total,
          item_count: lines.length,
        },
      });
    });
  } catch (error) {
    return mapSaleError(error);
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Sale updated and inventory reconciled." };
}

export async function voidSaleAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("sales.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to void sales in this workspace.",
    };
  }
  const parsed = voidSaleSchema.safeParse({
    businessId,
    saleId: readString(formData, "saleId"),
    reason: readString(formData, "reason"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Enter a clear reason before voiding this sale.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;

  try {
    await withUserContext(user.id, async (tx) => {
      const saleRows = await tx<ExistingSaleRow[]>`
        select id, sale_number, status, total
        from public.sales
        where business_id = ${access.business.id}::uuid and id = ${input.saleId}::uuid
        limit 1
        for update
      `;
      const sale = saleRows[0];
      if (!sale) throw new ActionError("Sale not found in this business.");
      if (sale.status === "cancelled") throw new ActionError("This sale is already voided.");
      if (sale.status !== "completed") {
        throw new ActionError("Only completed sales can be voided.");
      }

      const items = await tx<SaleItemRow[]>`
        select product_id, description, quantity, unit_price, discount, tax_rate
        from public.sale_items
        where business_id = ${access.business.id}::uuid and sale_id = ${input.saleId}::uuid
      `;
      const qtyByProduct = new Map<string, number>();
      for (const item of items) {
        if (!item.product_id) continue;
        qtyByProduct.set(item.product_id, (qtyByProduct.get(item.product_id) ?? 0) + Number(item.quantity));
      }
      const productIds = Array.from(qtyByProduct.keys()).sort();
      if (productIds.length > 0) {
        const products = await tx<ProductRow[]>`
          select id, name, selling_price, cost_price, tax_rate, track_inventory, quantity, is_active
          from public.products
          where business_id = ${access.business.id}::uuid
            and id = any(${productIds}::uuid[])
          order by id
          for update
        `;
        const productMap = new Map(products.map((product) => [product.id, product]));
        for (const [productId, qty] of qtyByProduct) {
          const product = productMap.get(productId);
          if (!product?.track_inventory) continue;
          await tx`
            update public.products
            set quantity = quantity + ${qty}
            where business_id = ${access.business.id}::uuid and id = ${productId}::uuid
          `;
          await tx`
            insert into public.inventory_movements (
              business_id, product_id, movement_type, quantity, sign, unit_cost,
              reference_type, reference_id, notes, occurred_at, created_by
            )
            values (
              ${access.business.id}::uuid,
              ${productId}::uuid,
              'return',
              ${qty},
              1,
              ${Number(product.cost_price)},
              'sale_void',
              ${input.saleId}::uuid,
              ${`Void ${sale.sale_number}: ${input.reason}`},
              now(),
              ${user.id}::uuid
            )
          `;
        }
      }

      await tx`
        update public.sales
        set status = 'cancelled',
            void_reason = ${input.reason}
        where business_id = ${access.business.id}::uuid and id = ${input.saleId}::uuid
      `;

      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "sale.voided",
        entityType: "sale",
        entityId: input.saleId,
        metadata: {
          sale_number: sale.sale_number,
          total: Number(sale.total),
          reason: input.reason,
        },
      });
    });
  } catch (error) {
    return mapSaleError(error);
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Sale voided, inventory restored, and audit log recorded." };
}
