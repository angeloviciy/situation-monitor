export interface SourceConfig {
    id: string;
    name: string;
    url: string;
    type: 'rss' | 'gdelt' | 'reddit' | 'twitter' | 'scraper';
    category: string;
    enabled: boolean;
}
export declare const DEFAULT_SOURCES: SourceConfig[];
export declare const CATEGORIES: {
    id: string;
    name: string;
    color: string;
}[];
export declare function getSourcesByCategory(category: string): SourceConfig[];
export declare function getSourceById(id: string): SourceConfig | undefined;
//# sourceMappingURL=sources.d.ts.map