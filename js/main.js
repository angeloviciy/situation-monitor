// main.js - Application entry point for feed-based system

import { setStatus } from './utils.js';
import { fetchFeed } from './data.js';
import { FEED_COLORS, SOURCE_PRESETS } from './presets.js';
import {
    loadFeeds, saveFeeds, createFeed, updateFeed, deleteFeed,
    renderFeedsView, filterItems, loadPanelOrder, savePanelOrder,
    loadPanelSizes, savePanelSizes, importPresetFeeds, getFeed,
    loadAllFeeds, clearAPIFeedsCache
} from './feeds.js';
import {
    sendResearch, triggerDeepResearch, setContextItem, clearContext,
    newThread, renderContextCard, loadThreads, setResearchMode,
    getCurrentMode, isCurrentlyStreaming
} from './research.js';
import {
    openFeedChat, closeFeedChat, getGeneratedConfig
} from './feedChat.js';

// ============================================
// App State
// ============================================

let currentMode = 'feeds'; // 'feeds' or 'research'
let feedsData = {}; // { feedId: items[] }
let selectedSources = []; // For feed form
let refreshInterval = null;

// ============================================
// Mode Switching
// ============================================

export function setMode(mode) {
    currentMode = mode;

    // Update tab UI
    document.querySelectorAll('.mode-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.mode === mode);
    });

    // Toggle views
    const feedsView = document.getElementById('feedsView');
    const researchPanel = document.getElementById('researchPanel');

    if (mode === 'feeds') {
        feedsView.style.display = 'block';
        researchPanel.classList.remove('open', 'fullscreen');
    } else {
        feedsView.style.display = 'none';
        researchPanel.classList.add('open', 'fullscreen');
    }

    localStorage.setItem('appMode', mode);
}

// ============================================
// Settings Modal
// ============================================

export function toggleSettings() {
    const modal = document.getElementById('settingsModal');
    modal.classList.toggle('open');

    if (modal.classList.contains('open')) {
        renderFeedsList();
    }
}

function renderFeedsList() {
    const container = document.getElementById('feedsList');
    const feeds = loadFeeds();

    if (feeds.length === 0) {
        container.innerHTML = '<div class="feeds-list-empty">No feeds yet</div>';
        return;
    }

    container.innerHTML = feeds.map(feed => `
        <div class="feeds-list-item" data-feed-id="${feed.id}">
            <div class="feeds-list-item-left">
                <div class="feeds-list-color" style="background: ${feed.color}"></div>
                <span class="feeds-list-name">${escapeHtml(feed.name)}</span>
                ${feed.isSystemFeed ? '<span class="feeds-list-badge">SYSTEM</span>' : ''}
            </div>
            <div class="feeds-list-item-right">
                <button class="feeds-list-edit" onclick="window.editFeed('${feed.id}')" title="Edit">&#9998;</button>
                ${!feed.isSystemFeed ? `<button class="feeds-list-delete" onclick="window.confirmDeleteFeed('${feed.id}')" title="Delete">&times;</button>` : ''}
            </div>
        </div>
    `).join('');
}

// ============================================
// Feed Form
// ============================================

export function openFeedForm(feedId = null) {
    if (feedId) {
        // Edit mode - use traditional form
        openTraditionalFeedForm(feedId);
    } else {
        // Create mode - use chat interface
        openFeedChat();
    }
}

