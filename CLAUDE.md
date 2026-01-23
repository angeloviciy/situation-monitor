# Situation Monitor

A real-time intelligence dashboard that aggregates, filters, and surfaces relevant news and data from diverse sources.

## Project Goals

1. **Information Overload → Signal** - Transform 10K+ daily items into 50-100 actionable items per feed through progressive filtering
2. **Source Diversity** - Aggregate RSS, GDELT, Reddit, Twitter, and custom scrapers into a unified pipeline
3. **Entity-Centric Deduplication** - Cluster articles about the same event (e.g., "Biden signs bill" from Reuters and AP = same story)
4. **AI-Assisted Filtering** - Use cheap rule-based filters first, reserve AI (Claude Haiku) for ambiguous edge cases only
5. **Research Integration** - Deep-dive into any item with Claude-powered research that includes web search

## Architecture Overview

```
┌─────────────────┐     ┌─────────────────┐
│    Frontend     │     │  Legacy Server  │
│  (Vanilla JS)   │     │   (port 3001)   │
│                 │     │  Research API   │
└────────┬────────┘     └────────┬────────┘
         │                       │
         │    ┌──────────────────┘
         │    │
         ▼    ▼
┌─────────────────────────────────────────┐
│           Feed Engine (port 3002)        │
│  TypeScript / Express / Multi-stage     │
│            Pipeline                      │
└────────────────┬────────────────────────┘
                 │
         ┌───────┴───────┐
         ▼               ▼
┌─────────────┐   ┌─────────────┐
│  Postgres   │   │    Redis    │
│  (items,    │   │  (bloom,    │
│  clusters)  │   │   cache)    │
└─────────────┘   └─────────────┘
```

## Directory Structure

```
/
├── index.html              # Frontend entry point
├── styles.css              # UI styling
├── js/                     # Frontend modules (ES6)
│   ├── main.js            # App orchestration
│   ├── api.js             # Feed Engine API client
│   ├── data.js            # Market/earthquake data (non-feed)
│   ├── feeds.js           # Feed CRUD and rendering
│   ├── research.js        # Research panel client
│   └── ...
└── server/
    ├── index.js           # Legacy research server (CommonJS)
    ├── db.js              # SQLite for research threads
    ├── prompts.js         # Claude system prompts
    └── src/               # Feed Engine (TypeScript)
        ├── index.ts       # Express server entry
        ├── adapters/      # Source adapters (RSS, GDELT, etc.)
        ├── pipeline/      # Processing stages
        │   ├── normalizer.ts
        │   ├── entity-extractor.ts
        │   ├── clusterer.ts
        │   └── filters/   # 7-stage filter cascade
        ├── routes/        # REST API endpoints
        ├── db/            # Postgres + Redis layers
        ├── config/        # Blocklists, source presets
        └── types/         # TypeScript interfaces
```

## Key Concepts

### Feed Engine Pipeline

Items flow through 7 stages in cost-optimized order:

| Stage | Type | Cost | Purpose |
|-------|------|------|---------|
| 1. Dedup | FILTER | ~1μs | URL + SimHash duplicate detection |
| 2. Blocklist | FILTER | ~10μs | Spam domains, clickbait patterns |
| 3. Entity Extraction | ENRICH | ~1ms | NLP extracts people, orgs, locations |
| 4. NLP Rules | FILTER | ~1ms | User keywords, entity-based rules |
| 5. Clustering | ENRICH | ~5ms | Group related articles by entities |
| 6. Cluster Dedup | FILTER | ~0μs | Keep only primary per cluster |
| 7. AI Arbiter | FILTER | ~500ms | Claude Haiku for ambiguous items |

### NormalizedItem Schema

All sources normalize to this schema:

```typescript
interface NormalizedItem {
  id: string;                    // ULID
  sourceType: 'rss' | 'gdelt' | 'reddit' | 'twitter' | 'scraper';
  sourceId: string;
  url: string;
  title: string;
  description: string | null;
  contentHash: string;           // SimHash for near-dedup
  publishedAt: Date | null;
  entities: { people, organizations, locations, topics };
  scores: { relevance, urgency, freshness };
  clusterId: string | null;
  isClusterPrimary: boolean;
  filterDecision: 'pass' | 'reject' | 'uncertain';
  filterReason: string | null;
}
```

### Feed Configuration

```typescript
interface FeedConfig {
  id: string;
  name: string;
  sources: { type, name, url, enabled }[];
  filters: {
    includeKeywords: string[];   // Item must match at least one
    excludeKeywords: string[];   // Item must not match any
    locations?: string[];        // Geographic filter
    maxAge?: number;             // Hours
  };
  display: {
    refreshInterval: number;     // Minutes
    density: 'compact' | 'normal' | 'expanded';
    maxItems: number;
    clusterDedup: boolean;       // Show only primary per cluster
  };
}
```

## Assumptions

1. **Scale**: 1K-10K items/day input → 50-100 items/feed output
2. **Latency**: 5-15 minute batch refresh is acceptable (not real-time)
3. **Budget**: $50-200/mo for APIs (Twitter, Claude Haiku)
4. **Infrastructure**: Self-hosted Postgres + Redis, cloud-ready
5. **Filtering Priority**: Quality over quantity - aggressive filtering is desired
6. **Fail-Open**: If AI/Redis unavailable, items pass with "uncertain" score
7. **Audit Trail**: All filter decisions are logged for debugging

## Running Locally

```bash
# Start infrastructure
cd server && docker-compose up -d

# Configure environment
cp .env.example .env
# Add ANTHROPIC_API_KEY

# Start Feed Engine (port 3002)
npm run dev

# Start Legacy Research Server (port 3001)
npm run dev:legacy

# Open frontend
open ../index.html
```

## API Quick Reference

```bash
# Health check
GET /api/v1/health

# Feeds
GET    /api/v1/feeds
POST   /api/v1/feeds
GET    /api/v1/feeds/:id
PUT    /api/v1/feeds/:id
DELETE /api/v1/feeds/:id
GET    /api/v1/feeds/:id/items
POST   /api/v1/feeds/:id/refresh

# Sources
POST   /api/v1/sources/preview
POST   /api/v1/sources/validate
GET    /api/v1/sources/stats

# Debug
GET    /api/v1/debug/filter-log/:itemId
GET    /api/v1/debug/item/:itemId
GET    /api/v1/debug/cluster/:clusterId
```

## Development Notes

- Frontend uses vanilla JS with ES6 modules (no build step)
- Backend has two servers: legacy (CommonJS, port 3001) and Feed Engine (TypeScript, port 3002)
- Feed Engine proxies `/api/research` to legacy server during migration
- TypeScript strict mode is enabled
- No authentication currently implemented
- All feed fetching happens server-side via the Feed Engine
