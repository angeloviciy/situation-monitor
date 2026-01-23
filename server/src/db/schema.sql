-- Feed Engine Schema for Postgres
-- Run this to initialize the database

-- Enable extensions
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Drop existing tables if they exist (for development)
DROP TABLE IF EXISTS filter_log CASCADE;
DROP TABLE IF EXISTS items CASCADE;
DROP TABLE IF EXISTS clusters CASCADE;
DROP TABLE IF EXISTS sources CASCADE;
DROP TABLE IF EXISTS feeds CASCADE;

-- Sources table: configured data sources
CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,  -- 'rss', 'gdelt', 'reddit', 'twitter', 'scraper'
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  config JSONB DEFAULT '{}',
  is_enabled BOOLEAN DEFAULT TRUE,
  last_fetch_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Feeds table: user-defined feed configurations
CREATE TABLE feeds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT '#3B82F6',
  sources JSONB DEFAULT '[]',
  filters JSONB DEFAULT '{"includeKeywords": [], "excludeKeywords": []}',
  display JSONB DEFAULT '{"refreshInterval": 5, "density": "normal", "maxItems": 50, "clusterDedup": false}',
  is_system_feed BOOLEAN DEFAULT FALSE,
  is_pinned BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Clusters table: groups of related articles about the same event
CREATE TABLE clusters (
  id TEXT PRIMARY KEY,
  name TEXT,
  primary_item_id TEXT,
  entity_signature JSONB NOT NULL,  -- {"primary": ["Biden", "Infrastructure"]}
  item_count INTEGER DEFAULT 1,
  first_seen_at TIMESTAMPTZ NOT NULL,
  last_updated_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN DEFAULT TRUE
);

-- Items table: all normalized items from all sources
CREATE TABLE items (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  url TEXT UNIQUE NOT NULL,

  title TEXT NOT NULL,
  description TEXT,
  content_hash TEXT NOT NULL,  -- SimHash for near-dedup

  published_at TIMESTAMPTZ,
  fetched_at TIMESTAMPTZ DEFAULT NOW(),

  entities JSONB DEFAULT '{"people": [], "organizations": [], "locations": [], "topics": []}',
  scores JSONB DEFAULT '{"relevance": 0, "urgency": 0, "freshness": 0}',
  topic_scores JSONB DEFAULT '{}',  -- Topic classification scores: {"acquisitions": 0.85, "tech": 0.7}

  cluster_id TEXT REFERENCES clusters(id),
  is_cluster_primary BOOLEAN DEFAULT FALSE,

  filter_decision TEXT NOT NULL,  -- 'pass', 'reject', 'uncertain'
  filter_reason TEXT,
  filter_tier TEXT,  -- 'dedup', 'blocklist', 'nlp', 'cluster', 'ai'

  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Filter log table: audit trail for all filter decisions
CREATE TABLE filter_log (
  id BIGSERIAL PRIMARY KEY,
  item_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  decision TEXT NOT NULL,
  rule_name TEXT,
  confidence REAL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Feed items junction table: which items are associated with which feeds
CREATE TABLE feed_items (
  feed_id TEXT REFERENCES feeds(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES items(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (feed_id, item_id)
);

-- Indexes for performance
CREATE INDEX idx_items_published ON items(published_at DESC);
CREATE INDEX idx_items_fetched ON items(fetched_at DESC);
CREATE INDEX idx_items_cluster ON items(cluster_id);
CREATE INDEX idx_items_decision ON items(filter_decision);
CREATE INDEX idx_items_source ON items(source_type, source_id);
CREATE INDEX idx_items_content_hash ON items(content_hash);

-- Trigram index for fuzzy text search
CREATE INDEX idx_items_title_trgm ON items USING gin(title gin_trgm_ops);

-- Cluster indexes
CREATE INDEX idx_clusters_active ON clusters(is_active, last_updated_at DESC);

-- Filter log indexes
CREATE INDEX idx_filter_log_item ON filter_log(item_id);
CREATE INDEX idx_filter_log_tier ON filter_log(tier, created_at DESC);

-- Feed items indexes
CREATE INDEX idx_feed_items_feed ON feed_items(feed_id, added_at DESC);

-- Sources indexes
CREATE INDEX idx_sources_type ON sources(source_type);
CREATE INDEX idx_sources_enabled ON sources(is_enabled);
