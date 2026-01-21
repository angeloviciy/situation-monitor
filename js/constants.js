// constants.js - Data configuration for RSS fetching

// CORS proxies for fetching external data
export const CORS_PROXIES = [
    'https://corsproxy.io/?',
    'https://api.allorigins.win/raw?url='
];

// Alert keywords for breaking news scoring
export const ALERT_KEYWORDS = [
    'war', 'invasion', 'military', 'nuclear', 'sanctions', 'missile',
    'attack', 'troops', 'conflict', 'strike', 'bomb', 'casualties',
    'ceasefire', 'treaty', 'nato', 'coup', 'martial law', 'emergency',
    'assassination', 'terrorist', 'hostage', 'evacuation'
];

// Intelligence-focused news sources
export const INTEL_SOURCES = [
    { name: 'CSIS', url: 'https://www.csis.org/analysis/feed' },
    { name: 'Brookings', url: 'https://www.brookings.edu/feed/' },
    { name: 'CFR', url: 'https://www.cfr.org/rss.xml' },
    { name: 'Defense One', url: 'https://www.defenseone.com/rss/all/' },
    { name: 'War on Rocks', url: 'https://warontherocks.com/feed/' },
    { name: 'Breaking Defense', url: 'https://breakingdefense.com/feed/' },
    { name: 'The Drive War Zone', url: 'https://www.thedrive.com/the-war-zone/feed' },
    { name: 'The Diplomat', url: 'https://thediplomat.com/feed/' },
    { name: 'Al-Monitor', url: 'https://www.al-monitor.com/rss' },
    { name: 'Bellingcat', url: 'https://www.bellingcat.com/feed/' },
    { name: 'Krebs Security', url: 'https://krebsonsecurity.com/feed/' }
];

// Sector ETFs for market data
export const SECTORS = [
    { symbol: 'XLK', name: 'Tech' },
    { symbol: 'XLF', name: 'Finance' },
    { symbol: 'XLE', name: 'Energy' },
    { symbol: 'XLV', name: 'Health' },
    { symbol: 'XLY', name: 'Consumer' },
    { symbol: 'XLI', name: 'Industrial' },
    { symbol: 'XLP', name: 'Staples' },
    { symbol: 'XLU', name: 'Utilities' },
    { symbol: 'XLB', name: 'Materials' },
    { symbol: 'XLRE', name: 'Real Est' },
    { symbol: 'XLC', name: 'Comms' },
    { symbol: 'SMH', name: 'Semis' }
];

// Commodities and VIX
export const COMMODITIES = [
    { symbol: '^VIX', name: 'VIX', display: 'VIX' },
    { symbol: 'GC=F', name: 'Gold', display: 'GOLD' },
    { symbol: 'CL=F', name: 'Crude Oil', display: 'OIL' },
    { symbol: 'NG=F', name: 'Natural Gas', display: 'NATGAS' },
    { symbol: 'SI=F', name: 'Silver', display: 'SILVER' },
    { symbol: 'HG=F', name: 'Copper', display: 'COPPER' }
];

// AI company RSS feeds
export const AI_FEEDS = [
    { name: 'OpenAI', url: 'https://openai.com/news/rss.xml' },
    { name: 'Google AI', url: 'https://blog.google/technology/ai/rss/' },
    { name: 'DeepMind', url: 'https://deepmind.google/blog/rss.xml' },
    { name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml' },
    { name: 'MIT AI News', url: 'https://news.mit.edu/topic/artificial-intelligence2-rss.xml' },
    { name: 'VentureBeat AI', url: 'https://venturebeat.com/category/ai/feed' }
];
