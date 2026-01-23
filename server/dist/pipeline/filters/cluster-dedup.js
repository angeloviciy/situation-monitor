"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clusterDedupFilter = exports.ClusterDedupFilter = void 0;
// Stage 6: Cluster Dedup [FILTER] (Optional)
// Purpose: Reduce noise by showing only representative items per event
// Cost: ~0μs | Expected rejection: 30-50% (when enabled)
// Configurable per feed via feed.display.clusterDedup
class ClusterDedupFilter {
    name = 'Cluster Dedup';
    tier = 'cluster';
    type = 'filter';
    async process(item, context) {
        const feed = context.feed;
        // If no feed config or cluster dedup disabled, pass through
        if (!feed || !feed.display.clusterDedup) {
            return { decision: 'pass' };
        }
        // If item is cluster primary, always pass
        if (item.isClusterPrimary) {
            return { decision: 'pass' };
        }
        // If item has no cluster (shouldn't happen, but handle it), pass
        if (!item.clusterId) {
            return { decision: 'pass' };
        }
        // Non-primary item in a cluster with dedup enabled
        // Reject from main view but still store for cluster detail view
        return {
            decision: 'reject',
            reason: 'cluster_non_primary',
            storeAnyway: true, // Still save to DB for "show all in cluster" view
        };
    }
}
exports.ClusterDedupFilter = ClusterDedupFilter;
exports.clusterDedupFilter = new ClusterDedupFilter();
//# sourceMappingURL=cluster-dedup.js.map