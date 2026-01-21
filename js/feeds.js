// feeds.js - Feed CRUD, persistence, and rendering

import { SOURCE_PRESETS, BREAKING_NEWS_FEED, FEED_COLORS } from './presets.js';
import { timeAgo } from './utils.js';

const STORAGE_KEY = 'situationMonitorFeeds';
const PANEL_ORDER_KEY = 'feedPanelOrder';
const PANEL_SIZES_KEY = 'feedPanelSizes';
const API_BASE = 'http://localhost:3001/api';

// Cache for API feeds to avoid repeated fetches
let apiFeedsCache = null;
let apiFeedsCacheTime = 0;
const CACHE_TTL = 5000; // 5 seconds

// ============================================
// Feed Data Model
// ============================================

/**
 * @typedef {Object} FeedSource
 * @property {'rss'} type
 * @property {string} url
 * @property {string} name
 * @property {boolean} enabled
 */

/**
 * @typedef {Object} FeedFilters
 * @property {string[]} includeKeywords
 * @property {string[]} excludeKeywords
 * @property {number} maxAge - hours, 0 = unlimited
 */

/**
 * @typedef {Object} FeedDisplay
 * @property {number} refreshInterval - minutes
 * @property {'compact'|'normal'|'expanded'} density
 * @property {number} maxItems
 */

/**
 * @typedef {Object} Feed
 * @property {string} id
 * @property {string} name
 * @property {string} color
 * @property {FeedSource[]} sources
 * @property {FeedFilters} filters
 * @property {FeedDisplay} display
 * @property {boolean} isSystemFeed
 * @property {boolean} isPinned
 * @property {string} createdAt
 * @property {string} updatedAt
 */

// ============================================
// API Persistence
// ============================================

export async function loadFeedsFromAPI() {
    // Return cached if still valid
    if (apiFeedsCache && (Date.now() - apiFeedsCacheTime < CACHE_TTL)) {
        return apiFeedsCache;
    }

    try {
        const response = await fetch(`${API_BASE}/feeds`);
        if (!response.ok) {
            throw new Error(`API error: ${response.status}`);
        }
        const feeds = await response.json();
        apiFeedsCache = feeds;
        apiFeedsCacheTime = Date.now();
        return feeds;
    } catch (e) {
        console.error('Failed to load feeds from API:', e);
        return [];
    }
}

export function clearAPIFeedsCache() {
    apiFeedsCache = null;
    apiFeedsCacheTime = 0;
}

// ============================================
// localStorage Persistence
// ============================================

export function loadFeeds() {
    try {
        const data = localStorage.getItem(STORAGE_KEY);
        let feeds = data ? JSON.parse(data) : [];

        // Ensure Breaking News feed always exists
        const hasBreakingNews = feeds.some(f => f.id === 'system_breaking_news');
        if (!hasBreakingNews) {
            feeds.unshift({ ...BREAKING_NEWS_FEED });
        }

        return feeds;
    } catch (e) {
        console.error('Failed to load feeds:', e);
        return [{ ...BREAKING_NEWS_FEED }];
    }
}

// Load all feeds from both localStorage and API, merging by ID
export async function loadAllFeeds() {
    const localFeeds = loadFeeds();
    const apiFeeds = await loadFeedsFromAPI();

    // Create a map of all feeds, API feeds take precedence
    const feedMap = new Map();

    // Add local feeds first
    for (const feed of localFeeds) {
        feedMap.set(feed.id, feed);
    }

    // Overlay API feeds (they take precedence)
    for (const feed of apiFeeds) {
        feedMap.set(feed.id, feed);
    }

    // Ensure Breaking News feed always exists
    if (!feedMap.has('system_breaking_news')) {
        feedMap.set('system_breaking_news', { ...BREAKING_NEWS_FEED });
    }

    // Sort: pinned first, then by creation date (newest first for non-pinned)
    const allFeeds = Array.from(feedMap.values());
    allFeeds.sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return allFeeds;
}

export function saveFeeds(feeds) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(feeds));
    } catch (e) {
        console.error('Failed to save feeds:', e);
    }
}

export function getFeed(feedId) {
    const feeds = loadFeeds();
    return feeds.find(f => f.id === feedId) || null;
}

