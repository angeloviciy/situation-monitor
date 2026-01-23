import Anthropic from '@anthropic-ai/sdk';
import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier } from '../../types';

// Stage 7: AI Arbiter [FILTER]
// Purpose: High-quality decisions on edge cases where rules produce ambiguous results
// Cost: ~500ms, ~$0.0001/item | Only called for 'uncertain' items from NLP rules
// Uses Claude Haiku for fast, cheap classification

interface AiDecision {
  relevant: boolean;
  confidence: number;
  reason: string;
}

export class AiArbiterFilter implements FilterStage {
  name = 'AI Arbiter';
  tier: FilterTier = 'ai';
  type: 'filter' = 'filter';

  private client: Anthropic | null = null;
  private enabled: boolean = true;

  // Rate limiting
  private requestCount: number = 0;
  private lastResetTime: number = Date.now();
  private readonly maxRequestsPerMinute: number = 60;

  constructor() {
    // Only initialize if API key is available
    if (process.env.ANTHROPIC_API_KEY) {
      this.client = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });
    } else {
      console.warn('[AiArbiter] No ANTHROPIC_API_KEY found - AI arbiter disabled');
      this.enabled = false;
    }
  }

  async process(item: NormalizedItem, context: FilterContext): Promise<FilterResult> {
    // Only process items marked as uncertain
    if (item.filterDecision !== 'uncertain') {
      return { decision: item.filterDecision };
    }

    // If AI is disabled or no feed context, fail open (pass)
    if (!this.enabled || !this.client || !context.feed) {
      return {
        decision: 'pass',
        reason: 'ai_unavailable',
        confidence: 0.5,
      };
    }

    // Rate limiting
    if (!this.checkRateLimit()) {
      console.warn('[AiArbiter] Rate limit exceeded, failing open');
      return {
        decision: 'pass',
        reason: 'ai_rate_limited',
        confidence: 0.5,
      };
    }

    try {
      const decision = await this.classifyItem(item, context.feed);

      return {
        decision: decision.relevant ? 'pass' : 'reject',
        reason: `ai:${decision.reason}`,
        confidence: decision.confidence,
      };
    } catch (error) {
      console.error('[AiArbiter] Classification failed:', error);
      // Fail open
      return {
        decision: 'pass',
        reason: 'ai_error',
        confidence: 0.5,
      };
    }
  }

  private async classifyItem(item: NormalizedItem, feed: { name: string; description?: string; filters: any }): Promise<AiDecision> {
    // Format topic filters if present
    const topicFiltersStr = feed.filters.topics?.length
      ? feed.filters.topics.map((t: { topic: string; minScore: number }) => `${t.topic} (min ${t.minScore})`).join(', ')
      : 'none';

    // Format entity type filters if present
    const entityTypesStr = feed.filters.entityTypes?.length
      ? feed.filters.entityTypes.join(', ')
      : 'any';

    // Format topic scores
    const topicScoresStr = item.topicScores
      ? Object.entries(item.topicScores)
          .filter(([, score]) => score > 0.3)
          .map(([topic, score]) => `${topic}: ${score}`)
          .join(', ') || 'none significant'
      : 'not classified';

    const prompt = `You are filtering news for a feed called "${feed.name}"${feed.description ? ` about: "${feed.description}"` : ''}.

Article:
- Title: ${item.title}
- Description: ${item.description || 'N/A'}
- Source: ${item.sourceId}
- Entities found: ${this.formatEntities(item.entities)}
- Topic scores: ${topicScoresStr}

User filter preferences:
- Include keywords: ${feed.filters.includeKeywords?.join(', ') || 'any'}
- Exclude keywords: ${feed.filters.excludeKeywords?.join(', ') || 'none'}
- Locations: ${feed.filters.locations?.join(', ') || 'any'}
- Required topics: ${topicFiltersStr}
- Required entity types: ${entityTypesStr}

This item was flagged as ambiguous because: ${item.ambiguityReason || 'unclear'}

Consider:
1. Does the article match the required topics above the threshold?
2. Are the entities of the required types (startup, enterprise, government)?
3. Is the location relevant even if not explicitly mentioned (e.g., Silicon Valley implies tech/startups)?
4. For keyword conflicts, which signal is stronger in context?
5. Would users of this feed want to see this article?

Respond with ONLY valid JSON (no markdown, no explanation):
{"relevant": true, "confidence": 0.85, "reason": "brief explanation"}`;

    const response = await this.client!.messages.create({
      model: 'claude-3-haiku-20240307',
      max_tokens: 100,
      messages: [{ role: 'user', content: prompt }],
    });

    const responseText = response.content[0].type === 'text' ? response.content[0].text : '';

    try {
      // Try to parse JSON from response
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const result = JSON.parse(jsonMatch[0]) as AiDecision;

      // Validate response
      if (typeof result.relevant !== 'boolean') {
        throw new Error('Invalid relevant field');
      }

      return {
        relevant: result.relevant,
        confidence: typeof result.confidence === 'number' ? result.confidence : 0.7,
        reason: typeof result.reason === 'string' ? result.reason : 'ai_decision',
      };
    } catch (parseError) {
      console.error('[AiArbiter] Failed to parse response:', responseText);
      // Default to pass with low confidence
      return {
        relevant: true,
        confidence: 0.5,
        reason: 'parse_error',
      };
    }
  }

  private formatEntities(entities: NormalizedItem['entities']): string {
    const parts: string[] = [];

    if (entities.people.length > 0) {
      parts.push(`People: ${entities.people.join(', ')}`);
    }
    if (entities.organizations.length > 0) {
      // Format typed organizations: "Stripe (startup), Google (enterprise)"
      const orgsFormatted = entities.organizations.map(org =>
        org.type !== 'unknown' ? `${org.name} (${org.type})` : org.name
      ).join(', ');
      parts.push(`Orgs: ${orgsFormatted}`);
    }
    if (entities.locations.length > 0) {
      // Format normalized locations: "San Francisco (bay_area/california/usa)"
      const locsFormatted = entities.locations.map(loc =>
        loc.hierarchy.length > 1 ? `${loc.canonical} (${loc.hierarchy.slice(1).join('/')})` : loc.canonical
      ).join(', ');
      parts.push(`Locations: ${locsFormatted}`);
    }

    return parts.length > 0 ? parts.join('; ') : 'None extracted';
  }

  private checkRateLimit(): boolean {
    const now = Date.now();
    const elapsed = now - this.lastResetTime;

    // Reset counter every minute
    if (elapsed > 60000) {
      this.requestCount = 0;
      this.lastResetTime = now;
    }

    if (this.requestCount >= this.maxRequestsPerMinute) {
      return false;
    }

    this.requestCount++;
    return true;
  }

  // Allow runtime configuration
  setEnabled(enabled: boolean): void {
    this.enabled = enabled && this.client !== null;
  }

  setMaxRequestsPerMinute(max: number): void {
    (this as any).maxRequestsPerMinute = max;
  }
}

export const aiArbiterFilter = new AiArbiterFilter();
