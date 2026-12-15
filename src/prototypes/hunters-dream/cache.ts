const CACHE_PREFIX = "hunters-dream-assets-";
export const ASSET_VERSION = "v12";
export const CACHE_NAME = `${CACHE_PREFIX}${ASSET_VERSION}`;

let cleaned = false;

async function openAssetCache() {
  if (typeof caches === "undefined") return null;
  try {
    if (!cleaned) {
      cleaned = true;
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k)),
      );
    }
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

export function versionedUrl(url: string) {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}v=${ASSET_VERSION}`;
}

// Fetch static Hunter's Dream assets through a versioned Cache API store so
// repeat visits skip network transfer, while version bumps also bust browser
// HTTP disk caches. Falls back silently to plain fetch in sandboxed contexts.
export async function cachedFetch(
  url: string,
  signal?: AbortSignal,
): Promise<Response> {
  const cache = await openAssetCache();
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit && hit.ok) return hit;
    } catch {
      // Fall through to network fetch.
    }
  }
  const response = await fetch(versionedUrl(url), { signal });
  if (cache && response.ok) {
    void cache.put(url, response.clone()).catch(() => {});
  }
  return response;
}
