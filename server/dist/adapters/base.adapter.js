"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaseAdapter = void 0;
class BaseAdapter {
    async isHealthy() {
        try {
            // Simple health check - try to fetch and see if we get any items
            const items = await this.fetch();
            return items.length > 0;
        }
        catch {
            return false;
        }
    }
    createRawItem(data) {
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
exports.BaseAdapter = BaseAdapter;
//# sourceMappingURL=base.adapter.js.map