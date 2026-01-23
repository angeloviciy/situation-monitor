import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import {
  NormalizedItem,
  Cluster,
  FilterLogEntry,
  FeedConfig,
  FilterDecision,
  FilterTier,
} from '../types';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL || 'postgresql://localhost:5432/situation_monitor',
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000,
    });

    pool.on('error', (err) => {
      console.error('[Postgres] Unexpected error on idle client:', err);
    });
  }
  return pool;
}

export async function query<T extends QueryResultRow = any>(text: string, params?: any[]): Promise<QueryResult<T>> {
  const pool = getPool();
  const start = Date.now();
  const result = await pool.query<T>(text, params);
  const duration = Date.now() - start;

  if (duration > 100) {
    console.log(`[Postgres] Slow query (${duration}ms):`, text.substring(0, 100));
  }

  return result;
}

export async function transaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Items

export async function urlExists(url: string): Promise<boolean> {
  const result = await query('SELECT 1 FROM items WHERE url = $1 LIMIT 1', [url]);
  return result.rows.length > 0;
}

export async function getItemByUrl(url: string): Promise<NormalizedItem | null> {
  const result = await query('SELECT * FROM items WHERE url = $1', [url]);
  if (result.rows.length === 0) return null;
  return rowToItem(result.rows[0]);
}

export async function getItemById(id: string): Promise<NormalizedItem | null> {
  const result = await query('SELECT * FROM items WHERE id = $1', [id]);
  if (result.rows.length === 0) return null;
  return rowToItem(result.rows[0]);
}

export async function saveItem(item: NormalizedItem): Promise<void> {
  await query(
    `INSERT INTO items (
      id, source_type, source_id, url, title, description, content_hash,
      published_at, fetched_at, entities, scores, topic_scores, cluster_id, is_cluster_primary,
      filter_decision, filter_reason, filter_tier
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
    ON CONFLICT (url) DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      entities = EXCLUDED.entities,
      scores = EXCLUDED.scores,
      topic_scores = EXCLUDED.topic_scores,
      cluster_id = EXCLUDED.cluster_id,
      is_cluster_primary = EXCLUDED.is_cluster_primary,
      filter_decision = EXCLUDED.filter_decision,
      filter_reason = EXCLUDED.filter_reason,
      filter_tier = EXCLUDED.filter_tier`,
    [
      item.id,
      item.sourceType,
      item.sourceId,
      item.url,
      item.title,
      item.description,
      item.contentHash,
      item.publishedAt,
      item.fetchedAt,
      JSON.stringify(item.entities),
      JSON.stringify(item.scores),
      JSON.stringify(item.topicScores || {}),
      item.clusterId,
      item.isClusterPrimary,
      item.filterDecision,
      item.filterReason,
      item.filterTier,
    ]
  );
}

export async function getItemsForFeed(
  feedId: string,
  options: {
    limit?: number;
    cursor?: string;
    filterDecision?: FilterDecision;
  } = {}
): Promise<{ items: NormalizedItem[]; cursor: string | null }> {
  const { limit = 50, cursor, filterDecision = 'pass' } = options;

  let sql = `
    SELECT i.* FROM items i
    JOIN feed_items fi ON fi.item_id = i.id
    WHERE fi.feed_id = $1 AND i.filter_decision = $2
  `;
  const params: any[] = [feedId, filterDecision];

  if (cursor) {
    sql += ` AND i.id < $3`;
    params.push(cursor);
  }

  sql += ` ORDER BY i.published_at DESC NULLS LAST, i.id DESC LIMIT $${params.length + 1}`;
  params.push(limit + 1);

  const result = await query(sql, params);
  const hasMore = result.rows.length > limit;
  const items = result.rows.slice(0, limit).map(rowToItem);
  const nextCursor = hasMore ? items[items.length - 1]?.id : null;

  return { items, cursor: nextCursor };
}

export async function getRecentItems(
  options: {
    limit?: number;
    hours?: number;
    filterDecision?: FilterDecision;
  } = {}
): Promise<NormalizedItem[]> {
  const { limit = 100, hours = 48, filterDecision = 'pass' } = options;

  const result = await query(
    `SELECT * FROM items
     WHERE filter_decision = $1
     AND fetched_at > NOW() - INTERVAL '1 hour' * $2
     ORDER BY published_at DESC NULLS LAST, id DESC
     LIMIT $3`,
    [filterDecision, hours, limit]
  );

  return result.rows.map(rowToItem);
}

export async function linkItemToFeed(feedId: string, itemId: string): Promise<void> {
  await query(
    `INSERT INTO feed_items (feed_id, item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [feedId, itemId]
  );
}

// Clusters

export async function getActiveClusters(hoursBack: number = 48): Promise<Cluster[]> {
  const result = await query(
    `SELECT * FROM clusters
     WHERE is_active = true
     AND last_updated_at > NOW() - INTERVAL '1 hour' * $1
     ORDER BY last_updated_at DESC`,
    [hoursBack]
  );

  return result.rows.map(rowToCluster);
}

export async function createCluster(cluster: Cluster): Promise<void> {
  await query(
    `INSERT INTO clusters (
      id, name, primary_item_id, entity_signature, item_count,
      first_seen_at, last_updated_at, is_active
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      cluster.id,
      cluster.name,
      cluster.primaryItemId,
      JSON.stringify(cluster.entitySignature),
      cluster.itemCount,
      cluster.firstSeenAt,
      cluster.lastUpdatedAt,
      cluster.isActive,
    ]
  );
}