// Open the traditional feed form (for editing or manual creation)
function openTraditionalFeedForm(feedId = null, prefillConfig = null) {
    const overlay = document.getElementById('feedFormOverlay');
    const titleEl = document.getElementById('feedFormTitle');
    const saveBtn = document.querySelector('.feed-form-save');
    const editIdEl = document.getElementById('feedEditId');

    // Reset form
    selectedSources = [];
    document.getElementById('feedName').value = '';
    document.getElementById('feedIncludeKeywords').value = '';
    document.getElementById('feedExcludeKeywords').value = '';
    document.getElementById('feedRefreshInterval').value = '5';
    document.getElementById('feedDensity').value = 'normal';
    document.getElementById('feedMaxAge').value = '0';
    document.getElementById('feedMaxItems').value = '50';

    // Reset preset buttons
    document.querySelectorAll('.source-preset').forEach(btn => {
        btn.classList.remove('selected');
    });

    // Render colors
    renderColorPicker();

    if (feedId) {
        // Edit mode
        const feed = getFeed(feedId);
        if (!feed) return;

        titleEl.textContent = 'Edit Feed';
        saveBtn.textContent = 'Save Changes';
        editIdEl.value = feedId;

        // Populate form
        document.getElementById('feedName').value = feed.name;
        document.getElementById('feedIncludeKeywords').value = feed.filters.includeKeywords.join(', ');
        document.getElementById('feedExcludeKeywords').value = feed.filters.excludeKeywords.join(', ');
        document.getElementById('feedRefreshInterval').value = feed.display.refreshInterval;
        document.getElementById('feedDensity').value = feed.display.density;
        document.getElementById('feedMaxAge').value = feed.filters.maxAge;
        document.getElementById('feedMaxItems').value = feed.display.maxItems;

        // Set selected color
        selectFeedColor(feed.color);

        // Load sources
        selectedSources = [...feed.sources];
    } else if (prefillConfig) {
        // Pre-fill from agent-generated config
        titleEl.textContent = 'Edit Feed Configuration';
        saveBtn.textContent = 'Create Feed';
        editIdEl.value = '';

        document.getElementById('feedName').value = prefillConfig.name || '';
        document.getElementById('feedIncludeKeywords').value = (prefillConfig.filters?.includeKeywords || []).join(', ');
        document.getElementById('feedExcludeKeywords').value = (prefillConfig.filters?.excludeKeywords || []).join(', ');
        document.getElementById('feedRefreshInterval').value = prefillConfig.display?.refreshInterval || '5';
        document.getElementById('feedDensity').value = prefillConfig.display?.density || 'normal';
        document.getElementById('feedMaxAge').value = prefillConfig.filters?.maxAge || '0';
        document.getElementById('feedMaxItems').value = prefillConfig.display?.maxItems || '50';

        selectFeedColor(prefillConfig.color || FEED_COLORS[0]);

        // Expand preset sources
        if (prefillConfig.sources) {
            selectedSources = expandPresetSourcesToArray(prefillConfig.sources);
        }
    } else {
        // Create mode (fallback)
        titleEl.textContent = 'Create Feed';
        saveBtn.textContent = 'Create Feed';
        editIdEl.value = '';
        selectFeedColor(FEED_COLORS[0]);
    }

    renderSelectedSources();
    overlay.classList.add('open');
}

export function closeFeedForm() {
    document.getElementById('feedFormOverlay').classList.remove('open');
    selectedSources = [];
}

function renderColorPicker() {
    const container = document.getElementById('feedColors');
    container.innerHTML = FEED_COLORS.map(color => `
        <div class="feed-color-swatch"
             style="background: ${color}"
             data-color="${color}"
             onclick="window.selectFeedColor('${color}')">
        </div>
    `).join('');
}

export function selectFeedColor(color) {
    document.querySelectorAll('.feed-color-swatch').forEach(swatch => {
        swatch.classList.toggle('selected', swatch.dataset.color === color);
    });
}

function getSelectedColor() {
    const selected = document.querySelector('.feed-color-swatch.selected');
    return selected ? selected.dataset.color : FEED_COLORS[0];
}

