// main.js - Application entry point for feed-based system

import { setStatus } from './utils.js';
import { fetchFeedItemsFromBackend, refreshFeedOnApi, getFilterOptions, createFeedOnApi, getFeedFromApi, startInterview, sendInterviewMessage } from './api.js';
import { FEED_COLORS, SOURCE_PRESETS, BREAKING_NEWS_FEED } from './presets.js';
import {
    loadFeeds, createFeed, updateFeed, deleteFeed,
    renderFeedsView, loadPanelOrder, savePanelOrder,
    loadPanelSizes, savePanelSizes, importPresetFeeds, getFeed
} from './feeds.js';
import {
    sendResearch, triggerDeepResearch, setContextItem, clearContext,
    newThread, renderContextCard, loadThreads, setResearchMode,
    getCurrentMode, isCurrentlyStreaming
} from './research.js';

// ============================================
// App State
// ============================================

let currentMode = 'feeds'; // 'feeds' or 'research'
let feedsData = {}; // { feedId: items[] }
let selectedSources = []; // For feed form
let refreshInterval = null;
let filterOptions = null; // Cached filter options from backend
let currentInterviewSession = null; // Interview session state
let interviewLoading = false; // Prevent double-sends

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

async function renderFeedsList() {
    const container = document.getElementById('feedsList');
    const feeds = await loadFeeds();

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
                <button class="feeds-list-edit" onclick="window.editFeed('${feed.id}')" title="Edit">Edit</button>
                ${!feed.isSystemFeed ? `<button class="feeds-list-delete" onclick="window.confirmDeleteFeed('${feed.id}')" title="Delete">Delete</button>` : ''}
            </div>
        </div>
    `).join('');
}

// ============================================
// Filter Options
// ============================================

async function loadFilterOptions() {
    try {
        filterOptions = await getFilterOptions();
    } catch (e) {
        console.warn('Could not load filter options:', e);
        filterOptions = null;
    }
}

function renderTopicPills() {
    const container = document.getElementById('feedTopicsContainer');
    if (!container || !filterOptions?.topics) return;

    container.innerHTML = filterOptions.topics.map(t => `
        <div class="topic-pill" data-topic="${t.id}">
            <span>${escapeHtml(t.label)}</span>
            <input type="number" class="score-input" min="0" max="1" step="0.1"
                   value="0.5" placeholder="0.5" style="display:none">
            <button type="button" class="remove-btn" style="display:none">&times;</button>
        </div>
    `).join('');

    // Click to toggle selection
    container.querySelectorAll('.topic-pill').forEach(pill => {
        pill.addEventListener('click', (e) => {
            if (e.target.classList.contains('score-input') || e.target.classList.contains('remove-btn')) return;
            pill.classList.toggle('selected');
            const scoreInput = pill.querySelector('.score-input');
            const removeBtn = pill.querySelector('.remove-btn');
            if (pill.classList.contains('selected')) {
                scoreInput.style.display = 'inline';
                removeBtn.style.display = 'inline';
            } else {
                scoreInput.style.display = 'none';
                removeBtn.style.display = 'none';
            }
        });

        // Remove button click
        pill.querySelector('.remove-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            pill.classList.remove('selected');
            pill.querySelector('.score-input').style.display = 'none';
            pill.querySelector('.remove-btn').style.display = 'none';
        });
    });
}

function setupLocationAutocomplete() {
    const input = document.getElementById('feedLocations');
    const suggestions = document.getElementById('feedLocationSuggestions');
    if (!input || !suggestions || !filterOptions?.locations) return;

    input.addEventListener('input', () => {
        const value = input.value.toLowerCase();
        const lastTerm = value.split(',').pop().trim();

        if (lastTerm.length < 1) {
            suggestions.classList.remove('visible');
            return;
        }

        const matches = filterOptions.locations.filter(loc =>
            loc.id.toLowerCase().includes(lastTerm) ||
            loc.label.toLowerCase().includes(lastTerm)
        ).slice(0, 8);

        if (matches.length === 0) {
            suggestions.classList.remove('visible');
            return;
        }

        suggestions.innerHTML = matches.map(loc => `
            <div class="autocomplete-item" data-location="${loc.id}">
                <span>${escapeHtml(loc.label)}</span>
                ${loc.parent ? `<span class="hierarchy">${escapeHtml(loc.parent)}</span>` : ''}
            </div>
        `).join('');

        suggestions.classList.add('visible');
    });

    suggestions.addEventListener('click', (e) => {
        const item = e.target.closest('.autocomplete-item');
        if (!item) return;

        const locationId = item.dataset.location;
        const parts = input.value.split(',').map(s => s.trim()).filter(s => s);

        // Replace the last partial term with the selected location
        if (parts.length > 0) {
            parts[parts.length - 1] = locationId;
        } else {
            parts.push(locationId);
        }

        input.value = parts.join(', ') + ', ';
        suggestions.classList.remove('visible');
        input.focus();
    });

    // Close suggestions when clicking outside
    document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !suggestions.contains(e.target)) {
            suggestions.classList.remove('visible');
        }
    });
}

// ============================================
// Feed Form
// ============================================

export async function openFeedForm(feedId = null) {
    const overlay = document.getElementById('feedFormOverlay');
    const titleEl = document.getElementById('feedFormTitle');
    const saveBtn = document.querySelector('.feed-form-save');
    const editIdEl = document.getElementById('feedEditId');

    // Reset form
    selectedSources = [];
    currentInterviewSession = null;
    document.getElementById('feedName').value = '';
    document.getElementById('feedDescription').value = '';
    document.getElementById('feedRefreshInterval').value = '5';
    document.getElementById('feedDensity').value = 'normal';
    document.getElementById('feedMaxAge').value = '0';
    document.getElementById('feedMaxItems').value = '50';
    document.getElementById('interviewSessionId').value = '';

    // Reset interview UI
    document.getElementById('interviewChat').style.display = 'block';
    document.getElementById('interviewMessages').innerHTML = '';
    document.getElementById('interviewInput').value = '';
    document.getElementById('interviewInput').disabled = false;
    document.getElementById('descriptionField').style.display = 'none';
    document.getElementById('interviewSkip').style.display = 'block';
    document.getElementById('toSourcesBtn').disabled = true;

    // Reset preset buttons
    document.querySelectorAll('.source-preset').forEach(btn => {
        btn.classList.remove('selected');
    });

    // Render colors
    renderColorPicker();

    if (feedId) {
        // Edit mode - skip interview, go directly to sources
        const feed = await getFeed(feedId);
        if (!feed) return;

        titleEl.textContent = 'Edit Feed';
        saveBtn.textContent = 'Save Changes';
        editIdEl.value = feedId;

        // Populate form
        document.getElementById('feedName').value = feed.name;
        document.getElementById('feedDescription').value = feed.description || '';
        document.getElementById('feedRefreshInterval').value = feed.display?.refreshInterval || 5;
        document.getElementById('feedDensity').value = feed.display?.density || 'normal';
        document.getElementById('feedMaxAge').value = feed.filters?.maxAge || 0;
        document.getElementById('feedMaxItems').value = feed.display?.maxItems || 50;

        // Set selected color
        selectFeedColor(feed.color);

        // Load sources
        selectedSources = [...(feed.sources || [])];

        // Show description field for editing
        document.getElementById('descriptionField').style.display = 'block';
        document.getElementById('interviewChat').style.display = 'none';
        document.getElementById('interviewSkip').style.display = 'none';
        document.getElementById('toSourcesBtn').disabled = false;

        // Hide step indicator in edit mode - show single view
        document.getElementById('feedFormSteps').style.display = 'none';
        document.querySelectorAll('.feed-form-step').forEach(el => {
            el.style.display = 'block';
        });
        document.querySelectorAll('.feed-form-nav').forEach(el => {
            el.style.display = 'none';
        });
    } else {
        // Create mode - start with step 1
        titleEl.textContent = 'Create Feed';
        saveBtn.textContent = 'Create Feed';
        editIdEl.value = '';
        selectFeedColor(FEED_COLORS[0]);

        // Show step indicator and navigation
        document.getElementById('feedFormSteps').style.display = 'flex';
        document.querySelectorAll('.feed-form-nav').forEach(el => {
            el.style.display = 'flex';
        });

        // Start at step 1
        showFormStep('basic');
    }

    renderSelectedSources();
    overlay.classList.add('open');
}

export function closeFeedForm() {
    document.getElementById('feedFormOverlay').classList.remove('open');
    selectedSources = [];
    currentInterviewSession = null;
}

// ============================================
// Form Step Navigation
// ============================================

export function showFormStep(step) {
    // Hide all steps
    document.querySelectorAll('.feed-form-step').forEach(el => {
        el.style.display = 'none';
    });

    // Update step indicators
    document.querySelectorAll('.form-step').forEach(el => {
        el.classList.remove('active');
        if (el.dataset.step === step) {
            el.classList.add('active');
        }
    });

    // Show target step
    if (step === 'basic') {
        document.getElementById('stepBasic').style.display = 'block';
    } else if (step === 'interview') {
        document.getElementById('stepInterview').style.display = 'block';
        // Start interview if not already started and creating new feed
        const editId = document.getElementById('feedEditId').value;
        if (!editId && !currentInterviewSession) {
            startInterviewFlow();
        }
    } else if (step === 'sources') {
        document.getElementById('stepSources').style.display = 'block';
    }
}

// ============================================
// Interview Flow
// ============================================

async function startInterviewFlow() {
    const messagesEl = document.getElementById('interviewMessages');
    const inputEl = document.getElementById('interviewInput');
    const skipEl = document.getElementById('interviewSkip');
    const descField = document.getElementById('descriptionField');

    // Reset UI
    messagesEl.innerHTML = '<div class="interview-loading">Starting interview...</div>';
    inputEl.disabled = true;
    descField.style.display = 'none';
    skipEl.style.display = 'block';

    try {
        const result = await startInterview();
        currentInterviewSession = {
            id: result.sessionId,
            status: result.status,
        };

        document.getElementById('interviewSessionId').value = result.sessionId;

        // Show assistant message
        messagesEl.innerHTML = '';
        addInterviewMessage('assistant', result.message);
        inputEl.disabled = false;
        inputEl.focus();

    } catch (error) {
        console.error('Failed to start interview:', error);
        messagesEl.innerHTML = `<div class="interview-error">Failed to start interview: ${error.message}</div>`;
        // Show manual description input as fallback
        skipInterview();
    }
}

function addInterviewMessage(role, content) {
    const messagesEl = document.getElementById('interviewMessages');
    const messageDiv = document.createElement('div');
    messageDiv.className = `interview-message ${role}`;
    messageDiv.innerHTML = `<div class="interview-message-content">${escapeHtml(content)}</div>`;
    messagesEl.appendChild(messageDiv);
    messagesEl.scrollTop = messagesEl.scrollHeight;
}

export async function sendInterviewResponse() {
    if (interviewLoading || !currentInterviewSession) return;

    const inputEl = document.getElementById('interviewInput');
    const message = inputEl.value.trim();

    if (!message) return;

    interviewLoading = true;
    inputEl.disabled = true;

    // Show user message
    addInterviewMessage('user', message);
    inputEl.value = '';

    // Show loading indicator
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'interview-message assistant loading';
    loadingDiv.innerHTML = '<div class="interview-message-content">Thinking...</div>';
    document.getElementById('interviewMessages').appendChild(loadingDiv);

    try {
        const result = await sendInterviewMessage(currentInterviewSession.id, message);

        // Remove loading indicator
        loadingDiv.remove();

        // Show assistant response
        addInterviewMessage('assistant', result.message);

        // Check if description was generated
        if (result.description) {
            currentInterviewSession.status = 'completed';
            document.getElementById('feedDescription').value = result.description;
            document.getElementById('descriptionField').style.display = 'block';
            document.getElementById('interviewSkip').style.display = 'none';
            document.getElementById('toSourcesBtn').disabled = false;

            // Scroll to description
            document.getElementById('descriptionField').scrollIntoView({ behavior: 'smooth' });
        }

        inputEl.disabled = false;
        if (result.status === 'active') {
            inputEl.focus();
        }

    } catch (error) {
        console.error('Interview error:', error);
        loadingDiv.innerHTML = `<div class="interview-message-content interview-error">Error: ${error.message}</div>`;
        inputEl.disabled = false;
    } finally {
        interviewLoading = false;
    }
}

export function skipInterview() {
    // Hide interview chat, show description textarea
    document.getElementById('interviewChat').style.display = 'none';
    document.getElementById('descriptionField').style.display = 'block';
    document.getElementById('interviewSkip').style.display = 'none';
    document.getElementById('toSourcesBtn').disabled = false;
    document.getElementById('feedDescription').focus();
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

export async function saveFeedFromForm() {
    const editId = document.getElementById('feedEditId').value;
    const name = document.getElementById('feedName').value.trim();
    const description = document.getElementById('feedDescription').value.trim();

    if (!name) {
        alert('Please enter a feed name');
        return;
    }

    if (selectedSources.length === 0) {
        alert('Please add at least one source');
        return;
    }

    // For AI-first filtering, description is highly recommended
    if (!description && !editId) {
        const proceed = confirm('No description provided. AI filtering will be disabled for this feed. Continue anyway?');
        if (!proceed) return;
    }

    const feedData = {
        name,
        description, // AI-first: description is the primary filter
        color: getSelectedColor(),
        sources: selectedSources,
        refreshInterval: parseInt(document.getElementById('feedRefreshInterval').value) || 5,
        density: document.getElementById('feedDensity').value || 'normal',
        maxAge: parseInt(document.getElementById('feedMaxAge').value) || 0,
        maxItems: parseInt(document.getElementById('feedMaxItems').value) || 50,
    };

    try {
        if (editId) {
            await updateFeed(editId, {
                name: feedData.name,
                description: feedData.description,
                color: feedData.color,
                sources: feedData.sources,
                filters: {
                    maxAge: feedData.maxAge,
                    // Legacy filters cleared - using AI-first approach
                    includeKeywords: [],
                    excludeKeywords: [],
                },
                display: {
                    refreshInterval: feedData.refreshInterval,
                    density: feedData.density,
                    maxItems: feedData.maxItems,
                    clusterDedup: true,
                }
            });
        } else {
            await createFeed(feedData);
        }
        closeFeedForm();
        await refreshAll();
    } catch (e) {
        console.error('Failed to save feed:', e);
        alert('Failed to save feed: ' + e.message);
    }
}

function parseKeywords(str) {
    if (!str) return [];
    return str.split(',').map(k => k.trim().toLowerCase()).filter(k => k);
}

export function editFeed(feedId) {
    toggleSettings();
    openFeedForm(feedId);
}

export async function confirmDeleteFeed(feedId) {
    const feed = await getFeed(feedId);
    if (!feed) return;

    if (confirm(`Delete feed "${feed.name}"? This cannot be undone.`)) {
        try {
            await deleteFeed(feedId);
            await renderFeedsList();
            await refreshAll();
        } catch (e) {
            console.error('Failed to delete feed:', e);
            alert('Failed to delete feed: ' + e.message);
        }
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
// Data Fetching (via Backend API)
// ============================================

async function fetchFeedItems(feed) {
    // Fetch items from backend (feed already exists in backend)
    try {
        const items = await fetchFeedItemsFromBackend(feed.id, feed.display?.maxItems || 50);
        return items;
    } catch (e) {
        console.error(`Error fetching feed ${feed.name} from backend:`, e);
        return [];
    }
}

async function refreshFeed(feedId) {
    const feed = await getFeed(feedId);
    if (!feed) return;

    const panel = document.querySelector(`[data-feed-id="${feedId}"]`);
    if (panel) panel.classList.add('loading');

    try {
        // Trigger backend refresh
        await refreshFeedOnApi(feedId);

        // Fetch updated items (pre-filtered by backend's 7-stage pipeline)
        const items = await fetchFeedItemsFromBackend(feedId, feed.display?.maxItems || 50);
        feedsData[feedId] = items;

        // Update panel content directly (no re-filtering needed)
        const contentEl = panel?.querySelector('.feed-panel-content');
        if (contentEl) {
            contentEl.innerHTML = items.length === 0
                ? renderEmptyFeedContent()
                : items.map(item => renderFeedItemHtml(item, feed)).join('');
        }

        // Update count
        const countEl = panel?.querySelector('.feed-panel-count');
        if (countEl) countEl.textContent = items.length;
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

// ============================================
// Main Refresh
// ============================================

export async function refreshAll() {
    const btn = document.getElementById('refreshBtn');
    if (btn) btn.disabled = true;
    setStatus('Loading feeds...', true);

    // Load feeds from backend (not localStorage!)
    const feeds = await loadFeeds();
    feedsData = {};

    // Fetch items for each feed in parallel
    const fetchPromises = feeds.map(async (feed) => {
        try {
            // Trigger refresh for each feed
            await refreshFeedOnApi(feed.id);
            const items = await fetchFeedItemsFromBackend(feed.id, feed.display?.maxItems || 50);
            feedsData[feed.id] = items;
        } catch (e) {
            console.error(`Error fetching feed ${feed.name}:`, e);
            feedsData[feed.id] = [];
        }
    });

    await Promise.all(fetchPromises);

    // Render feeds view (pass feeds as param since loadFeeds is async)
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
// Expose to Window
// ============================================

window.setMode = setMode;
window.toggleSettings = toggleSettings;
window.openFeedForm = openFeedForm;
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
window.showFormStep = showFormStep;
window.sendInterviewResponse = sendInterviewResponse;
window.skipInterview = skipInterview;
window.importPresetFeeds = async () => {
    await importPresetFeeds();
    await refreshAll();
};
window.toggleResearchFullscreen = toggleResearchFullscreen;
window.newResearchThread = newResearchThread;
window.toggleArtifacts = toggleArtifacts;
window.sendResearchQuery = sendResearchQuery;
window.clearResearchContext = clearResearchContext;

// ============================================
// System Feed Initialization
// ============================================

async function ensureSystemFeedsExist() {
    try {
        // Check if Breaking News system feed exists
        const existing = await getFeedFromApi('system_breaking_news');
        console.log('System Breaking News feed already exists:', existing.id);
    } catch (e) {
        // Doesn't exist (404) or backend unavailable, try to create it
        console.log('Breaking News feed not found, attempting to create...');
        try {
            const created = await createFeedOnApi({
                id: 'system_breaking_news',
                name: BREAKING_NEWS_FEED.name,
                color: BREAKING_NEWS_FEED.color,
                sources: BREAKING_NEWS_FEED.sources,
                filters: BREAKING_NEWS_FEED.filters,
                display: BREAKING_NEWS_FEED.display,
                isSystemFeed: true,
                isPinned: true,
            });
            console.log('Created system Breaking News feed:', created);
        } catch (createErr) {
            // This is not fatal - the app can still work, feeds just won't have Breaking News
            console.warn('Could not create system feed (backend may be unavailable or DB not initialized):', createErr.message);
        }
    }
}

// ============================================
// Initialize
// ============================================

document.addEventListener('DOMContentLoaded', async () => {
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

    // Load filter options from backend
    await loadFilterOptions();

    // Ensure system feeds exist in backend
    await ensureSystemFeedsExist();

    // Initial data load
    await refreshAll();

    // Start auto-refresh if enabled
    if (prefs.autoRefresh !== false) {
        startAutoRefresh();
    }
});
