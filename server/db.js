const Database = require('better-sqlite3');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

// Initialize database
const dbPath = path.join(__dirname, 'research.db');
const db = new Database(dbPath);

// Create tables
db.exec(`
    CREATE TABLE IF NOT EXISTS threads (
        id TEXT PRIMARY KEY,
        title TEXT,
        context_title TEXT,
        context_link TEXT,
        context_source TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        thread_id TEXT REFERENCES threads(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id);

    -- Feeds table (replaces localStorage)
    CREATE TABLE IF NOT EXISTS feeds (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT DEFAULT '#00ff88',
        description TEXT,
        is_system_feed INTEGER DEFAULT 0,
        is_pinned INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Feed sources (normalized, one-to-many)
    CREATE TABLE IF NOT EXISTS feed_sources (
        id TEXT PRIMARY KEY,
        feed_id TEXT REFERENCES feeds(id) ON DELETE CASCADE,
        type TEXT DEFAULT 'rss',
        url TEXT NOT NULL,
        name TEXT NOT NULL,
        enabled INTEGER DEFAULT 1
    );

    -- Feed filters
    CREATE TABLE IF NOT EXISTS feed_filters (
        feed_id TEXT PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,
        include_keywords TEXT,
        exclude_keywords TEXT,
        max_age INTEGER DEFAULT 0
    );

    -- Feed display settings
    CREATE TABLE IF NOT EXISTS feed_display (
        feed_id TEXT PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,
        refresh_interval INTEGER DEFAULT 5,
        density TEXT DEFAULT 'normal',
        max_items INTEGER DEFAULT 50
    );

    -- Feed creation conversation (interview history)
    CREATE TABLE IF NOT EXISTS feed_conversations (
        id TEXT PRIMARY KEY,
        feed_id TEXT REFERENCES feeds(id) ON DELETE SET NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS feed_conversation_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT REFERENCES feed_conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_feed_sources_feed ON feed_sources(feed_id);
    CREATE INDEX IF NOT EXISTS idx_feed_conv_messages ON feed_conversation_messages(conversation_id);
`);

