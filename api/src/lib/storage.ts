const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

export function validateImageUpload(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return "Invalid file type. Allowed: JPEG, PNG, WebP, GIF";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "File too large. Maximum size is 5MB";
  }
  return null;
}

export async function uploadAsset(
  r2: R2Bucket,
  key: string,
  body: ArrayBuffer | ReadableStream,
  contentType: string
): Promise<string> {
  await r2.put(key, body, {
    httpMetadata: { contentType },
  });
  return `/assets/${key}`;
}

export async function getAsset(r2: R2Bucket, key: string): Promise<R2ObjectBody | null> {
  return r2.get(key);
}

export async function deleteAsset(r2: R2Bucket, key: string): Promise<void> {
  await r2.delete(key);
}
