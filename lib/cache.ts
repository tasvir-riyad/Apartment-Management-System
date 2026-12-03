let bootstrapCache: {
  data: any;
  timestamp: number;
} | null = null;

const CACHE_TTL_MS = 300 * 1000; // 5 minutes TTL (explicitly invalidated on every write)

export function getBootstrapCache() {
  if (!bootstrapCache) return null;
  const now = Date.now();
  if (now - bootstrapCache.timestamp > CACHE_TTL_MS) {
    bootstrapCache = null;
    return null;
  }
  return bootstrapCache.data;
}

export function setBootstrapCache(data: any) {
  bootstrapCache = {
    data,
    timestamp: Date.now(),
  };
}

export function invalidateBootstrapCache() {
  bootstrapCache = null;
}
 