export function toggleSourcePreset(presetKey, btn) {
    const preset = SOURCE_PRESETS[presetKey];
    if (!preset) return;

    const isSelected = btn.classList.contains('selected');

    if (isSelected) {
        // Remove sources from this preset
        btn.classList.remove('selected');
        selectedSources = selectedSources.filter(s => {
            return !preset.some(p => p.url === s.url);
        });
    } else {
        // Add sources from this preset
        btn.classList.add('selected');
        preset.forEach(source => {
            if (!selectedSources.some(s => s.url === source.url)) {
                selectedSources.push({
                    type: 'rss',
                    name: source.name,
                    url: source.url,
                    enabled: true
                });
            }
        });
    }

    renderSelectedSources();
}

function renderSelectedSources() {
    const container = document.getElementById('feedSources');

    if (selectedSources.length === 0) {
        container.innerHTML = '<div class="feed-sources-empty">Select presets or add custom RSS feeds</div>';
        return;
    }

    container.innerHTML = selectedSources.map((source, index) => `
        <div class="feed-source-item">
            <span class="feed-source-name">${escapeHtml(source.name)}</span>
            <div class="feed-source-controls">
                <div class="feed-source-toggle ${source.enabled ? 'on' : ''}"
                     onclick="window.toggleSourceEnabled(${index})"></div>
                <button class="feed-source-remove" onclick="window.removeSource(${index})">&times;</button>
            </div>
        </div>
    `).join('');
}

export function toggleSourceEnabled(index) {
    if (selectedSources[index]) {
        selectedSources[index].enabled = !selectedSources[index].enabled;
        renderSelectedSources();
    }
}

export function removeSource(index) {
    selectedSources.splice(index, 1);
    renderSelectedSources();

    // Update preset button states
    document.querySelectorAll('.source-preset').forEach(btn => {
        const presetKey = btn.dataset.preset;
        const preset = SOURCE_PRESETS[presetKey];
        if (preset) {
            const allInSelected = preset.every(p => selectedSources.some(s => s.url === p.url));
            btn.classList.toggle('selected', allInSelected);
        }
    });
}

// Custom RSS Modal
export function addCustomSource() {
    document.getElementById('customRssOverlay').classList.add('open');
    document.getElementById('customRssName').value = '';
    document.getElementById('customRssUrl').value = '';
}

export function closeCustomRssForm() {
    document.getElementById('customRssOverlay').classList.remove('open');
}

export function saveCustomRss() {
    const name = document.getElementById('customRssName').value.trim();
    const url = document.getElementById('customRssUrl').value.trim();

    if (!name || !url) {
        alert('Please enter both name and URL');
        return;
    }

    if (!url.startsWith('http')) {
        alert('Please enter a valid URL starting with http:// or https://');
        return;
    }

    selectedSources.push({
        type: 'rss',
        name,
        url,
        enabled: true
    });

    renderSelectedSources();
    closeCustomRssForm();
}

export function saveFeedFromForm() {
    const editId = document.getElementById('feedEditId').value;
    const name = document.getElementById('feedName').value.trim();

    if (!name) {
        alert('Please enter a feed name');
        return;
    }

    if (selectedSources.length === 0) {
        alert('Please add at least one source');
        return;
    }

    const feedData = {
        name,
        color: getSelectedColor(),
        sources: selectedSources,
        includeKeywords: parseKeywords(document.getElementById('feedIncludeKeywords').value),
        excludeKeywords: parseKeywords(document.getElementById('feedExcludeKeywords').value),
        refreshInterval: parseInt(document.getElementById('feedRefreshInterval').value) || 5,
        density: document.getElementById('feedDensity').value || 'normal',
        maxAge: parseInt(document.getElementById('feedMaxAge').value) || 0,
        maxItems: parseInt(document.getElementById('feedMaxItems').value) || 50
    };

    if (editId) {
        updateFeed(editId, {
            name: feedData.name,
            color: feedData.color,
            sources: feedData.sources,
            filters: {
                includeKeywords: feedData.includeKeywords,
                excludeKeywords: feedData.excludeKeywords,
                maxAge: feedData.maxAge
            },
            display: {
                refreshInterval: feedData.refreshInterval,
                density: feedData.density,
                maxItems: feedData.maxItems
            }
        });
    } else {
        createFeed(feedData);
    }

    closeFeedForm();
    refreshAll();
}

