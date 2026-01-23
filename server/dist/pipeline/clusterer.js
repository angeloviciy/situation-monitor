"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clusterer = exports.Clusterer = void 0;
const ulid_1 = require("ulid");
const postgres_1 = require("../db/postgres");
// Stage 5: Clustering [ENRICH]
// Purpose: Group articles about the same underlying event/story
// Cost: ~5ms | Does NOT reject items - enrichment only
class Clusterer {
    name = 'Clustering';
    tier = 'cluster';
    type = 'enrich';
    // Jaccard similarity threshold for cluster assignment
    // Higher = stricter matching, lower = more items clustered together
    similarityThreshold = 0.4;
    // How far back to look for existing clusters
    clusterWindowHours = 48;
    async process(item, _context) {
        try {
            await this.assignCluster(item);
        }
        catch (error) {
            console.error('[Clusterer] Failed to assign cluster:', error);
            // Fail open - item continues without cluster assignment
        }
        // Enrichment stages always pass
        return { decision: 'pass' };
    }
    async assignCluster(item) {
        // Build entity signature for this item
        const itemEntities = this.buildEntitySignature(item);
        if (itemEntities.size === 0) {
            // No entities to cluster on - create standalone cluster
            await this.createNewCluster(item, []);
            return;
        }
        // Get active clusters
        const clusters = await (0, postgres_1.getActiveClusters)(this.clusterWindowHours);
        // Find best matching cluster
        let bestMatch = null;
        for (const cluster of clusters) {
            const clusterEntities = new Set(cluster.entitySignature.primary || []);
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
            await (0, postgres_1.updateClusterCount)(bestMatch.cluster.id);
        }
        else {
            // Create new cluster
            await this.createNewCluster(item, Array.from(itemEntities));
        }
    }
    buildEntitySignature(item) {
        const entities = new Set();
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
    normalizeEntity(entity) {
        return entity
            .toLowerCase()
            .trim()
            .replace(/[^\w\s]/g, '')
            .replace(/\s+/g, ' ');
    }
    jaccardSimilarity(setA, setB) {
        if (setA.size === 0 && setB.size === 0)
            return 0;
        const intersection = new Set([...setA].filter(x => setB.has(x)));
        const union = new Set([...setA, ...setB]);
        return intersection.size / union.size;
    }
    async createNewCluster(item, entities) {
        const clusterId = (0, ulid_1.ulid)();
        const now = new Date();
        const cluster = {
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
        await (0, postgres_1.createCluster)(cluster);
    }
}
exports.Clusterer = Clusterer;
exports.clusterer = new Clusterer();
//# sourceMappingURL=clusterer.js.map