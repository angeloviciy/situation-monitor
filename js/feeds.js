// feeds.js - Feed CRUD, persistence, and rendering
// Backend is the single source of truth for feed configs
// localStorage only stores UI preferences (panel order, sizes)

import { SOURCE_PRESETS, BREAKING_NEWS_FEED, FEED_COLORS } from './presets.js';
import { timeAgo } from './utils.js';
import {
    listFeeds as listFeedsFromApi,
    getFeedFromApi,
    createFeedOnApi,
    updateFeedOnApi,
    deleteFeedOnApi
} from './api.js';

const PANEL_ORDER_KEY = 'feedPanelOrder';
const PANEL_SIZES_KEY = 'feedPanelSizes';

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
 * @property {{topic: string, minScore: number}[]} topics - Topic filters with score thresholds
 * @property {string[]} entityTypes - Entity type filters (startup, enterprise, etc.)
 * @property {string[]} locations - Geographic location filters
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
// Backend API Persistence
// ============================================

/**
 * Load all feeds from backend API
 * @returns {Promise<Feed[]>}
 */
export async function loadFeeds() {
    try {
        const feeds = await listFeedsFromApi();
        return feeds;
    } catch (e) {
        console.error('Failed to load feeds from backend:', e);
        // Fallback: return Breaking News feed only (will be created on backend in ensureSystemFeedsExist)
        return [{ ...BREAKING_NEWS_FEED }];
    }
}

/**
 * Get a single feed by ID from backend
 * @param {string} feedId
 * @returns {Promise<Feed|null>}
 */
export async function getFeed(feedId) {
    try {
        return await getFeedFromApi(feedId);
    } catch (e) {
        console.error(`Failed to get feed ${feedId}:`, e);
        return null;
    }
}

/**
 * Create a new feed on backend
 * @param {Object} feedData
 * @returns {Promise<Feed>}
 */
export async function createFeed(feedData) {
    const backendPayload = {
        name: feedData.name,
        description: feedData.description || '', // AI-first: primary filter criteria
        color: feedData.color || FEED_COLORS[0],
        sources: feedData.sources || [],
        filters: {
            includeKeywords: feedData.includeKeywords || [],
            excludeKeywords: feedData.excludeKeywords || [],
            maxAge: feedData.maxAge || 0,
            topics: feedData.topics || [],
            entityTypes: feedData.entityTypes || [],
            locations: feedData.locations || [],
        },
        display: {
            refreshInterval: feedData.refreshInterval || 5,
            density: feedData.density || 'normal',
            maxItems: feedData.maxItems || 50,
            clusterDedup: true,
        },
        isSystemFeed: feedData.isSystemFeed || false,
        isPinned: feedData.isPinned || false,
    };
    return await createFeedOnApi(backendPayload);
}

/**
 * Update a feed on backend
 * @param {string} feedId
 * @param {Object} updates
 * @returns {Promise<Feed>}
 */
export async function updateFeed(feedId, updates) {
    return await updateFeedOnApi(feedId, updates);
}

/**
 * Delete a feed from backend
 * @param {string} feedId
 * @returns {Promise<boolean>}
 */
export async function deleteFeed(feedId) {
    try {
        await deleteFeedOnApi(feedId);
        return true;
    } catch (e) {
        console.error(`Failed to delete feed ${feedId}:`, e);
        return false;
    }
}

/**
 * Toggle pin status for a feed
 * @param {string} feedId
 * @returns {Promise<Feed|null>}
 */
export async function toggleFeedPin(feedId) {
    try {
        const feed = await getFeed(feedId);
        if (!feed) return null;

        const updated = await updateFeed(feedId, { isPinned: !feed.isPinned });
        return updated;
    } catch (e) {
        console.error(`Failed to toggle pin for feed ${feedId}:`, e);
        return null;
    }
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
// NOTE: Filtering is now handled by backend's 7-stage pipeline
// Frontend receives pre-filtered items from /api/v1/feeds/:id/items
// ============================================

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
        <div class="feed-panel-content density-${feed.display?.density || 'normal'}">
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
    // Use backend's isAlert flag (based on urgency score) instead of frontend scoring
    const hasAlert = item.isAlert || (item.scores?.urgency > 0.2);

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

/**
 * Render all feed panels into container
 * @param {Object} feedsData - Map of feedId -> items[]
 * @param {HTMLElement} container - Container element
 * @param {Feed[]} feeds - Array of feed configs (passed from caller since loadFeeds is async)
 */
export function renderFeedsView(feedsData, container, feeds) {
    container.innerHTML = '';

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

    // Render existing feed panels (items are pre-filtered by backend)
    orderedFeeds.forEach(feed => {
        const items = feedsData[feed.id] || [];
        const panel = renderFeedPanel(feed, items);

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

export async function importPresetFeeds() {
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

    // Create feeds sequentially on backend
    for (const feedData of starterFeeds) {
        try {
            await createFeed(feedData);
        } catch (e) {
            console.error(`Failed to create preset feed ${feedData.name}:`, e);
        }
    }

    return await loadFeeds();
}
