// Pipeline runner for test harness - runs items through filter stages

import {
  RawItem,
  NormalizedItem,
  FeedConfig,
  FilterResult,
  FilterContext,
  FilterTier,
  BlocklistConfig
} from '../../src/types';
import { normalizer, computeSimHash, hammingDistance } from '../../src/pipeline/normalizer';
import { BlocklistFilter } from '../../src/pipeline/filters/blocklist';
import { NlpRulesFilter } from '../../src/pipeline/filters/nlp-rules';
import { AgeFilter } from '../../src/pipeline/filters/age';
import { ClusterDedupFilter } from '../../src/pipeline/filters/cluster-dedup';
import { entityExtractor } from '../../src/pipeline/entity-extractor';
import { topicClassifier } from '../../src/pipeline/topic-classifier';
import { FilterConfig, ItemTrace, StageStats, GoldenItem } from './types';

interface PipelineRunResult {
  items: NormalizedItem[];
  traces: Map<string, ItemTrace>;
  stats: StageStats[];
  durationMs: number;
}

interface MockDatabase {
  seenUrls: Set<string>;
  seenHashes: Set<string>;
}

// Mock dedup filter that uses in-memory storage
class MockDedupFilter {
  name = 'Exact Dedup';
  tier: FilterTier = 'dedup';
  type: 'filter' = 'filter';
  private db: MockDatabase;
  private simhashThreshold = 3;

  constructor(db: MockDatabase) {
    this.db = db;
  }

  async process(item: NormalizedItem): Promise<FilterResult> {
    // Check exact URL
    if (this.db.seenUrls.has(item.url)) {
      return { decision: 'reject', reason: 'exact_url_duplicate' };
    }

    // Check SimHash near-duplicate
    for (const seenHash of this.db.seenHashes) {
      const distance = hammingDistance(item.contentHash, seenHash);
      if (distance < this.simhashThreshold) {
        return { decision: 'reject', reason: 'simhash_duplicate' };
      }
    }

    // Add to seen
    this.db.seenUrls.add(item.url);
    this.db.seenHashes.add(item.contentHash);

    return { decision: 'pass' };
  }
}

// Mock AI arbiter that uses configurable responses (legacy)
class MockAiArbiter {
  name = 'AI Arbiter';
  tier: FilterTier = 'ai';
  type: 'filter' = 'filter';
  private mockResponses: boolean;

  constructor(mockResponses: boolean = true) {
    this.mockResponses = mockResponses;
  }

  async process(item: NormalizedItem, context: FilterContext): Promise<FilterResult> {
    // Only process uncertain items
    if (item.filterDecision !== 'uncertain') {
      return { decision: 'pass' };
    }

    if (this.mockResponses) {
      // Mock: 60% of uncertain items pass, 40% reject
      const hash = item.url.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
      if (hash % 10 < 6) {
        return { decision: 'pass', reason: 'ai_mock_relevant', confidence: 0.7 };
      } else {
        return { decision: 'reject', reason: 'ai_mock_irrelevant', confidence: 0.65 };
      }
    }

    // Fail open
    return { decision: 'pass', reason: 'ai_unavailable', confidence: 0.5 };
  }
}

// Mock AI Primary filter for AI-first pipeline testing
class MockAiPrimary {
  name = 'AI Primary';
  tier: FilterTier = 'ai_primary';
  type: 'filter' = 'filter';
  private mockResponses: boolean;

  constructor(mockResponses: boolean = true) {
    this.mockResponses = mockResponses;
  }

