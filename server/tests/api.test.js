import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app.js';

test('POST /api/webhooks/github rejects requests missing X-Hub-Signature-256 with 401', async () => {
  const app = createApp();
  const res = await request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', 'push')
    .set('X-GitHub-Delivery', 'deliv-1')
    .send(JSON.stringify({ repository: { owner: { login: 'acme' }, name: 'demo' } }));

  assert.equal(res.status, 401);
  assert.match(res.body.error, /X-Hub-Signature-256/i);
});

test('Protected routes require Bearer authentication', async () => {
  const app = createApp();

  const reposRes = await request(app).get('/api/repos');
  assert.equal(reposRes.status, 401);

  const jobsRes = await request(app).get('/api/jobs');
  assert.equal(jobsRes.status, 401);

  const simRes = await request(app).post('/api/webhooks/simulate').send({ repoId: '123' });
  assert.equal(simRes.status, 401);

  const retryRes = await request(app).post('/api/jobs/123/retry');
  assert.equal(retryRes.status, 401);

  const mergeRes = await request(app).post('/api/jobs/123/merge-pr');
  assert.equal(mergeRes.status, 401);

  const bootstrapRes = await request(app).post('/api/repos/123/bootstrap');
  assert.equal(bootstrapRes.status, 401);
});

test('GET /api/health responds with structured JSON telemetry', async () => {
  const app = createApp();
  const res = await request(app).get('/api/health');
  assert.ok([200, 503].includes(res.status));
  assert.equal(res.body.service, 'docsync-ai-server');
  assert.ok('mongodb' in res.body.services);
  assert.ok('redis' in res.body.services);
  assert.ok('geminiConfigured' in res.body.ai);
  assert.ok('geminiModel' in res.body.ai);
});

test('Unknown routes return structured 404 JSON', async () => {
  const app = createApp();
  const res = await request(app).get('/api/does-not-exist');
  assert.equal(res.status, 404);
  assert.match(res.body.error, /Route not found/i);
});
