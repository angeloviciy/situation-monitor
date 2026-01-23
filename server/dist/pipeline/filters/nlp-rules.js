"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nlpRulesFilter = exports.NlpRulesFilter = void 0;
// Stage 4: NLP Rules [FILTER]
// Purpose: Apply user's keyword preferences and entity-based rules
// Cost: ~1ms | Expected rejection: 30-50%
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
        // Check include/exclude keywords
        const includeKeywords = feed.filters.includeKeywords || [];
        const excludeKeywords = feed.filters.excludeKeywords || [];
        let matchedInclude = null;
        let matchedExclude = null;
        // Check if any include keyword matches
        if (includeKeywords.length > 0) {
            for (const kw of includeKeywords) {
                if (text.includes(kw.toLowerCase())) {
                    matchedInclude = kw;
                    break;
                }
            }
        }
        // Check if any exclude keyword matches
        for (const kw of excludeKeywords) {
            if (text.includes(kw.toLowerCase())) {
                matchedExclude = kw;
                break;
            }
        }
        // Decision logic
        // Case 1: Matches both include AND exclude - conflicting signals → AI decides
        if (matchedInclude && matchedExclude) {
            return {
                decision: 'uncertain',
                reason: 'conflicting_keywords',
                ambiguityReason: `Matches include keyword "${matchedInclude}" but also exclude keyword "${matchedExclude}"`,
            };
        }
        // Case 2: Has include keywords defined but doesn't match any → reject
        if (includeKeywords.length > 0 && !matchedInclude) {
            return {
                decision: 'reject',
                reason: 'no_include_keyword',
            };
        }
        // Case 3: Matches exclude keyword → reject
        if (matchedExclude) {
            return {
                decision: 'reject',
                reason: `excluded_keyword:${matchedExclude}`,
            };
        }
        // Case 4: Location filter (if configured)
        const locations = feed.filters.locations || [];
        if (locations.length > 0) {
            const itemLocations = item.entities.locations.map(l => l.toLowerCase());
            const hasMatchingLocation = locations.some(loc => itemLocations.some(itemLoc => itemLoc.includes(loc.toLowerCase()) || loc.toLowerCase().includes(itemLoc)));
            if (!hasMatchingLocation) {
                // Check if any location is mentioned in text (entity extraction might have missed it)
                const hasLocationInText = locations.some(loc => text.includes(loc.toLowerCase()));
                if (!hasLocationInText) {
                    // Truly no location match - but might be ambiguous
                    return {
                        decision: 'uncertain',
                        reason: 'location_unclear',
                        ambiguityReason: `No clear location match for ${locations.join(', ')}`,
                    };
                }
            }
        }
        // Case 5: Catch-all feed (no include keywords) - AI decides relevance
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
            const relevanceBoost = this.calculateKeywordRelevance(text, includeKeywords);
            item.scores.relevance = Math.min(1, item.scores.relevance + relevanceBoost);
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