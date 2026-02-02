import { RawItem, NormalizedItem, FilterStage, FilterContext, FeedConfig, PipelineStats } from '../types';
import { normalizer } from './normalizer';
import { entityExtractor } from './entity-extractor';
import { topicClassifier } from './topic-classifier';
import { clusterer } from './clusterer';
import {
  dedupFilter,
  blocklistFilter,
  ageFilter,
  aiPrimaryFilter,
  clusterDedupFilter,
} from './filters';
import { saveItem, logFilterDecision, linkItemToFeed } from '../db/postgres';
import { incrementTotalProcessed, incrementSessionProcessed } from '../db/redis';

interface PipelineOptions {
  feed?: FeedConfig;
  skipStages?: string[];
  dryRun?: boolean;  // If true, don't save to DB
}

interface StageResult {
  stage: string;
  inputCount: number;
  passCount: number;
  rejectCount: number;
  uncertainCount: number;
  durationMs: number;
}

export class Pipeline {
  private stages: FilterStage[];

  constructor() {
    // AI-FIRST PIPELINE: cheap filters first, then AI makes all decisions
    // Stage order is critical for cost optimization
    this.stages = [
      // Stage 1: Exact Dedup [FILTER] - ~1μs, highest reject rate
      // Also catches items already processed (pass or reject) from previous runs
      dedupFilter,

      // Stage 2: Blocklist [FILTER] - ~10μs, catches spam
      blocklistFilter,

      // Stage 3: Age Filter [FILTER] - ~1μs, rejects old items
      // Extracted from old nlpRulesFilter for early rejection
      ageFilter,

      // Stage 4: Entity Extraction [ENRICH] - ~2-3ms
      // Provides context for AI decision
      entityExtractor,

      // Stage 5: Topic Classification [ENRICH] - ~1ms
      // Provides context for AI decision
      topicClassifier,

      // Stage 6: AI Primary [FILTER] - ~500ms, THE decision maker
      // Judges every item against feed's natural language description
      // REPLACES: nlpRulesFilter + aiArbiterFilter
      // ALWAYS sets storeAnyway: true to persist all decisions for dedup
      aiPrimaryFilter,

      // Stage 7: Clustering [ENRICH] - ~5ms, groups related articles
      clusterer,

      // Stage 8: Cluster Dedup [FILTER] - ~0μs, optional per-feed
      clusterDedupFilter,
    ];
  }

  async process(rawItems: RawItem[], options: PipelineOptions = {}): Promise<{
    items: NormalizedItem[];
    stats: PipelineStats;
  }> {
    const startTime = Date.now();
    const context: FilterContext = { feed: options.feed };
    const skipStages = new Set(options.skipStages || []);

    // Step 1: Normalize all items
    let items = normalizer.normalizeMany(rawItems);
    const inputCount = items.length;

    const stageStats: StageResult[] = [];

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

      const processed: NormalizedItem[] = [];

      for (const item of items) {
        // Skip already rejected items
        if (item.filterDecision === 'reject') {
          continue;
        }

        const result = await stage.process(item, context);

        // Log filter decision (for audit trail)
        if (!options.dryRun && stage.type === 'filter') {
          await logFilterDecision({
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
            await saveItem(item);
          }
        } else if (result.decision === 'uncertain') {
          item.filterDecision = 'uncertain';
          item.filterReason = result.reason || null;
          item.ambiguityReason = result.ambiguityReason;
          uncertainCount++;
          processed.push(item);
        } else {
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
          await saveItem(item);

          // Link to feed if feed context exists
          if (options.feed) {
            await linkItemToFeed(options.feed.id, item.id);
          }
        }
      }
    }

    const stats: PipelineStats = {
      inputCount,
      outputCount: items.filter(i => i.filterDecision === 'pass').length,
      stageStats,
    };

    console.log(`[Pipeline] Processed ${inputCount} items → ${stats.outputCount} passed (${Date.now() - startTime}ms)`);

    // Update processing counters
    if (!options.dryRun) {
      await incrementTotalProcessed(inputCount);
      incrementSessionProcessed(inputCount);
    }

    return {
      items: items.filter(i => i.filterDecision === 'pass'),
      stats,
    };
  }

  // Process a single item (useful for testing)
  async processOne(rawItem: RawItem, options: PipelineOptions = {}): Promise<{
    item: NormalizedItem;
    stats: PipelineStats;
  }> {
    const result = await this.process([rawItem], options);
    return {
      item: result.items[0] || normalizer.normalize(rawItem),
      stats: result.stats,
    };
  }

  // Get stage names for configuration
  getStageNames(): string[] {
    return this.stages.map(s => s.name);
  }
}

// Singleton instance
export const pipeline = new Pipeline();

// Re-export components
export { normalizer } from './normalizer';
export { entityExtractor } from './entity-extractor';
export { topicClassifier } from './topic-classifier';
export { clusterer } from './clusterer';
export * from './filters';

// Re-export semantic filter primitives
export { expandKeywords, getSynonymGroups, addSynonymGroup } from './query-expander';
export { normalizeLocation, expandLocationFilter, matchesLocationFilter, getKnownLocations, addLocationAlias } from './geo-normalizer';
export { typeEntity, typeEntities, filterByType, hasEntityType, getKnownEntities } from './entity-typer';
export { classifyTopics, getTopTopics, getAvailableTopics } from './topic-classifier';
