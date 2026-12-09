import test from 'node:test';
import assert from 'node:assert/strict';
import { scrubFileEntries, scrubSecrets } from '../utils/secretScrubber.js';

test('scrubSecrets masks GitHub PATs, Gemini/OpenAI keys, AWS keys, JWTs, and Bearer tokens', () => {
  const raw = [
    'const gh = "ghp_1234567890abcdefghijklmnop";',
    'const fineGh = "github_pat_11ABCDEFGH0123456789_abcdef";',
    'const gemini = "AIzaSyD-ExampleKey12345678901234567890";',
    'const openai = "sk-proj-abc1234567890xyz9876543210";',
    'const aws = "AKIAIOSFODNN7EXAMPLE";',
    'const auth = "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiIxMjMifQ.signature12345";',
  ].join('\n');

  const scrubbed = scrubSecrets(raw);
  assert.doesNotMatch(scrubbed, /ghp_1234/);
  assert.doesNotMatch(scrubbed, /github_pat_/);
  assert.doesNotMatch(scrubbed, /AIzaSyD/);
  assert.doesNotMatch(scrubbed, /sk-proj-/);
  assert.doesNotMatch(scrubbed, /AKIAIOSFODNN7EXAMPLE/);
  assert.doesNotMatch(scrubbed, /eyJhbGciOi/);
  assert.match(scrubbed, /\[REDACTED_SECRET\]/);
});

test('scrubSecrets masks credentials inside MongoDB and Redis URIs while preserving protocol and host', () => {
  const raw = [
    'MONGODB_URI=mongodb+srv://adminUser:superSecretPass123@cluster0.example.mongodb.net/docsync',
    'REDIS_URL=rediss://default:myRedisSecretToken99@my-redis.upstash.io:6379',
  ].join('\n');

  const scrubbed = scrubSecrets(raw);
  assert.doesNotMatch(scrubbed, /superSecretPass123/);
  assert.doesNotMatch(scrubbed, /myRedisSecretToken99/);
  assert.match(scrubbed, /mongodb\+srv:\/\/\[REDACTED_SECRET\]@cluster0\.example\.mongodb\.net/);
  assert.match(scrubbed, /rediss:\/\/\[REDACTED_SECRET\]@my-redis\.upstash\.io:6379/);
});

test('scrubSecrets masks PEM private keys and .env assignments but keeps code references and placeholders', () => {
  const raw = [
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAtest\n-----END RSA PRIVATE KEY-----',
    '+AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    'JWT_SECRET=real-production-jwt-secret-value',
    'GEMINI_API_KEY=your-gemini-api-key',
    'const s = process.env.JWT_SECRET;',
  ].join('\n');

  const scrubbed = scrubSecrets(raw);
  assert.doesNotMatch(scrubbed, /MIIEowIBAAKCAQEAtest/);
  assert.doesNotMatch(scrubbed, /wJalrXUtnFEMI/);
  assert.doesNotMatch(scrubbed, /real-production-jwt-secret-value/);
  assert.match(scrubbed, /GEMINI_API_KEY=your-gemini-api-key/);
  assert.match(scrubbed, /process\.env\.JWT_SECRET/);
});

test('scrubFileEntries masks secrets inside both patch and content fields', () => {
  const files = scrubFileEntries([
    {
      filename: 'server/config.js',
      patch: '+const key = "sk-live-secret999999999999999999";',
    },
    {
      filename: '.env.example',
      content: 'DB_PASSWORD=actual_leaked_password_123',
    },
  ]);

  assert.doesNotMatch(files[0].patch, /sk-live-secret/);
  assert.match(files[0].patch, /\[REDACTED_SECRET\]/);
  assert.doesNotMatch(files[1].content, /actual_leaked_password_123/);
  assert.match(files[1].content, /DB_PASSWORD=\[REDACTED_SECRET\]/);
});
