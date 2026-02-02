import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../../types';

// Stage 3: Age Filter [FILTER]
// Purpose: Reject items older than the feed's maxAge setting
// Cost: ~1μs | Simple date comparison
// Runs early to avoid processing old items through expensive later stages

export class AgeFilter implements FilterStage {
  name = 'Age Filter';
  tier: FilterTier = 'age';
  type: 'filter' = 'filter';

  async process(item: NormalizedItem, context: FilterContext): Promise<FilterResult> {
    const feed = context.feed;

    // If no feed config or no maxAge set, pass through
    if (!feed || !feed.filters.maxAge || feed.filters.maxAge === 0) {
      return { decision: 'pass' };
    }

    const maxAgeHours = feed.filters.maxAge;
    const now = new Date();
    const cutoffTime = new Date(now.getTime() - maxAgeHours * 60 * 60 * 1000);

    // Check publishedAt first, fall back to fetchedAt
    const itemDate = item.publishedAt || item.fetchedAt;

    if (!itemDate) {
      // No date available - pass through (fail open)
      return { decision: 'pass' };
    }

    if (itemDate < cutoffTime) {
      const ageHours = Math.round((now.getTime() - itemDate.getTime()) / (60 * 60 * 1000));
      return {
        decision: 'reject',
        reason: `age_exceeded:${ageHours}h>${maxAgeHours}h`,
      };
    }

    return { decision: 'pass' };
  }
}

export const ageFilter = new AgeFilter();