export function createFeed(feedData) {
    const feeds = loadFeeds();

    const newFeed = {
        id: `feed_${Date.now()}`,
        name: feedData.name,
        color: feedData.color || FEED_COLORS[0],
        sources: feedData.sources || [],
        filters: {
            includeKeywords: feedData.includeKeywords || [],
            excludeKeywords: feedData.excludeKeywords || [],
            maxAge: feedData.maxAge || 0,
        },
        display: {
            refreshInterval: feedData.refreshInterval || 5,
            density: feedData.density || 'normal',
            maxItems: feedData.maxItems || 50,
        },
        isSystemFeed: false,
        isPinned: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
    };

    feeds.push(newFeed);
    saveFeeds(feeds);

    return newFeed;
}

export function updateFeed(feedId, updates) {
    const feeds = loadFeeds();
    const index = feeds.findIndex(f => f.id === feedId);

    if (index === -1) return null;

    // Prevent modifying system feed's core properties
    if (feeds[index].isSystemFeed) {
        delete updates.id;
        delete updates.isSystemFeed;
    }

    feeds[index] = {
        ...feeds[index],
        ...updates,
        updatedAt: new Date().toISOString(),
    };

    saveFeeds(feeds);
    return feeds[index];
}

export function deleteFeed(feedId) {
    const feeds = loadFeeds();
    const feed = feeds.find(f => f.id === feedId);

    // Cannot delete system feeds
    if (feed?.isSystemFeed) {
        console.warn('Cannot delete system feed');
        return false;
    }

    const filtered = feeds.filter(f => f.id !== feedId);
    saveFeeds(filtered);
    return true;
}

export function toggleFeedPin(feedId) {
    const feeds = loadFeeds();
    const feed = feeds.find(f => f.id === feedId);

    if (!feed) return null;

    feed.isPinned = !feed.isPinned;
    feed.updatedAt = new Date().toISOString();

    // Re-sort: pinned feeds first, then by creation date
    feeds.sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return 0;
    });

    saveFeeds(feeds);
    return feed;
}

// ============================================
// Panel Order & Sizes
// ============================================

export function loadPanelOrder() {
    try {
        const data = localStorage.getItem(PANEL_ORDER_KEY);
        return data ? JSON.parse(data) : [];
    } catch (e) {
        return [];
    }
}

export function savePanelOrder(order) {
    try {
        localStorage.setItem(PANEL_ORDER_KEY, JSON.stringify(order));
    } catch (e) {
        console.error('Failed to save panel order:', e);
    }
}

export function loadPanelSizes() {
    try {
        const data = localStorage.getItem(PANEL_SIZES_KEY);
        return data ? JSON.parse(data) : {};
    } catch (e) {
        return {};
    }
}

export function savePanelSizes(sizes) {
    try {
        localStorage.setItem(PANEL_SIZES_KEY, JSON.stringify(sizes));
    } catch (e) {
        console.error('Failed to save panel sizes:', e);
    }
}

// ============================================
// Alert Keywords for Breaking News Scoring
// ============================================

const ALERT_KEYWORDS = [
    'breaking', 'just in', 'developing', 'urgent', 'alert',
    'war', 'invasion', 'attack', 'explosion', 'killed',
    'earthquake', 'hurricane', 'emergency', 'evacuate',
    'missile', 'nuclear', 'troops', 'conflict', 'strike',
    'bomb', 'casualties', 'ceasefire', 'coup', 'martial law',
    'assassination', 'terrorist', 'hostage'
];

export function scoreItem(item) {
    let score = 0;
    const title = (item.title || '').toLowerCase();

    // Alert keyword boost
    ALERT_KEYWORDS.forEach(kw => {
        if (title.includes(kw)) score += 10;
    });

    // Recency boost
    if (item.pubDate) {
        const hoursAgo = (Date.now() - new Date(item.pubDate).getTime()) / 3600000;
        if (hoursAgo < 1) score += 20;
        else if (hoursAgo < 2) score += 10;
        else if (hoursAgo < 4) score += 5;
    }

    return score;
}

// ============================================
// Feed Item Filtering
// ============================================

