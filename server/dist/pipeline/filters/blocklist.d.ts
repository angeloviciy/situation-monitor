import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier, BlocklistConfig } from '../../types';
export declare class BlocklistFilter implements FilterStage {
    name: string;
    tier: FilterTier;
    type: 'filter';
    private blocklist;
    constructor(blocklist?: BlocklistConfig);
    process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult>;
    private extractBaseDomain;
    addDomain(domain: string): void;
    addPattern(pattern: RegExp): void;
}
export declare const blocklistFilter: BlocklistFilter;
//# sourceMappingURL=blocklist.d.ts.map