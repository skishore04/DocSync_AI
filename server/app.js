import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { getRedisClient } from './config/redis.js';
import authRoutes from './routes/auth.js';
import repoRoutes from './routes/repos.js';
import jobRoutes from './routes/jobs.js';
import { githubWebhookHandler, simulateRouter } from './routes/webhooks.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.clientUrl
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  // IMPORTANT: GitHub webhook MUST parse raw Buffer BEFORE express.json/urlencoded for HMAC-SHA256 verification
  app.post(
    '/api/webhooks/github',
    express.raw({
      type: ['application/json', 'application/*+json', 'application/x-www-form-urlencoded'],
      limit: '5mb',
    }),
    githubWebhookHandler
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.nodeEnv === 'test',
    message: { error: 'Too many authentication attempts. Please try again later.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.nodeEnv === 'test',
    message: { error: 'API rate limit exceeded. Please slow down requests.' },
  });

  app.get('/api/health', async (_req, res) => {
    const mongoReady = mongoose.connection.readyState === 1;
    let redisReady = false;

    try {
      const redis = getRedisClient();
      const pong = await Promise.race([
        redis.ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1000)),
      ]);
      redisReady = pong === 'PONG';
    } catch {
      redisReady = false;
    }

    const healthy = mongoReady && redisReady;
    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      service: 'docsync-ai-server',
      services: {
        mongodb: mongoReady ? 'connected' : 'disconnected',
        redis: redisReady ? 'connected' : 'disconnected',
      },
      ai: {
        geminiConfigured: Boolean(env.geminiApiKey),
        geminiModel: env.geminiModel,
        openaiConfigured: Boolean(env.openaiApiKey),
        openaiModel: env.openaiModel,
        demoFallbackEnabled: env.allowDemoAiFallback,
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/repos', apiLimiter, repoRoutes);
  app.use('/api/jobs', apiLimiter, jobRoutes);
  app.use('/api/webhooks', apiLimiter, simulateRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
