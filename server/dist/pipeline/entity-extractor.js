"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.entityExtractor = exports.EntityExtractor = void 0;
const compromise_1 = __importDefault(require("compromise"));
const entity_typer_1 = require("./entity-typer");
const geo_normalizer_1 = require("./geo-normalizer");
// Stage 3: Entity Extraction [ENRICH]
// Purpose: Extract structured metadata for downstream filtering and clustering
// Now includes geo normalization and entity typing
// Cost: ~2-3ms | Does NOT reject items - enrichment only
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
            item.entities = {
                people: [],
                organizations: [],
                locations: [],
                topics: [],
            };
        }
        // Enrichment stages always pass
        return { decision: 'pass' };
    }
    extractEntities(text) {
        const doc = (0, compromise_1.default)(text);
        // Extract people (names)
        const people = doc.people().out('array');
        // Extract organizations and type them
        const rawOrganizations = doc.organizations().out('array');
        const organizations = (0, entity_typer_1.typeEntities)(this.dedupe(rawOrganizations), text);
        // Extract places/locations and normalize them
        const rawLocations = doc.places().out('array');
        const locations = this.dedupe(rawLocations).map(loc => (0, geo_normalizer_1.normalizeLocation)(loc));
        // Extract topics (nouns that represent topics)
        const topics = this.extractTopics(doc);
        return {
            people: this.dedupe(people),
            organizations,
            locations,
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