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
