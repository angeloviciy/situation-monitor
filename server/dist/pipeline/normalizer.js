"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizer = exports.Normalizer = void 0;
exports.computeSimHash = computeSimHash;
exports.hammingDistance = hammingDistance;
exports.areNearDuplicates = areNearDuplicates;
const ulid_1 = require("ulid");
// SimHash implementation for content deduplication
// SimHash produces a 64-bit fingerprint where similar content produces similar hashes
// Two items are near-duplicates if Hamming distance < 3 bits
const SIMHASH_BITS = 64;
function tokenize(text) {
    return text
        .toLowerCase()
        .replace(/[^\w\s]/g, '')
        .split(/\s+/)
        .filter(token => token.length > 2);
}
function hashToken(token) {
    // Simple FNV-1a hash adapted for BigInt
    let hash = BigInt('14695981039346656037');
    const fnvPrime = BigInt('1099511628211');
    for (let i = 0; i < token.length; i++) {
        hash ^= BigInt(token.charCodeAt(i));
        hash = BigInt.asUintN(64, hash * fnvPrime);
    }
    return hash;
}
function computeSimHash(text) {
    const tokens = tokenize(text);
    if (tokens.length === 0) {
        return '0'.repeat(16); // Return zero hash for empty text
    }
    // Initialize bit counts
    const bitCounts = new Array(SIMHASH_BITS).fill(0);
    // Process each token
    for (const token of tokens) {
        const hash = hashToken(token);
        for (let i = 0; i < SIMHASH_BITS; i++) {
            // If bit i is set, increment; otherwise decrement
            if ((hash >> BigInt(i)) & BigInt(1)) {
                bitCounts[i]++;
            }
            else {
                bitCounts[i]--;
            }
        }
    }
    // Build final hash: set bit if count > 0
    let result = BigInt(0);
    for (let i = 0; i < SIMHASH_BITS; i++) {
        if (bitCounts[i] > 0) {
            result |= BigInt(1) << BigInt(i);
        }
    }
    // Convert to hex string
    return result.toString(16).padStart(16, '0');
}
function hammingDistance(hash1, hash2) {
    const h1 = BigInt('0x' + hash1);
    const h2 = BigInt('0x' + hash2);
    const xor = h1 ^ h2;
    // Count set bits (Hamming weight)
    let count = 0;
    let bits = xor;
    while (bits > 0) {
        count += Number(bits & BigInt(1));
        bits >>= BigInt(1);
    }
    return count;
}
function areNearDuplicates(hash1, hash2, threshold = 3) {
    return hammingDistance(hash1, hash2) < threshold;
}
class Normalizer {
    normalize(raw) {
        const now = new Date();
        const title = raw.title.trim();
        const description = raw.description?.trim() || null;
        // Compute SimHash from title + description
        const contentForHash = title + ' ' + (description || '');
        const contentHash = computeSimHash(contentForHash);
        // Calculate freshness score (decays with age)
        const publishedAt = raw.publishedAt || null;
        const freshness = this.calculateFreshness(publishedAt, now);
        const normalized = {
            id: (0, ulid_1.ulid)(),
            sourceType: raw.sourceType,
            sourceId: raw.sourceId,
            url: raw.url,
            title,
            description,
            contentHash,
            publishedAt,
            fetchedAt: now,
            // Entities will be populated by Stage 3 (Entity Extraction)
            // Now includes TypedEntity[] for orgs and NormalizedLocation[] for locations
            entities: {
                people: [],
                organizations: [], // Will be TypedEntity[] after entity extraction
                locations: [], // Will be NormalizedLocation[] after entity extraction
                topics: [],
            },
            scores: {
                relevance: 0, // Will be calculated by filters
                urgency: 0, // Will be calculated by filters
                freshness,
            },
            // Topic scores will be populated by Stage 3.5 (Topic Classification)
            topicScores: {},
            clusterId: null,
            isClusterPrimary: false,
            filterDecision: 'pass', // Starts as pass, filters may change
            filterReason: null,
            filterTier: null,
        };
        return normalized;
    }
    normalizeMany(rawItems) {
        return rawItems.map(raw => this.normalize(raw));
    }
    calculateFreshness(publishedAt, now) {
        if (!publishedAt) {
            return 0.5; // Unknown age gets middle score
        }
        const ageHours = (now.getTime() - publishedAt.getTime()) / (1000 * 60 * 60);
        // Exponential decay: freshness = e^(-age/24)
        // At 0 hours: 1.0
        // At 24 hours: ~0.37
        // At 48 hours: ~0.14
        // At 72 hours: ~0.05
        return Math.exp(-ageHours / 24);
    }
}
exports.Normalizer = Normalizer;
exports.normalizer = new Normalizer();
//# sourceMappingURL=normalizer.js.map