// api.js - Backend API client for the Feed Engine

// Feed Engine runs on port 3002 (legacy research server is on 3001)
const API_BASE_URL = 'http://localhost:3002/api/v1';

// Health check
export async function checkHealth() {
    const response = await fetch(`${API_BASE_URL}/health`);
    if (!response.ok) throw new Error('Backend unavailable');
    return await response.json();
}

// Feed CRUD operations

export async function listFeeds() {
    const response = await fetch(`${API_BASE_URL}/feeds`);
    if (!response.ok) {
        throw new Error(`Failed to list feeds (${response.status})`);
    }
    const data = await response.json();
    return data.feeds || [];
}

export async function getFeedFromApi(feedId) {
    const response = await fetch(`${API_BASE_URL}/feeds/${feedId}`);
    if (!response.ok) {
        const status = response.status;
        if (status === 404) throw new Error('Feed not found');
        throw new Error(`Failed to get feed (${status})`);
    }
    const data = await response.json();
    return data.feed;
}

export async function createFeedOnApi(feedConfig) {
    const response = await fetch(`${API_BASE_URL}/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(feedConfig),
    });
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to create feed (${response.status})`);
    }
    const data = await response.json();
    return data.feed;
}

export async function updateFeedOnApi(feedId, updates) {
    const response = await fetch(`${API_BASE_URL}/feeds/${feedId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
    });
    if (!response.ok) throw new Error('Failed to update feed');
    const data = await response.json();
    return data.feed;
}

export async function deleteFeedOnApi(feedId) {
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

export async function refreshFeedOnApi(feedId) {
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

// Filter options for UI population
export async function getFilterOptions() {
    const response = await fetch(`${API_BASE_URL}/feeds/filters/options`);
    if (!response.ok) throw new Error('Failed to fetch filter options');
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
        description: backendItem.description,
        entities: backendItem.entities,
        scores: backendItem.scores,
        clusterId: backendItem.clusterId,
        isClusterPrimary: backendItem.isClusterPrimary,
    };
}

// Fetch items for a feed from backend
export async function fetchFeedItemsFromBackend(feedId, maxItems = 50) {
    const result = await getFeedItems(feedId, { limit: maxItems });
    return result.items.map(normalizeItem);
}

// Interview API for AI-first feed creation

export async function startInterview() {
    const response = await fetch(`${API_BASE_URL}/interview/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Failed to start interview');
    }
    return await response.json();
}

export async function sendInterviewMessage(sessionId, message) {
    const response = await fetch(`${API_BASE_URL}/interview/${sessionId}/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
    });
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Failed to send message');
    }
    return await response.json();
}

export async function getInterviewSession(sessionId) {
    const response = await fetch(`${API_BASE_URL}/interview/${sessionId}`);
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Failed to get session');
    }
    return await response.json();
}

export async function regenerateDescription(sessionId, feedback) {
    const response = await fetch(`${API_BASE_URL}/interview/${sessionId}/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedback }),
    });
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Failed to regenerate');
    }
    return await response.json();
}
