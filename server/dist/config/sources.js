"use strict";
// Default source configurations matching frontend presets
Object.defineProperty(exports, "__esModule", { value: true });
exports.CATEGORIES = exports.DEFAULT_SOURCES = void 0;
exports.getSourcesByCategory = getSourcesByCategory;
exports.getSourceById = getSourceById;
exports.DEFAULT_SOURCES = [
    // Tech/AI Sources
    { id: 'hn', name: 'Hacker News', url: 'https://hnrss.org/frontpage', type: 'rss', category: 'tech', enabled: true },
    { id: 'ars', name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index', type: 'rss', category: 'tech', enabled: true },
    { id: 'verge', name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', type: 'rss', category: 'tech', enabled: true },
    { id: 'tc', name: 'TechCrunch', url: 'https://techcrunch.com/feed/', type: 'rss', category: 'tech', enabled: true },
    { id: 'wired', name: 'Wired', url: 'https://www.wired.com/feed/rss', type: 'rss', category: 'tech', enabled: true },
    { id: 'mit', name: 'MIT Tech Review', url: 'https://www.technologyreview.com/feed/', type: 'rss', category: 'tech', enabled: true },
    // World News Sources
    { id: 'bbc', name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', type: 'rss', category: 'world', enabled: true },
    { id: 'npr', name: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml', type: 'rss', category: 'world', enabled: true },
    { id: 'guardian', name: 'The Guardian', url: 'https://www.theguardian.com/world/rss', type: 'rss', category: 'world', enabled: true },
    { id: 'aljazeera', name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', type: 'rss', category: 'world', enabled: true },
    { id: 'reuters', name: 'Reuters', url: 'https://www.reutersagency.com/feed/?taxonomy=best-sectors&post_type=best', type: 'rss', category: 'world', enabled: true },
    { id: 'ap', name: 'AP News', url: 'https://apnews.com/apf-topnews/feed', type: 'rss', category: 'world', enabled: true },
    // Finance Sources
    { id: 'cnbc', name: 'CNBC', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', type: 'rss', category: 'finance', enabled: true },
    { id: 'marketwatch', name: 'MarketWatch', url: 'https://feeds.marketwatch.com/marketwatch/topstories/', type: 'rss', category: 'finance', enabled: true },
    { id: 'yahoo', name: 'Yahoo Finance', url: 'https://finance.yahoo.com/news/rssindex', type: 'rss', category: 'finance', enabled: true },
    { id: 'bloomberg', name: 'Bloomberg', url: 'https://www.bloomberg.com/feed/podcast/bloomberg-surveillance.xml', type: 'rss', category: 'finance', enabled: true },
    { id: 'ft', name: 'Financial Times', url: 'https://www.ft.com/?format=rss', type: 'rss', category: 'finance', enabled: true },
    // Defense/Intel Sources
    { id: 'defenseone', name: 'Defense One', url: 'https://www.defenseone.com/rss/all/', type: 'rss', category: 'defense', enabled: true },
    { id: 'csis', name: 'CSIS', url: 'https://www.csis.org/analysis/feed', type: 'rss', category: 'defense', enabled: true },
    { id: 'warontherocks', name: 'War on the Rocks', url: 'https://warontherocks.com/feed/', type: 'rss', category: 'defense', enabled: true },
    { id: 'bellingcat', name: 'Bellingcat', url: 'https://www.bellingcat.com/feed/', type: 'rss', category: 'defense', enabled: true },
    { id: 'cfr', name: 'CFR', url: 'https://www.cfr.org/rss.xml', type: 'rss', category: 'defense', enabled: true },
    // Science Sources
    { id: 'nature', name: 'Nature', url: 'https://www.nature.com/nature.rss', type: 'rss', category: 'science', enabled: true },
    { id: 'scidaily', name: 'Science Daily', url: 'https://www.sciencedaily.com/rss/all.xml', type: 'rss', category: 'science', enabled: true },
    { id: 'quanta', name: 'Quanta Magazine', url: 'https://www.quantamagazine.org/feed/', type: 'rss', category: 'science', enabled: true },
    { id: 'physorg', name: 'Phys.org', url: 'https://phys.org/rss-feed/', type: 'rss', category: 'science', enabled: true },
    { id: 'newscientist', name: 'New Scientist', url: 'https://www.newscientist.com/feed/home/', type: 'rss', category: 'science', enabled: true },
    // AI Labs
    { id: 'openai', name: 'OpenAI', url: 'https://openai.com/blog/rss.xml', type: 'rss', category: 'ai', enabled: true },
    { id: 'googleai', name: 'Google AI', url: 'https://blog.google/technology/ai/rss/', type: 'rss', category: 'ai', enabled: true },
    { id: 'deepmind', name: 'DeepMind', url: 'https://deepmind.com/blog/feed/basic/', type: 'rss', category: 'ai', enabled: true },
    { id: 'anthropic', name: 'Anthropic', url: 'https://www.anthropic.com/rss.xml', type: 'rss', category: 'ai', enabled: true },
    { id: 'nvidia', name: 'NVIDIA AI', url: 'https://blogs.nvidia.com/feed/', type: 'rss', category: 'ai', enabled: true },
];
exports.CATEGORIES = [
    { id: 'tech', name: 'Tech/AI', color: '#3B82F6' },
    { id: 'world', name: 'World News', color: '#EF4444' },
    { id: 'finance', name: 'Finance', color: '#10B981' },
    { id: 'defense', name: 'Defense/Intel', color: '#6366F1' },
    { id: 'science', name: 'Science', color: '#8B5CF6' },
    { id: 'ai', name: 'AI Labs', color: '#EC4899' },
];
function getSourcesByCategory(category) {
    return exports.DEFAULT_SOURCES.filter(s => s.category === category);
}
function getSourceById(id) {
    return exports.DEFAULT_SOURCES.find(s => s.id === id);
}
//# sourceMappingURL=sources.js.map