"use client";

import { useActionState } from "react";
import { ImagePlus } from "lucide-react";
import { createProductAction, updateProductAction } from "@/actions/inventory";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import type { CategoryItem, ProductDetail } from "@/lib/inventory/queries";

export function ProductForm({
  businessId,
  categories,
  product,
}: {
  businessId: string;
  categories: CategoryItem[];
  product?: ProductDetail;
}) {
  const isEdit = Boolean(product);
  const [state, formAction] = useActionState(
    isEdit ? updateProductAction : createProductAction,
    initialFormState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate encType="multipart/form-data" className="space-y-5">
      <input type="hidden" name="businessId" value={businessId} />
      {product ? <input type="hidden" name="productId" value={product.id} /> : null}

      {state.status === "error" && state.message ? (
        <Alert variant="error" title={isEdit ? "Could not update product" : "Could not add product"}>
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Product name" htmlFor="product-name" error={errors.name} className="sm:col-span-2">
          <Input
            id="product-name"
            name="name"
            defaultValue={product?.name ?? ""}
            maxLength={200}
            required
            placeholder="e.g. Bottled water 1L"
          />
        </Field>

        <Field label="SKU" htmlFor="product-sku" error={errors.sku} optional>
          <Input id="product-sku" name="sku" defaultValue={product?.sku ?? ""} maxLength={80} />
        </Field>
        <Field label="Barcode" htmlFor="product-barcode" error={errors.barcode} optional>
          <Input id="product-barcode" name="barcode" defaultValue={product?.barcode ?? ""} maxLength={80} />
        </Field>

        <Field label="Category" htmlFor="product-category" error={errors.categoryId} optional>
          <Select id="product-category" name="categoryId" defaultValue={product?.categoryId ?? ""}>
            <option value="">Uncategorized</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unit" htmlFor="product-unit" error={errors.unit} hint="e.g. piece, box, kg, litre">
          <Input id="product-unit" name="unit" defaultValue={product?.unit ?? "unit"} maxLength={40} required />
        </Field>

        <Field label="Cost price" htmlFor="product-cost" error={errors.costPrice}>
          <Input
            id="product-cost"
            name="costPrice"
            type="number"
            min="0"
            step="0.01"
            defaultValue={product ? String(product.costPrice) : "0"}
            required
          />
        </Field>
        <Field label="Selling price" htmlFor="product-price" error={errors.sellingPrice}>
          <Input
            id="product-price"
            name="sellingPrice"
            type="number"
            min="0"
            step="0.01"
            defaultValue={product ? String(product.sellingPrice) : "0"}
            required
          />
        </Field>

        <Field label="Tax rate (%)" htmlFor="product-tax" error={errors.taxRate}>
          <Input
            id="product-tax"
            name="taxRate"
            type="number"
            min="0"
            max="100"
            step="0.01"
            defaultValue={product ? String(product.taxRate) : "0"}
          />
        </Field>
        <Field label="Minimum stock level" htmlFor="product-reorder" error={errors.reorderLevel} hint="Low-stock alerts trigger at or below this quantity.">
          <Input
            id="product-reorder"
            name="reorderLevel"
            type="number"
            min="0"
            step="0.001"
            defaultValue={product ? String(product.reorderLevel) : "0"}
          />
        </Field>

        <Field
          label={isEdit ? "Current quantity" : "Opening quantity"}
          htmlFor="product-quantity"
          error={errors.quantity}
          hint={isEdit ? "Changing this records an adjustment in stock history." : "Recorded as opening stock when tracking is enabled."}
        >
          <Input
            id="product-quantity"
            name="quantity"
            type="number"
            min="0"
            step="0.001"
            defaultValue={product ? String(product.quantity) : "0"}
          />
        </Field>

        <Field label="Product image" htmlFor="product-image" error={errors.image} optional hint="PNG, JPG or WebP up to 2 MB.">
          <Input
            id="product-image"
            name="image"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="h-auto py-2"
          />
        </Field>

        <Field label="Description" htmlFor="product-description" error={errors.description} optional className="sm:col-span-2">
          <Textarea
            id="product-description"
            name="description"
            rows={3}
            maxLength={2000}
            defaultValue={product?.description ?? ""}
          />
        </Field>
      </div>

      <div className="flex flex-wrap gap-5 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
        <label className="flex items-center gap-2 text-sm font-medium text-navy-900">
          <input
            type="checkbox"
            name="trackInventory"
            defaultChecked={product ? product.trackInventory : true}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Track inventory for this product
        </label>
        {isEdit ? (
          <label className="flex items-center gap-2 text-sm font-medium text-navy-900">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={product?.isActive ?? true}
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            Active in catalog
          </label>
        ) : null}
      </div>

      {product?.imageUrl ? (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3">
          <p className="text-xs font-medium text-slate-600">Current image</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={product.imageUrl}
            alt={product.name}
            className="h-28 w-28 rounded-xl border border-slate-200 object-cover"
          />
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <input type="checkbox" name="removeImage" className="h-3.5 w-3.5" />
            Remove current image
          </label>
        </div>
      ) : (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <ImagePlus aria-hidden="true" className="h-4 w-4" />
          Images are stored privately for this business and served through an authenticated route.
        </p>
      )}

      <div className="flex justify-end">
        <SubmitButton pendingText={isEdit ? "Saving…" : "Adding product…"}>
          {isEdit ? "Save product" : "Add product"}
        </SubmitButton>
      </div>
    </form>
  );
}
