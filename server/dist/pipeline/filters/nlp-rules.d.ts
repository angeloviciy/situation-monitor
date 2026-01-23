import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../../types';
export declare class NlpRulesFilter implements FilterStage {
    name: string;
    tier: FilterTier;
    type: 'filter';
    process(item: NormalizedItem, context: FilterContext): Promise<FilterResult>;
    private calculateKeywordRelevance;
    private calculateUrgency;
}
export declare const nlpRulesFilter: NlpRulesFilter;
//# sourceMappingURL=nlp-rules.d.ts.map