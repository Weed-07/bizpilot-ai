import "server-only";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { resolveAuthConfig } from "@/lib/env";
import { LogoStorageError, validateLogoFile } from "./index";

export type UploadedProductImage = {
  url: string;
  key: string;
  provider: "supabase" | "local";
};

export async function uploadProductImage(input: {
  file: File;
  businessId: string;
}): Promise<UploadedProductImage> {
  const validated = await validateLogoFile(input.file);
  if (!validated.ok) throw new LogoStorageError(validated.message);

  const config = resolveAuthConfig();
  const filename = `${randomUUID()}.${validated.kind}`;
  const key = `${input.businessId}/${filename}`;

  if (config.provider === "supabase" && config.serviceRoleKey) {
    const supabase = createClient(config.supabaseUrl, config.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const bucket = process.env.SUPABASE_PRODUCT_BUCKET?.trim() || "product-images";
    const { error } = await supabase.storage.from(bucket).upload(key, validated.buffer, {
      contentType: validated.mime,
      cacheControl: "3600",
      upsert: false,
    });
    if (error) {
      throw new LogoStorageError("Could not upload the product image. Try again or continue without an image.");
    }
    const { data } = supabase.storage.from(bucket).getPublicUrl(key);
    return { url: data.publicUrl, key, provider: "supabase" };
  }

  const target = path.join(process.cwd(), "var", "uploads", "products", input.businessId);
  try {
    await mkdir(target, { recursive: true });
    await writeFile(path.join(target, filename), validated.buffer, { flag: "wx" });
  } catch {
    throw new LogoStorageError("Could not save the product image on this server.");
  }
  return { url: `/api/uploads/products/${input.businessId}/${filename}`, key, provider: "local" };
}

export async function deleteProductImage(image: UploadedProductImage): Promise<void> {
  try {
    if (image.provider === "supabase") {
      const config = resolveAuthConfig();
      if (config.provider !== "supabase" || !config.serviceRoleKey) return;
      const supabase = createClient(config.supabaseUrl, config.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const bucket = process.env.SUPABASE_PRODUCT_BUCKET?.trim() || "product-images";
      await supabase.storage.from(bucket).remove([image.key]);
      return;
    }
    await unlink(path.join(process.cwd(), "var", "uploads", "products", image.key));
  } catch {
    // Best-effort cleanup.
  }
}

export function localProductImagePath(businessId: string, filename: string): string {
  return path.join(process.cwd(), "var", "uploads", "products", businessId, filename);
}
