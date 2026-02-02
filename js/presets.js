// presets.js - Source presets and Breaking News default config

// ============================================
// Feed Color Palette
// ============================================

export const FEED_COLORS = [
    '#00ff88', // Green (default)
    '#ff6600', // Orange
    '#00aaff', // Blue
    '#ff00ff', // Magenta
    '#ffcc00', // Yellow
    '#ff3366', // Red-pink
    '#33ccff', // Cyan
    '#99ff33', // Lime
    '#ff6699', // Pink
    '#00ffcc', // Teal
];

// ============================================
// Source Presets by Category
// ============================================

export const SOURCE_PRESETS = {
    tech: [
        { name: 'Hacker News', url: 'https://hnrss.org/frontpage' },
        { name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/technology-lab' },
        { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' },
        { name: 'MIT Tech Review', url: 'https://www.technologyreview.com/feed/' },
        { name: 'Wired', url: 'https://www.wired.com/feed/rss' },
        { name: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
    ],

    world: [
        { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
        { name: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml' },
        { name: 'Guardian World', url: 'https://www.theguardian.com/world/rss' },
        { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
        { name: 'Reuters Top News', url: 'https://www.reuters.com/rssFeed/topNews' },
        { name: 'NYT World', url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml' },
    ],

    finance: [
        { name: 'CNBC', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html' },
        { name: 'MarketWatch', url: 'https://feeds.marketwatch.com/marketwatch/topstories' },
        { name: 'Yahoo Finance', url: 'https://finance.yahoo.com/news/rssindex' },
        { name: 'Bloomberg', url: 'https://feeds.bloomberg.com/markets/news.rss' },
        { name: 'Financial Times', url: 'https://www.ft.com/rss/home' },
        { name: 'WSJ Markets', url: 'https://feeds.a.dj.com/rss/RSSMarketsMain.xml' },
    ],

    defense: [
        { name: 'Defense One', url: 'https://www.defenseone.com/rss/all/' },
        { name: 'War on the Rocks', url: 'https://warontherocks.com/feed/' },
        { name: 'The War Zone', url: 'https://www.thedrive.com/the-war-zone/feed' },
        { name: 'Bellingcat', url: 'https://www.bellingcat.com/feed/' },
        { name: 'Breaking Defense', url: 'https://breakingdefense.com/feed/' },
        { name: 'Defense News', url: 'https://www.defensenews.com/arc/outboundfeeds/rss/?outputType=xml' },
    ],

    science: [
        { name: 'Nature', url: 'https://www.nature.com/nature.rss' },
        { name: 'Science Daily', url: 'https://www.sciencedaily.com/rss/all.xml' },
        { name: 'Quanta Magazine', url: 'https://api.quantamagazine.org/feed/' },
        { name: 'Phys.org', url: 'https://phys.org/rss-feed/' },
        { name: 'New Scientist', url: 'https://www.newscientist.com/feed/home/' },
    ],

    ai: [
        { name: 'Google AI Blog', url: 'https://blog.google/technology/ai/rss/' },
        { name: 'ML News', url: 'https://www.marktechpost.com/feed/' },
        { name: 'AI News', url: 'https://www.artificialintelligence-news.com/feed/' },
        { name: 'VentureBeat AI', url: 'https://venturebeat.com/category/ai/feed/' },
        { name: 'MIT AI News', url: 'https://news.mit.edu/topic/artificial-intelligence2/feed' },
        { name: 'The Batch (DeepLearning.ai)', url: 'https://www.deeplearning.ai/the-batch/feed/' },
    ],
};

// ============================================
// Breaking News System Feed
// ============================================

export const BREAKING_NEWS_FEED = {
    id: 'system_breaking_news',
    name: 'Breaking News',
    color: '#ff4444',
    sources: [
        { type: 'rss', name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', enabled: true },
        { type: 'rss', name: 'NPR', url: 'https://feeds.npr.org/1001/rss.xml', enabled: true },
        { type: 'rss', name: 'Guardian', url: 'https://www.theguardian.com/world/rss', enabled: true },
        { type: 'rss', name: 'Google News', url: 'https://news.google.com/rss', enabled: true },
        { type: 'rss', name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', enabled: true },
        { type: 'rss', name: 'Bellingcat', url: 'https://www.bellingcat.com/feed/', enabled: true },
    ],
    filters: {
        includeKeywords: [],
        excludeKeywords: [],
        maxAge: 4, // Last 4 hours
    },
    display: {
        refreshInterval: 2, // More frequent
        density: 'normal',
        maxItems: 30,
    },
    isSystemFeed: true,
    isPinned: true,
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
};

// ============================================
// Default App Preferences
// ============================================

export const DEFAULT_PREFERENCES = {
    autoRefresh: true,
    soundAlerts: false,
    notifications: false,
    defaultDensity: 'normal',
    defaultRefreshInterval: 5,
};
