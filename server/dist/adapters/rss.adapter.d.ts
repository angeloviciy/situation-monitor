import { BaseAdapter } from './base.adapter';
import { RawItem, SourceType } from '../types';
interface RssAdapterConfig {
    name: string;
    url: string;
    maxItems?: number;
}
export declare class RssAdapter extends BaseAdapter {
    readonly sourceType: SourceType;
    readonly sourceId: string;
    private parser;
    private url;
    private name;
    private maxItems;
    constructor(config: RssAdapterConfig);
    fetch(): Promise<RawItem[]>;
    isHealthy(): Promise<boolean>;
    private cleanText;
    private extractCategories;
}
export {};
//# sourceMappingURL=rss.adapter.d.ts.map