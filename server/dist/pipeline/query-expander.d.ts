/**
 * Expand a list of keywords with their synonyms
 * @param keywords - Original user keywords
 * @returns Expanded set of keywords including synonyms
 */
export declare function expandKeywords(keywords: string[]): string[];
/**
 * Get all available synonym groups for UI/documentation
 */
export declare function getSynonymGroups(): Record<string, string[]>;
/**
 * Add a custom synonym group at runtime
 */
export declare function addSynonymGroup(key: string, terms: string[]): void;
//# sourceMappingURL=query-expander.d.ts.map