import Redis from 'ioredis';

let redis: Redis | null = null;

export function getRedis(): Redis {
  if (!redis) {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });

    redis.on('error', (err) => {
      console.error('[Redis] Connection error:', err.message);
    });

    redis.on('connect', () => {
      console.log('[Redis] Connected');
    });
  }
  return redis;
}

// Simple Bloom filter implementation using Redis bits
// This is a basic implementation - for production, use redis-bloom module
const BLOOM_FILTER_SIZE = 1000000; // 1M bits
const BLOOM_HASH_FUNCTIONS = 7;

function hashString(str: string, seed: number): number {
  let hash = seed;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash % BLOOM_FILTER_SIZE;
}

export async function bloomAdd(key: string, value: string): Promise<void> {
  const client = getRedis();
  const pipeline = client.pipeline();

  for (let i = 0; i < BLOOM_HASH_FUNCTIONS; i++) {
    const position = hashString(value, i * 1000);
    pipeline.setbit(key, position, 1);
  }

  await pipeline.exec();
}

export async function bloomExists(key: string, value: string): Promise<boolean> {
  const client = getRedis();

  for (let i = 0; i < BLOOM_HASH_FUNCTIONS; i++) {
    const position = hashString(value, i * 1000);
    const bit = await client.getbit(key, position);
    if (bit === 0) {
      return false; // Definitely not in set
    }
  }

  return true; // Probably in set (may be false positive)
}

// Content hash bloom filter
const CONTENT_HASH_KEY = 'feed_engine:content_hashes';

export async function addContentHash(hash: string): Promise<void> {
  await bloomAdd(CONTENT_HASH_KEY, hash);
}

export async function contentHashExists(hash: string): Promise<boolean> {
  return bloomExists(CONTENT_HASH_KEY, hash);
}

// Feed cache
const FEED_CACHE_PREFIX = 'feed_engine:feed_cache:';
const FEED_CACHE_TTL = 300; // 5 minutes

export async function cacheFeedItems(feedId: string, items: any[]): Promise<void> {
  const client = getRedis();
  const key = FEED_CACHE_PREFIX + feedId;
  await client.setex(key, FEED_CACHE_TTL, JSON.stringify(items));
}

export async function getCachedFeedItems(feedId: string): Promise<any[] | null> {
  const client = getRedis();
  const key = FEED_CACHE_PREFIX + feedId;
  const cached = await client.get(key);

  if (cached) {
    return JSON.parse(cached);
  }
  return null;
}

export async function invalidateFeedCache(feedId: string): Promise<void> {
  const client = getRedis();
  const key = FEED_CACHE_PREFIX + feedId;
  await client.del(key);
}

// Rate limiting
const RATE_LIMIT_PREFIX = 'feed_engine:rate_limit:';

export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const client = getRedis();
  const fullKey = RATE_LIMIT_PREFIX + key;
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - windowSeconds;

  // Remove old entries
  await client.zremrangebyscore(fullKey, 0, windowStart);

  // Count current entries
  const count = await client.zcard(fullKey);

  if (count >= limit) {
    const oldestEntry = await client.zrange(fullKey, 0, 0, 'WITHSCORES');
    const resetAt = oldestEntry.length > 1 ? parseInt(oldestEntry[1]) + windowSeconds : now;
    return { allowed: false, remaining: 0, resetAt };
  }

  // Add new entry
  await client.zadd(fullKey, now, `${now}:${Math.random()}`);
  await client.expire(fullKey, windowSeconds);

  return {
    allowed: true,
    remaining: limit - count - 1,
    resetAt: now + windowSeconds,
  };
}

// Pub/Sub for real-time updates
export async function publishFeedUpdate(feedId: string, items: any[]): Promise<void> {
  const client = getRedis();
  await client.publish('feed_updates', JSON.stringify({ feedId, items }));
}

export function subscribeToFeedUpdates(
  callback: (feedId: string, items: any[]) => void
): Redis {
  const subscriber = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

  subscriber.subscribe('feed_updates');
  subscriber.on('message', (channel, message) => {
    if (channel === 'feed_updates') {
      const { feedId, items } = JSON.parse(message);
      callback(feedId, items);
    }
  });

  return subscriber;
}

// Health check
export async function isRedisHealthy(): Promise<boolean> {
  try {
    const client = getRedis();
    const result = await client.ping();
    return result === 'PONG';
  } catch {
    return false;
  }
}

export async function closeRedis(): Promise<void> {
  if (redis) {
    await redis.quit();
    redis = null;
  }
}

// Processing stats counters
// Session counter (in-memory, resets on server restart)
let sessionProcessed = 0;

export async function incrementTotalProcessed(count: number = 1): Promise<number> {
  const client = getRedis();
  return client.incrby('feed_engine:stats:total_processed', count);
}

export async function getTotalProcessed(): Promise<number> {
  const client = getRedis();
  const value = await client.get('feed_engine:stats:total_processed');
  return parseInt(value || '0', 10);
}

export function incrementSessionProcessed(count: number = 1): number {
  sessionProcessed += count;
  return sessionProcessed;
}

export function getSessionProcessed(): number {
  return sessionProcessed;
}

export function resetSessionProcessed(): void {
  sessionProcessed = 0;
}
