"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const ulid_1 = require("ulid");
const postgres_1 = require("../db/postgres");
const redis_1 = require("../db/redis");
const adapters_1 = require("../adapters");
const pipeline_1 = require("../pipeline");
const router = (0, express_1.Router)();
// GET /api/v1/feeds - List all feeds
router.get('/', async (_req, res) => {
    try {
        const feeds = await (0, postgres_1.getAllFeeds)();
        res.json({ feeds });
    }
    catch (error) {
        console.error('[Feeds] Error listing feeds:', error);
        res.status(500).json({ error: 'Failed to list feeds' });
    }
});
// POST /api/v1/feeds - Create a new feed
router.post('/', async (req, res) => {
    try {
        const { name, description, color, sources, filters, display, isSystemFeed, isPinned, } = req.body;
        if (!name) {
            return res.status(400).json({ error: 'Feed name is required' });
        }
        const feed = {
            id: (0, ulid_1.ulid)(),
            name,
            description: description || '',
            color: color || '#3B82F6',
            sources: sources || [],
            filters: {
                includeKeywords: filters?.includeKeywords || [],
                excludeKeywords: filters?.excludeKeywords || [],
                locations: filters?.locations,
                maxAge: filters?.maxAge,
                // Semantic filter primitives
                topics: filters?.topics, // [{ topic: 'acquisitions', minScore: 0.5 }]
                entityTypes: filters?.entityTypes, // ['startup', 'enterprise']
            },
            display: {
                refreshInterval: display?.refreshInterval || 5,
                density: display?.density || 'normal',
                maxItems: display?.maxItems || 50,
                clusterDedup: display?.clusterDedup || false,
            },
            isSystemFeed: isSystemFeed || false,
            isPinned: isPinned || false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        await (0, postgres_1.saveFeed)(feed);
        res.status(201).json({ feed });
    }
    catch (error) {
        console.error('[Feeds] Error creating feed:', error);
        res.status(500).json({ error: 'Failed to create feed' });
    }
});
// GET /api/v1/feeds/:id - Get a specific feed
router.get('/:id', async (req, res) => {
    try {
        const feed = await (0, postgres_1.getFeedById)(req.params.id);
        if (!feed) {
            return res.status(404).json({ error: 'Feed not found' });
        }
        res.json({ feed });
    }
    catch (error) {
        console.error('[Feeds] Error getting feed:', error);
        res.status(500).json({ error: 'Failed to get feed' });
    }
});
// PUT /api/v1/feeds/:id - Update a feed
router.put('/:id', async (req, res) => {
    try {
        const existingFeed = await (0, postgres_1.getFeedById)(req.params.id);
        if (!existingFeed) {
            return res.status(404).json({ error: 'Feed not found' });
        }
        const updatedFeed = {
            ...existingFeed,
            ...req.body,
            id: existingFeed.id, // Prevent ID change
            createdAt: existingFeed.createdAt, // Preserve creation date
            updatedAt: new Date().toISOString(),
        };
        await (0, postgres_1.saveFeed)(updatedFeed);
        await (0, redis_1.invalidateFeedCache)(updatedFeed.id);
        res.json({ feed: updatedFeed });
    }
    catch (error) {
        console.error('[Feeds] Error updating feed:', error);
        res.status(500).json({ error: 'Failed to update feed' });
    }
});
// DELETE /api/v1/feeds/:id - Delete a feed
router.delete('/:id', async (req, res) => {
    try {
        const feed = await (0, postgres_1.getFeedById)(req.params.id);
        if (!feed) {
            return res.status(404).json({ error: 'Feed not found' });
        }
        if (feed.isSystemFeed) {
            return res.status(400).json({ error: 'Cannot delete system feed' });
        }
        await (0, postgres_1.deleteFeed)(req.params.id);
        await (0, redis_1.invalidateFeedCache)(req.params.id);
        res.json({ success: true });
    }
    catch (error) {
        console.error('[Feeds] Error deleting feed:', error);
        res.status(500).json({ error: 'Failed to delete feed' });
    }
});
// GET /api/v1/feeds/:id/items - Get items for a feed
router.get('/:id/items', async (req, res) => {
    try {
        const feed = await (0, postgres_1.getFeedById)(req.params.id);
        if (!feed) {
            return res.status(404).json({ error: 'Feed not found' });
        }
        const limit = Math.min(parseInt(req.query.limit) || 50, 200);
        const cursor = req.query.cursor;
        const skipCache = req.query.skipCache === 'true';
        // Check cache first (only if no cursor and not skipping cache)
        if (!cursor && !skipCache) {
            const cached = await (0, redis_1.getCachedFeedItems)(feed.id);
            if (cached) {
                return res.json({
                    items: cached,
                    total: cached.length,
                    cursor: null,
                    hasMore: false,
                    cached: true,
                });
            }
        }
        // Get items from database
        const result = await (0, postgres_1.getItemsForFeed)(feed.id, { limit, cursor });
        // Cache if first page
        if (!cursor) {
            await (0, redis_1.cacheFeedItems)(feed.id, result.items);
        }
        res.json({
            items: result.items,
            total: result.items.length,
            cursor: result.cursor,
            hasMore: result.cursor !== null,
            cached: false,
        });
    }
    catch (error) {
        console.error('[Feeds] Error getting feed items:', error);
        res.status(500).json({ error: 'Failed to get feed items' });
    }
});
// POST /api/v1/feeds/:id/refresh - Trigger a feed refresh
router.post('/:id/refresh', async (req, res) => {
    try {
        const feed = await (0, postgres_1.getFeedById)(req.params.id);
        if (!feed) {
            return res.status(404).json({ error: 'Feed not found' });
        }
        // Fetch from all enabled sources
        const allRawItems = [];
        for (const source of feed.sources) {
            if (!source.enabled)
                continue;
            try {
                if (source.type === 'rss') {
                    const adapter = new adapters_1.RssAdapter({
                        name: source.name,
                        url: source.url,
                    });
                    const items = await adapter.fetch();
                    allRawItems.push(...items);
                }
                // Add other source types here as they're implemented
            }
            catch (sourceError) {
                console.error(`[Feeds] Error fetching source ${source.name}:`, sourceError);
            }
        }
        // Process through pipeline
        const result = await pipeline_1.pipeline.process(allRawItems, { feed });
        // Invalidate cache
        await (0, redis_1.invalidateFeedCache)(feed.id);
        res.json({
            success: true,
            stats: result.stats,
            itemCount: result.items.length,
        });
    }
    catch (error) {
        console.error('[Feeds] Error refreshing feed:', error);
        res.status(500).json({ error: 'Failed to refresh feed' });
    }
});
// GET /api/v1/feeds/recent - Get recent items across all feeds
router.get('/recent/all', async (req, res) => {
    try {
        const limit = Math.min(parseInt(req.query.limit) || 100, 500);
        const hours = Math.min(parseInt(req.query.hours) || 48, 168);
        const items = await (0, postgres_1.getRecentItems)({ limit, hours });
        res.json({
            items,
            total: items.length,
        });
    }
    catch (error) {
        console.error('[Feeds] Error getting recent items:', error);
        res.status(500).json({ error: 'Failed to get recent items' });
    }
});
exports.default = router;
//# sourceMappingURL=feeds.js.map