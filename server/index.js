require('dotenv').config();

const express = require('express');
const cors = require('cors');
const Anthropic = require('@anthropic-ai/sdk').default;
const db = require('./db');
const { DEEP_RESEARCH_PROMPT, getConversationPrompt, FEED_INTERVIEW_PROMPT } = require('./prompts');

const app = express();
const PORT = process.env.PORT || 3001;

// ============================================
// Feed Tool Definition for Agent
// ============================================

const FEED_TOOLS = [{
    name: "create_feed",
    description: "Create a new news feed with the specified configuration. Call this when you have gathered enough information from the user and they've confirmed (or not objected to) the proposed configuration.",
    input_schema: {
        type: "object",
        properties: {
            name: {
                type: "string",
                description: "Short descriptive feed name (e.g., 'AI Research', 'Global Defense')"
            },
            color: {
                type: "string",
                description: "Hex color code for the feed card"
            },
            sources: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        preset: {
                            type: "string",
                            enum: ["tech", "world", "finance", "defense", "science", "ai"],
                            description: "Source category preset"
                        }
                    },
                    required: ["preset"]
                },
                description: "Array of source presets to include"
            },
            filters: {
                type: "object",
                properties: {
                    includeKeywords: {
                        type: "array",
                        items: { type: "string" },
                        description: "Keywords that MUST appear (empty = show all)"
                    },
                    excludeKeywords: {
                        type: "array",
                        items: { type: "string" },
                        description: "Keywords to filter out"
                    },
                    maxAge: {
                        type: "number",
                        description: "Max article age in hours (0 = no limit)"
                    }
                }
            },
            display: {
                type: "object",
                properties: {
                    refreshInterval: { type: "number" },
                    density: { type: "string", enum: ["compact", "normal", "expanded"] },
                    maxItems: { type: "number" }
                }
            },
            reasoning: {
                type: "string",
                description: "Brief explanation of why this configuration fits the user's needs"
            }
        },
        required: ["name", "sources"]
    }
}];

// ============================================
// Source Presets
// ============================================

