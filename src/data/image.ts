export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const MAX_SIDE = 1600;

/** Null when the file is acceptable, otherwise a sentence for the person. */
export function imageProblem(file: { type: string; size: number }): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return 'Use a JPG, PNG or WebP picture.';
  if (file.size > MAX_IMAGE_BYTES) return 'That picture is larger than 5 MB. Pick a smaller one.';
  if (file.size === 0) return 'That file is empty.';
  return null;
}

/** Only web links are kept as picture links: nothing that runs code or reads local files. */
export function imageUrlProblem(url: string): string | null {
  if (!url.trim()) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? null : 'Use a link that starts with https://.';
  } catch {
    return 'That doesn’t look like a web link.';
  }
}

export interface PreparedImage {
  data: ArrayBuffer;
  mime: string;
}

/**
 * Downscale large photos so a receipt costs a few hundred KB instead of several MB.
 * If anything about that fails, the original file is kept as it is.
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const original = async (): Promise<PreparedImage> => ({ data: await file.arrayBuffer(), mime: file.type });
  try {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return await original();
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 600 * 1024) {
      bitmap.close();
      return await original();
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return await original();
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
    if (!blob || blob.size >= file.size) return await original();
    return { data: await blob.arrayBuffer(), mime: blob.type || 'image/webp' };
  } catch {
    return original();
  }
}
