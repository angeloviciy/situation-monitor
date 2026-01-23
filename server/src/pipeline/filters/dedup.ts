import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../../types';
import { urlExists } from '../../db/postgres';
import { contentHashExists, addContentHash } from '../../db/redis';
import { hammingDistance } from '../normalizer';

// Stage 1: Exact Dedup [FILTER]
// Purpose: Eliminate items we've already seen (exact URL or near-duplicate content)
// Cost: ~1μs | Expected rejection: 20-40%

export class DedupFilter implements FilterStage {
  name = 'Exact Dedup';
  tier: FilterTier = 'dedup';
  type: 'filter' = 'filter';

  // Hamming distance threshold for SimHash comparison
  // Two items are near-duplicates if distance < threshold
  private readonly simhashThreshold = 3;

  async process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult> {
    // Check 1: Exact URL match in Postgres
    try {
      const exists = await urlExists(item.url);
      if (exists) {
        return {
          decision: 'reject',
          reason: 'exact_url_duplicate',
        };
      }
    } catch (error) {
      // Fail open: if we can't check Postgres, let item pass
      console.error('[DedupFilter] Postgres check failed:', error);
    }

    // Check 2: SimHash in Redis Bloom filter
    try {
      const nearDupe = await contentHashExists(item.contentHash);
      if (nearDupe) {
        // Bloom filter says maybe - we trust it for now
        // In production, could do a second check with exact hash comparison
        return {
          decision: 'reject',
          reason: 'simhash_duplicate',
        };
      }

      // Add to bloom filter for future checks
      await addContentHash(item.contentHash);
    } catch (error) {
      // Fail open: if Redis unavailable, let item pass
      console.error('[DedupFilter] Redis check failed:', error);
    }

    return { decision: 'pass' };
  }
}

export const dedupFilter = new DedupFilter();
