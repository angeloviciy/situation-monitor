import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../types';
export declare class Clusterer implements FilterStage {
    name: string;
    tier: FilterTier;
    type: 'enrich';
    private readonly similarityThreshold;
    private readonly clusterWindowHours;
    process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult>;
    assignCluster(item: NormalizedItem): Promise<void>;
    private buildEntitySignature;
    private normalizeEntity;
    private jaccardSimilarity;
    private createNewCluster;
}
export declare const clusterer: Clusterer;
//# sourceMappingURL=clusterer.d.ts.map