function parseKeywords(str) {
    if (!str) return [];
    return str.split(',').map(k => k.trim().toLowerCase()).filter(k => k);
}

export function editFeed(feedId) {
    toggleSettings();
    openFeedForm(feedId);
}

export function confirmDeleteFeed(feedId) {
    const feed = getFeed(feedId);
    if (!feed) return;

    if (confirm(`Delete feed "${feed.name}"? This cannot be undone.`)) {
        deleteFeed(feedId);
        renderFeedsList();
        refreshAll();
    }
}

// ============================================
// Preferences
// ============================================

export function togglePreference(key, toggleEl) {
    const isOn = toggleEl.classList.contains('on');
    toggleEl.classList.toggle('on', !isOn);

    const prefs = loadPreferences();
    prefs[key] = !isOn;
    savePreferences(prefs);

    // Apply preference changes
    if (key === 'autoRefresh') {
        if (!isOn) {
            startAutoRefresh();
        } else {
            stopAutoRefresh();
        }
    }
}

function loadPreferences() {
    try {
        const data = localStorage.getItem('situationMonitorPrefs');
        return data ? JSON.parse(data) : { autoRefresh: true };
    } catch (e) {
        return { autoRefresh: true };
    }
}

function savePreferences(prefs) {
    localStorage.setItem('situationMonitorPrefs', JSON.stringify(prefs));
}

export function resetAllData() {
    if (confirm('This will delete all your feeds, settings, and preferences. Continue?')) {
        localStorage.removeItem('situationMonitorFeeds');
        localStorage.removeItem('feedPanelOrder');
        localStorage.removeItem('feedPanelSizes');
        localStorage.removeItem('situationMonitorPrefs');
        localStorage.removeItem('appMode');
        location.reload();
    }
}

// ============================================
// Research Panel
// ============================================

export function toggleResearchFullscreen() {
    const panel = document.getElementById('researchPanel');
    panel.classList.toggle('fullscreen');
}

export function newResearchThread() {
    newThread();
    document.getElementById('researchInput').value = '';
    updateCharCount();
}

export function toggleArtifacts() {
    const artifacts = document.getElementById('researchArtifacts');
    artifacts.classList.toggle('expanded');
}

export function sendResearchQuery() {
    const input = document.getElementById('researchInput');
    const query = input.value.trim();

    if (!query || isCurrentlyStreaming()) return;

    // Clear input and send
    input.value = '';
    updateCharCount();
    sendResearch(query);
}

export function openResearchWithContext(item) {
    // Set context in research module
    setContextItem(item);

    // Render context card with Tell Me More button
    renderContextCard(item);

    // Switch to research mode
    setMode('research');

    // Focus input
    document.getElementById('researchInput').focus();
}

export function clearResearchContext() {
    clearContext();
    const contextEl = document.getElementById('researchContext');
    contextEl.innerHTML = '';
    contextEl.classList.remove('has-context');
}

function updateCharCount() {
    const input = document.getElementById('researchInput');
    const countEl = document.getElementById('researchCharCount');
    if (input && countEl) {
        countEl.textContent = `${input.value.length}/4000`;
    }
}

// ============================================
// Feed Panel Event Handlers
// ============================================

