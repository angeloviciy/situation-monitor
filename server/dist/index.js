"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const routes_1 = require("./routes");
const postgres_1 = require("./db/postgres");
const redis_1 = require("./db/redis");
const app = (0, express_1.default)();
const PORT = process.env.PORT || 3002;
// Middleware
app.use((0, cors_1.default)());
app.use(express_1.default.json());
// Request logging
app.use((req, _res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
});
// Health check
app.get('/api/v1/health', async (_req, res) => {
    const health = {
        status: 'ok',
        timestamp: new Date().toISOString(),
        services: {
            postgres: 'unknown',
            redis: 'unknown',
        },
    };
    // Check Postgres
    try {
        const pool = (0, postgres_1.getPool)();
        await pool.query('SELECT 1');
        health.services.postgres = 'healthy';
    }
    catch (error) {
        health.services.postgres = 'unhealthy';
        health.status = 'degraded';
    }
    // Check Redis
    try {
        const redisHealthy = await (0, redis_1.isRedisHealthy)();
        health.services.redis = redisHealthy ? 'healthy' : 'unhealthy';
        if (!redisHealthy)
            health.status = 'degraded';
    }
    catch (error) {
        health.services.redis = 'unhealthy';
        health.status = 'degraded';
    }
    const statusCode = health.status === 'ok' ? 200 : 503;
    res.status(statusCode).json(health);
});
// API Routes
app.use('/api/v1/feeds', routes_1.feedsRouter);
app.use('/api/v1/sources', routes_1.sourcesRouter);
app.use('/api/v1/debug', routes_1.debugRouter);
// Legacy research endpoint proxy (forwards to existing server on 3001)
// This allows the feed engine to coexist with the existing server during migration
app.all('/api/research', async (req, res) => {
    try {
        const response = await fetch(`http://localhost:3001/api/research`, {
            method: req.method,
            headers: {
                'Content-Type': 'application/json',
            },
            body: req.method !== 'GET' ? JSON.stringify(req.body) : undefined,
        });
        // Stream the SSE response
        res.setHeader('Content-Type', response.headers.get('content-type') || 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        if (response.body) {
            const reader = response.body.getReader();
            const pump = async () => {
                const { done, value } = await reader.read();
                if (done) {
                    res.end();
                    return;
                }
                res.write(value);
                return pump();
            };
            await pump();
        }
        else {
            res.status(response.status).json(await response.json());
        }
    }
    catch (error) {
        console.error('[Proxy] Error forwarding to research API:', error);
        res.status(502).json({ error: 'Research API unavailable' });
    }
});
// 404 handler
app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
});
// Error handler
app.use((err, _req, res, _next) => {
    console.error('[Error]', err);
    res.status(500).json({ error: 'Internal server error' });
});
// Graceful shutdown
const shutdown = async () => {
    console.log('\n[Server] Shutting down...');
    try {
        await (0, postgres_1.closePool)();
        console.log('[Server] Postgres connection closed');
    }
    catch (error) {
        console.error('[Server] Error closing Postgres:', error);
    }
    try {
        await (0, redis_1.closeRedis)();
        console.log('[Server] Redis connection closed');
    }
    catch (error) {
        console.error('[Server] Error closing Redis:', error);
    }
    process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
// Start server
app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════════════════════════════╗
║                    SITUATION MONITOR                           ║
║                     Feed Engine v0.1                           ║
╠════════════════════════════════════════════════════════════════╣
║  Server running on: http://localhost:${PORT}                      ║
║  Health check:      http://localhost:${PORT}/api/v1/health        ║
╠════════════════════════════════════════════════════════════════╣
║  API Endpoints:                                                ║
║    GET  /api/v1/feeds              List all feeds              ║
║    POST /api/v1/feeds              Create a feed               ║
║    GET  /api/v1/feeds/:id          Get feed details            ║
║    GET  /api/v1/feeds/:id/items    Get feed items              ║
║    POST /api/v1/feeds/:id/refresh  Refresh feed                ║
║    POST /api/v1/sources/preview    Preview source              ║
║    POST /api/v1/sources/validate   Validate source             ║
║    GET  /api/v1/debug/filter-log/:id   Get filter log          ║
╚════════════════════════════════════════════════════════════════╝
  `);
    // Initialize connections
    try {
        (0, postgres_1.getPool)();
        console.log('[Server] Postgres pool initialized');
    }
    catch (error) {
        console.warn('[Server] Postgres connection failed:', error);
    }
    try {
        (0, redis_1.getRedis)();
        console.log('[Server] Redis client initialized');
    }
    catch (error) {
        console.warn('[Server] Redis connection failed:', error);
    }
});
exports.default = app;
//# sourceMappingURL=index.js.map