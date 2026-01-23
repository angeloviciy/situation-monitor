"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const adapters_1 = require("../adapters");
const pipeline_1 = require("../pipeline");
const postgres_1 = require("../db/postgres");
const router = (0, express_1.Router)();
// POST /api/v1/sources/preview - Preview items from a source URL without saving
router.post('/preview', async (req, res) => {
    try {
        const { url, type = 'rss', limit = 10 } = req.body;
        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }
        let rawItems = [];
        if (type === 'rss') {
            const adapter = new adapters_1.RssAdapter({
                name: 'preview',
                url,
                maxItems: Math.min(limit, 50),
            });
            try {
                rawItems = await adapter.fetch();
            }
            catch (fetchError) {
                return res.status(400).json({
                    error: 'Failed to fetch RSS feed',
                    details: fetchError.message,
                });
            }
        }
        else {
            return res.status(400).json({ error: `Unsupported source type: ${type}` });
        }
        // Run through pipeline in dry-run mode (no DB writes)
        const result = await pipeline_1.pipeline.process(rawItems, { dryRun: true });
        res.json({
            items: result.items.slice(0, limit),
            total: rawItems.length,
            passed: result.items.length,
            stats: result.stats,
        });
    }
    catch (error) {
        console.error('[Sources] Error previewing source:', error);
        res.status(500).json({
            error: 'Failed to preview source',
            details: error.message,
        });
    }
});
// POST /api/v1/sources/validate - Validate a source URL
router.post('/validate', async (req, res) => {
    try {
        const { url, type = 'rss' } = req.body;
        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }
        if (type === 'rss') {
            const adapter = new adapters_1.RssAdapter({
                name: 'validation',
                url,
                maxItems: 1,
            });
            const isHealthy = await adapter.isHealthy();
            if (isHealthy) {
                // Fetch one item to get feed metadata
                const items = await adapter.fetch();
                const sampleItem = items[0];
                res.json({
                    valid: true,
                    type: 'rss',
                    sampleItem: sampleItem ? {
                        title: sampleItem.title,
                        url: sampleItem.url,
                        publishedAt: sampleItem.publishedAt,
                    } : null,
                    feedInfo: sampleItem?.rawData ? {
                        title: sampleItem.rawData.feedTitle,
                        link: sampleItem.rawData.feedLink,
                    } : null,
                });
            }
            else {
                res.json({
                    valid: false,
                    error: 'Could not fetch RSS feed',
                });
            }
        }
        else {
            res.status(400).json({ error: `Unsupported source type: ${type}` });
        }
    }
    catch (error) {
        console.error('[Sources] Error validating source:', error);
        res.json({
            valid: false,
            error: error.message,
        });
    }
});
// GET /api/v1/sources/stats - Get source statistics
router.get('/stats', async (_req, res) => {
    try {
        const result = await (0, postgres_1.query)(`
      SELECT
        source_type,
        source_id,
        COUNT(*) as item_count,
        COUNT(*) FILTER (WHERE filter_decision = 'pass') as passed_count,
        COUNT(*) FILTER (WHERE filter_decision = 'reject') as rejected_count,
        MAX(fetched_at) as last_fetch
      FROM items
      WHERE fetched_at > NOW() - INTERVAL '24 hours'
      GROUP BY source_type, source_id
      ORDER BY item_count DESC
    `);
        res.json({
            sources: result.rows,
            timeRange: '24 hours',
        });
    }
    catch (error) {
        console.error('[Sources] Error getting stats:', error);
        res.status(500).json({ error: 'Failed to get source stats' });
    }
});
exports.default = router;
//# sourceMappingURL=sources.js.map