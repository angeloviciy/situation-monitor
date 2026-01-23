import Redis from 'ioredis';
export declare function getRedis(): Redis;
export declare function bloomAdd(key: string, value: string): Promise<void>;
export declare function bloomExists(key: string, value: string): Promise<boolean>;
export declare function addContentHash(hash: string): Promise<void>;
export declare function contentHashExists(hash: string): Promise<boolean>;
export declare function cacheFeedItems(feedId: string, items: any[]): Promise<void>;
export declare function getCachedFeedItems(feedId: string): Promise<any[] | null>;
export declare function invalidateFeedCache(feedId: string): Promise<void>;
export declare function checkRateLimit(key: string, limit: number, windowSeconds: number): Promise<{
    allowed: boolean;
    remaining: number;
    resetAt: number;
}>;
export declare function publishFeedUpdate(feedId: string, items: any[]): Promise<void>;
export declare function subscribeToFeedUpdates(callback: (feedId: string, items: any[]) => void): Redis;
export declare function isRedisHealthy(): Promise<boolean>;
export declare function closeRedis(): Promise<void>;
//# sourceMappingURL=redis.d.ts.map