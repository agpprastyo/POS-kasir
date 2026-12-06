export async function getCachedJson<T>(kv: KVNamespace, key: string): Promise<T | null> {
  const raw = await kv.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setCachedJson<T>(
  kv: KVNamespace,
  key: string,
  value: T,
  ttlSeconds = 300
): Promise<void> {
  await kv.put(key, JSON.stringify(value), { expirationTtl: ttlSeconds });
}

export async function deleteCached(kv: KVNamespace, key: string): Promise<void> {
  await kv.delete(key);
}