  async process(item: NormalizedItem, context: FilterContext): Promise<FilterResult> {
    const feed = context.feed;

    // If no feed description, pass through (can't filter without criteria)
    if (!feed?.description) {
      return { decision: 'pass', storeAnyway: true };
    }

    if (this.mockResponses) {
      // Mock AI decision based on title/description matching feed description keywords
      const text = `${item.title} ${item.description || ''}`.toLowerCase();
      const descWords = feed.description.toLowerCase().split(/\s+/).filter(w => w.length > 3);

      // Count matching keywords
      let matchCount = 0;
      for (const word of descWords) {
        if (text.includes(word)) {
          matchCount++;
        }
      }

      // Pass if at least 20% of description keywords match
      const matchRatio = descWords.length > 0 ? matchCount / descWords.length : 0;
      if (matchRatio >= 0.2) {
        return { decision: 'pass', reason: 'ai_mock_relevant', storeAnyway: true };
      } else {
        return { decision: 'reject', reason: 'ai_mock_not_relevant', storeAnyway: true };
      }
    }

    // Fail open
    return { decision: 'pass', reason: 'ai_unavailable', storeAnyway: true };
  }
}

export class TestPipelineRunner {
  private config: FilterConfig;
  private feed: FeedConfig;
  private db: MockDatabase;
  private traces: Map<string, ItemTrace>;
  private stats: Map<string, StageStats>;

  constructor(config: FilterConfig, feed: FeedConfig) {
    this.config = config;
    this.feed = feed;
    this.db = { seenUrls: new Set(), seenHashes: new Set() };
    this.traces = new Map();
    this.stats = new Map();
  }

  async run(rawItems: RawItem[]): Promise<PipelineRunResult> {
    const startTime = Date.now();

    // Initialize stages
    const stages = this.buildStages();

    // Normalize items
    const allItems = normalizer.normalizeMany(rawItems);

    // Track which golden items have pre-assigned entities/cluster info
    this.applyGoldenOverrides(allItems, rawItems);

    // Initialize traces
    for (const item of allItems) {
      this.traces.set(item.id, {
        itemId: item.id,
        title: item.title,
        stages: [],
        finalDecision: 'pass',
      });
    }

    // Run through stages
    const context: FilterContext = { feed: this.feed };
    const skipStages = new Set(this.config.pipeline?.skipStages || []);

    // Track items still being processed (non-rejected)
    let activeItems = [...allItems];

    for (const stage of stages) {
      if (skipStages.has(stage.name)) {
        continue;
      }

      const stageStart = Date.now();
      let passCount = 0;
      let rejectCount = 0;
      let uncertainCount = 0;
      const stillActive: NormalizedItem[] = [];

      for (const item of activeItems) {
        // Skip already rejected
        if (item.filterDecision === 'reject') {
          continue;
        }

        const result = await stage.process(item, context);

        // Record in trace
        const trace = this.traces.get(item.id)!;
        trace.stages.push({
          stage: stage.name,
          tier: stage.tier,
          decision: result.decision,
          reason: result.reason,
          durationMs: 0, // Individual timing not tracked
        });

        // Update item
        if (result.decision === 'reject') {
          item.filterDecision = 'reject';
          item.filterReason = result.reason || null;
          item.filterTier = stage.tier;
          trace.finalDecision = 'reject';
          trace.finalReason = result.reason;
          rejectCount++;
          // Note: rejected items are NOT added to stillActive, but they remain in allItems
        } else if (result.decision === 'uncertain') {
          item.filterDecision = 'uncertain';
          item.filterReason = result.reason || null;
          item.ambiguityReason = result.ambiguityReason;
          uncertainCount++;
          stillActive.push(item);
        } else {
          passCount++;
          stillActive.push(item);
        }
      }

      // Record stage stats
      this.stats.set(stage.name, {
        stage: stage.name,
        tier: stage.tier,
        inputCount: activeItems.length,
        passCount,
        rejectCount,
        uncertainCount,
        durationMs: Date.now() - stageStart,
      });

      activeItems = stillActive;
    }

    // Final pass - resolve uncertain as pass
    // In real scenario, uncertain items would go to AI Arbiter
    // If AI is disabled/unavailable, they default to pass (fail-open)
    for (const item of allItems) {
      if (item.filterDecision === 'uncertain') {
        item.filterDecision = 'pass';
        item.filterReason = 'uncertain_defaulted_to_pass';
      }
    }

    // Return ALL items (including rejected) so tests can validate outcomes
    return {
      items: allItems,
      traces: this.traces,
      stats: Array.from(this.stats.values()),
      durationMs: Date.now() - startTime,
    };
  }

