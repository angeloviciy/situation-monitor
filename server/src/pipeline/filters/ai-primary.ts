import Anthropic from '@anthropic-ai/sdk';
import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier, RawItem } from '../../types';
import { queueItemForLater } from '../../db/postgres';

// Stage 6: AI Primary Filter [FILTER]
// Purpose: THE decision maker - judges every item against the feed's natural language description
// Cost: ~500ms, ~$0.0001/item | Called for all items (after cheap filters)
// Uses Claude Haiku for fast, cheap classification
// CRITICAL: Always sets storeAnyway: true to persist all decisions for dedup

// Supported Haiku models (ordered by cost, cheapest first)
const HAIKU_MODELS = {
  'haiku-3': 'claude-3-haiku-20240307',      // $0.25/$1.25 per MTok - cheapest
  'haiku-3.5': 'claude-3-5-haiku-20241022',  // $0.80/$4 per MTok - better accuracy
  'haiku-4.5': 'claude-haiku-4-5-20250501',  // $1/$5 per MTok - best accuracy
} as const;

type HaikuModelKey = keyof typeof HAIKU_MODELS;

// Default to cheapest model, configurable via HAIKU_MODEL env var
function getHaikuModel(): string {
  const modelKey = process.env.HAIKU_MODEL as HaikuModelKey;
  if (modelKey && HAIKU_MODELS[modelKey]) {
    return HAIKU_MODELS[modelKey];
  }
  // Default to Claude 3 Haiku (cheapest)
  return HAIKU_MODELS['haiku-3'];
}

export class AiPrimaryFilter implements FilterStage {
  name = 'AI Primary';
  tier: FilterTier = 'ai_primary';
  type: 'filter' = 'filter';

  private client: Anthropic | null = null;
  private enabled: boolean = true;
  private lastHealthCheck: number = 0;
  private isHealthy: boolean = true;
  private model: string;

  // Rate limiting
  private requestCount: number = 0;
  private lastResetTime: number = Date.now();
  private readonly maxRequestsPerMinute: number = 100;

  constructor() {
    this.model = getHaikuModel();

    if (process.env.ANTHROPIC_API_KEY) {
      this.client = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });
      console.log(`[AiPrimary] Using model: ${this.model}`);
    } else {
      console.warn('[AiPrimary] No ANTHROPIC_API_KEY found - AI filtering disabled');
      this.enabled = false;
    }
  }

  async process(
    item: NormalizedItem,
    context: FilterContext,
    rawItem?: RawItem
  ): Promise<FilterResult> {
    const feed = context.feed;

    // If no feed description, pass through (can't filter without criteria)
    if (!feed?.description) {
      return { decision: 'pass' };
    }

    // Check if AI is available
    if (!this.isAvailable()) {
      // Queue item for later processing when AI becomes available
      if (rawItem && feed) {
        try {
          await queueItemForLater(item, feed.id, rawItem);
          console.log(`[AiPrimary] Queued item ${item.id} for later processing`);
        } catch (e) {
          console.error('[AiPrimary] Failed to queue item:', e);
        }
      }

      return {
        decision: 'reject',
        reason: 'ai_unavailable_queued',
        storeAnyway: true, // Still persist so dedup catches it on re-refresh
      };
    }

    // Rate limit check
    if (!this.checkRateLimit()) {
      console.warn('[AiPrimary] Rate limit exceeded, queuing item');
      if (rawItem && feed) {
        try {
          await queueItemForLater(item, feed.id, rawItem);
        } catch (e) {
          console.error('[AiPrimary] Failed to queue item:', e);
        }
      }

      return {
        decision: 'reject',
        reason: 'ai_rate_limited_queued',
        storeAnyway: true,
      };
    }

    try {
      const passed = await this.classifyItem(item, feed);

      return {
        decision: passed ? 'pass' : 'reject',
        reason: passed ? 'ai_relevant' : 'ai_not_relevant',
        storeAnyway: true, // ALWAYS persist so dedup catches on re-refresh
      };
    } catch (error) {
      console.error('[AiPrimary] Classification failed:', error);

      // Queue for retry on error
      if (rawItem && feed) {
        try {
          await queueItemForLater(item, feed.id, rawItem);
        } catch (e) {
          console.error('[AiPrimary] Failed to queue item:', e);
        }
      }

      return {
        decision: 'reject',
        reason: 'ai_error_queued',
        storeAnyway: true,
      };
    }
  }

  private async classifyItem(
    item: NormalizedItem,
    feed: { name: string; description?: string }
  ): Promise<boolean> {
    // Build a minimal, cost-optimized prompt
    // No reasoning requested = minimal output tokens
    const prompt = `Feed: "${feed.name}"
Description: ${feed.description}

Article: ${item.title}
${item.description ? item.description.substring(0, 300) : ''}

Does this article match the feed description? Reply ONLY: YES or NO`;

    const response = await this.client!.messages.create({
      model: this.model,
      max_tokens: 5, // Minimal tokens - just YES or NO
      messages: [{ role: 'user', content: prompt }],
    });

    const responseText = response.content[0].type === 'text'
      ? response.content[0].text.trim().toUpperCase()
      : '';

    // Strict interpretation: only YES passes
    return responseText.startsWith('YES');
  }

  private isAvailable(): boolean {
    if (!this.enabled || !this.client) {
      return false;
    }

    // Health check every 30 seconds
    const now = Date.now();
    if (now - this.lastHealthCheck > 30000) {
      this.lastHealthCheck = now;
      // Assume healthy unless proven otherwise
      // Actual health is determined by request success/failure
    }

    return this.isHealthy;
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

  // Mark AI as unhealthy (called on repeated failures)
  markUnhealthy(): void {
    this.isHealthy = false;
    console.warn('[AiPrimary] Marked as unhealthy - will queue items');
  }

  // Mark AI as healthy (called when queue processor succeeds)
  markHealthy(): void {
    this.isHealthy = true;
    console.log('[AiPrimary] Marked as healthy - resuming normal operation');
  }

  isCurrentlyHealthy(): boolean {
    return this.enabled && this.isHealthy;
  }

  // Get current model info
  getModel(): string {
    return this.model;
  }

  // Switch model at runtime
  setModel(modelKey: string): void {
    const models = HAIKU_MODELS as Record<string, string>;
    if (models[modelKey]) {
      this.model = models[modelKey];
      console.log(`[AiPrimary] Switched to model: ${this.model}`);
    } else {
      console.warn(`[AiPrimary] Unknown model key: ${modelKey}. Valid options: ${Object.keys(HAIKU_MODELS).join(', ')}`);
    }
  }
}

export const aiPrimaryFilter = new AiPrimaryFilter();
