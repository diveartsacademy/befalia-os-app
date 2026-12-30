// Short server cache for desk reads. A warm instance keeps the last payload,
// and Vercel Runtime Cache keeps it across instances when that cache is on.
const mem = new Map();

async function runtimeCache() {
  try {
    const mod = await import('@vercel/functions');
    return mod.getCache();
  } catch (e) {
    return null;
  }
}

function cacheOn() {
  return !!(process.env.VERCEL || process.env.DESK_CACHE === '1');
}

export async function readDeskCache(key) {
  if (!cacheOn()) return null;
  const hit = mem.get(key);
  if (hit && hit.payload) return hit;
  const cache = await runtimeCache();
  if (!cache) return null;
  try {
    const stored = await cache.get(key);
    if (stored && stored.payload) {
      mem.set(key, { at: Number(stored.at) || 0, payload: stored.payload });
      return mem.get(key);
    }
  } catch (e) { /* a miss just reads Notion */ }
  return null;
}

export async function writeDeskCache(key, payload, tag) {
  if (!cacheOn()) return;
  const entry = { at: Date.now(), payload };
  mem.set(key, entry);
  const cache = await runtimeCache();
  if (!cache) return;
  try {
    await cache.set(key, entry, { ttl: 180, tags: [tag || key], name: key });
  } catch (e) { /* the next read can rebuild it */ }
}

export async function clearDeskCache(key, tag) {
  mem.delete(key);
  if (tag) {
    for (const existing of Array.from(mem.keys())) {
      if (existing === tag || existing.indexOf(tag + ':') === 0) mem.delete(existing);
    }
  }
  const cache = await runtimeCache();
  if (!cache) return;
  try {
    if (tag) await cache.expireTag(tag);
    else await cache.delete(key);
  } catch (e) { /* a later write replaces the entry */ }
}

export function resetDeskCache() { mem.clear(); }
