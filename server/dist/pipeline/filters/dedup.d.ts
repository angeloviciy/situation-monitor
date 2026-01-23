import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../../types';
export declare class DedupFilter implements FilterStage {
    name: string;
    tier: FilterTier;
    type: 'filter';
    private readonly simhashThreshold;
    process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult>;
}
export declare const dedupFilter: DedupFilter;
//# sourceMappingURL=dedup.d.ts.map