// Thread operations
function createThread(contextItem = null) {
    const id = uuidv4();
    const stmt = db.prepare(`
        INSERT INTO threads (id, title, context_title, context_link, context_source)
        VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(
        id,
        contextItem?.title || 'New Thread',
        contextItem?.title || null,
        contextItem?.link || null,
        contextItem?.source || null
    );
    return id;
}

function getThread(id) {
    const thread = db.prepare('SELECT * FROM threads WHERE id = ?').get(id);
    if (!thread) return null;

    const messages = db.prepare('SELECT * FROM messages WHERE thread_id = ? ORDER BY created_at ASC').all(id);
    return { ...thread, messages };
}

function listThreads() {
    return db.prepare('SELECT id, title, context_title, created_at FROM threads ORDER BY created_at DESC').all();
}

function deleteThread(id) {
    db.prepare('DELETE FROM threads WHERE id = ?').run(id);
}

function updateThreadTitle(id, title) {
    db.prepare('UPDATE threads SET title = ? WHERE id = ?').run(title, id);
}

// Message operations
function addMessage(threadId, role, content) {
    const id = uuidv4();
    const stmt = db.prepare(`
        INSERT INTO messages (id, thread_id, role, content)
        VALUES (?, ?, ?, ?)
    `);
    stmt.run(id, threadId, role, content);
    return id;
}

function getMessages(threadId, limit = 20) {
    return db.prepare(`
        SELECT * FROM messages
        WHERE thread_id = ?
        ORDER BY created_at ASC
        LIMIT ?
    `).all(threadId, limit);
}

// ============================================
// Feed operations
// ============================================

function createFeed(feedData) {
    const id = feedData.id || `feed_${Date.now()}`;
    const now = new Date().toISOString();

    // Insert feed
    db.prepare(`
        INSERT INTO feeds (id, name, color, description, is_system_feed, is_pinned, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        id,
        feedData.name,
        feedData.color || '#00ff88',
        feedData.description || null,
        feedData.isSystemFeed ? 1 : 0,
        feedData.isPinned ? 1 : 0,
        now,
        now
    );

    // Insert sources
    if (feedData.sources && feedData.sources.length > 0) {
        const insertSource = db.prepare(`
            INSERT INTO feed_sources (id, feed_id, type, url, name, enabled)
            VALUES (?, ?, ?, ?, ?, ?)
        `);
        for (const source of feedData.sources) {
            insertSource.run(
                uuidv4(),
                id,
                source.type || 'rss',
                source.url,
                source.name,
                source.enabled !== false ? 1 : 0
            );
        }
    }

    // Insert filters
    const filters = feedData.filters || {};
    db.prepare(`
        INSERT INTO feed_filters (feed_id, include_keywords, exclude_keywords, max_age)
        VALUES (?, ?, ?, ?)
    `).run(
        id,
        JSON.stringify(filters.includeKeywords || []),
        JSON.stringify(filters.excludeKeywords || []),
        filters.maxAge || 0
    );

    // Insert display settings
    const display = feedData.display || {};
    db.prepare(`
        INSERT INTO feed_display (feed_id, refresh_interval, density, max_items)
        VALUES (?, ?, ?, ?)
    `).run(
        id,
        display.refreshInterval || 5,
        display.density || 'normal',
        display.maxItems || 50
    );

    return getFeed(id);
}

function getFeed(id) {
    const feed = db.prepare('SELECT * FROM feeds WHERE id = ?').get(id);
    if (!feed) return null;

    const sources = db.prepare('SELECT * FROM feed_sources WHERE feed_id = ?').all(id);
    const filters = db.prepare('SELECT * FROM feed_filters WHERE feed_id = ?').get(id);
    const display = db.prepare('SELECT * FROM feed_display WHERE feed_id = ?').get(id);

    return {
        id: feed.id,
        name: feed.name,
        color: feed.color,
        description: feed.description,
        sources: sources.map(s => ({
            type: s.type,
            url: s.url,
            name: s.name,
            enabled: s.enabled === 1
        })),
        filters: {
            includeKeywords: filters ? JSON.parse(filters.include_keywords || '[]') : [],
            excludeKeywords: filters ? JSON.parse(filters.exclude_keywords || '[]') : [],
            maxAge: filters ? filters.max_age : 0
        },
        display: {
            refreshInterval: display ? display.refresh_interval : 5,
            density: display ? display.density : 'normal',
            maxItems: display ? display.max_items : 50
        },
        isSystemFeed: feed.is_system_feed === 1,
        isPinned: feed.is_pinned === 1,
        createdAt: feed.created_at,
        updatedAt: feed.updated_at
    };
}

function listFeeds() {
    const feeds = db.prepare('SELECT id FROM feeds ORDER BY is_pinned DESC, created_at DESC').all();
    return feeds.map(f => getFeed(f.id));
}

function updateFeed(id, updates) {
    const now = new Date().toISOString();

    // Update main feed fields
    if (updates.name !== undefined || updates.color !== undefined || updates.description !== undefined || updates.isPinned !== undefined) {
        const fields = [];
        const values = [];

        if (updates.name !== undefined) {
            fields.push('name = ?');
            values.push(updates.name);
        }
        if (updates.color !== undefined) {
            fields.push('color = ?');
            values.push(updates.color);
        }
        if (updates.description !== undefined) {
            fields.push('description = ?');
            values.push(updates.description);
        }
        if (updates.isPinned !== undefined) {
            fields.push('is_pinned = ?');
            values.push(updates.isPinned ? 1 : 0);
        }

        fields.push('updated_at = ?');
        values.push(now);
        values.push(id);

        db.prepare(`UPDATE feeds SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }

    // Update sources (replace all)
    if (updates.sources !== undefined) {
        db.prepare('DELETE FROM feed_sources WHERE feed_id = ?').run(id);
        const insertSource = db.prepare(`
            INSERT INTO feed_sources (id, feed_id, type, url, name, enabled)
            VALUES (?, ?, ?, ?, ?, ?)
        `);
        for (const source of updates.sources) {
            insertSource.run(
                uuidv4(),
                id,
                source.type || 'rss',
                source.url,
                source.name,
                source.enabled !== false ? 1 : 0
            );
        }
    }

    // Update filters
    if (updates.filters !== undefined) {
        db.prepare(`
            UPDATE feed_filters
            SET include_keywords = ?, exclude_keywords = ?, max_age = ?
            WHERE feed_id = ?
        `).run(
            JSON.stringify(updates.filters.includeKeywords || []),
            JSON.stringify(updates.filters.excludeKeywords || []),
            updates.filters.maxAge || 0,
            id
        );
    }

    // Update display settings
    if (updates.display !== undefined) {
        db.prepare(`
            UPDATE feed_display
            SET refresh_interval = ?, density = ?, max_items = ?
            WHERE feed_id = ?
        `).run(
            updates.display.refreshInterval || 5,
            updates.display.density || 'normal',
            updates.display.maxItems || 50,
            id
        );
    }

    return getFeed(id);
}

function deleteFeed(id) {
    const feed = db.prepare('SELECT is_system_feed FROM feeds WHERE id = ?').get(id);
    if (feed && feed.is_system_feed === 1) {
        throw new Error('Cannot delete system feed');
    }
    db.prepare('DELETE FROM feeds WHERE id = ?').run(id);
}

function toggleFeedPin(id) {
    const feed = db.prepare('SELECT is_pinned FROM feeds WHERE id = ?').get(id);
    if (!feed) return null;
    const newPinned = feed.is_pinned === 1 ? 0 : 1;
    db.prepare('UPDATE feeds SET is_pinned = ?, updated_at = ? WHERE id = ?').run(newPinned, new Date().toISOString(), id);
    return getFeed(id);
}

// ============================================
// Feed conversation operations
// ============================================

function createFeedConversation(feedId = null) {
    const id = uuidv4();
    db.prepare(`
        INSERT INTO feed_conversations (id, feed_id)
        VALUES (?, ?)
    `).run(id, feedId);
    return id;
}

function linkConversationToFeed(conversationId, feedId) {
    db.prepare('UPDATE feed_conversations SET feed_id = ? WHERE id = ?').run(feedId, conversationId);
}

function addFeedConversationMessage(conversationId, role, content) {
    const id = uuidv4();
    db.prepare(`
        INSERT INTO feed_conversation_messages (id, conversation_id, role, content)
        VALUES (?, ?, ?, ?)
    `).run(id, conversationId, role, content);
    return id;
}

function getFeedConversation(conversationId) {
    const conv = db.prepare('SELECT * FROM feed_conversations WHERE id = ?').get(conversationId);
    if (!conv) return null;

    const messages = db.prepare(`
        SELECT * FROM feed_conversation_messages
        WHERE conversation_id = ?
        ORDER BY created_at ASC
    `).all(conversationId);

    return { ...conv, messages };
}

function getFeedConversationByFeedId(feedId) {
    const conv = db.prepare('SELECT * FROM feed_conversations WHERE feed_id = ? ORDER BY created_at DESC LIMIT 1').get(feedId);
    if (!conv) return null;
    return getFeedConversation(conv.id);
}

// ============================================
// Migration helper
// ============================================

function migrateFeeds(localStorageFeeds) {
    const results = [];
    for (const feed of localStorageFeeds) {
        try {
            const created = createFeed(feed);
            results.push({ id: feed.id, success: true });
        } catch (error) {
            results.push({ id: feed.id, success: false, error: error.message });
        }
    }
    return results;
}

module.exports = {
    db,
    // Thread operations
    createThread,
    getThread,
    listThreads,
    deleteThread,
    updateThreadTitle,
    addMessage,
    getMessages,
    // Feed operations
    createFeed,
    getFeed,
    listFeeds,
    updateFeed,
    deleteFeed,
    toggleFeedPin,
    // Feed conversation operations
    createFeedConversation,
    linkConversationToFeed,
    addFeedConversationMessage,
    getFeedConversation,
    getFeedConversationByFeedId,
    // Migration
    migrateFeeds
};
