import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { NormalizedItem, Cluster, FilterLogEntry, FeedConfig, FilterDecision } from '../types';
export declare function getPool(): Pool;
export declare function query<T extends QueryResultRow = any>(text: string, params?: any[]): Promise<QueryResult<T>>;
export declare function transaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T>;
export declare function urlExists(url: string): Promise<boolean>;
export declare function getItemByUrl(url: string): Promise<NormalizedItem | null>;
export declare function getItemById(id: string): Promise<NormalizedItem | null>;
export declare function saveItem(item: NormalizedItem): Promise<void>;
export declare function getItemsForFeed(feedId: string, options?: {
    limit?: number;
    cursor?: string;
    filterDecision?: FilterDecision;
}): Promise<{
    items: NormalizedItem[];
    cursor: string | null;
}>;
export declare function getRecentItems(options?: {
    limit?: number;
    hours?: number;
    filterDecision?: FilterDecision;
}): Promise<NormalizedItem[]>;
export declare function linkItemToFeed(feedId: string, itemId: string): Promise<void>;
export declare function getActiveClusters(hoursBack?: number): Promise<Cluster[]>;
export declare function createCluster(cluster: Cluster): Promise<void>;
export declare function updateClusterCount(clusterId: string): Promise<void>;
export declare function getClusterById(id: string): Promise<Cluster | null>;
export declare function getClusterItems(clusterId: string): Promise<NormalizedItem[]>;
export declare function logFilterDecision(entry: FilterLogEntry): Promise<void>;
export declare function getFilterLog(itemId: string): Promise<FilterLogEntry[]>;
export declare function getFeedById(id: string): Promise<FeedConfig | null>;
export declare function getAllFeeds(): Promise<FeedConfig[]>;
export declare function saveFeed(feed: FeedConfig): Promise<void>;
export declare function deleteFeed(id: string): Promise<void>;
export declare function closePool(): Promise<void>;
//# sourceMappingURL=postgres.d.ts.map