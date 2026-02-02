import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { feedsRouter, sourcesRouter, debugRouter, interviewRouter } from './routes';
import { getPool, closePool, initializeNewTables } from './db/postgres';
import { getRedis, isRedisHealthy, closeRedis, resetSessionProcessed } from './db/redis';
import { queueProcessor } from './queue/processor';

const app = express();
const PORT = process.env.FEED_ENGINE_PORT || 3002;

// Middleware
app.use(cors());
app.use(express.json());

// Request logging
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Health check
app.get('/api/v1/health', async (_req, res) => {
  const health: {
    status: string;
    timestamp: string;
    services: {
      postgres: string;
      redis: string;
    };
  } = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    services: {
      postgres: 'unknown',
      redis: 'unknown',
    },
  };

  // Check Postgres
  try {
    const pool = getPool();
    await pool.query('SELECT 1');
    health.services.postgres = 'healthy';
  } catch (error) {
    health.services.postgres = 'unhealthy';
    health.status = 'degraded';
  }

  // Check Redis
  try {
    const redisHealthy = await isRedisHealthy();
    health.services.redis = redisHealthy ? 'healthy' : 'unhealthy';
    if (!redisHealthy) health.status = 'degraded';
  } catch (error) {
    health.services.redis = 'unhealthy';
    health.status = 'degraded';
  }

  const statusCode = health.status === 'ok' ? 200 : 503;
  res.status(statusCode).json(health);
});

// API Routes
app.use('/api/v1/feeds', feedsRouter);
app.use('/api/v1/sources', sourcesRouter);
app.use('/api/v1/debug', debugRouter);
app.use('/api/v1/interview', interviewRouter);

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
    } else {
      res.status(response.status).json(await response.json());
    }
  } catch (error: any) {
    console.error('[Proxy] Error forwarding to research API:', error);
    res.status(502).json({ error: 'Research API unavailable' });
  }
});

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Graceful shutdown
const shutdown = async () => {
  console.log('\n[Server] Shutting down...');

  // Stop queue processor
  try {
    queueProcessor.stop();
    console.log('[Server] Queue processor stopped');
  } catch (error) {
    console.error('[Server] Error stopping queue processor:', error);
  }

  try {
    await closePool();
    console.log('[Server] Postgres connection closed');
  } catch (error) {
    console.error('[Server] Error closing Postgres:', error);
  }

  try {
    await closeRedis();
    console.log('[Server] Redis connection closed');
  } catch (error) {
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
║    POST /api/v1/interview/start        Start feed interview    ║
║    POST /api/v1/interview/:id/message  Send interview message  ║
╚════════════════════════════════════════════════════════════════╝
  `);

  // Initialize connections (async wrapper)
  (async () => {
    try {
      getPool();
      console.log('[Server] Postgres pool initialized');

      // Initialize new tables for AI-first pipeline
      await initializeNewTables();
    } catch (error) {
      console.warn('[Server] Postgres connection failed:', error);
    }

    try {
      getRedis();
      console.log('[Server] Redis client initialized');
    } catch (error) {
      console.warn('[Server] Redis connection failed:', error);
    }

    // Reset session counter on startup
    resetSessionProcessed();
    console.log('[Server] Session counter reset');

    // Start queue processor (processes items queued when AI was unavailable)
    queueProcessor.start(60000); // Check every 60 seconds
    console.log('[Server] Queue processor started');
  })();
});

export default app;
