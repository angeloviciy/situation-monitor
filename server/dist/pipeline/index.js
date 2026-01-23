"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.clusterer = exports.entityExtractor = exports.normalizer = exports.pipeline = exports.Pipeline = void 0;
const normalizer_1 = require("./normalizer");
const entity_extractor_1 = require("./entity-extractor");
const clusterer_1 = require("./clusterer");
const filters_1 = require("./filters");
const postgres_1 = require("../db/postgres");
class Pipeline {
    stages;
    constructor() {
        // Stage order is critical: cheap filters first, enrichment before filters that need it
        this.stages = [
            // Stage 1: Exact Dedup [FILTER] - ~1μs, highest reject rate
            filters_1.dedupFilter,
            // Stage 2: Blocklist [FILTER] - ~10μs, catches spam
            filters_1.blocklistFilter,
            // Stage 3: Entity Extraction [ENRICH] - ~1ms, required for NLP rules
            entity_extractor_1.entityExtractor,
            // Stage 4: NLP Rules [FILTER] - ~1ms, applies user preferences
            filters_1.nlpRulesFilter,
            // Stage 5: Clustering [ENRICH] - ~5ms, groups related articles
            clusterer_1.clusterer,
            // Stage 6: Cluster Dedup [FILTER] - ~0μs, optional per-feed
            filters_1.clusterDedupFilter,
            // Stage 7: AI Arbiter [FILTER] - ~500ms, only for uncertain items
            filters_1.aiArbiterFilter,
        ];
    }
    async process(rawItems, options = {}) {
        const startTime = Date.now();
        const context = { feed: options.feed };
        const skipStages = new Set(options.skipStages || []);
        // Step 1: Normalize all items
        let items = normalizer_1.normalizer.normalizeMany(rawItems);
        const inputCount = items.length;
        const stageStats = [];
        // Step 2: Run through each stage
        for (const stage of this.stages) {
            if (skipStages.has(stage.name)) {
                continue;
            }
            const stageStart = Date.now();
            const stageInput = items.length;
            let passCount = 0;
            let rejectCount = 0;
            let uncertainCount = 0;
            const processed = [];
            for (const item of items) {
                // Skip already rejected items
                if (item.filterDecision === 'reject') {
                    continue;
                }
                const result = await stage.process(item, context);
                // Log filter decision (for audit trail)
                if (!options.dryRun && stage.type === 'filter') {
                    await (0, postgres_1.logFilterDecision)({
                        itemId: item.id,
                        tier: stage.tier,
                        decision: result.decision,
                        ruleName: result.reason,
                        confidence: result.confidence,
                        createdAt: new Date(),
                    });
                }
                // Update item with result
                if (result.decision === 'reject') {
                    item.filterDecision = 'reject';
                    item.filterReason = result.reason || null;
                    item.filterTier = stage.tier;
                    rejectCount++;
                    // Still save if storeAnyway flag is set
                    if (result.storeAnyway && !options.dryRun) {
                        await (0, postgres_1.saveItem)(item);
                    }
                }
                else if (result.decision === 'uncertain') {
                    item.filterDecision = 'uncertain';
                    item.filterReason = result.reason || null;
                    item.ambiguityReason = result.ambiguityReason;
                    uncertainCount++;
                    processed.push(item);
                }
                else {
                    passCount++;
                    processed.push(item);
                }
            }
            items = processed;
            stageStats.push({
                stage: stage.name,
                inputCount: stageInput,
                passCount,
                rejectCount,
                uncertainCount,
                durationMs: Date.now() - stageStart,
            });
        }
        // Step 3: Final pass - resolve any remaining uncertain items as pass
        for (const item of items) {
            if (item.filterDecision === 'uncertain') {
                item.filterDecision = 'pass';
                item.filterReason = 'uncertain_defaulted_to_pass';
            }
        }
        // Step 4: Save passing items to database
        if (!options.dryRun) {
            for (const item of items) {
                if (item.filterDecision === 'pass') {
                    await (0, postgres_1.saveItem)(item);
                    // Link to feed if feed context exists
                    if (options.feed) {
                        await (0, postgres_1.linkItemToFeed)(options.feed.id, item.id);
                    }
                }
            }
        }
        const stats = {
            inputCount,
            outputCount: items.filter(i => i.filterDecision === 'pass').length,
            stageStats,
        };
        console.log(`[Pipeline] Processed ${inputCount} items → ${stats.outputCount} passed (${Date.now() - startTime}ms)`);
        return {
            items: items.filter(i => i.filterDecision === 'pass'),
            stats,
        };
    }
    // Process a single item (useful for testing)
    async processOne(rawItem, options = {}) {
        const result = await this.process([rawItem], options);
        return {
            item: result.items[0] || normalizer_1.normalizer.normalize(rawItem),
            stats: result.stats,
        };
    }
    // Get stage names for configuration
    getStageNames() {
        return this.stages.map(s => s.name);
    }
}
exports.Pipeline = Pipeline;
// Singleton instance
exports.pipeline = new Pipeline();
// Re-export components
var normalizer_2 = require("./normalizer");
Object.defineProperty(exports, "normalizer", { enumerable: true, get: function () { return normalizer_2.normalizer; } });
var entity_extractor_2 = require("./entity-extractor");
Object.defineProperty(exports, "entityExtractor", { enumerable: true, get: function () { return entity_extractor_2.entityExtractor; } });
var clusterer_2 = require("./clusterer");
Object.defineProperty(exports, "clusterer", { enumerable: true, get: function () { return clusterer_2.clusterer; } });
__exportStar(require("./filters"), exports);
//# sourceMappingURL=index.js.map