  private buildStages(): { name: string; tier: FilterTier; process: (item: NormalizedItem, context: FilterContext) => Promise<FilterResult> }[] {
    const stages: { name: string; tier: FilterTier; process: (item: NormalizedItem, context: FilterContext) => Promise<FilterResult> }[] = [];
    const pipelineStages = this.config.pipeline?.stages;

    // If specific stages defined, use only those
    if (pipelineStages?.length) {
      for (const stageName of pipelineStages) {
        const stage = this.createStage(stageName);
        if (stage) {
          stages.push(stage);
        }
      }
      return stages;
    }

    // Check if using AI-first pipeline (aiPrimary enabled)
    const isAiFirstPipeline = this.config.aiPrimary?.enabled;

    // Otherwise, use full pipeline with enabled filters
    if (this.config.dedup?.enabled !== false) {
      stages.push(this.createStage('Exact Dedup')!);
    }

    if (this.config.blocklist?.enabled !== false) {
      stages.push(this.createStage('Blocklist')!);
    }

    // AI-first pipeline: Age filter comes before entity extraction
    if (isAiFirstPipeline && this.config.age?.enabled !== false) {
      stages.push(this.createStage('Age Filter')!);
    }

    // Entity extraction (always runs if NLP, clustering, or AI Primary enabled)
    if (this.config.nlp?.enabled !== false || this.config.cluster?.enabled !== false || isAiFirstPipeline) {
      stages.push(this.createStage('Entity Extraction')!);
    }

    // Topic classification for AI context
    if (isAiFirstPipeline || this.config.nlp?.topics?.length) {
      stages.push(this.createStage('Topic Classification')!);
    }

    // AI-first pipeline: AI Primary is THE decision maker
    if (isAiFirstPipeline) {
      stages.push(this.createStage('AI Primary')!);
    } else {
      // Legacy pipeline: NLP Rules + AI Arbiter
      if (this.config.nlp?.enabled !== false) {
        stages.push(this.createStage('NLP Rules')!);
      }
    }

    // Note: Clustering enrichment not fully implemented in test harness
    // We rely on pre-assigned cluster data for cluster dedup tests
    if (this.config.cluster?.enabled !== false) {
      stages.push(this.createStage('Clustering')!);
    }

    if (this.config.cluster?.enabled !== false && this.config.cluster?.clusterDedup) {
      stages.push(this.createStage('Cluster Dedup')!);
    }

    // Legacy AI Arbiter (only for non-AI-first pipeline)
    if (!isAiFirstPipeline && this.config.ai?.enabled) {
      stages.push(this.createStage('AI Arbiter')!);
    }

    return stages;
  }

