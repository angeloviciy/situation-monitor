// Research module - handles API communication and state

const API_BASE = 'http://localhost:3001/api';

// State
let currentThreadId = null;
let currentContextItem = null;
let currentMode = 'conversation'; // 'deep' or 'conversation'
let isStreaming = false;
let eventSource = null;

// Getters
export function getCurrentThreadId() { return currentThreadId; }
export function getCurrentMode() { return currentMode; }
export function isCurrentlyStreaming() { return isStreaming; }

// Set mode
export function setResearchMode(mode) {
    currentMode = mode;
    document.querySelectorAll('.research-mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === mode);
    });
}

// Set context item
export function setContextItem(item) {
    currentContextItem = item;
}

// Clear context
export function clearContext() {
    currentContextItem = null;
    currentThreadId = null;
}

// Send research query
export async function sendResearch(message) {
    if (isStreaming) return;

    const messagesEl = document.getElementById('researchMessages');

    // Add user message to UI
    messagesEl.innerHTML += `
        <div class="research-message user">
            <div class="research-message-content">${escapeHtml(message)}</div>
        </div>
    `;

    // Create streaming message placeholder
    const assistantMsgId = 'streaming-' + Date.now();
    messagesEl.innerHTML += `
        <div class="research-message assistant" id="${assistantMsgId}">
            <div class="research-message-content">
                <div class="research-streaming">Researching...</div>
            </div>
        </div>
    `;
    messagesEl.scrollTop = messagesEl.scrollHeight;

    isStreaming = true;
    updateSendButtonState();

    try {
        const response = await fetch(`${API_BASE}/research`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                threadId: currentThreadId,
                contextItem: currentContextItem,
                message: message,
                mode: currentMode
            })
        });

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullContent = '';

        const msgEl = document.getElementById(assistantMsgId);
        const contentEl = msgEl.querySelector('.research-message-content');

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (line.startsWith('event: ')) {
                    continue;
                }
                if (line.startsWith('data: ')) {
                    try {
                        const data = JSON.parse(line.slice(6));

                        if (data.threadId && !currentThreadId) {
                            currentThreadId = data.threadId;
                        }

                        if (data.delta) {
                            fullContent += data.delta;
                            contentEl.innerHTML = renderMarkdown(fullContent);
                            messagesEl.scrollTop = messagesEl.scrollHeight;
                        }

                        if (data.error) {
                            contentEl.innerHTML = `<div class="research-error">Error: ${escapeHtml(data.error)}</div>`;
                        }
                    } catch (e) {
                        // Ignore parse errors
                    }
                }
            }
        }

        // After deep research, switch to conversation mode for follow-ups
        if (currentMode === 'deep') {
            setResearchMode('conversation');
        }

    } catch (error) {
        console.error('Research error:', error);
        const msgEl = document.getElementById(assistantMsgId);
        if (msgEl) {
            msgEl.querySelector('.research-message-content').innerHTML =
                `<div class="research-error">Connection error: ${escapeHtml(error.message)}</div>`;
        }
    } finally {
        isStreaming = false;
        updateSendButtonState();
    }
}

// Trigger deep research on current context
export async function triggerDeepResearch() {
    if (!currentContextItem) return;
    setResearchMode('deep');
    await sendResearch('Provide a full intelligence analysis.');
}

// Load threads list
export async function loadThreads() {
    try {
        const response = await fetch(`${API_BASE}/threads`);
        const threads = await response.json();
        renderThreadsList(threads);
    } catch (error) {
        console.error('Failed to load threads:', error);
    }
}

// Load specific thread
export async function loadThread(threadId) {
    try {
        const response = await fetch(`${API_BASE}/threads/${threadId}`);
        const thread = await response.json();

        currentThreadId = thread.id;
        currentContextItem = {
            title: thread.context_title,
            link: thread.context_link,
            source: thread.context_source
        };

        // Render messages
        const messagesEl = document.getElementById('researchMessages');
        messagesEl.innerHTML = thread.messages.map(msg => `
            <div class="research-message ${msg.role}">
                <div class="research-message-content">${
                    msg.role === 'assistant' ? renderMarkdown(msg.content) : escapeHtml(msg.content)
                }</div>
            </div>
        `).join('');

        // Render context
        if (currentContextItem.title) {
            renderContextCard(currentContextItem);
        }

        messagesEl.scrollTop = messagesEl.scrollHeight;
    } catch (error) {
        console.error('Failed to load thread:', error);
    }
}

