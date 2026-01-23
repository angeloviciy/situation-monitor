import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../../types';
import { expandKeywords } from '../query-expander';
import { matchesLocationFilter } from '../geo-normalizer';
import { hasEntityType } from '../entity-typer';

// Stage 4: NLP Rules [FILTER]
// Purpose: Apply user's keyword preferences and entity-based rules
// Now enhanced with: synonym expansion, geo hierarchy, topic scores, entity types
// Cost: ~1-2ms | Expected rejection: 30-50%
// Escalates ambiguous cases to AI tier

export class NlpRulesFilter implements FilterStage {
  name = 'NLP Rules';
  tier: FilterTier = 'nlp';
  type: 'filter' = 'filter';

  async process(item: NormalizedItem, context: FilterContext): Promise<FilterResult> {
    const feed = context.feed;

    // If no feed config, pass through (can't apply rules)
    if (!feed) {
      return { decision: 'pass' };
    }

    const text = `${item.title} ${item.description || ''}`.toLowerCase();

    // STEP 1: Expand keywords with synonyms
    const includeKeywords = feed.filters.includeKeywords || [];
    const expandedInclude = expandKeywords(includeKeywords);
    const excludeKeywords = feed.filters.excludeKeywords || [];

    let matchedInclude: string | null = null;
    let matchedExclude: string | null = null;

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
      const locationMatch = matchesLocationFilter(item.entities.locations, locationFilters);

      if (!locationMatch.matches) {
        // If we have extracted locations but none match the filter, reject
        if (item.entities.locations.length > 0) {
          const extractedLocs = item.entities.locations.map(l => l.canonical || l.raw).join(', ');
          return {
            decision: 'reject',
            reason: `location_not_in_hierarchy:${locationFilters.join(',')}`,
          };
        }

        // No extracted locations - check if filter location is mentioned in text
        const hasLocationInText = locationFilters.some(loc => text.includes(loc.toLowerCase()));
        if (!hasLocationInText) {
          // No location data at all - uncertain, let AI decide
          return {
            decision: 'uncertain',
            reason: 'location_unclear',
            ambiguityReason: `No clear location match for ${locationFilters.join(', ')}`,
          };
        }
        // Location mentioned in text but not extracted - uncertain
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
      const hasType = hasEntityType(item.entities.organizations, entityTypeFilters);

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

  private calculateKeywordRelevance(text: string, keywords: string[]): number {
    if (keywords.length === 0) return 0;

    let matches = 0;
    for (const kw of keywords) {
      // Count occurrences
      const regex = new RegExp(kw.toLowerCase(), 'gi');
      const count = (text.match(regex) || []).length;
      if (count > 0) matches++;
    }

    // More keyword matches = higher relevance
    return Math.min(0.5, matches * 0.1);
  }

  private calculateUrgency(text: string): number {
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

export const nlpRulesFilter = new NlpRulesFilter();