export function filterItems(items, feed) {
    let filtered = [...items];

    // Include keywords filter (if any specified, item must match at least one)
    if (feed.filters.includeKeywords.length > 0) {
        filtered = filtered.filter(item => {
            const title = (item.title || '').toLowerCase();
            return feed.filters.includeKeywords.some(kw => title.includes(kw.toLowerCase()));
        });
    }

    // Exclude keywords filter
    if (feed.filters.excludeKeywords.length > 0) {
        filtered = filtered.filter(item => {
            const title = (item.title || '').toLowerCase();
            return !feed.filters.excludeKeywords.some(kw => title.includes(kw.toLowerCase()));
        });
    }

    // Max age filter
    if (feed.filters.maxAge > 0) {
        const cutoff = Date.now() - (feed.filters.maxAge * 60 * 60 * 1000);
        filtered = filtered.filter(item => {
            if (!item.pubDate) return true;
            return new Date(item.pubDate).getTime() > cutoff;
        });
    }

    // For system Breaking News feed, sort by score
    if (feed.id === 'system_breaking_news') {
        filtered = filtered.map(item => ({ ...item, _score: scoreItem(item) }));
        filtered.sort((a, b) => b._score - a._score);
    }

    // Limit items
    return filtered.slice(0, feed.display.maxItems);
}

// ============================================
// Feed Panel Rendering
// ============================================

export function renderFeedPanel(feed, items, container) {
    const panel = document.createElement('section');
    panel.className = `feed-panel${feed.isPinned ? ' pinned' : ''}`;
    panel.dataset.feedId = feed.id;
    panel.setAttribute('draggable', 'true');

    const isBreakingNews = feed.id === 'system_breaking_news';

    panel.innerHTML = `
        <div class="feed-panel-header">
            <div class="feed-panel-header-left">
                <div class="feed-color-indicator" style="background: ${feed.color}"></div>
                <span class="feed-panel-title">${isBreakingNews ? '<span class="breaking-icon">!</span> ' : ''}${escapeHtml(feed.name)}</span>
                <span class="feed-panel-count">${items.length}</span>
            </div>
            <div class="feed-panel-header-right">
                <button class="feed-action-btn refresh" title="Refresh" data-action="refresh">&#8635;</button>
                <button class="feed-action-btn settings" title="Settings" data-action="settings">&#9881;</button>
                <button class="feed-action-btn collapse" title="Collapse" data-action="collapse">&minus;</button>
            </div>
        </div>
        <div class="feed-panel-content density-${feed.display.density}">
            ${items.length === 0 ? renderEmptyFeed() : items.map(item => renderFeedItem(item, feed)).join('')}
        </div>
    `;

    // Add resize handles
    const cornerHandle = document.createElement('div');
    cornerHandle.className = 'panel-resize-handle corner';
    panel.appendChild(cornerHandle);

    const bottomHandle = document.createElement('div');
    bottomHandle.className = 'panel-resize-handle bottom';
    panel.appendChild(bottomHandle);

    const rightHandle = document.createElement('div');
    rightHandle.className = 'panel-resize-handle right';
    panel.appendChild(rightHandle);

    if (container) {
        container.appendChild(panel);
    }

    return panel;
}

function renderFeedItem(item, feed) {
    const hasAlert = item._score && item._score >= 10;

    return `
        <div class="feed-item${hasAlert ? ' alert' : ''}" data-item-id="${item.link || ''}">
            <div class="feed-item-source">${escapeHtml(item.source || 'Unknown')}</div>
            <a class="feed-item-title" href="${escapeHtml(item.link || '#')}" target="_blank" rel="noopener">
                ${escapeHtml(item.title || 'Untitled')}
            </a>
            <div class="feed-item-meta">
                <span class="feed-item-time">${item.pubDate ? timeAgo(new Date(item.pubDate)) : ''}</span>
                <div class="feed-item-actions">
                    <button class="item-action research" title="Research This" data-action="research">&gt;</button>
                    <button class="item-action bookmark" title="Save" data-action="bookmark">*</button>
                    <button class="item-action mute" title="Mute Source" data-action="mute">x</button>
                    <button class="item-action share" title="Share" data-action="share">^</button>
                </div>
            </div>
        </div>
    `;
}

function renderEmptyFeed() {
    return `
        <div class="feed-empty">
            <span class="feed-empty-icon">&#9675;</span>
            <span class="feed-empty-text">No items match your filters</span>
        </div>
    `;
}

