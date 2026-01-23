"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nlpRulesFilter = exports.NlpRulesFilter = void 0;
const query_expander_1 = require("../query-expander");
const geo_normalizer_1 = require("../geo-normalizer");
const entity_typer_1 = require("../entity-typer");
// Stage 4: NLP Rules [FILTER]
// Purpose: Apply user's keyword preferences and entity-based rules
// Now enhanced with: synonym expansion, geo hierarchy, topic scores, entity types
// Cost: ~1-2ms | Expected rejection: 30-50%
// Escalates ambiguous cases to AI tier
class NlpRulesFilter {
    name = 'NLP Rules';
    tier = 'nlp';
    type = 'filter';
    async process(item, context) {
        const feed = context.feed;
        // If no feed config, pass through (can't apply rules)
        if (!feed) {
            return { decision: 'pass' };
        }
        const text = `${item.title} ${item.description || ''}`.toLowerCase();
        // STEP 1: Expand keywords with synonyms
        const includeKeywords = feed.filters.includeKeywords || [];
        const expandedInclude = (0, query_expander_1.expandKeywords)(includeKeywords);
        const excludeKeywords = feed.filters.excludeKeywords || [];
        let matchedInclude = null;
        let matchedExclude = null;
        // Check if any expanded include keyword matches
        if (includeKeywords.length > 0) {
            for (const kw of expandedInclude) {
                if (text.includes(kw.toLowerCase())) {
                    matchedInclude = kw;
                    break;
                }
            }
        }
        // Check if any exclude keyword matches (no expansion for excludes - be precise)
        for (const kw of excludeKeywords) {
            if (text.includes(kw.toLowerCase())) {
                matchedExclude = kw;
                break;
            }
        }
        // STEP 2: Check for keyword conflicts
        if (matchedInclude && matchedExclude) {
            return {
                decision: 'uncertain',
                reason: 'conflicting_keywords',
                ambiguityReason: `Matches include keyword "${matchedInclude}" but also exclude keyword "${matchedExclude}"`,
            };
        }
        // STEP 3: Has include keywords defined but doesn't match any → reject
        if (includeKeywords.length > 0 && !matchedInclude) {
            return {
                decision: 'reject',
                reason: 'no_include_keyword',
            };
        }
        // STEP 4: Matches exclude keyword → reject
        if (matchedExclude) {
            return {
                decision: 'reject',
                reason: `excluded_keyword:${matchedExclude}`,
            };
        }
        // STEP 5: Location filter with geo hierarchy
        const locationFilters = feed.filters.locations || [];
        if (locationFilters.length > 0) {
            const locationMatch = (0, geo_normalizer_1.matchesLocationFilter)(item.entities.locations, locationFilters);
            if (!locationMatch.matches) {
                // Check if any location is mentioned in text (entity extraction might have missed it)
                const hasLocationInText = locationFilters.some(loc => text.includes(loc.toLowerCase()));
                if (!hasLocationInText) {
                    // Truly no location match - but might be ambiguous
                    return {
                        decision: 'uncertain',
                        reason: 'location_unclear',
                        ambiguityReason: `No clear location match for ${locationFilters.join(', ')}`,
                    };
                }
            }
        }
        // STEP 6: Topic filters (NEW)
        const topicFilters = feed.filters.topics || [];
        for (const { topic, minScore } of topicFilters) {
            const score = item.topicScores?.[topic] || 0;
            if (score < minScore) {
                // Topic below threshold - reject
                return {
                    decision: 'reject',
                    reason: `topic_below_threshold:${topic}`,
                };
            }
        }
        // STEP 7: Entity type filters (NEW)
        const entityTypeFilters = feed.filters.entityTypes || [];
        if (entityTypeFilters.length > 0) {
            const hasType = (0, entity_typer_1.hasEntityType)(item.entities.organizations, entityTypeFilters);
            if (!hasType) {
                // No matching entity types - could be ambiguous
                const foundTypes = item.entities.organizations.map(e => e.type).filter(t => t !== 'unknown');
                if (foundTypes.length === 0) {
                    // No orgs found at all, might be ambiguous
                    return {
                        decision: 'uncertain',
                        reason: 'entity_type_unclear',
                        ambiguityReason: `Looking for ${entityTypeFilters.join('/')} but no clear organization types found`,
                    };
                }
                // Has orgs but wrong types - reject
                return {
                    decision: 'reject',
                    reason: `entity_type_mismatch:${foundTypes.join(',')}`,
                };
            }
        }
        // STEP 8: Catch-all feed (no include keywords) - AI decides relevance
        // Only for feeds with description (helps AI understand intent)
        if (includeKeywords.length === 0 && feed.description) {
            return {
                decision: 'uncertain',
                reason: 'catch_all_feed',
                ambiguityReason: 'No include keywords defined, need AI to score relevance',
            };
        }
        // Calculate relevance score based on keyword density
        if (matchedInclude) {
            const relevanceBoost = this.calculateKeywordRelevance(text, expandedInclude);
            item.scores.relevance = Math.min(1, item.scores.relevance + relevanceBoost);
        }
        // Boost relevance based on topic scores
        if (topicFilters.length > 0) {
            const avgTopicScore = topicFilters.reduce((sum, { topic }) => sum + (item.topicScores?.[topic] || 0), 0) / topicFilters.length;
            item.scores.relevance = Math.min(1, item.scores.relevance + avgTopicScore * 0.3);
        }
        // Check for urgency keywords (breaking news)
        const urgencyBoost = this.calculateUrgency(text);
        if (urgencyBoost > 0) {
            item.scores.urgency = Math.min(1, item.scores.urgency + urgencyBoost);
        }
        return { decision: 'pass' };
    }
    calculateKeywordRelevance(text, keywords) {
        if (keywords.length === 0)
            return 0;
        let matches = 0;
        for (const kw of keywords) {
            // Count occurrences
            const regex = new RegExp(kw.toLowerCase(), 'gi');
            const count = (text.match(regex) || []).length;
            if (count > 0)
                matches++;
        }
        // More keyword matches = higher relevance
        return Math.min(0.5, matches * 0.1);
    }
    calculateUrgency(text) {
        const urgencyKeywords = [
            'breaking',
            'urgent',
            'developing',
            'just in',
            'alert',
            'emergency',
            'live updates',
            'happening now',
        ];
        for (const keyword of urgencyKeywords) {
            if (text.includes(keyword)) {
                return 0.3;
            }
        }
        return 0;
    }
}
exports.NlpRulesFilter = NlpRulesFilter;
exports.nlpRulesFilter = new NlpRulesFilter();
//# sourceMappingURL=nlp-rules.js.map