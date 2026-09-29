let bootstrapCache: {
  data: unknown;
  timestamp: number;
} | null = null;

const CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL

export function getBootstrapCache() {
  if (!bootstrapCache) return null;
  const now = Date.now();
  if (now - bootstrapCache.timestamp > CACHE_TTL_MS) {
    bootstrapCache = null;
    return null;
  }
  return bootstrapCache.data;
}

export function setBootstrapCache(data: unknown) {
  bootstrapCache = {
    data,
    timestamp: Date.now(),
  };
}

export function invalidateBootstrapCache() {
  bootstrapCache = null;
}