function escapeHtml(str) {
    if (!str) return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// ============================================
// Feeds View Rendering
// ============================================

// Fixed grid configuration
const GRID_SLOTS = 8; // 4 columns x 2 rows = 8 slots

export function renderFeedsView(feedsData, container, feeds = null) {
    container.innerHTML = '';

    // Use passed feeds list, or fall back to localStorage
    if (!feeds) {
        feeds = loadFeeds();
    }

    // Get saved panel order
    const savedOrder = loadPanelOrder();
    const savedSizes = loadPanelSizes();

    // Sort feeds by saved order, then pinned status
    const orderedFeeds = [...feeds].sort((a, b) => {
        const aIndex = savedOrder.indexOf(a.id);
        const bIndex = savedOrder.indexOf(b.id);

        // Both in saved order
        if (aIndex !== -1 && bIndex !== -1) {
            return aIndex - bIndex;
        }

        // Only one in saved order
        if (aIndex !== -1) return -1;
        if (bIndex !== -1) return 1;

        // Neither in saved order - sort by pinned, then system
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        if (a.isSystemFeed && !b.isSystemFeed) return -1;
        if (!a.isSystemFeed && b.isSystemFeed) return 1;

        return 0;
    });

    // Render existing feed panels
    orderedFeeds.forEach(feed => {
        const items = feedsData[feed.id] || [];
        const filteredItems = filterItems(items, feed);
        const panel = renderFeedPanel(feed, filteredItems);

        // Apply saved sizes
        if (savedSizes[feed.id]) {
            const { width, minHeight, maxHeight } = savedSizes[feed.id];
            if (width) {
                panel.style.width = width + 'px';
                panel.style.minWidth = width + 'px';
                panel.style.maxWidth = width + 'px';
            }
            if (minHeight) panel.style.minHeight = minHeight + 'px';
            if (maxHeight) panel.style.maxHeight = maxHeight + 'px';
        }

        container.appendChild(panel);
    });

    // Fill remaining slots with placeholder panels
    const remainingSlots = GRID_SLOTS - orderedFeeds.length;
    console.log(`Rendering ${remainingSlots} placeholder slots (${GRID_SLOTS} total - ${orderedFeeds.length} feeds)`);
    for (let i = 0; i < remainingSlots; i++) {
        const placeholder = renderPlaceholderSlot();
        container.appendChild(placeholder);
    }
}

function renderPlaceholderSlot() {
    const placeholder = document.createElement('section');
    placeholder.className = 'feed-panel-placeholder';
    placeholder.innerHTML = `
        <button class="placeholder-add-btn" onclick="window.openFeedForm()">
            <span class="placeholder-plus">+</span>
        </button>
    `;
    return placeholder;
}

function renderEmptyState() {
    return `
        <div class="feeds-empty-state">
            <div class="empty-state-icon">&#9673;</div>
            <h3 class="empty-state-title">Welcome to Situation Monitor</h3>
            <p class="empty-state-description">
                Your window into the world. Create custom feeds to track the topics and sources that matter to you.
            </p>
            <div class="empty-state-actions">
                <button class="empty-state-primary" onclick="window.openFeedForm()">
                    Create Your First Feed
                </button>
                <button class="empty-state-secondary" onclick="window.importPresetFeeds()">
                    Start with Presets
                </button>
            </div>
        </div>
    `;
}

// ============================================
// Preset Feed Import
// ============================================

export function importPresetFeeds() {
    // Create a few starter feeds from presets
    const starterFeeds = [
        {
            name: 'Tech & AI',
            color: FEED_COLORS[0],
            sources: SOURCE_PRESETS.tech.map(s => ({ ...s, type: 'rss', enabled: true })),
            includeKeywords: [],
            excludeKeywords: [],
            maxAge: 0,
            refreshInterval: 5,
            density: 'normal',
            maxItems: 50,
        },
        {
            name: 'World News',
            color: FEED_COLORS[1],
            sources: SOURCE_PRESETS.world.map(s => ({ ...s, type: 'rss', enabled: true })),
            includeKeywords: [],
            excludeKeywords: [],
            maxAge: 0,
            refreshInterval: 5,
            density: 'normal',
            maxItems: 50,
        },
    ];

    starterFeeds.forEach(feedData => createFeed(feedData));

    return loadFeeds();
}
