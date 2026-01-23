import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../../types';
export declare class ClusterDedupFilter implements FilterStage {
    name: string;
    tier: FilterTier;
    type: 'filter';
    process(item: NormalizedItem, context: FilterContext): Promise<FilterResult>;
}
export declare const clusterDedupFilter: ClusterDedupFilter;
//# sourceMappingURL=cluster-dedup.d.ts.map