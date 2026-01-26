import { Router, Request, Response } from 'express';
import { ulid } from 'ulid';
import { FeedConfig } from '../types';
import {
  getFeedById,
  getAllFeeds,
  saveFeed,
  deleteFeed as dbDeleteFeed,
  getItemsForFeed,
  getRecentItems,
} from '../db/postgres';
import { getCachedFeedItems, cacheFeedItems, invalidateFeedCache } from '../db/redis';
import { RssAdapter } from '../adapters';
import { pipeline } from '../pipeline';

const router = Router();

// GET /api/v1/filters/options - Get available filter options for UI population
router.get('/filters/options', async (_req: Request, res: Response) => {
  try {
    // Available topics for filtering
    const topics = [
      { id: 'acquisitions', label: 'Acquisitions', keywords: ['acquire', 'acquisition', 'merger', 'buyout'] },
      { id: 'funding', label: 'Funding', keywords: ['funding', 'raised', 'investment', 'series'] },
      { id: 'product_launch', label: 'Product Launch', keywords: ['launch', 'announces', 'releases', 'unveils'] },
      { id: 'layoffs', label: 'Layoffs', keywords: ['layoff', 'cuts', 'downsizing', 'restructuring'] },
      { id: 'regulation', label: 'Regulation', keywords: ['regulation', 'antitrust', 'lawsuit', 'fine'] },
      { id: 'ai_ml', label: 'AI/ML', keywords: ['artificial intelligence', 'machine learning', 'llm', 'gpt'] },
      { id: 'security', label: 'Security', keywords: ['breach', 'hack', 'vulnerability', 'cyberattack'] },
      { id: 'ipo', label: 'IPO', keywords: ['ipo', 'public offering', 'goes public', 'stock'] },
    ];

    // Entity types for filtering
    const entityTypes = ['startup', 'enterprise', 'government', 'media', 'nonprofit'];

    // Known locations for geographic filtering
    const locations = [
      { id: 'bay_area', label: 'Bay Area', parent: 'us_west' },
      { id: 'silicon_valley', label: 'Silicon Valley', parent: 'bay_area' },
      { id: 'san_francisco', label: 'San Francisco', parent: 'bay_area' },
      { id: 'nyc', label: 'New York City', parent: 'us_east' },
      { id: 'boston', label: 'Boston', parent: 'us_east' },
      { id: 'seattle', label: 'Seattle', parent: 'us_west' },
      { id: 'austin', label: 'Austin', parent: 'us_south' },
      { id: 'london', label: 'London', parent: 'europe' },
      { id: 'berlin', label: 'Berlin', parent: 'europe' },
      { id: 'paris', label: 'Paris', parent: 'europe' },
      { id: 'tokyo', label: 'Tokyo', parent: 'asia' },
      { id: 'beijing', label: 'Beijing', parent: 'asia' },
      { id: 'singapore', label: 'Singapore', parent: 'asia' },
      { id: 'tel_aviv', label: 'Tel Aviv', parent: 'middle_east' },
      { id: 'us_west', label: 'US West', parent: null },
      { id: 'us_east', label: 'US East', parent: null },
      { id: 'us_south', label: 'US South', parent: null },
      { id: 'europe', label: 'Europe', parent: null },
      { id: 'asia', label: 'Asia', parent: null },
      { id: 'middle_east', label: 'Middle East', parent: null },
    ];

    res.json({
      topics,
      entityTypes,
      locations,
    });
  } catch (error) {
    console.error('[Feeds] Error getting filter options:', error);
    res.status(500).json({ error: 'Failed to get filter options' });
  }
});

// GET /api/v1/feeds - List all feeds
router.get('/', async (_req: Request, res: Response) => {
  try {
    const feeds = await getAllFeeds();
    res.json({ feeds });
  } catch (error) {
    console.error('[Feeds] Error listing feeds:', error);
    res.status(500).json({ error: 'Failed to list feeds' });
  }
});

// POST /api/v1/feeds - Create a new feed
router.post('/', async (req: Request, res: Response) => {
  try {
    const {
      id: clientId,
      name,
      description,
      color,
      sources,
      filters,
      display,
      isSystemFeed,
      isPinned,
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Feed name is required' });
    }

    // Use client-provided ID if present, otherwise generate ULID
    const feed: FeedConfig = {
      id: clientId || ulid(),
      name,
      description: description || '',
      color: color || '#3B82F6',
      sources: sources || [],
      filters: {
        includeKeywords: filters?.includeKeywords || [],
        excludeKeywords: filters?.excludeKeywords || [],
        locations: filters?.locations,
        maxAge: filters?.maxAge,
        // Semantic filter primitives
        topics: filters?.topics,        // [{ topic: 'acquisitions', minScore: 0.5 }]
        entityTypes: filters?.entityTypes, // ['startup', 'enterprise']
      },
      display: {
        refreshInterval: display?.refreshInterval || 5,
        density: display?.density || 'normal',
        maxItems: display?.maxItems || 50,
        clusterDedup: display?.clusterDedup || false,
      },
      isSystemFeed: isSystemFeed || false,
      isPinned: isPinned || false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveFeed(feed);
    res.status(201).json({ feed });
  } catch (error) {
    console.error('[Feeds] Error creating feed:', error);
    res.status(500).json({ error: 'Failed to create feed' });
  }
});

// GET /api/v1/feeds/:id - Get a specific feed
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const feed = await getFeedById(req.params.id);
    if (!feed) {
      return res.status(404).json({ error: 'Feed not found' });
    }
    res.json({ feed });
  } catch (error) {
    console.error('[Feeds] Error getting feed:', error);
    res.status(500).json({ error: 'Failed to get feed' });
  }
});

