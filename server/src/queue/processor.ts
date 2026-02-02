import {
  getQueuedItems,
  markQueueItemProcessing,
  markQueueItemProcessed,
  markQueueItemFailed,
  resetStaleQueueItems,
  getFeedById,
  saveItem,
  linkItemToFeed,
} from '../db/postgres';
import { normalizer } from '../pipeline/normalizer';
import { entityExtractor } from '../pipeline/entity-extractor';
import { topicClassifier } from '../pipeline/topic-classifier';
import { aiPrimaryFilter } from '../pipeline/filters/ai-primary';

// Queue Processor
// Background worker that processes items queued when AI was unavailable
// Runs on a configurable interval (default 60s)

class QueueProcessor {
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;
  private consecutiveFailures: number = 0;
  private readonly maxConsecutiveFailures: number = 5;

  start(intervalMs: number = 60000): void {
    if (this.intervalId) {
      console.warn('[QueueProcessor] Already running');
      return;
    }

    console.log(`[QueueProcessor] Starting with ${intervalMs}ms interval`);

    // Initial run after a short delay
    setTimeout(() => this.processQueue(), 5000);

    // Schedule regular runs
    this.intervalId = setInterval(() => this.processQueue(), intervalMs);
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('[QueueProcessor] Stopped');
    }
  }

  private async processQueue(): Promise<void> {
    if (this.isRunning) {
      console.log('[QueueProcessor] Already processing, skipping');
      return;
    }

    // Check if AI is healthy before processing
    if (!aiPrimaryFilter.isCurrentlyHealthy()) {
      console.log('[QueueProcessor] AI unhealthy, skipping queue processing');
      return;
    }

    this.isRunning = true;

    try {
      // Reset any items stuck in 'processing' state
      await resetStaleQueueItems();

      // Get pending items
      const items = await getQueuedItems(50);

      if (items.length === 0) {
        this.isRunning = false;
        return;
      }

      console.log(`[QueueProcessor] Processing ${items.length} queued items`);

      let processedCount = 0;
      let failedCount = 0;

      for (const queuedItem of items) {
        try {
          // Mark as processing
          await markQueueItemProcessing(queuedItem.id);

          // Get the feed for context
          const feed = await getFeedById(queuedItem.feedId);
          if (!feed) {
            console.warn(`[QueueProcessor] Feed ${queuedItem.feedId} not found, removing item`);
            await markQueueItemProcessed(queuedItem.id);
            continue;
          }

          // Re-normalize the raw item
          const normalized = normalizer.normalize(queuedItem.rawItem);

          // Run enrichment stages
          await entityExtractor.process(normalized, { feed });
          await topicClassifier.process(normalized, { feed });

          // Run AI filter
          const result = await aiPrimaryFilter.process(normalized, { feed });

          if (result.decision === 'pass') {
            // Save passing item
            normalized.filterDecision = 'pass';
            normalized.filterReason = 'ai_relevant_from_queue';
            normalized.filterTier = 'ai_primary';

            await saveItem(normalized);
            await linkItemToFeed(feed.id, normalized.id);

            console.log(`[QueueProcessor] Item ${normalized.id} passed AI filter`);
          } else {
            // Save rejected item (for dedup)
            normalized.filterDecision = 'reject';
            normalized.filterReason = result.reason || 'ai_not_relevant_from_queue';
            normalized.filterTier = 'ai_primary';

            await saveItem(normalized);
          }

          // Remove from queue
          await markQueueItemProcessed(queuedItem.id);
          processedCount++;
          this.consecutiveFailures = 0; // Reset on success

        } catch (error: any) {
          console.error(`[QueueProcessor] Failed to process item ${queuedItem.id}:`, error);
          await markQueueItemFailed(queuedItem.id, error.message || 'Unknown error');
          failedCount++;
          this.consecutiveFailures++;

          // If too many consecutive failures, mark AI as unhealthy
          if (this.consecutiveFailures >= this.maxConsecutiveFailures) {
            console.error('[QueueProcessor] Too many failures, marking AI as unhealthy');
            aiPrimaryFilter.markUnhealthy();
            break;
          }
        }
      }

      if (processedCount > 0 || failedCount > 0) {
        console.log(`[QueueProcessor] Completed: ${processedCount} processed, ${failedCount} failed`);
      }

      // If we succeeded, mark AI as healthy
      if (processedCount > 0 && this.consecutiveFailures === 0) {
        aiPrimaryFilter.markHealthy();
      }

    } catch (error) {
      console.error('[QueueProcessor] Queue processing error:', error);
    } finally {
      this.isRunning = false;
    }
  }

  // Manual trigger for testing
  async runOnce(): Promise<void> {
    await this.processQueue();
  }

  getStatus(): { running: boolean; healthy: boolean } {
    return {
      running: this.intervalId !== null,
      healthy: this.consecutiveFailures < this.maxConsecutiveFailures,
    };
  }
}

export const queueProcessor = new QueueProcessor();
