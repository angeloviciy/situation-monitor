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

module.exports = {
    db,
    createThread,
    getThread,
    listThreads,
    deleteThread,
    updateThreadTitle,
    addMessage,
    getMessages
};
