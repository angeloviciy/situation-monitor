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
export { clusterer } from './clusterer';
export * from './filters';
//# sourceMappingURL=index.d.ts.map