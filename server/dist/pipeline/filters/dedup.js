"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dedupFilter = exports.DedupFilter = void 0;
const postgres_1 = require("../../db/postgres");
const redis_1 = require("../../db/redis");
// Stage 1: Exact Dedup [FILTER]
// Purpose: Eliminate items we've already seen (exact URL or near-duplicate content)
// Cost: ~1μs | Expected rejection: 20-40%
class DedupFilter {
    name = 'Exact Dedup';
    tier = 'dedup';
    type = 'filter';
    // Hamming distance threshold for SimHash comparison
    // Two items are near-duplicates if distance < threshold
    simhashThreshold = 3;
    async process(item, _context) {
        // Check 1: Exact URL match in Postgres
        try {
            const exists = await (0, postgres_1.urlExists)(item.url);
            if (exists) {
                return {
                    decision: 'reject',
                    reason: 'exact_url_duplicate',
                };
            }
        }
        catch (error) {
            // Fail open: if we can't check Postgres, let item pass
            console.error('[DedupFilter] Postgres check failed:', error);
        }
        // Check 2: SimHash in Redis Bloom filter
        try {
            const nearDupe = await (0, redis_1.contentHashExists)(item.contentHash);
            if (nearDupe) {
                // Bloom filter says maybe - we trust it for now
                // In production, could do a second check with exact hash comparison
                return {
                    decision: 'reject',
                    reason: 'simhash_duplicate',
                };
            }
            // Add to bloom filter for future checks
            await (0, redis_1.addContentHash)(item.contentHash);
        }
        catch (error) {
            // Fail open: if Redis unavailable, let item pass
            console.error('[DedupFilter] Redis check failed:', error);
        }
        return { decision: 'pass' };
    }
}
exports.DedupFilter = DedupFilter;
exports.dedupFilter = new DedupFilter();
//# sourceMappingURL=dedup.js.map