// PUT /api/v1/feeds/:id - Update a feed
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const existingFeed = await getFeedById(req.params.id);
    if (!existingFeed) {
      return res.status(404).json({ error: 'Feed not found' });
    }

    const updatedFeed: FeedConfig = {
      ...existingFeed,
      ...req.body,
      id: existingFeed.id, // Prevent ID change
      createdAt: existingFeed.createdAt, // Preserve creation date
      updatedAt: new Date().toISOString(),
    };

    await saveFeed(updatedFeed);
    await invalidateFeedCache(updatedFeed.id);
    res.json({ feed: updatedFeed });
  } catch (error) {
    console.error('[Feeds] Error updating feed:', error);
    res.status(500).json({ error: 'Failed to update feed' });
  }
});

// DELETE /api/v1/feeds/:id - Delete a feed
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const feed = await getFeedById(req.params.id);
    if (!feed) {
      return res.status(404).json({ error: 'Feed not found' });
    }

    if (feed.isSystemFeed) {
      return res.status(400).json({ error: 'Cannot delete system feed' });
    }

    await dbDeleteFeed(req.params.id);
    await invalidateFeedCache(req.params.id);
    res.json({ success: true });
  } catch (error) {
    console.error('[Feeds] Error deleting feed:', error);
    res.status(500).json({ error: 'Failed to delete feed' });
  }
});

// GET /api/v1/feeds/:id/items - Get items for a feed
router.get('/:id/items', async (req: Request, res: Response) => {
  try {
    const feed = await getFeedById(req.params.id);
    if (!feed) {
      return res.status(404).json({ error: 'Feed not found' });
    }

    const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
    const cursor = req.query.cursor as string | undefined;
    const skipCache = req.query.skipCache === 'true';

    // Check cache first (only if no cursor and not skipping cache)
    if (!cursor && !skipCache) {
      const cached = await getCachedFeedItems(feed.id);
      if (cached) {
        return res.json({
          items: cached,
          total: cached.length,
          cursor: null,
          hasMore: false,
          cached: true,
        });
      }
    }

    // Get items from database
    const result = await getItemsForFeed(feed.id, { limit, cursor });

    // Cache if first page
    if (!cursor) {
      await cacheFeedItems(feed.id, result.items);
    }

    res.json({
      items: result.items,
      total: result.items.length,
      cursor: result.cursor,
      hasMore: result.cursor !== null,
      cached: false,
    });
  } catch (error) {
    console.error('[Feeds] Error getting feed items:', error);
    res.status(500).json({ error: 'Failed to get feed items' });
  }
});

// POST /api/v1/feeds/:id/refresh - Trigger a feed refresh
router.post('/:id/refresh', async (req: Request, res: Response) => {
  try {
    const feed = await getFeedById(req.params.id);
    if (!feed) {
      return res.status(404).json({ error: 'Feed not found' });
    }

    // Fetch from all enabled sources
    const allRawItems = [];
    for (const source of feed.sources) {
      if (!source.enabled) continue;

      try {
        if (source.type === 'rss') {
          const adapter = new RssAdapter({
            name: source.name,
            url: source.url,
          });
          const items = await adapter.fetch();
          allRawItems.push(...items);
        }
        // Add other source types here as they're implemented
      } catch (sourceError) {
        console.error(`[Feeds] Error fetching source ${source.name}:`, sourceError);
      }
    }

    // Process through pipeline
    const result = await pipeline.process(allRawItems, { feed });

    // Invalidate cache
    await invalidateFeedCache(feed.id);

    res.json({
      success: true,
      stats: result.stats,
      itemCount: result.items.length,
    });
  } catch (error) {
    console.error('[Feeds] Error refreshing feed:', error);
    res.status(500).json({ error: 'Failed to refresh feed' });
  }
});

// GET /api/v1/feeds/recent - Get recent items across all feeds
router.get('/recent/all', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 100, 500);
    const hours = Math.min(parseInt(req.query.hours as string) || 48, 168);

    const items = await getRecentItems({ limit, hours });
    res.json({
      items,
      total: items.length,
    });
  } catch (error) {
    console.error('[Feeds] Error getting recent items:', error);
    res.status(500).json({ error: 'Failed to get recent items' });
  }
});

export default router;