// Delete thread
export async function deleteThread(threadId) {
    try {
        await fetch(`${API_BASE}/threads/${threadId}`, { method: 'DELETE' });
        if (currentThreadId === threadId) {
            newThread();
        }
        loadThreads();
    } catch (error) {
        console.error('Failed to delete thread:', error);
    }
}

// Start new thread
export function newThread() {
    currentThreadId = null;
    currentContextItem = null;
    setResearchMode('conversation');

    document.getElementById('researchMessages').innerHTML = `
        <div class="research-message assistant">
            <div class="research-message-content">
                <p>Welcome to Research mode. This is where you can dive deep on topics from your feeds.</p>
                <p class="research-hint">Click "Tell Me More" on any feed item to start investigating, or ask a question below.</p>
            </div>
        </div>
    `;
    document.getElementById('researchContext').innerHTML = '';
    document.getElementById('researchContext').classList.remove('has-context');
}

// Render context card
export function renderContextCard(item) {
    const contextEl = document.getElementById('researchContext');
    contextEl.innerHTML = `
        <div class="research-context-card">
            <div class="research-context-source">${escapeHtml(item.source || 'Unknown')}</div>
            <div class="research-context-title">${escapeHtml(item.title || 'Untitled')}</div>
            ${item.link ? `<a class="research-context-link" href="${escapeHtml(item.link)}" target="_blank">Open original</a>` : ''}
            <button class="research-tell-more-btn" onclick="window.triggerDeepResearch()">Tell Me More</button>
            <button class="research-context-close" onclick="window.clearResearchContext()">&times;</button>
        </div>
    `;
    contextEl.classList.add('has-context');
}

// Render threads list
function renderThreadsList(threads) {
    const listEl = document.getElementById('threadsList');
    if (!listEl) return;

    if (threads.length === 0) {
        listEl.innerHTML = '<div class="threads-empty">No threads yet</div>';
        return;
    }

    listEl.innerHTML = threads.map(thread => `
        <div class="thread-item ${thread.id === currentThreadId ? 'active' : ''}"
             onclick="window.loadThread('${thread.id}')">
            <div class="thread-title">${escapeHtml(thread.title || thread.context_title || 'Untitled')}</div>
            <div class="thread-meta">${formatDate(thread.created_at)}</div>
            <button class="thread-delete" onclick="event.stopPropagation(); window.deleteThread('${thread.id}')">&times;</button>
        </div>
    `).join('');
}

// Update send button state
function updateSendButtonState() {
    const btn = document.getElementById('researchSend');
    if (btn) {
        btn.disabled = isStreaming;
        btn.textContent = isStreaming ? 'Sending...' : 'Send';
    }
}

// Simple markdown rendering
function renderMarkdown(text) {
    return text
        // Headers
        .replace(/^### (.+)$/gm, '<h3>$1</h3>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        // Bold
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        // Italic
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        // Links
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>')
        // Lists
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        .replace(/^(\d+)\. (.+)$/gm, '<li>$2</li>')
        // Horizontal rule
        .replace(/^---$/gm, '<hr>')
        // Paragraphs (double newline)
        .replace(/\n\n/g, '</p><p>')
        // Single newlines in content
        .replace(/\n/g, '<br>')
        // Wrap in paragraph
        .replace(/^(.+)$/, '<p>$1</p>');
}

// Escape HTML
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Format date
function formatDate(dateStr) {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now - date;

    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return date.toLocaleDateString();
}

// Expose functions to window for onclick handlers
window.triggerDeepResearch = triggerDeepResearch;
window.loadThread = loadThread;
window.deleteThread = deleteThread;
window.setResearchMode = setResearchMode;
