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

// Typed entity with classification
export interface TypedEntity {
  name: string;
  type: 'startup' | 'enterprise' | 'government' | 'nonprofit' | 'media' | 'unknown';
  confidence: number;
}

// Normalized location with hierarchy
export interface NormalizedLocation {
  raw: string;           // Original text: "SF"
  canonical: string;     // Normalized: "San Francisco"
  id: string;            // Lookup ID: "san_francisco"
  hierarchy: string[];   // ["san_francisco", "bay_area", "california", "usa"]
  coordinates?: { lat: number; lon: number };
}

// Topic scores from classifier
export interface TopicScores {
  [topic: string]: number;  // e.g., { acquisitions: 0.85, tech: 0.72 }
}

export interface Entities {
  people: string[];
  organizations: TypedEntity[];  // Enhanced with typing
  locations: NormalizedLocation[];  // Enhanced with normalization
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
  topicScores: TopicScores;  // Topic classification scores

  clusterId: string | null;
  isClusterPrimary: boolean;

  filterDecision: FilterDecision;
  filterReason: string | null;
  filterTier: FilterTier | null;

  // For AI arbiter
  ambiguityReason?: string;
}

export type FilterDecision = 'pass' | 'reject' | 'uncertain';
export type FilterTier = 'dedup' | 'blocklist' | 'nlp' | 'cluster' | 'ai' | 'age' | 'ai_primary';

// Queued item for when AI is unavailable
export interface QueuedItem {
  id: number;
  itemId: string;
  feedId: string;
  rawItem: RawItem;
  queuedAt: Date;
  retryCount: number;
  lastError: string | null;
  status: 'pending' | 'processing' | 'failed';
}

// Interview session for chat-based feed creation
export interface InterviewMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface InterviewSession {
  id: string;
  messages: InterviewMessage[];
  generatedDescription: string | null;
  status: 'active' | 'completed' | 'abandoned';
  createdAt: Date;
}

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

// Topic filter with threshold
export interface TopicFilter {
  topic: string;      // "acquisitions", "earnings", "politics"
  minScore: number;   // 0.0-1.0 threshold
}

export interface FeedFilters {
  includeKeywords: string[];
  excludeKeywords: string[];
  locations?: string[];
  maxAge?: number;  // hours, 0 = unlimited

  // Semantic filter primitives
  topics?: TopicFilter[];      // Topic-based filtering
  entityTypes?: string[];      // Entity type filtering (startup, enterprise, government, etc.)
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
