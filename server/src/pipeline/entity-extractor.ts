import nlp from 'compromise';
import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier, Entities, TypedEntity, NormalizedLocation } from '../types';
import { typeEntities } from './entity-typer';
import { normalizeLocation } from './geo-normalizer';

// Stage 3: Entity Extraction [ENRICH]
// Purpose: Extract structured metadata for downstream filtering and clustering
// Now includes geo normalization and entity typing
// Cost: ~2-3ms | Does NOT reject items - enrichment only

export class EntityExtractor implements FilterStage {
  name = 'Entity Extraction';
  tier: FilterTier = 'nlp'; // Uses NLP but doesn't filter
  type: 'enrich' = 'enrich';

  async process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult> {
    // Combine title and description for entity extraction
    const text = `${item.title} ${item.description || ''}`;

    try {
      const entities = this.extractEntities(text);
      item.entities = entities;
    } catch (error) {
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

  extractEntities(text: string): Entities {
    const doc = nlp(text);

    // Extract people (names)
    const people = doc.people().out('array') as string[];

    // Extract organizations and type them
    const rawOrganizations = doc.organizations().out('array') as string[];
    const organizations = typeEntities(this.dedupe(rawOrganizations), text);

    // Extract places/locations and normalize them
    const rawLocations = doc.places().out('array') as string[];
    const locations = this.dedupe(rawLocations).map(loc => normalizeLocation(loc));

    // Extract topics (nouns that represent topics)
    const topics = this.extractTopics(doc);

    return {
      people: this.dedupe(people),
      organizations,
      locations,
      topics: this.dedupe(topics),
    };
  }

  private extractTopics(doc: any): string[] {
    // Extract common topics from the text
    const topics: string[] = [];

    // Get key nouns
    const nouns = doc.nouns().out('array') as string[];

    // Filter to significant topics
    const significantTopics = nouns.filter((noun: string) => {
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

  private dedupe(arr: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];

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

export const entityExtractor = new EntityExtractor();
