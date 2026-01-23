import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier, TopicScores } from '../types';
/**
 * Classify text against all predefined topics
 * Returns scores normalized to 0-1 range
 */
export declare function classifyTopics(text: string): TopicScores;
/**
 * Get top N topics for an item
 */
export declare function getTopTopics(scores: TopicScores, n?: number): {
    topic: string;
    score: number;
}[];
/**
 * Topic Classifier Pipeline Stage
 * Stage 3.5: Runs after entity extraction, before NLP rules
 */
export declare class TopicClassifier implements FilterStage {
    name: string;
    tier: FilterTier;
    type: 'enrich';
    process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult>;
}
export declare const topicClassifier: TopicClassifier;
/**
 * Get all available topics for UI/documentation
 */
export declare function getAvailableTopics(): {
    id: string;
    label: string;
    keywords: string[];
}[];
//# sourceMappingURL=topic-classifier.d.ts.map