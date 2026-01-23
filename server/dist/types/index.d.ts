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
export interface TypedEntity {
    name: string;
    type: 'startup' | 'enterprise' | 'government' | 'nonprofit' | 'media' | 'unknown';
    confidence: number;
}
export interface NormalizedLocation {
    raw: string;
    canonical: string;
    id: string;
    hierarchy: string[];
    coordinates?: {
        lat: number;
        lon: number;
    };
}
export interface TopicScores {
    [topic: string]: number;
}
export interface Entities {
    people: string[];
    organizations: TypedEntity[];
    locations: NormalizedLocation[];
    topics: string[];
}
export interface Scores {
    relevance: number;
    urgency: number;
    freshness: number;
}
export interface NormalizedItem {
    id: string;
    sourceType: SourceType;
    sourceId: string;
    url: string;
    title: string;
    description: string | null;
    contentHash: string;
    publishedAt: Date | null;
    fetchedAt: Date;
    entities: Entities;
    scores: Scores;
    topicScores: TopicScores;
    clusterId: string | null;
    isClusterPrimary: boolean;
    filterDecision: FilterDecision;
    filterReason: string | null;
    filterTier: FilterTier | null;
    ambiguityReason?: string;
}
export type FilterDecision = 'pass' | 'reject' | 'uncertain';
export type FilterTier = 'dedup' | 'blocklist' | 'nlp' | 'cluster' | 'ai';
export interface FilterResult {
    decision: FilterDecision;
    reason?: string;
    confidence?: number;
    ambiguityReason?: string;
    storeAnyway?: boolean;
}
export interface FilterStage {
    name: string;
    tier: FilterTier;
    type: 'filter' | 'enrich';
    process(item: NormalizedItem, context: FilterContext): Promise<FilterResult>;
}
export interface FilterContext {
    feed?: FeedConfig;
}
export interface FeedSource {
    type: SourceType;
    name: string;
    url: string;
    enabled: boolean;
}
export interface TopicFilter {
    topic: string;
    minScore: number;
}
export interface FeedFilters {
    includeKeywords: string[];
    excludeKeywords: string[];
    locations?: string[];
    maxAge?: number;
    topics?: TopicFilter[];
    entityTypes?: string[];
}
export interface FeedDisplay {
    refreshInterval: number;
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
export interface FilterLogEntry {
    id?: number;
    itemId: string;
    tier: FilterTier;
    decision: FilterDecision;
    ruleName?: string;
    confidence?: number;
    createdAt: Date;
}
export interface SourceAdapter {
    readonly sourceType: SourceType;
    readonly sourceId: string;
    fetch(): Promise<RawItem[]>;
    isHealthy(): Promise<boolean>;
}
export interface BlocklistConfig {
    domains: string[];
    patterns: RegExp[];
    authors: string[];
}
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
//# sourceMappingURL=index.d.ts.map