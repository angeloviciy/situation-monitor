// Load and validate filter configurations

import * as fs from 'fs';
import * as path from 'path';
import { FilterConfig, GoldenItem, TestRunOptions } from './types';
import { FeedConfig, RawItem, BlocklistConfig } from '../../src/types';

const DATA_DIR = path.join(__dirname, '..', 'data');

export function loadFilterConfig(configPath: string): FilterConfig {
  const fullPath = configPath.startsWith('/')
    ? configPath
    : path.join(DATA_DIR, 'configs', configPath);

  if (!fs.existsSync(fullPath)) {
    throw new Error(`Config file not found: ${fullPath}`);
  }

  const content = fs.readFileSync(fullPath, 'utf-8');
  const config = JSON.parse(content) as FilterConfig;

  // Validate required fields
  if (!config.name) {
    throw new Error('Config must have a name');
  }

  // Set defaults
  config.pipeline = config.pipeline || {};
  config.pipeline.dryRun = config.pipeline.dryRun ?? true;

  return config;
}

export function loadFeedConfig(feedPath: string): FeedConfig {
  const fullPath = feedPath.startsWith('/')
    ? feedPath
    : path.join(DATA_DIR, 'feeds', feedPath);

  if (!fs.existsSync(fullPath)) {
    throw new Error(`Feed config not found: ${fullPath}`);
  }

  const content = fs.readFileSync(fullPath, 'utf-8');
  return JSON.parse(content) as FeedConfig;
}

export function loadGoldenItems(category?: string): GoldenItem[] {
  const goldenDir = path.join(DATA_DIR, 'golden');
  const files = fs.readdirSync(goldenDir).filter(f => f.endsWith('.json'));

  const items: GoldenItem[] = [];

  for (const file of files) {
    const content = fs.readFileSync(path.join(goldenDir, file), 'utf-8');
    const fileItems = JSON.parse(content) as GoldenItem[];

    if (category) {
      items.push(...fileItems.filter(item => item.category === category));
    } else {
      items.push(...fileItems);
    }
  }

  return items;
}

export function loadSourceItems(sourcesPath?: string): RawItem[] {
  const sourceDir = sourcesPath || path.join(DATA_DIR, 'sources', 'rss');

  if (!fs.existsSync(sourceDir)) {
    return [];
  }

  const items: RawItem[] = [];

  // Check if sourcesPath points to a file
  if (fs.statSync(sourceDir).isFile()) {
    const content = fs.readFileSync(sourceDir, 'utf-8');
    return JSON.parse(content) as RawItem[];
  }

  // Otherwise, load all JSON files in directory
  const files = fs.readdirSync(sourceDir).filter(f => f.endsWith('.json'));

  for (const file of files) {
    const content = fs.readFileSync(path.join(sourceDir, file), 'utf-8');
    const fileItems = JSON.parse(content);

    if (Array.isArray(fileItems)) {
      items.push(...fileItems);
    } else {
      items.push(fileItems);
    }
  }

  return items;
}

export function loadAllConfigs(): FilterConfig[] {
  const configDir = path.join(DATA_DIR, 'configs');
  const files = fs.readdirSync(configDir).filter(f => f.endsWith('.json'));

  return files.map(file => loadFilterConfig(path.join(configDir, file)));
}

export function buildFeedFromConfig(filterConfig: FilterConfig, baseFeed?: FeedConfig): FeedConfig {
  const now = new Date().toISOString();

  const feed: FeedConfig = baseFeed ? { ...baseFeed } : {
    id: `test-feed-${Date.now()}`,
    name: filterConfig.name,
    description: filterConfig.description || 'Test feed',
    color: '#3B82F6',
    sources: [],
    filters: {
      includeKeywords: [],
      excludeKeywords: [],
      locations: [],
      maxAge: 0,
    },
    display: {
      refreshInterval: 15,
      density: 'normal',
      maxItems: 100,
      clusterDedup: true,
    },
    isSystemFeed: false,
    isPinned: false,
    createdAt: now,
    updatedAt: now,
  };

  // Apply NLP config
  if (filterConfig.nlp) {
    feed.filters.includeKeywords = filterConfig.nlp.includeKeywords || [];
    feed.filters.excludeKeywords = filterConfig.nlp.excludeKeywords || [];
    feed.filters.locations = filterConfig.nlp.locations || [];
    feed.filters.maxAge = filterConfig.nlp.maxAge || 0;
    // Semantic filter primitives
    feed.filters.topics = filterConfig.nlp.topics || [];
    feed.filters.entityTypes = filterConfig.nlp.entityTypes || [];
  }

  // Apply cluster config
  if (filterConfig.cluster) {
    feed.display.clusterDedup = filterConfig.cluster.clusterDedup ?? true;
  }

  return feed;
}

export function buildBlocklistFromConfig(filterConfig: FilterConfig): BlocklistConfig | undefined {
  if (!filterConfig.blocklist) {
    return undefined;
  }

  const config = filterConfig.blocklist;

  // If not using defaults and no custom config, return undefined
  if (!config.useDefaults && !config.domains?.length && !config.patterns?.length) {
    return undefined;
  }

  // Start with empty or load defaults
  let blocklist: BlocklistConfig = {
    domains: [],
    patterns: [],
    authors: [],
  };

  if (config.useDefaults) {
    // Will be merged with defaults by the blocklist filter
    return undefined;
  }

  // Add custom domains
  if (config.domains) {
    blocklist.domains = config.domains;
  }

  // Add custom patterns
  if (config.patterns) {
    blocklist.patterns = config.patterns.map(p => new RegExp(p, 'i'));
  }

  return blocklist;
}

export function mergeOptionsWithConfig(
  options: TestRunOptions,
  filterConfig: FilterConfig
): FilterConfig {
  const merged = { ...filterConfig };

  // Override skip stages from CLI
  if (options.skipStages?.length) {
    merged.pipeline = merged.pipeline || {};
    merged.pipeline.skipStages = [
      ...(merged.pipeline.skipStages || []),
      ...options.skipStages,
    ];
  }

  // Override keywords from CLI
  if (options.includeKeywords?.length) {
    merged.nlp = merged.nlp || { enabled: true };
    merged.nlp.includeKeywords = options.includeKeywords;
  }

  if (options.excludeKeywords?.length) {
    merged.nlp = merged.nlp || { enabled: true };
    merged.nlp.excludeKeywords = options.excludeKeywords;
  }

  if (options.locations?.length) {
    merged.nlp = merged.nlp || { enabled: true };
    merged.nlp.locations = options.locations;
  }

  // Support semantic filter options if they're added to TestRunOptions
  // (topics and entityTypes can be added to TestRunOptions as needed)

  return merged;
}