const SOURCE_PRESETS = {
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

function expandPresetSources(sources) {
    const expanded = [];
    for (const source of sources) {
        if (source.preset && SOURCE_PRESETS[source.preset]) {
            expanded.push(...SOURCE_PRESETS[source.preset]);
        }
    }
    return expanded;
}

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

// ============================================
// Feed CRUD Endpoints
// ============================================

// List all feeds
app.get('/api/feeds', (req, res) => {
    try {
        const feeds = db.listFeeds();
        res.json(feeds);
    } catch (error) {
        console.error('Error listing feeds:', error);
        res.status(500).json({ error: 'Failed to list feeds' });
    }
});

// Get single feed
app.get('/api/feeds/:id', (req, res) => {
    try {
        const feed = db.getFeed(req.params.id);
        if (!feed) {
            return res.status(404).json({ error: 'Feed not found' });
        }
        res.json(feed);
    } catch (error) {
        console.error('Error getting feed:', error);
        res.status(500).json({ error: 'Failed to get feed' });
    }
});

// Create feed
app.post('/api/feeds', (req, res) => {
    try {
        const feedData = req.body;

        // If conversationId provided, link it to the feed after creation
        const conversationId = feedData.conversationId;
        delete feedData.conversationId;

        const feed = db.createFeed(feedData);

        if (conversationId) {
            db.linkConversationToFeed(conversationId, feed.id);
        }

        res.status(201).json(feed);
    } catch (error) {
        console.error('Error creating feed:', error);
        res.status(500).json({ error: 'Failed to create feed' });
    }
});

// Update feed
app.put('/api/feeds/:id', (req, res) => {
    try {
        const feed = db.updateFeed(req.params.id, req.body);
        if (!feed) {
            return res.status(404).json({ error: 'Feed not found' });
        }
        res.json(feed);
    } catch (error) {
        console.error('Error updating feed:', error);
        res.status(500).json({ error: 'Failed to update feed' });
    }
});

// Delete feed
app.delete('/api/feeds/:id', (req, res) => {
    try {
        db.deleteFeed(req.params.id);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting feed:', error);
        res.status(500).json({ error: error.message || 'Failed to delete feed' });
    }
});

// Toggle feed pin
app.post('/api/feeds/:id/toggle-pin', (req, res) => {
    try {
        const feed = db.toggleFeedPin(req.params.id);
        if (!feed) {
            return res.status(404).json({ error: 'Feed not found' });
        }
        res.json(feed);
    } catch (error) {
        console.error('Error toggling feed pin:', error);
        res.status(500).json({ error: 'Failed to toggle feed pin' });
    }
});

// ============================================
// Feed Interview Endpoint (SSE Streaming with Tool Calling)
// ============================================

// Feed creation interview with tool calling
app.post('/api/feeds/interview', async (req, res) => {
    const { conversationId, message } = req.body;

    // Set up SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    try {
        // Create or get conversation
        let currentConvId = conversationId;
        if (!currentConvId) {
            currentConvId = db.createFeedConversation(null);
            res.write(`event: conversation\ndata: ${JSON.stringify({ conversationId: currentConvId })}\n\n`);
        }

        // Save user message
        db.addFeedConversationMessage(currentConvId, 'user', message);

        // Get conversation history
        const conversation = db.getFeedConversation(currentConvId);
        const messages = conversation.messages.map(m => ({
            role: m.role,
            content: m.content
        }));

        console.log('Starting feed interview with tools, conversation:', currentConvId);

        // Use streaming with tool support
        let fullResponse = '';
        let currentToolUse = null;
        let toolInputBuffer = '';

        const stream = await anthropic.messages.stream({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 2048,
            system: FEED_INTERVIEW_PROMPT,
            messages: messages,
            tools: FEED_TOOLS
        });

        stream.on('text', (text) => {
            fullResponse += text;
            res.write(`event: content\ndata: ${JSON.stringify({ delta: text })}\n\n`);
        });

        stream.on('contentBlock', (block) => {
            if (block.type === 'tool_use') {
                console.log('Tool use block:', block.name);
                currentToolUse = {
                    id: block.id,
                    name: block.name,
                    input: block.input
                };

                // Execute the tool
                if (currentToolUse.name === 'create_feed') {
                    try {
                        const config = currentToolUse.input;
                        console.log('Creating feed with config:', JSON.stringify(config, null, 2));

                        const expandedSources = expandPresetSources(config.sources || []);

                        const feedData = {
                            name: config.name,
                            color: config.color || '#00ff88',
                            description: config.reasoning || '',
                            sources: expandedSources,
                            filters: config.filters || {},
                            display: config.display || {}
                        };

                        const feed = db.createFeed(feedData);
                        db.linkConversationToFeed(currentConvId, feed.id);

                        console.log('Feed created:', feed.id, feed.name);

                        // Send feed created event
                        res.write(`event: feedCreated\ndata: ${JSON.stringify({ feed })}\n\n`);
                    } catch (toolError) {
                        console.error('Error executing create_feed tool:', toolError);
                        res.write(`event: error\ndata: ${JSON.stringify({ error: 'Failed to create feed: ' + toolError.message })}\n\n`);
                    }
                }
            }
        });

        stream.on('error', (error) => {
            console.error('Interview stream error:', error);
            res.write(`event: error\ndata: ${JSON.stringify({ error: error.message })}\n\n`);
        });

        stream.on('end', () => {
            console.log('Interview stream ended. Response length:', fullResponse.length);

            // Save assistant response (text portion only)
            if (fullResponse) {
                db.addFeedConversationMessage(currentConvId, 'assistant', fullResponse);
            }

            res.write(`event: done\ndata: ${JSON.stringify({ conversationId: currentConvId })}\n\n`);
            res.end();
        });

    } catch (error) {
        console.error('Interview error:', error);
        res.write(`event: error\ndata: ${JSON.stringify({ error: error.message })}\n\n`);
        res.end();
    }
});

// Get feed conversation
app.get('/api/feeds/:id/conversation', (req, res) => {
    try {
        const conversation = db.getFeedConversationByFeedId(req.params.id);
        if (!conversation) {
            return res.status(404).json({ error: 'Conversation not found' });
        }
        res.json(conversation);
    } catch (error) {
        console.error('Error getting feed conversation:', error);
        res.status(500).json({ error: 'Failed to get conversation' });
    }
});

// ============================================
// Migration Endpoint
// ============================================

app.post('/api/feeds/migrate', (req, res) => {
    try {
        const { feeds } = req.body;
        if (!feeds || !Array.isArray(feeds)) {
            return res.status(400).json({ error: 'feeds array required' });
        }

        const results = db.migrateFeeds(feeds);
        res.json({ results });
    } catch (error) {
        console.error('Error migrating feeds:', error);
        res.status(500).json({ error: 'Failed to migrate feeds' });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`Research server running on http://localhost:${PORT}`);
    console.log('API endpoints:');
    console.log('  GET    /api/health');
    console.log('  GET    /api/threads');
    console.log('  GET    /api/threads/:id');
    console.log('  DELETE /api/threads/:id');
    console.log('  POST   /api/research');
    console.log('  GET    /api/feeds');
    console.log('  GET    /api/feeds/:id');
    console.log('  POST   /api/feeds');
    console.log('  PUT    /api/feeds/:id');
    console.log('  DELETE /api/feeds/:id');
    console.log('  POST   /api/feeds/:id/toggle-pin');
    console.log('  POST   /api/feeds/interview');
    console.log('  GET    /api/feeds/:id/conversation');
    console.log('  POST   /api/feeds/migrate');
});
