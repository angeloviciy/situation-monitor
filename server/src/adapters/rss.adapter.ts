import Parser from 'rss-parser';
import { BaseAdapter } from './base.adapter';
import { RawItem, SourceType } from '../types';

interface RssAdapterConfig {
  name: string;
  url: string;
  maxItems?: number;
}

export class RssAdapter extends BaseAdapter {
  readonly sourceType: SourceType = 'rss';
  readonly sourceId: string;

  private parser: Parser;
  private url: string;
  private name: string;
  private maxItems: number;

  constructor(config: RssAdapterConfig) {
    super();
    this.sourceId = config.name;
    this.url = config.url;
    this.name = config.name;
    this.maxItems = config.maxItems || 50;

    this.parser = new Parser({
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

  async fetch(): Promise<RawItem[]> {
    try {
      const feed = await this.parser.parseURL(this.url);
      const items: RawItem[] = [];

      for (const entry of feed.items.slice(0, this.maxItems)) {
        if (!entry.link || !entry.title) {
          continue; // Skip items without required fields
        }

        const rawItem = this.createRawItem({
          url: entry.link,
          title: this.cleanText(entry.title),
          description: this.cleanText(entry.contentSnippet || entry.content || entry.summary || ''),
          content: entry.content || entry['content:encoded'] || undefined,
          author: entry.creator || entry.author || (entry as any).dcCreator || undefined,
          publishedAt: entry.pubDate ? new Date(entry.pubDate) : undefined,
          categories: this.extractCategories(entry),
          rawData: {
            feedTitle: feed.title,
            feedLink: feed.link,
            guid: entry.guid,
            mediaContent: (entry as any).mediaContent,
            mediaThumbnail: (entry as any).mediaThumbnail,
          },
        });

        items.push(rawItem);
      }

      return items;
    } catch (error) {
      console.error(`[RssAdapter] Error fetching ${this.name} (${this.url}):`, error);
      throw error;
    }
  }

  async isHealthy(): Promise<boolean> {
    try {
      const feed = await this.parser.parseURL(this.url);
      return feed.items && feed.items.length > 0;
    } catch {
      return false;
    }
  }

  private cleanText(text: string | undefined): string {
    if (!text) return '';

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

  private extractCategories(entry: Parser.Item): string[] {
    const categories: string[] = [];

    if (entry.categories) {
      for (const cat of entry.categories) {
        if (typeof cat === 'string') {
          categories.push(cat);
        } else if (cat && typeof cat === 'object' && 'name' in cat) {
          categories.push((cat as any).name);
        }
      }
    }

    return categories;
  }
}
