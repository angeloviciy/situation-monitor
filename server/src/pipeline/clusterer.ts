import { ulid } from 'ulid';
import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier, Cluster } from '../types';
import { getActiveClusters, createCluster, updateClusterCount } from '../db/postgres';

// Stage 5: Clustering [ENRICH]
// Purpose: Group articles about the same underlying event/story
// Cost: ~5ms | Does NOT reject items - enrichment only

export class Clusterer implements FilterStage {
  name = 'Clustering';
  tier: FilterTier = 'cluster';
  type: 'enrich' = 'enrich';

  // Jaccard similarity threshold for cluster assignment
  // Higher = stricter matching, lower = more items clustered together
  private readonly similarityThreshold = 0.4;

  // How far back to look for existing clusters
  private readonly clusterWindowHours = 48;

  async process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult> {
    try {
      await this.assignCluster(item);
    } catch (error) {
      console.error('[Clusterer] Failed to assign cluster:', error);
      // Fail open - item continues without cluster assignment
    }

    // Enrichment stages always pass
    return { decision: 'pass' };
  }

  async assignCluster(item: NormalizedItem): Promise<void> {
    // Build entity signature for this item
    const itemEntities = this.buildEntitySignature(item);

    if (itemEntities.size === 0) {
      // No entities to cluster on - create standalone cluster
      await this.createNewCluster(item, []);
      return;
    }

    // Get active clusters
    const clusters = await getActiveClusters(this.clusterWindowHours);

    // Find best matching cluster
    let bestMatch: { cluster: Cluster; similarity: number } | null = null;

    for (const cluster of clusters) {
      const clusterEntities = new Set<string>(cluster.entitySignature.primary || []);
      const similarity = this.jaccardSimilarity(itemEntities, clusterEntities);

      if (similarity > this.similarityThreshold) {
        if (!bestMatch || similarity > bestMatch.similarity) {
          bestMatch = { cluster, similarity };
        }
      }
    }

    if (bestMatch) {
      // Assign to existing cluster
      item.clusterId = bestMatch.cluster.id;
      item.isClusterPrimary = false;
      await updateClusterCount(bestMatch.cluster.id);
    } else {
      // Create new cluster
      await this.createNewCluster(item, Array.from(itemEntities));
    }
  }

  private buildEntitySignature(item: NormalizedItem): Set<string> {
    const entities = new Set<string>();

    // Add people (important for event identification)
    for (const person of item.entities.people.slice(0, 3)) {
      entities.add(this.normalizeEntity(person));
    }

    // Add organizations (extract name from TypedEntity)
    for (const org of item.entities.organizations.slice(0, 3)) {
      entities.add(this.normalizeEntity(org.name));
    }

    // Add top 2 locations (extract canonical from NormalizedLocation)
    for (const loc of item.entities.locations.slice(0, 2)) {
      entities.add(this.normalizeEntity(loc.canonical));
    }

    return entities;
  }

  private normalizeEntity(entity: string): string {
    return entity
      .toLowerCase()
      .trim()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, ' ');
  }

  private jaccardSimilarity(setA: Set<string>, setB: Set<string>): number {
    if (setA.size === 0 && setB.size === 0) return 0;

    const intersection = new Set([...setA].filter(x => setB.has(x)));
    const union = new Set([...setA, ...setB]);

    return intersection.size / union.size;
  }

  private async createNewCluster(item: NormalizedItem, entities: string[]): Promise<void> {
    const clusterId = ulid();
    const now = new Date();

    const cluster: Cluster = {
      id: clusterId,
      name: null, // Could be set to item title or auto-generated
      primaryItemId: item.id,
      entitySignature: {
        primary: entities,
      },
      itemCount: 1,
      firstSeenAt: now,
      lastUpdatedAt: now,
      isActive: true,
    };

    item.clusterId = clusterId;
    item.isClusterPrimary = true;

    await createCluster(cluster);
  }
}

export const clusterer = new Clusterer();
