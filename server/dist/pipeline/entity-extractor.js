"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.entityExtractor = exports.EntityExtractor = void 0;
const compromise_1 = __importDefault(require("compromise"));
// Stage 3: Entity Extraction [ENRICH]
// Purpose: Extract structured metadata for downstream filtering and clustering
// Cost: ~1ms | Does NOT reject items - enrichment only
class EntityExtractor {
    name = 'Entity Extraction';
    tier = 'nlp'; // Uses NLP but doesn't filter
    type = 'enrich';
    async process(item, _context) {
        // Combine title and description for entity extraction
        const text = `${item.title} ${item.description || ''}`;
        try {
            const entities = this.extractEntities(text);
            item.entities = entities;
        }
        catch (error) {
            console.error('[EntityExtractor] Failed to extract entities:', error);
            // Keep default empty entities - fail open
        }
        // Enrichment stages always pass
        return { decision: 'pass' };
    }
    extractEntities(text) {
        const doc = (0, compromise_1.default)(text);
        // Extract people (names)
        const people = doc.people().out('array');
        // Extract organizations
        const organizations = doc.organizations().out('array');
        // Extract places/locations
        const locations = doc.places().out('array');
        // Extract topics (nouns that represent topics)
        const topics = this.extractTopics(doc);
        return {
            people: this.dedupe(people),
            organizations: this.dedupe(organizations),
            locations: this.dedupe(locations),
            topics: this.dedupe(topics),
        };
    }
    extractTopics(doc) {
        // Extract common topics from the text
        const topics = [];
        // Get key nouns
        const nouns = doc.nouns().out('array');
        // Filter to significant topics
        const significantTopics = nouns.filter((noun) => {
            const lower = noun.toLowerCase();
            // Skip very common words
            const skipWords = [
                'time', 'day', 'year', 'thing', 'way', 'people', 'man', 'woman',
                'part', 'place', 'case', 'week', 'point', 'government', 'number',
                'lot', 'bit', 'kind', 'something', 'nothing', 'everything',
            ];
            return !skipWords.includes(lower) && noun.length > 2;
        });
        // Take top topics
        return significantTopics.slice(0, 5);
    }
    dedupe(arr) {
        const seen = new Set();
        const result = [];
        for (const item of arr) {
            const normalized = item.trim();
            const lower = normalized.toLowerCase();
            if (normalized && !seen.has(lower)) {
                seen.add(lower);
                result.push(normalized);
            }
        }
        return result;
    }
}
exports.EntityExtractor = EntityExtractor;
exports.entityExtractor = new EntityExtractor();
//# sourceMappingURL=entity-extractor.js.map