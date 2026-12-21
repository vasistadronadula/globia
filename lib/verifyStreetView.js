// Verifies that candidate Street View coordinates resolve to an active,
// outdoor Google Street View panorama before loading them into a round.
// Metadata calls to maps.googleapis.com/maps/api/streetview/metadata are
// free of quota charge on Google Maps Platform and fail fast on timeout.

const CACHE_MAX = 400;
const METADATA_TIMEOUT_MS = 2200;
const metadataCache = new Map();

function roundKey(lat, long) {
  return `${Number(lat).toFixed(5)},${Number(long).toFixed(5)}`;
}

function setCache(key, value) {
  if (metadataCache.size >= CACHE_MAX) {
    const oldest = metadataCache.keys().next().value;
    if (oldest !== undefined) metadataCache.delete(oldest);
  }
  metadataCache.set(key, value);
}

/**
 * Check Google Street View Metadata for an outdoor panorama near `loc`.
 * Returns enriched `{ ...loc, lat, long, verifiedPanoId }`, `null` when
 * definitely invalid (`ZERO_RESULTS` / unofficial indoor photosphere when
 * `requireOfficial` is true), or the original `loc` on network/key absence.
 */
export async function verifyOutdoorPanorama(
  loc,
  { radius = 250, requireOfficial = true } = {},
) {
  if (!loc || loc.lat == null || loc.long == null) return null;
  const apiKey = typeof process !== 'undefined' ? (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '') : '';
  if (!apiKey || typeof fetch !== 'function') return loc;

  const key = roundKey(loc.lat, loc.long);
  if (metadataCache.has(key)) {
    const cached = metadataCache.get(key);
    return cached ? { ...loc, ...cached } : null;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), METADATA_TIMEOUT_MS) : null;

  try {
    const url = `https://maps.googleapis.com/maps/api/streetview/metadata?location=${encodeURIComponent(`${loc.lat},${loc.long}`)}&radius=${radius}&source=outdoor&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) {
      return loc;
    }
    const data = await res.json();
    if (!data || data.status !== 'OK' || !data.pano_id || !data.location) {
      setCache(key, null);
      return null;
    }

    // Reject broken/dark non-Google photospheres on official world/country pools
    const copy = typeof data.copyright === 'string' ? data.copyright : '';
    if (requireOfficial && copy && !/google/i.test(copy)) {
      setCache(key, null);
      return null;
    }

    const patch = {
      lat: Number.isFinite(data.location.lat) ? data.location.lat : loc.lat,
      long: Number.isFinite(data.location.lng) ? data.location.lng : loc.long,
      verifiedPanoId: data.pano_id,
    };
    setCache(key, patch);
    return { ...loc, ...patch };
  } catch (e) {
    // Abort or offline hiccup: fail open with the pool item rather than stalling
    return loc;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Pick the first valid outdoor location from `pool`, scanning up to
 * `maxAttempts` candidates and returning `{ location, remaining }`.
 */
export async function pickVerifiedLocation(
  pool,
  {
    sequential = false,
    avoidLatLong = null,
    requireOfficial = true,
    maxAttempts = 6,
  } = {},
) {
  if (!Array.isArray(pool) || pool.length === 0) {
    return { location: null, remaining: [] };
  }

  const triedIndexes = new Set();
  const pickIndex = () => {
    if (sequential) {
      for (let i = 0; i < pool.length; i++) {
        if (!triedIndexes.has(i)) return i;
      }
      return -1;
    }
    const available = [];
    for (let i = 0; i < pool.length; i++) {
      if (!triedIndexes.has(i)) available.push(i);
    }
    if (available.length === 0) return -1;
    let choice = available[Math.floor(Math.random() * available.length)];
    if (avoidLatLong && available.length > 1) {
      for (let t = 0; t < 12; t++) {
        const candidate = pool[choice];
        if (candidate.lat !== avoidLatLong.lat || candidate.long !== avoidLatLong.long) break;
        choice = available[Math.floor(Math.random() * available.length)];
      }
    }
    return choice;
  };

  let chosen = null;
  let chosenIdx = -1;
  const limit = Math.min(maxAttempts, pool.length);

  for (let attempt = 0; attempt < limit; attempt++) {
    const idx = pickIndex();
    if (idx < 0) break;
    triedIndexes.add(idx);
    const verified = await verifyOutdoorPanorama(pool[idx], { requireOfficial });
    if (verified) {
      chosen = verified;
      chosenIdx = idx;
      break;
    }
  }

  if (!chosen) {
    const fallbackIdx = sequential ? 0 : Math.floor(Math.random() * pool.length);
    return {
      location: pool[fallbackIdx],
      remaining: pool.filter((_, i) => i !== fallbackIdx),
    };
  }

  // Drop the selected index and any candidates confirmed invalid during this pick
  const remaining = pool.filter((_, i) => i === chosenIdx ? false : !triedIndexes.has(i));
  return { location: chosen, remaining };
}