  private createStage(name: string): { name: string; tier: FilterTier; process: (item: NormalizedItem, context: FilterContext) => Promise<FilterResult> } | null {
    switch (name) {
      case 'Exact Dedup': {
        const filter = new MockDedupFilter(this.db);
        return { name, tier: 'dedup', process: (item) => filter.process(item) };
      }

      case 'Blocklist': {
        const customBlocklist = this.buildCustomBlocklist();
        const filter = customBlocklist ? new BlocklistFilter(customBlocklist) : new BlocklistFilter();
        return { name, tier: 'blocklist', process: (item, ctx) => filter.process(item, ctx) };
      }

      case 'Entity Extraction': {
        return {
          name,
          tier: 'nlp',
          process: async (item) => {
            // Only extract if entities are empty
            if (item.entities.people.length === 0 &&
                item.entities.organizations.length === 0 &&
                item.entities.locations.length === 0) {
              await entityExtractor.process(item, {});
            }
            return { decision: 'pass' };
          }
        };
      }

      case 'NLP Rules': {
        const filter = new NlpRulesFilter();
        return { name, tier: 'nlp', process: (item, ctx) => filter.process(item, ctx) };
      }

      case 'Cluster Dedup': {
        const filter = new ClusterDedupFilter();
        return { name, tier: 'cluster', process: (item, ctx) => filter.process(item, ctx) };
      }

      case 'AI Arbiter': {
        const filter = new MockAiArbiter(this.config.ai?.mockResponses ?? true);
        return { name, tier: 'ai', process: (item, ctx) => filter.process(item, ctx) };
      }

      case 'Age Filter': {
        const filter = new AgeFilter();
        return { name, tier: 'age', process: (item, ctx) => filter.process(item, ctx) };
      }

      case 'AI Primary': {
        const filter = new MockAiPrimary(this.config.ai?.mockResponses ?? true);
        return { name, tier: 'ai_primary', process: (item, ctx) => filter.process(item, ctx) };
      }

      case 'Clustering': {
        // Clustering enrichment - for test harness, we use pre-assigned cluster data
        return {
          name,
          tier: 'cluster',
          process: async () => ({ decision: 'pass' as const })
        };
      }

      case 'Topic Classification': {
        return {
          name,
          tier: 'nlp',
          process: async (item, ctx) => {
            // Skip if topicScores already set (from golden item)
            if (item.topicScores && Object.keys(item.topicScores).length > 0) {
              return { decision: 'pass' };
            }
            return topicClassifier.process(item, ctx);
          }
        };
      }

      default:
        console.warn(`Unknown stage: ${name}`);
        return null;
    }
  }

  private buildCustomBlocklist(): BlocklistConfig | undefined {
    const bc = this.config.blocklist;
    if (!bc || bc.useDefaults !== false) {
      return undefined; // Use defaults
    }

    return {
      domains: bc.domains || [],
      patterns: (bc.patterns || []).map(p => new RegExp(p, 'i')),
      authors: [],
    };
  }

  private applyGoldenOverrides(items: NormalizedItem[], rawItems: RawItem[]): void {
    // This is called when running golden items - we need to apply their
    // pre-defined entities and cluster assignments
    // The rawItems here are converted from golden items and may have extra metadata

    for (let i = 0; i < items.length; i++) {
      const raw = rawItems[i] as any; // May have extra golden properties

      // Apply pre-defined entities (handles both old string[] and new TypedEntity/NormalizedLocation formats)
      if (raw._goldenEntities) {
        const entities = raw._goldenEntities;

        // Process organizations - convert strings to TypedEntity if needed
        const organizations = (entities.organizations || []).map((org: any) => {
          if (typeof org === 'string') {
            return { name: org, type: 'unknown', confidence: 0.5 };
          }
          return org;
        });

        // Process locations - convert strings to NormalizedLocation if needed
        const locations = (entities.locations || []).map((loc: any) => {
          if (typeof loc === 'string') {
            const id = loc.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
            return { raw: loc, canonical: loc, id, hierarchy: [id] };
          }
          return loc;
        });

        items[i].entities = {
          people: entities.people || [],
          organizations,
          locations,
          topics: entities.topics || [],
        };
      }

      // Apply pre-defined topic scores
      if (raw._goldenTopicScores) {
        items[i].topicScores = raw._goldenTopicScores;
      }

      // Apply pre-assigned cluster info
      if (raw._goldenClusterId !== undefined) {
        items[i].clusterId = raw._goldenClusterId;
      }
      if (raw._goldenIsClusterPrimary !== undefined) {
        items[i].isClusterPrimary = raw._goldenIsClusterPrimary;
      }

      // Store golden ID for tracing
      if (raw._goldenId) {
        // Replace the generated ID with golden ID for easier tracking
        const oldId = items[i].id;
        items[i].id = raw._goldenId;

        // Update trace map
        const trace = this.traces.get(oldId);
        if (trace) {
          this.traces.delete(oldId);
          trace.itemId = raw._goldenId;
          this.traces.set(raw._goldenId, trace);
        }
      }
    }
  }