function setupFeedPanelEvents() {
    const container = document.getElementById('feedsContainer');

    // Event delegation for panel actions
    container.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('[data-action]');
        if (!actionBtn) return;

        const action = actionBtn.dataset.action;
        const panel = actionBtn.closest('.feed-panel');
        const feedId = panel?.dataset.feedId;
        const item = actionBtn.closest('.feed-item');

        switch (action) {
            case 'refresh':
                if (feedId) refreshFeed(feedId);
                break;
            case 'settings':
                if (feedId) openFeedForm(feedId);
                break;
            case 'collapse':
                if (panel) panel.classList.toggle('collapsed');
                break;
            case 'research':
                if (item) {
                    const itemData = {
                        source: item.querySelector('.feed-item-source')?.textContent || '',
                        title: item.querySelector('.feed-item-title')?.textContent || '',
                        link: item.querySelector('.feed-item-title')?.href || ''
                    };
                    openResearchWithContext(itemData);
                }
                break;
            case 'bookmark':
                // TODO: Implement bookmarks
                console.log('Bookmark clicked');
                break;
            case 'mute':
                // TODO: Implement source muting
                console.log('Mute clicked');
                break;
            case 'share':
                if (item) {
                    const link = item.querySelector('.feed-item-title')?.href;
                    if (link) {
                        navigator.clipboard.writeText(link);
                        setStatus('Link copied!');
                        setTimeout(() => setStatus('Ready'), 2000);
                    }
                }
                break;
        }
    });
}

// ============================================
// Drag & Drop for Feed Panels
// ============================================

let draggedPanel = null;

function setupDragAndDrop() {
    const container = document.getElementById('feedsContainer');

    container.addEventListener('dragstart', (e) => {
        const panel = e.target.closest('.feed-panel');
        if (!panel) return;

        draggedPanel = panel;
        panel.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
    });

    container.addEventListener('dragend', (e) => {
        if (draggedPanel) {
            draggedPanel.classList.remove('dragging');
            draggedPanel = null;
        }
        document.querySelectorAll('.feed-panel.drag-over').forEach(p => {
            p.classList.remove('drag-over');
        });
    });

    container.addEventListener('dragover', (e) => {
        e.preventDefault();
        const panel = e.target.closest('.feed-panel');
        if (panel && draggedPanel && panel !== draggedPanel) {
            panel.classList.add('drag-over');
        }
    });

    container.addEventListener('dragleave', (e) => {
        const panel = e.target.closest('.feed-panel');
        if (panel) {
            panel.classList.remove('drag-over');
        }
    });

    container.addEventListener('drop', (e) => {
        e.preventDefault();
        const panel = e.target.closest('.feed-panel');
        if (!panel || !draggedPanel || panel === draggedPanel) return;

        panel.classList.remove('drag-over');

        // Reorder in DOM
        const panels = [...container.querySelectorAll('.feed-panel')];
        const draggedIdx = panels.indexOf(draggedPanel);
        const targetIdx = panels.indexOf(panel);

        if (draggedIdx < targetIdx) {
            panel.parentNode.insertBefore(draggedPanel, panel.nextSibling);
        } else {
            panel.parentNode.insertBefore(draggedPanel, panel);
        }

        // Save order
        const newOrder = [...container.querySelectorAll('.feed-panel')].map(p => p.dataset.feedId);
        savePanelOrder(newOrder);
    });
}

// ============================================
// Panel Resize
// ============================================

let resizingPanel = null;
let resizeDirection = null;
let resizeStart = { x: 0, y: 0, width: 0, height: 0 };

