// Test harness types

import { NormalizedItem, FilterDecision, FilterTier, TypedEntity, NormalizedLocation, TopicScores, TopicFilter } from '../../src/types';

// Extended category types for semantic filter testing
export type GoldenItemCategory =
  | 'dedup'
  | 'blocklist'
  | 'keyword'
  | 'location'
  | 'cluster'
  | 'ai-arbiter'
  | 'edge-case'
  // New semantic filter categories
  | 'semantic-combo'
  | 'near-miss'
  | 'ambiguous'
  | 'empty-null'
  | 'topic'
  | 'entity-type'
  | 'geo-hierarchy';

export interface GoldenItem {
  id: string;
  category: GoldenItemCategory;
  scenario?: string;  // Description of test case for documentation
  note?: string;      // Additional notes about expected behavior
  item: {
    title: string;
    url?: string;     // Made optional for simpler test cases
    description?: string;
    sourceType?: 'rss' | 'gdelt' | 'reddit' | 'twitter' | 'scraper';
    sourceId?: string;
    publishedAt?: string;
    // Pre-populated entities for testing - supports both old (string[]) and new formats
    entities?: {
      people?: string[];
      organizations?: (string | TypedEntity)[];     // Supports both formats for backward compat
      locations?: (string | NormalizedLocation)[];  // Supports both formats for backward compat
      topics?: string[];
    };
    // Topic classification scores
    topicScores?: TopicScores;
    // Pre-assigned cluster info for cluster dedup tests
    clusterId?: string;
    isClusterPrimary?: boolean;
  };
  // Optional per-item filter config for testing specific filter combinations
  filterConfig?: {
    includeKeywords?: string[];
    excludeKeywords?: string[];
    locations?: string[];
    topics?: TopicFilter[];
    entityTypes?: string[];
  };
  expectedOutcome: {
    decision: FilterDecision;
    stage?: FilterTier;
    reason?: string;
  };
}

export interface FilterConfig {
  name: string;
  description?: string;
  pipeline: {
    stages?: string[];
    skipStages?: string[];
    dryRun?: boolean;
  };
  dedup?: {
    enabled: boolean;
    checkUrl?: boolean;
    checkSimHash?: boolean;
    simHashThreshold?: number;
  };
  blocklist?: {
    enabled: boolean;
    domains?: string[];
    patterns?: string[];
    useDefaults?: boolean;
  };
  nlp?: {
    enabled: boolean;
    includeKeywords?: string[];
    excludeKeywords?: string[];
    locations?: string[];
    maxAge?: number;
    // Semantic filter primitives
    topics?: TopicFilter[];
    entityTypes?: string[];
  };
  cluster?: {
    enabled: boolean;
    clusterDedup?: boolean;
    similarityThreshold?: number;
  };
  ai?: {
    enabled: boolean;
    mockResponses?: boolean;
    maxRequestsPerMinute?: number;
  };
  // AI-first pipeline options
  age?: {
    enabled: boolean;
    maxAge?: number;  // hours
  };
  aiPrimary?: {
    enabled: boolean;
    mockResponses?: boolean;
  };
}

export interface ItemTrace {
  itemId: string;
  title: string;
  stages: {
    stage: string;
    tier: FilterTier;
    decision: FilterDecision;
    reason?: string;
    durationMs: number;
  }[];
  finalDecision: FilterDecision;
  finalReason?: string;
}

export interface StageStats {
  stage: string;
  tier: FilterTier;
  inputCount: number;
  passCount: number;
  rejectCount: number;
  uncertainCount: number;
  durationMs: number;
}

export interface GoldenResult {
  id: string;
  category: string;
  expected: {
    decision: FilterDecision;
    stage?: FilterTier;
    reason?: string;
  };
  actual: {
    decision: FilterDecision;
    stage?: FilterTier;
    reason?: string;
  };
  match: boolean;
  trace: ItemTrace;
}

export interface TestOutput {
  timestamp: string;
  config: string;
  summary: {
    totalItems: number;
    passed: number;
    rejected: number;
    uncertain: number;
    reductionRate: string;
    durationMs: number;
    byStage: Record<string, StageStats>;
  };
  goldenResults: {
    total: number;
    matched: number;
    mismatched: number;
    matchRate: string;
    items: GoldenResult[];
    mismatches: GoldenResult[];
  };
  beforeAfter: {
    before: {
      itemCount: number;
      sources: string[];
      goodBadRatio?: string;
    };
    after: {
      itemCount: number;
      uniqueStories?: number;
      clusteredStories?: number;
    };
  };
  filterAudit?: ItemTrace[];
}

export interface ConfigComparisonOutput {
  timestamp: string;
  inputItems: number;
  results: {
    config: string;
    passed: number;
    rejected: number;
    reductionRate: string;
    durationMs: number;
    goldenMatchRate: string;
  }[];
  insights: string[];
}

export interface TestRunOptions {
  configPath?: string;
  feedPath?: string;
  sourcesPath?: string;
  outputPath?: string;
  filter?: string;
  trace?: string;
  compare?: string[];
  runAllConfigs?: boolean;
  skipStages?: string[];
  includeKeywords?: string[];
  excludeKeywords?: string[];
  locations?: string[];
  verbose?: boolean;
}
