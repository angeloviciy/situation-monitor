import { RawItem, NormalizedItem, FeedConfig, PipelineStats } from '../types';
interface PipelineOptions {
    feed?: FeedConfig;
    skipStages?: string[];
    dryRun?: boolean;
}
export declare class Pipeline {
    private stages;
    constructor();
    process(rawItems: RawItem[], options?: PipelineOptions): Promise<{
        items: NormalizedItem[];
        stats: PipelineStats;
    }>;
    processOne(rawItem: RawItem, options?: PipelineOptions): Promise<{
        item: NormalizedItem;
        stats: PipelineStats;
    }>;
    getStageNames(): string[];
}
export declare const pipeline: Pipeline;
export { normalizer } from './normalizer';
export { entityExtractor } from './entity-extractor';
export { topicClassifier } from './topic-classifier';
export { clusterer } from './clusterer';
export * from './filters';
export { expandKeywords, getSynonymGroups, addSynonymGroup } from './query-expander';
export { normalizeLocation, expandLocationFilter, matchesLocationFilter, getKnownLocations, addLocationAlias } from './geo-normalizer';
export { typeEntity, typeEntities, filterByType, hasEntityType, getKnownEntities } from './entity-typer';
export { classifyTopics, getTopTopics, getAvailableTopics } from './topic-classifier';
//# sourceMappingURL=index.d.ts.map