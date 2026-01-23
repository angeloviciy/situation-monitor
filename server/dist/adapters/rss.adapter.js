"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RssAdapter = void 0;
const rss_parser_1 = __importDefault(require("rss-parser"));
const base_adapter_1 = require("./base.adapter");
class RssAdapter extends base_adapter_1.BaseAdapter {
    sourceType = 'rss';
    sourceId;
    parser;
    url;
    name;
    maxItems;
    constructor(config) {
        super();
        this.sourceId = config.name;
        this.url = config.url;
        this.name = config.name;
        this.maxItems = config.maxItems || 50;
        this.parser = new rss_parser_1.default({
            timeout: 10000, // 10 second timeout
            headers: {
                'User-Agent': 'SituationMonitor/1.0 (Feed Aggregator)',
                'Accept': 'application/rss+xml, application/xml, text/xml, */*',
            },
            customFields: {
                item: [
                    ['media:content', 'mediaContent'],
                    ['media:thumbnail', 'mediaThumbnail'],
                    ['dc:creator', 'dcCreator'],
                ],
            },
        });
    }
    async fetch() {
        try {
            const feed = await this.parser.parseURL(this.url);
            const items = [];
            for (const entry of feed.items.slice(0, this.maxItems)) {
                if (!entry.link || !entry.title) {
                    continue; // Skip items without required fields
                }
                const rawItem = this.createRawItem({
                    url: entry.link,
                    title: this.cleanText(entry.title),
                    description: this.cleanText(entry.contentSnippet || entry.content || entry.summary || ''),
                    content: entry.content || entry['content:encoded'] || undefined,
                    author: entry.creator || entry.author || entry.dcCreator || undefined,
                    publishedAt: entry.pubDate ? new Date(entry.pubDate) : undefined,
                    categories: this.extractCategories(entry),
                    rawData: {
                        feedTitle: feed.title,
                        feedLink: feed.link,
                        guid: entry.guid,
                        mediaContent: entry.mediaContent,
                        mediaThumbnail: entry.mediaThumbnail,
                    },
                });
                items.push(rawItem);
            }
            return items;
        }
        catch (error) {
            console.error(`[RssAdapter] Error fetching ${this.name} (${this.url}):`, error);
            throw error;
        }
    }
    async isHealthy() {
        try {
            const feed = await this.parser.parseURL(this.url);
            return feed.items && feed.items.length > 0;
        }
        catch {
            return false;
        }
    }
    cleanText(text) {
        if (!text)
            return '';
        return text
            // Remove HTML tags
            .replace(/<[^>]*>/g, '')
            // Decode common HTML entities
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/&nbsp;/g, ' ')
            // Normalize whitespace
            .replace(/\s+/g, ' ')
            .trim();
    }
    extractCategories(entry) {
        const categories = [];
        if (entry.categories) {
            for (const cat of entry.categories) {
                if (typeof cat === 'string') {
                    categories.push(cat);
                }
                else if (cat && typeof cat === 'object' && 'name' in cat) {
                    categories.push(cat.name);
                }
            }
        }
        return categories;
    }
}
exports.RssAdapter = RssAdapter;
//# sourceMappingURL=rss.adapter.js.map