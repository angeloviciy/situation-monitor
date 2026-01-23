"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getRedis = getRedis;
exports.bloomAdd = bloomAdd;
exports.bloomExists = bloomExists;
exports.addContentHash = addContentHash;
exports.contentHashExists = contentHashExists;
exports.cacheFeedItems = cacheFeedItems;
exports.getCachedFeedItems = getCachedFeedItems;
exports.invalidateFeedCache = invalidateFeedCache;
exports.checkRateLimit = checkRateLimit;
exports.publishFeedUpdate = publishFeedUpdate;
exports.subscribeToFeedUpdates = subscribeToFeedUpdates;
exports.isRedisHealthy = isRedisHealthy;
exports.closeRedis = closeRedis;
const ioredis_1 = __importDefault(require("ioredis"));
let redis = null;
function getRedis() {
    if (!redis) {
        const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
        redis = new ioredis_1.default(redisUrl, {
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
function hashString(str, seed) {
    let hash = seed;
    for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return hash % BLOOM_FILTER_SIZE;
}
async function bloomAdd(key, value) {
    const client = getRedis();
    const pipeline = client.pipeline();
    for (let i = 0; i < BLOOM_HASH_FUNCTIONS; i++) {
        const position = hashString(value, i * 1000);
        pipeline.setbit(key, position, 1);
    }
    await pipeline.exec();
}
async function bloomExists(key, value) {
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
async function addContentHash(hash) {
    await bloomAdd(CONTENT_HASH_KEY, hash);
}
async function contentHashExists(hash) {
    return bloomExists(CONTENT_HASH_KEY, hash);
}
// Feed cache
const FEED_CACHE_PREFIX = 'feed_engine:feed_cache:';
const FEED_CACHE_TTL = 300; // 5 minutes
async function cacheFeedItems(feedId, items) {
    const client = getRedis();
    const key = FEED_CACHE_PREFIX + feedId;
    await client.setex(key, FEED_CACHE_TTL, JSON.stringify(items));
}
async function getCachedFeedItems(feedId) {
    const client = getRedis();
    const key = FEED_CACHE_PREFIX + feedId;
    const cached = await client.get(key);
    if (cached) {
        return JSON.parse(cached);
    }
    return null;
}
async function invalidateFeedCache(feedId) {
    const client = getRedis();
    const key = FEED_CACHE_PREFIX + feedId;
    await client.del(key);
}
// Rate limiting
const RATE_LIMIT_PREFIX = 'feed_engine:rate_limit:';
async function checkRateLimit(key, limit, windowSeconds) {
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
async function publishFeedUpdate(feedId, items) {
    const client = getRedis();
    await client.publish('feed_updates', JSON.stringify({ feedId, items }));
}
function subscribeToFeedUpdates(callback) {
    const subscriber = new ioredis_1.default(process.env.REDIS_URL || 'redis://localhost:6379');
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
async function isRedisHealthy() {
    try {
        const client = getRedis();
        const result = await client.ping();
        return result === 'PONG';
    }
    catch {
        return false;
    }
}
async function closeRedis() {
    if (redis) {
        await redis.quit();
        redis = null;
    }
}
//# sourceMappingURL=redis.js.map