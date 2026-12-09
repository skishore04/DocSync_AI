import { getRedisClient } from '../config/redis.js';

const SIM_DOC_TTL_SECONDS = 60 * 60; // 1 hour ephemeral cache for demo simulator jobs
const memoryFallback = new Map();

function getKey(syncJobId) {
  return `sim:docs:${syncJobId}`;
}

export async function setEphemeralSimulationDocs(syncJobId, docs) {
  const payload = {
    originalDoc: String(docs.originalDoc || ''),
    suggestedDoc: String(docs.suggestedDoc || ''),
  };

  memoryFallback.set(String(syncJobId), {
    ...payload,
    expiresAt: Date.now() + SIM_DOC_TTL_SECONDS * 1000,
  });

  try {
    const redis = getRedisClient();
    await Promise.race([
      redis.set(getKey(syncJobId), JSON.stringify(payload), 'EX', SIM_DOC_TTL_SECONDS),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1200)),
    ]);
  } catch {
    // Fallback to in-memory TTL store when Redis is unavailable
  }

  return payload;
}

export async function getEphemeralSimulationDocs(syncJobId) {
  try {
    const redis = getRedisClient();
    const raw = await Promise.race([
      redis.get(getKey(syncJobId)),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1200)),
    ]);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        originalDoc: String(parsed.originalDoc || ''),
        suggestedDoc: String(parsed.suggestedDoc || ''),
      };
    }
  } catch {
    // Fall back to in-memory cache
  }

  const cached = memoryFallback.get(String(syncJobId));
  if (cached && cached.expiresAt > Date.now()) {
    return {
      originalDoc: cached.originalDoc,
      suggestedDoc: cached.suggestedDoc,
    };
  }
  memoryFallback.delete(String(syncJobId));
  return { originalDoc: '', suggestedDoc: '' };
}
