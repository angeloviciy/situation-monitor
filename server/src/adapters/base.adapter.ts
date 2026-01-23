import { RawItem, SourceType, SourceAdapter } from '../types';

export abstract class BaseAdapter implements SourceAdapter {
  abstract readonly sourceType: SourceType;
  abstract readonly sourceId: string;

  abstract fetch(): Promise<RawItem[]>;

  async isHealthy(): Promise<boolean> {
    try {
      // Simple health check - try to fetch and see if we get any items
      const items = await this.fetch();
      return items.length > 0;
    } catch {
      return false;
    }
  }

  protected createRawItem(data: Partial<RawItem>): RawItem {
    if (!data.url || !data.title) {
      throw new Error('RawItem requires url and title');
    }

    return {
      sourceType: this.sourceType,
      sourceId: this.sourceId,
      url: data.url,
      title: data.title,
      description: data.description,
      content: data.content,
      author: data.author,
      publishedAt: data.publishedAt,
      categories: data.categories || [],
      rawData: data.rawData,
    };
  }
}
