// api.js - Backend API client for the Feed Engine
// This module provides functions to interact with the server-side feed engine

const API_BASE_URL = 'http://localhost:3002/api/v1';

// Check if the feed engine backend is available
export async function isBackendAvailable() {
    try {
        const response = await fetch(`${API_BASE_URL}/health`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' },
        });
        if (response.ok) {
            const data = await response.json();
            return data.status === 'ok' || data.status === 'degraded';
        }
        return false;
    } catch {
        return false;
    }
}

// Feed CRUD operations

export async function listFeeds() {
    const response = await fetch(`${API_BASE_URL}/feeds`);
    if (!response.ok) throw new Error('Failed to list feeds');
    const data = await response.json();
    return data.feeds;
}

export async function getFeed(feedId) {
    const response = await fetch(`${API_BASE_URL}/feeds/${feedId}`);
    if (!response.ok) throw new Error('Failed to get feed');
    const data = await response.json();
    return data.feed;
}

export async function createFeed(feedConfig) {
    const response = await fetch(`${API_BASE_URL}/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(feedConfig),
    });
    if (!response.ok) throw new Error('Failed to create feed');
    const data = await response.json();
    return data.feed;
}

export async function updateFeed(feedId, updates) {
    const response = await fetch(`${API_BASE_URL}/feeds/${feedId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
    });
    if (!response.ok) throw new Error('Failed to update feed');
    const data = await response.json();
    return data.feed;
}

export async function deleteFeed(feedId) {
    const response = await fetch(`${API_BASE_URL}/feeds/${feedId}`, {
        method: 'DELETE',
    });
    if (!response.ok) throw new Error('Failed to delete feed');
    return true;
}

// Feed items

export async function getFeedItems(feedId, options = {}) {
    const params = new URLSearchParams();
    if (options.limit) params.set('limit', options.limit.toString());
    if (options.cursor) params.set('cursor', options.cursor);
    if (options.skipCache) params.set('skipCache', 'true');

    const url = `${API_BASE_URL}/feeds/${feedId}/items${params.toString() ? '?' + params.toString() : ''}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Failed to get feed items');
    return await response.json();
}

export async function refreshFeed(feedId) {
    const response = await fetch(`${API_BASE_URL}/feeds/${feedId}/refresh`, {
        method: 'POST',
    });
    if (!response.ok) throw new Error('Failed to refresh feed');
    return await response.json();
}

export async function getRecentItems(options = {}) {
    const params = new URLSearchParams();
    if (options.limit) params.set('limit', options.limit.toString());
    if (options.hours) params.set('hours', options.hours.toString());

    const url = `${API_BASE_URL}/feeds/recent/all${params.toString() ? '?' + params.toString() : ''}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Failed to get recent items');
    return await response.json();
}

// Source operations

export async function previewSource(url, type = 'rss', limit = 10) {
    const response = await fetch(`${API_BASE_URL}/sources/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, type, limit }),
    });
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.details || error.error || 'Failed to preview source');
    }
    return await response.json();
}

export async function validateSource(url, type = 'rss') {
    const response = await fetch(`${API_BASE_URL}/sources/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, type }),
    });
    if (!response.ok) throw new Error('Failed to validate source');
    return await response.json();
}

export async function getSourceStats() {
    const response = await fetch(`${API_BASE_URL}/sources/stats`);
    if (!response.ok) throw new Error('Failed to get source stats');
    return await response.json();
}

// Debug operations

export async function getFilterLog(itemId) {
    const response = await fetch(`${API_BASE_URL}/debug/filter-log/${itemId}`);
    if (!response.ok) throw new Error('Failed to get filter log');
    return await response.json();
}

export async function getItemDetails(itemId) {
    const response = await fetch(`${API_BASE_URL}/debug/item/${itemId}`);
    if (!response.ok) throw new Error('Failed to get item details');
    return await response.json();
}

export async function getClusterDetails(clusterId) {
    const response = await fetch(`${API_BASE_URL}/debug/cluster/${clusterId}`);
    if (!response.ok) throw new Error('Failed to get cluster details');
    return await response.json();
}

export async function testItem(title, url, description = '', sourceId = 'test') {
    const response = await fetch(`${API_BASE_URL}/debug/test-item`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, url, description, sourceId }),
    });
    if (!response.ok) throw new Error('Failed to test item');
    return await response.json();
}

// Convert backend item format to frontend format
export function normalizeItem(backendItem) {
    return {
        id: backendItem.id,
        source: backendItem.sourceId,
        title: backendItem.title,
        link: backendItem.url,
        pubDate: backendItem.publishedAt || backendItem.fetchedAt,
        isAlert: backendItem.scores?.urgency > 0.2,
        // Extended fields from backend
        description: backendItem.description,
        entities: backendItem.entities,
        scores: backendItem.scores,
        clusterId: backendItem.clusterId,
        isClusterPrimary: backendItem.isClusterPrimary,
    };
}

// Convert frontend feed format to backend format
export function feedToBackend(frontendFeed) {
    return {
        id: frontendFeed.id,
        name: frontendFeed.name,
        description: frontendFeed.description || '',
        color: frontendFeed.color,
        sources: frontendFeed.sources.map(s => ({
            type: s.type || 'rss',
            name: s.name,
            url: s.url,
            enabled: s.enabled !== false,
        })),
        filters: {
            includeKeywords: frontendFeed.filters?.includeKeywords || [],
            excludeKeywords: frontendFeed.filters?.excludeKeywords || [],
            locations: frontendFeed.filters?.locations,
            maxAge: frontendFeed.filters?.maxAge,
        },
        display: {
            refreshInterval: frontendFeed.display?.refreshInterval || 5,
            density: frontendFeed.display?.density || 'normal',
            maxItems: frontendFeed.display?.maxItems || 50,
            clusterDedup: frontendFeed.display?.clusterDedup || false,
        },
        isSystemFeed: frontendFeed.isSystemFeed || false,
        isPinned: frontendFeed.isPinned || false,
    };
}

// Convert backend feed format to frontend format
export function feedToFrontend(backendFeed) {
    return {
        id: backendFeed.id,
        name: backendFeed.name,
        description: backendFeed.description,
        color: backendFeed.color,
        sources: backendFeed.sources,
        filters: backendFeed.filters,
        display: backendFeed.display,
        isSystemFeed: backendFeed.isSystemFeed,
        isPinned: backendFeed.isPinned,
        createdAt: backendFeed.createdAt,
        updatedAt: backendFeed.updatedAt,
    };
}

// Fetch items from backend, with client-side fallback
export async function fetchFeedItemsWithFallback(feed, fallbackFn) {
    // Try backend first
    try {
        const backendAvailable = await isBackendAvailable();
        if (backendAvailable && feed.id) {
            // First, ensure feed exists on backend or create it
            try {
                await getFeed(feed.id);
            } catch {
                // Feed doesn't exist, create it
                await createFeed(feedToBackend(feed));
                // Trigger initial refresh
                await refreshFeed(feed.id);
            }

            // Get items from backend
            const result = await getFeedItems(feed.id, { limit: feed.display?.maxItems || 50 });
            return result.items.map(normalizeItem);
        }
    } catch (error) {
        console.warn('[API] Backend fetch failed, using fallback:', error.message);
    }

    // Fallback to client-side fetch
    if (fallbackFn) {
        return await fallbackFn();
    }

    return [];
}