  getTraces(): Map<string, ItemTrace> {
    return this.traces;
  }

  getStats(): StageStats[] {
    return Array.from(this.stats.values());
  }
}

export function goldenToRawWithMetadata(golden: GoldenItem): RawItem & {
  _goldenId: string;
  _goldenEntities?: any;
  _goldenTopicScores?: Record<string, number>;
  _goldenClusterId?: string | null;
  _goldenIsClusterPrimary?: boolean;
  _goldenFilterConfig?: GoldenItem['filterConfig'];
} {
  return {
    sourceType: golden.item.sourceType || 'rss',
    sourceId: golden.item.sourceId || 'test',
    url: golden.item.url || `https://test.example.com/${golden.id}`,
    title: golden.item.title,
    description: golden.item.description || undefined,
    publishedAt: golden.item.publishedAt ? new Date(golden.item.publishedAt) : undefined,
    _goldenId: golden.id,
    _goldenEntities: golden.item.entities,
    _goldenTopicScores: golden.item.topicScores,
    _goldenClusterId: golden.item.clusterId,
    _goldenIsClusterPrimary: golden.item.isClusterPrimary,
    _goldenFilterConfig: golden.filterConfig,
  };
}

/**
 * Run a single golden item through the pipeline with its own filter config
 * This allows per-item filter configurations for precise testing
 */
export async function runGoldenItemWithConfig(
  golden: GoldenItem,
  baseConfig: FilterConfig,
  baseFeed: FeedConfig
): Promise<{ item: NormalizedItem; trace: ItemTrace }> {
  // Merge golden item's filterConfig with base feed
  const feed = { ...baseFeed };
  if (golden.filterConfig) {
    feed.filters = {
      ...feed.filters,
      includeKeywords: golden.filterConfig.includeKeywords ?? feed.filters.includeKeywords,
      excludeKeywords: golden.filterConfig.excludeKeywords ?? feed.filters.excludeKeywords,
      locations: golden.filterConfig.locations ?? feed.filters.locations,
      topics: golden.filterConfig.topics ?? feed.filters.topics,
      entityTypes: golden.filterConfig.entityTypes ?? feed.filters.entityTypes,
    };
  }

  const rawItem = goldenToRawWithMetadata(golden);
  const runner = new TestPipelineRunner(baseConfig, feed);
  const result = await runner.run([rawItem]);

  const item = result.items[0] || {
    id: golden.id,
    filterDecision: 'pass',
    filterReason: null,
    filterTier: null,
  } as NormalizedItem;

  const trace = result.traces.get(golden.id) || {
    itemId: golden.id,
    title: golden.item.title,
    stages: [],
    finalDecision: 'pass',
  };

  return { item, trace };
}

/**
 * Run multiple golden items, each with their own filter config if specified
 */
export async function runGoldenItemsWithConfigs(
  goldenItems: GoldenItem[],
  baseConfig: FilterConfig,
  baseFeed: FeedConfig
): Promise<{
  items: Map<string, NormalizedItem>;
  traces: Map<string, ItemTrace>;
}> {
  const items = new Map<string, NormalizedItem>();
  const traces = new Map<string, ItemTrace>();

  for (const golden of goldenItems) {
    const { item, trace } = await runGoldenItemWithConfig(golden, baseConfig, baseFeed);
    items.set(golden.id, item);
    traces.set(golden.id, trace);
  }

  return { items, traces };
}

// Convert source items to ensure dates are proper Date objects
export function normalizeSourceItem(item: any): RawItem {
  return {
    sourceType: item.sourceType || 'rss',
    sourceId: item.sourceId || 'unknown',
    url: item.url,
    title: item.title || '',
    description: item.description || undefined,
    publishedAt: item.publishedAt ? new Date(item.publishedAt) : undefined,
  };
}
