// Core types for the Feed Engine

export type SourceType = 'rss' | 'gdelt' | 'reddit' | 'twitter' | 'scraper';

export interface RawItem {
  sourceType: SourceType;
  sourceId: string;
  url: string;
  title: string;
  description?: string;
  content?: string;
  author?: string;
  publishedAt?: Date;
  categories?: string[];
  rawData?: Record<string, unknown>;
}

export interface Entities {
  people: string[];
  organizations: string[];
  locations: string[];
  topics: string[];
}

export interface Scores {
  relevance: number;      // 0-1, how relevant to feed
  urgency: number;        // 0-1, breaking news boost
  freshness: number;      // 0-1, decays with age
}

export interface NormalizedItem {
  id: string;
  sourceType: SourceType;
  sourceId: string;
  url: string;

  title: string;
  description: string | null;
  contentHash: string;           // SimHash for near-dedup

  publishedAt: Date | null;
  fetchedAt: Date;

  entities: Entities;
  scores: Scores;

  clusterId: string | null;
  isClusterPrimary: boolean;

  filterDecision: FilterDecision;
  filterReason: string | null;
  filterTier: FilterTier | null;

  // For AI arbiter
  ambiguityReason?: string;
}

export type FilterDecision = 'pass' | 'reject' | 'uncertain';
export type FilterTier = 'dedup' | 'blocklist' | 'nlp' | 'cluster' | 'ai';

export interface FilterResult {
  decision: FilterDecision;
  reason?: string;
  confidence?: number;
  ambiguityReason?: string;
  storeAnyway?: boolean;  // For cluster dedup - still store but don't show
}

export interface FilterStage {
  name: string;
  tier: FilterTier;
  type: 'filter' | 'enrich';
  process(item: NormalizedItem, context: FilterContext): Promise<FilterResult>;
}

export interface FilterContext {
  feed?: FeedConfig;
  // Can be extended for more context
}

// Feed configuration
export interface FeedSource {
  type: SourceType;
  name: string;
  url: string;
  enabled: boolean;
}

export interface FeedFilters {
  includeKeywords: string[];
  excludeKeywords: string[];
  locations?: string[];
  maxAge?: number;  // hours, 0 = unlimited
}

export interface FeedDisplay {
  refreshInterval: number;  // minutes
  density: 'compact' | 'normal' | 'expanded';
  maxItems: number;
  clusterDedup: boolean;
}

export interface FeedConfig {
  id: string;
  name: string;
  description?: string;
  color: string;
  sources: FeedSource[];
  filters: FeedFilters;
  display: FeedDisplay;
  isSystemFeed: boolean;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

// Cluster types
export interface Cluster {
  id: string;
  name: string | null;
  primaryItemId: string | null;
  entitySignature: {
    primary: string[];
  };
  itemCount: number;
  firstSeenAt: Date;
  lastUpdatedAt: Date;
  isActive: boolean;
}

// Filter log entry
export interface FilterLogEntry {
  id?: number;
  itemId: string;
  tier: FilterTier;
  decision: FilterDecision;
  ruleName?: string;
  confidence?: number;
  createdAt: Date;
}

// Source adapter interface
export interface SourceAdapter {
  readonly sourceType: SourceType;
  readonly sourceId: string;

  fetch(): Promise<RawItem[]>;
  isHealthy(): Promise<boolean>;
}

// Blocklist configuration
export interface BlocklistConfig {
  domains: string[];
  patterns: RegExp[];
  authors: string[];
}

// API response types
export interface FeedItemsResponse {
  items: NormalizedItem[];
  total: number;
  cursor?: string;
  hasMore: boolean;
}

export interface PipelineStats {
  inputCount: number;
  outputCount: number;
  stageStats: {
    stage: string;
    inputCount: number;
    passCount: number;
    rejectCount: number;
    uncertainCount: number;
    durationMs: number;
  }[];
}
