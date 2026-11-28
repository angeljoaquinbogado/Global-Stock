"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase";

export const PRODUCT_IMAGE_BUCKET = "product-images";
export const MAX_UPLOAD_IMAGE_BYTES = 8 * 1024 * 1024;
export const ALLOWED_PRODUCT_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif"
]);

const SAFE_DATA_IMAGE_PATTERN =
  /^data:image\/(webp|png|jpeg|jpg|avif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Validates that a product image reference uses a safe web or raster data URL
 * so untrusted strings (such as SVG scripts or javascript: URLs) never render.
 */
export function isSafeProductImageUrl(value?: string | null): value is string {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 350_000) return false;
  if (SAFE_DATA_IMAGE_PATTERN.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

async function decodeImageSource(blob: Blob): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(blob);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close()
    };
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo leer la imagen."));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl)
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * Resizes and encodes an image in the browser (max 512px WebP/JPEG) so table
 * thumbnails stay lightweight and smooth without hurting scrolling FPS.
 */
export async function optimizeProductImageBlob(
  blob: Blob,
  maxDimension = 512
): Promise<{ optimizedBlob: Blob; dataUrl: string; mimeType: string }> {
  const source = await decodeImageSource(blob);
  try {
    const srcW = Math.max(1, source.width);
    const srcH = Math.max(1, source.height);
    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("El navegador no pudo procesar la imagen.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    source.draw(ctx, targetW, targetH);

    const exportAs = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) =>
        canvas.toBlob((out) => resolve(out), mime, quality)
      );

    let optimizedBlob = await exportAs("image/webp", 0.82);
    let mimeType = "image/webp";

    if (!optimizedBlob || optimizedBlob.type !== "image/webp") {
      optimizedBlob = await exportAs("image/jpeg", 0.84);
      mimeType = "image/jpeg";
    }

    if (!optimizedBlob) {
      throw new Error("No pudimos optimizar la imagen seleccionada.");
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") resolve(reader.result);
        else reject(new Error("No pudimos leer la imagen optimizada."));
      };
      reader.onerror = () => reject(new Error("Error al leer la imagen."));
      reader.readAsDataURL(optimizedBlob);
    });

    return { optimizedBlob, dataUrl, mimeType };
  } finally {
    source.cleanup();
  }
}

function sanitizeSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "item";
}

/**
 * Optimizes an uploaded image file and uploads it to tenant-scoped Supabase
 * Storage when available, falling back to a compact WebP data URL if offline
 * or if the remote bucket has not been provisioned yet.
 */
export async function prepareAndStoreProductImage({
  blob,
  businessId,
  productId,
  demoMode = false
}: {
  blob: Blob;
  businessId?: string | null;
  productId: string;
  demoMode?: boolean;
}): Promise<{ imageUrl: string; storedInCloud: boolean }> {
  const { optimizedBlob, dataUrl, mimeType } = await optimizeProductImageBlob(blob);

  if (!demoMode && businessId) {
    try {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session?.user?.id) {
          const ext = mimeType === "image/webp" ? "webp" : "jpg";
          const objectPath = `${sanitizeSegment(businessId)}/${sanitizeSegment(productId)}-${Date.now()}.${ext}`;
          const { error: uploadError } = await supabase.storage
            .from(PRODUCT_IMAGE_BUCKET)
            .upload(objectPath, optimizedBlob, {
              contentType: mimeType,
              cacheControl: "31536000",
              upsert: true
            });

          if (!uploadError) {
            const { data: publicData } = supabase.storage
              .from(PRODUCT_IMAGE_BUCKET)
              .getPublicUrl(objectPath);
            if (isSafeProductImageUrl(publicData?.publicUrl)) {
              return { imageUrl: publicData.publicUrl, storedInCloud: true };
            }
          }
        }
      }
    } catch {
      // Fallback transparently to compact inline WebP so the user never loses the photo.
    }
  }

  return { imageUrl: dataUrl, storedInCloud: false };
}

export function validateImageFile(file: File): string | null {
  const mime = file.type.trim().toLowerCase();
  if (!ALLOWED_PRODUCT_IMAGE_MIME_TYPES.has(mime)) {
    return "Formato no válido. Usá JPG, PNG, WebP o AVIF.";
  }
  if (file.size <= 0) {
    return "El archivo seleccionado está vacío.";
  }
  if (file.size > MAX_UPLOAD_IMAGE_BYTES) {
    return "La imagen supera los 8 MB permitidos.";
  }
  return null;
}
