import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../../types';
export declare class AiArbiterFilter implements FilterStage {
    name: string;
    tier: FilterTier;
    type: 'filter';
    private client;
    private enabled;
    private requestCount;
    private lastResetTime;
    private readonly maxRequestsPerMinute;
    constructor();
    process(item: NormalizedItem, context: FilterContext): Promise<FilterResult>;
    private classifyItem;
    private formatEntities;
    private checkRateLimit;
    setEnabled(enabled: boolean): void;
    setMaxRequestsPerMinute(max: number): void;
}
export declare const aiArbiterFilter: AiArbiterFilter;
//# sourceMappingURL=ai-arbiter.d.ts.map