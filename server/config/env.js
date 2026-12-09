import dotenv from 'dotenv';

dotenv.config();

const parseIntEnv = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  port: parseIntEnv(process.env.PORT, 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  publicWebhookBaseUrl:
    process.env.PUBLIC_WEBHOOK_BASE_URL || `http://localhost:${parseIntEnv(process.env.PORT, 5000)}`,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/docsync',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  jwtSecret: process.env.JWT_SECRET || 'docsync-dev-jwt-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  tokenEncryptionKey:
    process.env.TOKEN_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    'docsync-dev-encryption-key-change-in-production',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  allowDemoAiFallback: process.env.ALLOW_DEMO_AI_FALLBACK !== 'false',
  githubToken: process.env.GITHUB_TOKEN || '',
  workerConcurrency: parseIntEnv(process.env.WORKER_CONCURRENCY, 3),
  workerRateLimitMax: parseIntEnv(process.env.WORKER_RATE_LIMIT_MAX, 15),
  workerRateLimitDurationMs: parseIntEnv(process.env.WORKER_RATE_LIMIT_DURATION_MS, 60000),
  bullmqAttempts: parseIntEnv(process.env.BULLMQ_ATTEMPTS, 3),
  bullmqBackoffMs: parseIntEnv(process.env.BULLMQ_BACKOFF_MS, 2000),
  runWorkerInProcess: process.env.RUN_WORKER !== 'false',
};