function setupPanelResize() {
    document.addEventListener('mousedown', (e) => {
        const handle = e.target.closest('.panel-resize-handle');
        if (!handle) return;

        const panel = handle.closest('.feed-panel');
        if (!panel) return;

        e.preventDefault();
        resizingPanel = panel;
        resizeDirection = handle.classList.contains('corner') ? 'corner' :
                         handle.classList.contains('bottom') ? 'bottom' : 'right';

        resizeStart = {
            x: e.clientX,
            y: e.clientY,
            width: panel.offsetWidth,
            height: panel.offsetHeight
        };

        panel.classList.add('resizing');
    });

    document.addEventListener('mousemove', (e) => {
        if (!resizingPanel) return;

        const deltaX = e.clientX - resizeStart.x;
        const deltaY = e.clientY - resizeStart.y;

        if (resizeDirection === 'corner' || resizeDirection === 'right') {
            const newWidth = Math.max(200, resizeStart.width + deltaX);
            resizingPanel.style.width = newWidth + 'px';
            resizingPanel.style.minWidth = newWidth + 'px';
            resizingPanel.style.maxWidth = newWidth + 'px';
        }

        if (resizeDirection === 'corner' || resizeDirection === 'bottom') {
            const newHeight = Math.max(150, resizeStart.height + deltaY);
            resizingPanel.style.minHeight = newHeight + 'px';
            resizingPanel.style.maxHeight = newHeight + 'px';
        }
    });

    document.addEventListener('mouseup', () => {
        if (!resizingPanel) return;

        resizingPanel.classList.remove('resizing');

        // Save sizes
        const sizes = loadPanelSizes();
        const feedId = resizingPanel.dataset.feedId;
        sizes[feedId] = {
            width: resizingPanel.offsetWidth,
            minHeight: parseInt(resizingPanel.style.minHeight) || null,
            maxHeight: parseInt(resizingPanel.style.maxHeight) || null
        };
        savePanelSizes(sizes);

        resizingPanel = null;
    });
}

// ============================================
// Data Fetching
// ============================================

async function fetchFeedItems(feed) {
    const enabledSources = feed.sources.filter(s => s.enabled);
    if (enabledSources.length === 0) return [];

    const results = await Promise.all(
        enabledSources.map(source => fetchFeed(source))
    );

    const items = results.flat();

    // Sort by date
    items.sort((a, b) => {
        const dateA = new Date(a.pubDate || 0);
        const dateB = new Date(b.pubDate || 0);
        return dateB - dateA;
    });

    return items;
}

async function refreshFeed(feedId) {
    const feed = getFeed(feedId);
    if (!feed) return;

    const panel = document.querySelector(`[data-feed-id="${feedId}"]`);
    if (panel) panel.classList.add('loading');

    try {
        const items = await fetchFeedItems(feed);
        feedsData[feedId] = items;

        // Re-render just this panel
        const container = document.getElementById('feedsContainer');
        const filteredItems = filterItems(items, feed);

        // Update panel content
        const contentEl = panel?.querySelector('.feed-panel-content');
        if (contentEl) {
            contentEl.innerHTML = filteredItems.length === 0
                ? renderEmptyFeedContent()
                : filteredItems.map(item => renderFeedItemHtml(item, feed)).join('');
        }

        // Update count
        const countEl = panel?.querySelector('.feed-panel-count');
        if (countEl) countEl.textContent = filteredItems.length;
    } catch (e) {
        console.error(`Error refreshing feed ${feedId}:`, e);
    } finally {
        if (panel) panel.classList.remove('loading');
    }
}

function renderEmptyFeedContent() {
    return `
        <div class="feed-empty">
            <span class="feed-empty-icon">&#9675;</span>
            <span class="feed-empty-text">No items match your filters</span>
        </div>
    `;
}

