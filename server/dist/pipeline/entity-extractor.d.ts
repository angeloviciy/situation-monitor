import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier, Entities } from '../types';
export declare class EntityExtractor implements FilterStage {
    name: string;
    tier: FilterTier;
    type: 'enrich';
    process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult>;
    extractEntities(text: string): Entities;
    private extractTopics;
    private dedupe;
}
export declare const entityExtractor: EntityExtractor;
//# sourceMappingURL=entity-extractor.d.ts.map