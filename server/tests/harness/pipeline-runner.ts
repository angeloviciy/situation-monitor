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
import { ClusterDedupFilter } from '../../src/pipeline/filters/cluster-dedup';
import { entityExtractor } from '../../src/pipeline/entity-extractor';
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

// Mock AI arbiter that uses configurable responses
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
    let items = normalizer.normalizeMany(rawItems);

    // Track which golden items have pre-assigned entities/cluster info
    this.applyGoldenOverrides(items, rawItems);

    // Initialize traces
    for (const item of items) {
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

    for (const stage of stages) {
      if (skipStages.has(stage.name)) {
        continue;
      }

      const stageStart = Date.now();
      let passCount = 0;
      let rejectCount = 0;
      let uncertainCount = 0;
      const processed: NormalizedItem[] = [];

      for (const item of items) {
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

      // Record stage stats
      this.stats.set(stage.name, {
        stage: stage.name,
        tier: stage.tier,
        inputCount: items.length,
        passCount,
        rejectCount,
        uncertainCount,
        durationMs: Date.now() - stageStart,
      });

      items = processed;
    }

    // Final pass - resolve uncertain as pass
    for (const item of items) {
      if (item.filterDecision === 'uncertain') {
        item.filterDecision = 'pass';
        item.filterReason = 'uncertain_defaulted_to_pass';
      }
    }

    return {
      items,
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

    // Otherwise, use full pipeline with enabled filters
    if (this.config.dedup?.enabled !== false) {
      stages.push(this.createStage('Exact Dedup')!);
    }

    if (this.config.blocklist?.enabled !== false) {
      stages.push(this.createStage('Blocklist')!);
    }

    // Entity extraction (always runs if NLP or clustering enabled)
    if (this.config.nlp?.enabled !== false || this.config.cluster?.enabled !== false) {
      stages.push(this.createStage('Entity Extraction')!);
    }

    if (this.config.nlp?.enabled !== false) {
      stages.push(this.createStage('NLP Rules')!);
    }

    // Note: Clustering enrichment not fully implemented in test harness
    // We rely on pre-assigned cluster data for cluster dedup tests

    if (this.config.cluster?.enabled !== false && this.config.cluster?.clusterDedup) {
      stages.push(this.createStage('Cluster Dedup')!);
    }

    if (this.config.ai?.enabled) {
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

      case 'Clustering': {
        // Clustering enrichment - for test harness, we use pre-assigned cluster data
        return {
          name,
          tier: 'cluster',
          process: async () => ({ decision: 'pass' as const })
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

      // Apply pre-defined entities
      if (raw._goldenEntities) {
        items[i].entities = {
          people: raw._goldenEntities.people || [],
          organizations: raw._goldenEntities.organizations || [],
          locations: raw._goldenEntities.locations || [],
          topics: raw._goldenEntities.topics || [],
        };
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

export function goldenToRawWithMetadata(golden: GoldenItem): RawItem & { _goldenId: string; _goldenEntities?: any; _goldenClusterId?: string | null; _goldenIsClusterPrimary?: boolean } {
  return {
    sourceType: golden.item.sourceType || 'rss',
    sourceId: golden.item.sourceId || 'test',
    url: golden.item.url,
    title: golden.item.title,
    description: golden.item.description || undefined,
    publishedAt: golden.item.publishedAt ? new Date(golden.item.publishedAt) : undefined,
    _goldenId: golden.id,
    _goldenEntities: golden.item.entities,
    _goldenClusterId: golden.item.clusterId,
    _goldenIsClusterPrimary: golden.item.isClusterPrimary,
  };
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