function renderFeedItemHtml(item, feed) {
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

// ============================================
// Main Refresh
// ============================================

export async function refreshAll() {
    const btn = document.getElementById('refreshBtn');
    if (btn) btn.disabled = true;
    setStatus('Loading feeds...', true);

    // Clear API cache to get fresh data
    clearAPIFeedsCache();

    // Load feeds from both localStorage and API
    const feeds = await loadAllFeeds();
    feedsData = {};

    // Fetch all feeds in parallel
    const fetchPromises = feeds.map(async (feed) => {
        try {
            const items = await fetchFeedItems(feed);
            feedsData[feed.id] = items;
        } catch (e) {
            console.error(`Error fetching feed ${feed.name}:`, e);
            feedsData[feed.id] = [];
        }
    });

    await Promise.all(fetchPromises);

    // Render feeds view (pass feeds list so API feeds are included)
    const container = document.getElementById('feedsContainer');
    renderFeedsView(feedsData, container, feeds);

    // Re-setup event handlers after render
    setupFeedPanelEvents();
    setupDragAndDrop();
    setupPanelResize();

    const now = new Date();
    setStatus(`Updated ${now.toLocaleTimeString()}`);

    if (btn) btn.disabled = false;
}

function startAutoRefresh() {
    if (refreshInterval) clearInterval(refreshInterval);
    refreshInterval = setInterval(refreshAll, 5 * 60 * 1000);
}

function stopAutoRefresh() {
    if (refreshInterval) {
        clearInterval(refreshInterval);
        refreshInterval = null;
    }
}

// ============================================
// Utilities
// ============================================

function escapeHtml(str) {
    if (!str) return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function timeAgo(date) {
    if (!date || isNaN(date.getTime())) return '';

    const seconds = Math.floor((new Date() - date) / 1000);

    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;

    return date.toLocaleDateString();
}

// ============================================
// Feed Form Config Helper
// ============================================

// Source presets (matching presets.js structure)
const PRESET_SOURCES = {
    tech: [
        { type: 'rss', name: 'Hacker News', url: 'https://hnrss.org/frontpage', enabled: true },
        { type: 'rss', name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index', enabled: true },
        { type: 'rss', name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', enabled: true },
        { type: 'rss', name: 'MIT Tech Review', url: 'https://www.technologyreview.com/feed/', enabled: true },
        { type: 'rss', name: 'Wired', url: 'https://www.wired.com/feed/rss', enabled: true },
        { type: 'rss', name: 'TechCrunch', url: 'https://techcrunch.com/feed/', enabled: true }
    ],
    world: [
        { type: 'rss', name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', enabled: true },
        { type: 'rss', name: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml', enabled: true },
        { type: 'rss', name: 'Guardian World', url: 'https://www.theguardian.com/world/rss', enabled: true },
        { type: 'rss', name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', enabled: true },
        { type: 'rss', name: 'Reuters', url: 'https://www.reutersagency.com/feed/', enabled: true },
        { type: 'rss', name: 'AP News', url: 'https://rsshub.app/apnews/topics/apf-topnews', enabled: true }
    ],
    finance: [
        { type: 'rss', name: 'CNBC', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', enabled: true },
        { type: 'rss', name: 'MarketWatch', url: 'https://feeds.marketwatch.com/marketwatch/topstories/', enabled: true },
        { type: 'rss', name: 'Yahoo Finance', url: 'https://finance.yahoo.com/news/rssindex', enabled: true },
        { type: 'rss', name: 'Bloomberg', url: 'https://feeds.bloomberg.com/markets/news.rss', enabled: true },
        { type: 'rss', name: 'Financial Times', url: 'https://www.ft.com/rss/home', enabled: true },
        { type: 'rss', name: 'WSJ Markets', url: 'https://feeds.a.dj.com/rss/RSSMarketsMain.xml', enabled: true }
    ],
    defense: [
        { type: 'rss', name: 'Defense One', url: 'https://www.defenseone.com/rss/all/', enabled: true },
        { type: 'rss', name: 'War on the Rocks', url: 'https://warontherocks.com/feed/', enabled: true },
        { type: 'rss', name: 'The War Zone', url: 'https://www.thedrive.com/the-war-zone/feed', enabled: true },
        { type: 'rss', name: 'Bellingcat', url: 'https://www.bellingcat.com/feed/', enabled: true },
        { type: 'rss', name: 'Breaking Defense', url: 'https://breakingdefense.com/feed/', enabled: true },
        { type: 'rss', name: 'CSIS', url: 'https://www.csis.org/analysis/feed', enabled: true }
    ],
    science: [
        { type: 'rss', name: 'Nature', url: 'https://www.nature.com/nature.rss', enabled: true },
        { type: 'rss', name: 'Science Daily', url: 'https://www.sciencedaily.com/rss/all.xml', enabled: true },
        { type: 'rss', name: 'Quanta Magazine', url: 'https://api.quantamagazine.org/feed/', enabled: true },
        { type: 'rss', name: 'Phys.org', url: 'https://phys.org/rss-feed/', enabled: true },
        { type: 'rss', name: 'New Scientist', url: 'https://www.newscientist.com/feed/home/', enabled: true }
    ],
    ai: [
        { type: 'rss', name: 'OpenAI Blog', url: 'https://openai.com/blog/rss/', enabled: true },
        { type: 'rss', name: 'Google AI Blog', url: 'https://blog.google/technology/ai/rss/', enabled: true },
        { type: 'rss', name: 'DeepMind Blog', url: 'https://www.deepmind.com/blog/rss.xml', enabled: true },
        { type: 'rss', name: 'Anthropic', url: 'https://www.anthropic.com/rss.xml', enabled: true },
        { type: 'rss', name: 'ML News', url: 'https://www.reddit.com/r/MachineLearning/.rss', enabled: true },
        { type: 'rss', name: 'Papers With Code', url: 'https://paperswithcode.com/latest.rss', enabled: true }
    ]
};

function expandPresetSourcesToArray(configSources) {
    const expanded = [];
    for (const source of configSources) {
        if (source.preset && PRESET_SOURCES[source.preset]) {
            expanded.push(...PRESET_SOURCES[source.preset]);
        } else if (source.custom) {
            expanded.push({
                type: 'rss',
                name: source.custom.name,
                url: source.custom.url,
                enabled: true
            });
        }
    }
    return expanded;
}

// Called from feedChat.js "Edit Manually" button
export function openFeedFormWithConfig(config) {
    openTraditionalFeedForm(null, config);
}

// ============================================
// Expose to Window
// ============================================

window.setMode = setMode;
window.toggleSettings = toggleSettings;
window.openFeedForm = openFeedForm;
window.openFeedFormWithConfig = openFeedFormWithConfig;
window.closeFeedForm = closeFeedForm;
window.selectFeedColor = selectFeedColor;
window.toggleSourcePreset = toggleSourcePreset;
window.toggleSourceEnabled = toggleSourceEnabled;
window.removeSource = removeSource;
window.addCustomSource = addCustomSource;
window.closeCustomRssForm = closeCustomRssForm;
window.saveCustomRss = saveCustomRss;
window.saveFeedFromForm = saveFeedFromForm;
window.editFeed = editFeed;
window.confirmDeleteFeed = confirmDeleteFeed;
window.togglePreference = togglePreference;
window.resetAllData = resetAllData;
window.refreshAll = refreshAll;
window.importPresetFeeds = () => {
    importPresetFeeds();
    refreshAll();
};
window.toggleResearchFullscreen = toggleResearchFullscreen;
window.newResearchThread = newResearchThread;
window.toggleArtifacts = toggleArtifacts;
window.sendResearchQuery = sendResearchQuery;
window.clearResearchContext = clearResearchContext;

// ============================================
// Initialize
// ============================================

document.addEventListener('DOMContentLoaded', () => {
    // Setup research input events
    const researchInput = document.getElementById('researchInput');
    if (researchInput) {
        researchInput.addEventListener('input', updateCharCount);
        researchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                sendResearchQuery();
            }
        });
    }

    // Load saved mode
    const savedMode = localStorage.getItem('appMode');
    if (savedMode === 'research') {
        setMode('research');
    }

    // Load preferences and apply
    const prefs = loadPreferences();
    const autoRefreshToggle = document.querySelector('[data-setting="autoRefresh"]');
    if (autoRefreshToggle) {
        autoRefreshToggle.classList.toggle('on', prefs.autoRefresh !== false);
    }

    // Initial data load
    refreshAll();

    // Start auto-refresh if enabled
    if (prefs.autoRefresh !== false) {
        startAutoRefresh();
    }
});