export async function updateClusterCount(clusterId: string): Promise<void> {
  await query(
    `UPDATE clusters SET
      item_count = item_count + 1,
      last_updated_at = NOW()
     WHERE id = $1`,
    [clusterId]
  );
}

export async function getClusterById(id: string): Promise<Cluster | null> {
  const result = await query('SELECT * FROM clusters WHERE id = $1', [id]);
  if (result.rows.length === 0) return null;
  return rowToCluster(result.rows[0]);
}

export async function getClusterItems(clusterId: string): Promise<NormalizedItem[]> {
  const result = await query(
    `SELECT * FROM items WHERE cluster_id = $1 ORDER BY is_cluster_primary DESC, published_at DESC`,
    [clusterId]
  );
  return result.rows.map(rowToItem);
}

// Filter Log

export async function logFilterDecision(entry: FilterLogEntry): Promise<void> {
  await query(
    `INSERT INTO filter_log (item_id, tier, decision, rule_name, confidence, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      entry.itemId,
      entry.tier,
      entry.decision,
      entry.ruleName || null,
      entry.confidence || null,
      JSON.stringify({}),
    ]
  );
}

export async function getFilterLog(itemId: string): Promise<FilterLogEntry[]> {
  const result = await query(
    `SELECT * FROM filter_log WHERE item_id = $1 ORDER BY created_at ASC`,
    [itemId]
  );

  return result.rows.map(row => ({
    id: row.id,
    itemId: row.item_id,
    tier: row.tier as FilterTier,
    decision: row.decision as FilterDecision,
    ruleName: row.rule_name,
    confidence: row.confidence,
    createdAt: new Date(row.created_at),
  }));
}

// Feeds

export async function getFeedById(id: string): Promise<FeedConfig | null> {
  const result = await query('SELECT * FROM feeds WHERE id = $1', [id]);
  if (result.rows.length === 0) return null;
  return rowToFeed(result.rows[0]);
}

export async function getAllFeeds(): Promise<FeedConfig[]> {
  const result = await query('SELECT * FROM feeds ORDER BY is_pinned DESC, created_at ASC');
  return result.rows.map(rowToFeed);
}

export async function saveFeed(feed: FeedConfig): Promise<void> {
  await query(
    `INSERT INTO feeds (
      id, name, description, color, sources, filters, display,
      is_system_feed, is_pinned, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      color = EXCLUDED.color,
      sources = EXCLUDED.sources,
      filters = EXCLUDED.filters,
      display = EXCLUDED.display,
      is_system_feed = EXCLUDED.is_system_feed,
      is_pinned = EXCLUDED.is_pinned,
      updated_at = NOW()`,
    [
      feed.id,
      feed.name,
      feed.description || null,
      feed.color,
      JSON.stringify(feed.sources),
      JSON.stringify(feed.filters),
      JSON.stringify(feed.display),
      feed.isSystemFeed,
      feed.isPinned,
      feed.createdAt,
      feed.updatedAt,
    ]
  );
}

export async function deleteFeed(id: string): Promise<void> {
  await query('DELETE FROM feeds WHERE id = $1', [id]);
}

// Utility functions

function rowToItem(row: any): NormalizedItem {
  return {
    id: row.id,
    sourceType: row.source_type,
    sourceId: row.source_id,
    url: row.url,
    title: row.title,
    description: row.description,
    contentHash: row.content_hash,
    publishedAt: row.published_at ? new Date(row.published_at) : null,
    fetchedAt: new Date(row.fetched_at),
    entities: typeof row.entities === 'string' ? JSON.parse(row.entities) : row.entities,
    scores: typeof row.scores === 'string' ? JSON.parse(row.scores) : row.scores,
    topicScores: typeof row.topic_scores === 'string' ? JSON.parse(row.topic_scores) : (row.topic_scores || {}),
    clusterId: row.cluster_id,
    isClusterPrimary: row.is_cluster_primary,
    filterDecision: row.filter_decision,
    filterReason: row.filter_reason,
    filterTier: row.filter_tier,
  };
}

function rowToCluster(row: any): Cluster {
  return {
    id: row.id,
    name: row.name,
    primaryItemId: row.primary_item_id,
    entitySignature: typeof row.entity_signature === 'string'
      ? JSON.parse(row.entity_signature)
      : row.entity_signature,
    itemCount: row.item_count,
    firstSeenAt: new Date(row.first_seen_at),
    lastUpdatedAt: new Date(row.last_updated_at),
    isActive: row.is_active,
  };
}

function rowToFeed(row: any): FeedConfig {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    color: row.color,
    sources: typeof row.sources === 'string' ? JSON.parse(row.sources) : row.sources,
    filters: typeof row.filters === 'string' ? JSON.parse(row.filters) : row.filters,
    display: typeof row.display === 'string' ? JSON.parse(row.display) : row.display,
    isSystemFeed: row.is_system_feed,
    isPinned: row.is_pinned,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
