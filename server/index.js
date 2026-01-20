require('dotenv').config();

const express = require('express');
const cors = require('cors');
const Anthropic = require('@anthropic-ai/sdk').default;
const db = require('./db');
const { DEEP_RESEARCH_PROMPT, getConversationPrompt } = require('./prompts');

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize Anthropic client
const anthropic = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY
});

// Middleware
app.use(cors());
app.use(express.json());

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
});

// List threads
app.get('/api/threads', (req, res) => {
    try {
        const threads = db.listThreads();
        res.json(threads);
    } catch (error) {
        console.error('Error listing threads:', error);
        res.status(500).json({ error: 'Failed to list threads' });
    }
});

// Get thread with messages
app.get('/api/threads/:id', (req, res) => {
    try {
        const thread = db.getThread(req.params.id);
        if (!thread) {
            return res.status(404).json({ error: 'Thread not found' });
        }
        res.json(thread);
    } catch (error) {
        console.error('Error getting thread:', error);
        res.status(500).json({ error: 'Failed to get thread' });
    }
});

// Delete thread
app.delete('/api/threads/:id', (req, res) => {
    try {
        db.deleteThread(req.params.id);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting thread:', error);
        res.status(500).json({ error: 'Failed to delete thread' });
    }
});

// Main research endpoint with SSE streaming
app.post('/api/research', async (req, res) => {
    const { threadId, contextItem, message, mode } = req.body;

    // Set up SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    try {
        // Create or get thread
        let currentThreadId = threadId;
        if (!currentThreadId) {
            currentThreadId = db.createThread(contextItem);
            res.write(`event: thread\ndata: ${JSON.stringify({ threadId: currentThreadId })}\n\n`);
        }

        // Build user message
        let userMessage = message;
        if (mode === 'deep' && contextItem) {
            userMessage = `Research this article and provide a comprehensive intelligence briefing:

Title: ${contextItem.title}
Source: ${contextItem.source}
Link: ${contextItem.link}

${message || 'Provide a full analysis.'}`;
        }

        // Save user message
        db.addMessage(currentThreadId, 'user', userMessage);

        // Get conversation history
        const thread = db.getThread(currentThreadId);
        const messages = thread.messages.map(m => ({
            role: m.role,
            content: m.content
        }));

        // Choose system prompt
        const systemPrompt = mode === 'deep'
            ? DEEP_RESEARCH_PROMPT
            : getConversationPrompt(contextItem || {
                title: thread.context_title,
                link: thread.context_link,
                source: thread.context_source
            });

        // Stream from Claude with web search tool
        let fullResponse = '';

        console.log('Starting Claude request with mode:', mode);
        console.log('Using web_search tool');

        const stream = anthropic.messages.stream({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 8192,
            system: systemPrompt,
            messages: messages,
            tools: [{
                type: 'web_search_20250305',
                name: 'web_search',
                max_uses: 5
            }]
        });

        stream.on('text', (text) => {
            fullResponse += text;
            res.write(`event: content\ndata: ${JSON.stringify({ delta: text })}\n\n`);
        });

        // Log all events to see what's happening
        stream.on('message', (message) => {
            console.log('Message event:', JSON.stringify(message, null, 2));
        });

        stream.on('contentBlock', (block) => {
            console.log('Content block:', block.type);
            if (block.type === 'tool_use') {
                console.log('Tool use detected:', block.name);
                res.write(`event: status\ndata: ${JSON.stringify({ status: 'Searching the web...' })}\n\n`);
            }
        });

        stream.on('error', (error) => {
            console.error('Stream error:', error);
            res.write(`event: error\ndata: ${JSON.stringify({ error: error.message })}\n\n`);
        });

        stream.on('end', () => {
            console.log('Stream ended. Response length:', fullResponse.length);
            // Save assistant response
            if (fullResponse) {
                db.addMessage(currentThreadId, 'assistant', fullResponse);
            }
            res.write(`event: done\ndata: ${JSON.stringify({ threadId: currentThreadId })}\n\n`);
            res.end();
        });

    } catch (error) {
        console.error('Research error:', error);
        res.write(`event: error\ndata: ${JSON.stringify({ error: error.message })}\n\n`);
        res.end();
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`Research server running on http://localhost:${PORT}`);
    console.log('API endpoints:');
    console.log('  GET  /api/health');
    console.log('  GET  /api/threads');
    console.log('  GET  /api/threads/:id');
    console.log('  DELETE /api/threads/:id');
    console.log('  POST /api/research');
});
