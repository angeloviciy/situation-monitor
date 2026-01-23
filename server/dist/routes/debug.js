"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const postgres_1 = require("../db/postgres");
const pipeline_1 = require("../pipeline");
const router = (0, express_1.Router)();
// GET /api/v1/debug/filter-log/:itemId - Get filter decisions for an item
router.get('/filter-log/:itemId', async (req, res) => {
    try {
        const item = await (0, postgres_1.getItemById)(req.params.itemId);
        if (!item) {
            return res.status(404).json({ error: 'Item not found' });
        }
        const filterLog = await (0, postgres_1.getFilterLog)(req.params.itemId);
        res.json({
            item: {
                id: item.id,
                title: item.title,
                url: item.url,
                sourceId: item.sourceId,
                filterDecision: item.filterDecision,
                filterReason: item.filterReason,
                filterTier: item.filterTier,
            },
            filterLog,
        });
    }
    catch (error) {
        console.error('[Debug] Error getting filter log:', error);
        res.status(500).json({ error: 'Failed to get filter log' });
    }
});
// GET /api/v1/debug/item/:itemId - Get full item details
router.get('/item/:itemId', async (req, res) => {
    try {
        const item = await (0, postgres_1.getItemById)(req.params.itemId);
        if (!item) {
            return res.status(404).json({ error: 'Item not found' });
        }
        // Get cluster info if item has a cluster
        let cluster = null;
        let clusterItems = null;
        if (item.clusterId) {
            cluster = await (0, postgres_1.getClusterById)(item.clusterId);
            clusterItems = await (0, postgres_1.getClusterItems)(item.clusterId);
        }
        res.json({
            item,
            cluster,
            clusterItems: clusterItems?.map(ci => ({
                id: ci.id,
                title: ci.title,
                sourceId: ci.sourceId,
                isClusterPrimary: ci.isClusterPrimary,
            })),
        });
    }
    catch (error) {
        console.error('[Debug] Error getting item details:', error);
        res.status(500).json({ error: 'Failed to get item details' });
    }
});
// GET /api/v1/debug/cluster/:clusterId - Get cluster details
router.get('/cluster/:clusterId', async (req, res) => {
    try {
        const cluster = await (0, postgres_1.getClusterById)(req.params.clusterId);
        if (!cluster) {
            return res.status(404).json({ error: 'Cluster not found' });
        }
        const items = await (0, postgres_1.getClusterItems)(req.params.clusterId);
        res.json({
            cluster,
            items: items.map(item => ({
                id: item.id,
                title: item.title,
                url: item.url,
                sourceId: item.sourceId,
                isClusterPrimary: item.isClusterPrimary,
                publishedAt: item.publishedAt,
                filterDecision: item.filterDecision,
            })),
        });
    }
    catch (error) {
        console.error('[Debug] Error getting cluster:', error);
        res.status(500).json({ error: 'Failed to get cluster' });
    }
});
// GET /api/v1/debug/pipeline/stages - Get pipeline stage information
router.get('/pipeline/stages', async (_req, res) => {
    try {
        const stages = pipeline_1.pipeline.getStageNames();
        res.json({ stages });
    }
    catch (error) {
        console.error('[Debug] Error getting pipeline stages:', error);
        res.status(500).json({ error: 'Failed to get pipeline stages' });
    }
});
// POST /api/v1/debug/test-item - Test an item through the pipeline
router.post('/test-item', async (req, res) => {
    try {
        const { title, description, url, sourceId = 'test' } = req.body;
        if (!title || !url) {
            return res.status(400).json({ error: 'title and url are required' });
        }
        const rawItem = {
            sourceType: 'rss',
            sourceId,
            url,
            title,
            description,
            publishedAt: new Date(),
        };
        // Process with dry run (no DB saves)
        const result = await pipeline_1.pipeline.processOne(rawItem, { dryRun: true });
        res.json({
            input: rawItem,
            output: {
                id: result.item.id,
                filterDecision: result.item.filterDecision,
                filterReason: result.item.filterReason,
                filterTier: result.item.filterTier,
                entities: result.item.entities,
                scores: result.item.scores,
                contentHash: result.item.contentHash,
            },
            stats: result.stats,
        });
    }
    catch (error) {
        console.error('[Debug] Error testing item:', error);
        res.status(500).json({ error: 'Failed to test item' });
    }
});
exports.default = router;
//# sourceMappingURL=debug.js.map