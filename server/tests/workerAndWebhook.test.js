import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../app.js';
import { Repository } from '../models/Repository.js';
import { SyncJob } from '../models/SyncJob.js';
import { User } from '../models/User.js';
import { env } from '../config/env.js';
import { getRedisClient } from '../config/redis.js';
import { queueActions } from '../queues/docSyncQueue.js';
import { encryptSecret } from '../utils/crypto.js';
import { getEphemeralSimulationDocs } from '../utils/ephemeralDocStore.js';
import { processDocSyncJob } from '../workers/docSyncWorker.js';
import { getSimulationScenario } from '../utils/simulationScenarios.js';

function signGitHubPayload(bodyString, secret) {
  return (
    'sha256=' +
    crypto.createHmac('sha256', secret).update(Buffer.from(bodyString, 'utf8')).digest('hex')
  );
}

test('POST /api/webhooks/github verifies HMAC signature on ping and rejects bad secret', async (t) => {
  const secret = 'test-webhook-secret-123456';
  const findMock = t.mock.method(Repository, 'find', async () => [
    {
      _id: 'repo-1',
      owner: 'acme',
      repoName: 'docs-demo',
      webhookSecret: secret,
      isActive: true,
    },
  ]);

  const app = createApp();
  const payload = JSON.stringify({
    zen: 'Keep it logically awesome.',
    repository: { owner: { login: 'acme' }, name: 'docs-demo' },
  });

  const invalidRes = await request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', 'ping')
    .set('X-GitHub-Delivery', 'deliv-ping-1')
    .set('X-Hub-Signature-256', signGitHubPayload(payload, 'wrong-secret'))
    .send(payload);

  assert.equal(invalidRes.status, 401);

  const validRes = await request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', 'ping')
    .set('X-GitHub-Delivery', 'deliv-ping-2')
    .set('X-Hub-Signature-256', signGitHubPayload(payload, secret))
    .send(payload);

  assert.equal(validRes.status, 200);
  assert.equal(validRes.body.ok, true);
  assert.equal(findMock.mock.callCount(), 2);
});

test('POST /api/webhooks/github accepts application/x-www-form-urlencoded payloads', async (t) => {
  const secret = 'test-form-webhook-secret';
  t.mock.method(Repository, 'find', async () => [
    {
      _id: 'repo-1',
      owner: 'acme',
      repoName: 'docs-demo',
      webhookSecret: secret,
      isActive: true,
    },
  ]);

  const app = createApp();
  const jsonPayload = JSON.stringify({
    zen: 'Keep it logically awesome.',
    repository: { owner: { login: 'acme' }, name: 'docs-demo' },
  });
  const formBody = new URLSearchParams({ payload: jsonPayload }).toString();

  const res = await request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/x-www-form-urlencoded')
    .set('X-GitHub-Event', 'ping')
    .set('X-GitHub-Delivery', 'deliv-form-ping-1')
    .set('X-Hub-Signature-256', signGitHubPayload(formBody, secret))
    .send(formBody);

  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('POST /api/webhooks/github returns 200 duplicate when deliveryId was already processed', async (t) => {
  const secret = 'test-webhook-secret-999';
  t.mock.method(Repository, 'find', async () => [
    {
      _id: 'repo-1',
      owner: 'acme',
      repoName: 'docs-demo',
      webhookSecret: secret,
      isActive: true,
    },
  ]);
  t.mock.method(SyncJob, 'findOne', async () => ({ _id: 'existing-job-1' }));

  const app = createApp();
  const payload = JSON.stringify({
    ref: 'refs/heads/main',
    after: 'abcdef123456',
    repository: { owner: { login: 'acme' }, name: 'docs-demo', default_branch: 'main' },
  });

  const res = await request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', 'push')
    .set('X-GitHub-Delivery', 'deliv-dup-1')
    .set('X-Hub-Signature-256', signGitHubPayload(payload, secret))
    .send(payload);

  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'duplicate');
  assert.equal(res.body.jobId, 'existing-job-1');
});

test('processDocSyncJob marks noise-only commits as SKIPPED_NOISE', async (t) => {
  const fakeSyncJob = {
    _id: 'job-noise-1',
    commitMessage: 'chore: css & lockfile',
    author: 'dev',
    status: 'QUEUED',
    async save() {
      return this;
    },
  };
  const fakeRepo = {
    _id: 'repo-1',
    userId: 'user-1',
    owner: 'acme',
    repoName: 'billing-api',
    defaultBranch: 'main',
    targetDocPath: 'README.md',
    async save() {
      return this;
    },
  };

  t.mock.method(SyncJob, 'findById', async () => fakeSyncJob);
  t.mock.method(Repository, 'findById', async () => fakeRepo);
  t.mock.method(User, 'findById', () => ({ select: async () => null }));

  const noiseScenario = getSimulationScenario('noise-only', fakeRepo);
  const result = await processDocSyncJob({
    data: {
      syncJobId: 'job-noise-1',
      repoId: 'repo-1',
      commitSha: noiseScenario.commitSha,
      eventType: 'simulation',
      simulation: {
        scenario: 'noise-only',
        files: noiseScenario.files,
        fallbackOriginalDoc: noiseScenario.fallbackOriginalDoc,
      },
    },
  });

  assert.equal(result.status, 'SKIPPED_NOISE');
  assert.equal(fakeSyncJob.status, 'SKIPPED_NOISE');
  assert.equal(fakeSyncJob.driftScore, 0);
  assert.equal(fakeSyncJob.ignoredFiles.length, 4);
});

test('processDocSyncJob processes simulated diff into PR_OPEN with zero MongoDB doc retention', async (t) => {
  const fakeSyncJob = {
    _id: 'job-comp-1',
    commitMessage: 'feat: add analytics routes',
    author: 'dev',
    status: 'QUEUED',
    async save() {
      return this;
    },
  };
  const fakeRepo = {
    _id: 'repo-1',
    userId: 'user-1',
    owner: 'acme',
    repoName: 'billing-api',
    defaultBranch: 'main',
    targetDocPath: 'documentations/PROJECT_DOCS.md',
    async save() {
      return this;
    },
  };

  t.mock.method(SyncJob, 'findById', async () => fakeSyncJob);
  t.mock.method(Repository, 'findById', async () => fakeRepo);
  t.mock.method(User, 'findById', () => ({ select: async () => null }));

  const routeScenario = getSimulationScenario('new-express-route', fakeRepo);
  const result = await processDocSyncJob({
    data: {
      syncJobId: 'job-comp-1',
      repoId: 'repo-1',
      commitSha: routeScenario.commitSha,
      eventType: 'simulation',
      simulation: {
        scenario: 'new-express-route',
        files: routeScenario.files,
        fallbackOriginalDoc: routeScenario.fallbackOriginalDoc,
      },
    },
  });

  assert.equal(result.status, 'PR_OPEN');
  assert.equal(fakeSyncJob.status, 'PR_OPEN');
  assert.equal(fakeSyncJob.originalDoc, undefined);
  assert.equal(fakeSyncJob.suggestedDoc, undefined);
  assert.ok(fakeSyncJob.driftScore > 0);
  assert.deepEqual(fakeSyncJob.changedFiles, ['src/routes/analytics.js']);
  assert.deepEqual(fakeSyncJob.ignoredFiles, ['src/styles/app.css']);

  const simDocs = await getEphemeralSimulationDocs('job-comp-1');
  assert.match(simDocs.suggestedDoc, /\/api\/v1\/analytics\/usage/);
});

test('Zero-Data-Retention schema invariant: SyncJob excludes doc bodies and Repository defaults to documentations/PROJECT_DOCS.md', () => {
  assert.equal('originalDoc' in SyncJob.schema.paths, false);
  assert.equal('suggestedDoc' in SyncJob.schema.paths, false);
  assert.ok('jobType' in SyncJob.schema.paths);
  assert.ok('branchName' in SyncJob.schema.paths);
  assert.equal(Repository.schema.paths.targetDocPath.defaultValue, 'documentations/PROJECT_DOCS.md');
});

function mockProjectDocumentationPart(options) {
  const prompt = JSON.parse(options.body).messages[1].content;
  return Array.from(prompt.matchAll(/^## (.+)$/gm), ([, heading]) =>
    `## ${heading}\n\nDetails from the billing API source files.`
  ).join('\n\n');
}

test('processDocSyncJob executes INIT_DOCS bootstrap and commits both .md and .html to a PR branch', async (t) => {
  const prevGeminiKey = env.geminiApiKey;
  env.geminiApiKey = '';

  const fakeSyncJob = {
    _id: 'job-init-1',
    jobType: 'INIT_DOCS',
    commitSha: 'HEAD',
    commitMessage: 'Bootstrap initial docs',
    author: 'dev',
    status: 'QUEUED',
    async save() {
      return this;
    },
  };
  const fakeRepo = {
    _id: 'repo-1',
    userId: 'user-1',
    owner: 'acme',
    repoName: 'billing-api',
    defaultBranch: 'main',
    targetDocPath: 'documentations/PROJECT_DOCS.md',
    async save() {
      return this;
    },
  };
  const fakeUser = {
    _id: 'user-1',
    githubAccessToken: encryptSecret('ghp_test_token_123'),
    openaiApiKey: encryptSecret('sk-test-openai-key'),
    openaiModel: 'gpt-4o-mini',
  };

  t.mock.method(SyncJob, 'findById', async () => fakeSyncJob);
  t.mock.method(Repository, 'findById', async () => fakeRepo);
  t.mock.method(User, 'findById', () => ({ select: async () => fakeUser }));

  let committedTreePaths = [];
  let committedFiles = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const u = decodeURIComponent(String(url));
    const method = (options.method || 'GET').toUpperCase();

    if (u === 'https://api.openai.com/v1/chat/completions') {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  driftScore: 100,
                  driftSummary: '- Documented billing API overview and endpoints',
                  updatedMarkdown: mockProjectDocumentationPart(options),
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (u.includes('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha-111' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/trees/base-sha-111')) {
      return new Response(
        JSON.stringify({
          truncated: false,
          tree: [
            { path: 'package.json', type: 'blob', size: 300 },
            { path: 'src/index.js', type: 'blob', size: 500 },
            { path: 'documentations/PROJECT_DOCS.md', type: 'blob', size: 100 },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/contents/package.json')) {
      return new Response(
        JSON.stringify({
          sha: 'pkg-sha',
          content: Buffer.from('{"name":"billing-api"}').toString('base64'),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/contents/src/index.js')) {
      return new Response(
        JSON.stringify({
          sha: 'idx-sha',
          content: Buffer.from('app.get("/health", ok);').toString('base64'),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/git/refs') && method === 'POST') {
      return new Response(JSON.stringify({ ref: 'refs/heads/docs/init-documentation-1' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/commits/base-sha-111') && method === 'GET') {
      return new Response(JSON.stringify({ sha: 'base-sha-111', tree: { sha: 'base-tree-111' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/trees') && method === 'POST') {
      const parsed = JSON.parse(options.body);
      committedTreePaths = parsed.tree.map((tEntry) => tEntry.path);
      committedFiles = parsed.tree;
      return new Response(JSON.stringify({ sha: 'new-tree-222' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/commits') && method === 'POST') {
      return new Response(JSON.stringify({ sha: 'new-commit-333' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/refs/heads/') && method === 'PATCH') {
      return new Response(JSON.stringify({ object: { sha: 'new-commit-333' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/pulls') && method === 'POST') {
      return new Response(
        JSON.stringify({
          number: 42,
          html_url: 'https://github.com/acme/billing-api/pull/42',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ message: `Unhandled URL: ${method} ${u}` }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  try {
    const result = await processDocSyncJob({
      data: {
        syncJobId: 'job-init-1',
        repoId: 'repo-1',
        commitSha: 'HEAD',
        jobType: 'INIT_DOCS',
        eventType: 'bootstrap',
      },
    });

    assert.equal(result.status, 'PR_OPEN');
    assert.equal(result.jobType, 'INIT_DOCS');
    assert.equal(fakeSyncJob.status, 'PR_OPEN');
    assert.equal(fakeSyncJob.driftScore, 100);
    assert.equal(fakeSyncJob.prNumber, 42);
    assert.equal(fakeSyncJob.prUrl, 'https://github.com/acme/billing-api/pull/42');
    assert.ok(fakeSyncJob.branchName.startsWith('docs/init-documentation-'));
    assert.equal(fakeSyncJob.originalDoc, undefined);
    assert.equal(fakeSyncJob.suggestedDoc, undefined);
    assert.match(committedFiles[0].content, /## Project overview[\s\S]*## Contents[\s\S]*## System architecture[\s\S]*## How it works end to end/);
    assert.match(committedFiles[1].content, /href="#how-it-works-end-to-end"[\s\S]*id="how-it-works-end-to-end"/);
    assert.deepEqual(committedTreePaths, [
      'documentations/PROJECT_DOCS.md',
      'documentations/PROJECT_DOCS.html',
    ]);
  } finally {
    env.geminiApiKey = prevGeminiKey;
  }
});

test('processDocSyncJob COMMIT_SYNC falls back to INIT_DOCS when documentations/PROJECT_DOCS.md does not exist on defaultBranch', async (t) => {
  const prevGeminiKey = env.geminiApiKey;
  env.geminiApiKey = '';

  const fakeSyncJob = {
    _id: 'job-fallback-init-1',
    jobType: 'COMMIT_SYNC',
    commitSha: 'abc123456',
    commitMessage: 'feat: add billing route',
    author: 'dev',
    status: 'QUEUED',
    async save() {
      return this;
    },
  };
  const fakeRepo = {
    _id: 'repo-1',
    userId: 'user-1',
    owner: 'acme',
    repoName: 'billing-api',
    defaultBranch: 'main',
    targetDocPath: 'documentations/PROJECT_DOCS.md',
    async save() {
      return this;
    },
  };
  const fakeUser = {
    _id: 'user-1',
    githubAccessToken: encryptSecret('ghp_test_token_123'),
    openaiApiKey: encryptSecret('sk-test-openai-key'),
    openaiModel: 'gpt-4o-mini',
  };

  t.mock.method(SyncJob, 'findById', async () => fakeSyncJob);
  t.mock.method(Repository, 'findById', async () => fakeRepo);
  t.mock.method(User, 'findById', () => ({ select: async () => fakeUser }));

  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const u = decodeURIComponent(String(url));
    const method = (options.method || 'GET').toUpperCase();

    if (u === 'https://api.openai.com/v1/chat/completions') {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  driftScore: 100,
                  driftSummary: '- Initialized docs on fallback',
                  updatedMarkdown: mockProjectDocumentationPart(options),
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (u.includes('/commits/abc123456') && method === 'GET') {
      return new Response(
        JSON.stringify({
          sha: 'abc123456',
          commit: { message: 'feat: add billing route', author: { name: 'dev' } },
          files: [{ filename: 'src/routes/billing.js', status: 'added', patch: '+app.get("/b")' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Missing documentations/PROJECT_DOCS.md on defaultBranch triggers fallback to INIT_DOCS
    if (u.includes('/contents/documentations/PROJECT_DOCS.md')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'main-sha-1' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/trees/main-sha-1')) {
      return new Response(
        JSON.stringify({
          truncated: false,
          tree: [{ path: 'src/routes/billing.js', type: 'blob', size: 200 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/contents/src/routes/billing.js')) {
      return new Response(
        JSON.stringify({
          sha: 'b-sha',
          content: Buffer.from('app.get("/b", handler);').toString('base64'),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/git/refs') && method === 'POST') {
      return new Response(JSON.stringify({ ref: 'refs/heads/docs/init-documentation-2' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/commits/main-sha-1') && method === 'GET') {
      return new Response(JSON.stringify({ sha: 'main-sha-1', tree: { sha: 'main-tree-1' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/trees') && method === 'POST') {
      return new Response(JSON.stringify({ sha: 'tree-2' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/commits') && method === 'POST') {
      return new Response(JSON.stringify({ sha: 'commit-2' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/refs/heads/') && method === 'PATCH') {
      return new Response(JSON.stringify({ object: { sha: 'commit-2' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/pulls') && method === 'POST') {
      return new Response(
        JSON.stringify({ number: 43, html_url: 'https://github.com/acme/billing-api/pull/43' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ message: 'Not Found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  try {
    const result = await processDocSyncJob({
      data: {
        syncJobId: 'job-fallback-init-1',
        repoId: 'repo-1',
        commitSha: 'abc123456',
        jobType: 'COMMIT_SYNC',
        eventType: 'push',
      },
    });

    assert.equal(result.status, 'PR_OPEN');
    assert.equal(result.jobType, 'INIT_DOCS');
    assert.equal(fakeSyncJob.jobType, 'INIT_DOCS');
    assert.equal(fakeSyncJob.prNumber, 43);
  } finally {
    env.geminiApiKey = prevGeminiKey;
  }
});

test('processDocSyncJob COMMIT_SYNC opens a deterministic docs/sync-rolling PR when none exists', async (t) => {
  const prevGeminiKey = env.geminiApiKey;
  env.geminiApiKey = '';

  const fakeSyncJob = {
    _id: 'job-sync-1',
    jobType: 'COMMIT_SYNC',
    commitSha: 'def123456789',
    commitMessage: 'feat: add GET /api/v1/usage endpoint',
    author: 'feature-dev',
    status: 'QUEUED',
    async save() {
      return this;
    },
  };
  const fakeRepo = {
    _id: 'repo-1',
    userId: 'user-1',
    owner: 'acme',
    repoName: 'billing-api',
    defaultBranch: 'main',
    targetDocPath: 'documentations/PROJECT_DOCS.md',
    async save() {
      return this;
    },
  };
  const fakeUser = {
    _id: 'user-1',
    githubAccessToken: encryptSecret('ghp_test_token_123'),
    openaiApiKey: encryptSecret('sk-test-openai-key'),
    openaiModel: 'gpt-4o-mini',
  };

  t.mock.method(SyncJob, 'findById', async () => fakeSyncJob);
  t.mock.method(SyncJob, 'findOne', async () => null);
  t.mock.method(Repository, 'findById', async () => fakeRepo);
  t.mock.method(User, 'findById', () => ({ select: async () => fakeUser }));

  let committedTree = [];
  let createdPrPayload = null;
  let requestedReviewersPayload = null;
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const u = decodeURIComponent(String(url));
    const method = (options.method || 'GET').toUpperCase();

    if (u === 'https://api.openai.com/v1/chat/completions') {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  driftScore: 72,
                  driftSummary: '- Added `GET /api/v1/usage` endpoint documentation',
                  updatedMarkdown: '# Billing API\n\n## Endpoints\n- `GET /api/v1/usage`',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (u.endsWith('/user') && method === 'GET') {
      return new Response(JSON.stringify({ login: 'docsync-bot' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/commits/def123456789') && method === 'GET') {
      return new Response(
        JSON.stringify({
          sha: 'def123456789',
          author: { login: 'feature-dev' },
          commit: { message: 'feat: add GET /api/v1/usage endpoint', author: { name: 'feature-dev' } },
          files: [
            {
              filename: 'src/routes/usage.js',
              status: 'added',
              patch: '+router.get("/api/v1/usage", handler);',
            },
            {
              filename: 'documentations/PROJECT_DOCS.md',
              status: 'modified',
              patch: '+old loop change',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (u.includes('/contents/documentations/PROJECT_DOCS.md')) {
      return new Response(
        JSON.stringify({
          sha: 'doc-sha-1',
          content: Buffer.from('# Billing API\n\n## Endpoints\n').toString('base64'),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'main-sha-2' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/refs') && method === 'POST') {
      return new Response(JSON.stringify({ ref: 'refs/heads/docs/sync-rolling' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/commits/main-sha-2') && method === 'GET') {
      return new Response(JSON.stringify({ sha: 'main-sha-2', tree: { sha: 'main-tree-2' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/trees') && method === 'POST') {
      const parsed = JSON.parse(options.body);
      committedTree = parsed.tree;
      return new Response(JSON.stringify({ sha: 'sync-tree-2' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/commits') && method === 'POST') {
      return new Response(JSON.stringify({ sha: 'sync-commit-2' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/refs/heads/') && method === 'PATCH') {
      return new Response(JSON.stringify({ object: { sha: 'sync-commit-2' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/pulls/44/requested_reviewers') && method === 'POST') {
      requestedReviewersPayload = JSON.parse(options.body);
      return new Response(JSON.stringify({ id: 44 }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.endsWith('/pulls') && method === 'POST') {
      createdPrPayload = JSON.parse(options.body);
      return new Response(
        JSON.stringify({ number: 44, html_url: 'https://github.com/acme/billing-api/pull/44' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ message: 'Not Found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  try {
    const result = await processDocSyncJob({
      data: {
        syncJobId: 'job-sync-1',
        repoId: 'repo-1',
        commitSha: 'def123456789',
        jobType: 'COMMIT_SYNC',
        eventType: 'push',
      },
    });

    assert.equal(result.status, 'PR_OPEN');
    assert.equal(result.jobType, 'COMMIT_SYNC');
    assert.equal(result.reusedRollingPr, false);
    assert.equal(fakeSyncJob.status, 'PR_OPEN');
    assert.equal(fakeSyncJob.branchName, 'docs/sync-rolling');
    assert.equal(createdPrPayload.head, 'docs/sync-rolling');
    assert.equal(createdPrPayload.title, '[DocSync AI] Sync documentation updates');
    assert.equal(fakeSyncJob.prNumber, 44);
    assert.deepEqual(requestedReviewersPayload.reviewers, ['feature-dev']);
    assert.deepEqual(fakeSyncJob.assignedReviewers, ['feature-dev']);
    assert.equal(fakeSyncJob.driftScore, 72);
    assert.equal(fakeSyncJob.originalDoc, undefined);
    assert.equal(fakeSyncJob.suggestedDoc, undefined);
    assert.deepEqual(fakeSyncJob.changedFiles, ['src/routes/usage.js']);
    assert.deepEqual(fakeSyncJob.ignoredFiles, ['documentations/PROJECT_DOCS.md']);
    assert.deepEqual(
      committedTree.map((item) => item.path),
      ['documentations/PROJECT_DOCS.md', 'documentations/PROJECT_DOCS.html']
    );
    assert.match(committedTree[1].content, /<!doctype html>/i);
    assert.match(committedTree[1].content, /GET \/api\/v1\/usage/);
  } finally {
    env.geminiApiKey = prevGeminiKey;
  }
});

test('processDocSyncJob COMMIT_SYNC reuses open docs/sync-rolling PR when one already exists on GitHub', async (t) => {
  const prevGeminiKey = env.geminiApiKey;
  env.geminiApiKey = '';

  const fakeSyncJob = {
    _id: 'job-sync-rolling-2',
    jobType: 'COMMIT_SYNC',
    commitSha: '998877665544',
    commitMessage: 'feat: add webhook rate limits',
    author: 'alice',
    status: 'QUEUED',
    async save() {
      return this;
    },
  };
  const existingOpenJob = {
    _id: 'job-sync-1',
    status: 'PR_OPEN',
    branchName: 'docs/sync-rolling',
    prNumber: 44,
    prUrl: 'https://github.com/acme/billing-api/pull/44',
    assignedReviewers: ['feature-dev'],
    async save() {
      return this;
    },
  };
  const fakeRepo = {
    _id: 'repo-1',
    userId: 'user-1',
    owner: 'acme',
    repoName: 'billing-api',
    defaultBranch: 'main',
    targetDocPath: 'documentations/PROJECT_DOCS.md',
    async save() {
      return this;
    },
  };
  const fakeUser = {
    _id: 'user-1',
    githubAccessToken: encryptSecret('ghp_test_token_123'),
    openaiApiKey: encryptSecret('sk-test-openai-key'),
    openaiModel: 'gpt-4o-mini',
  };

  t.mock.method(SyncJob, 'findById', async () => fakeSyncJob);
  t.mock.method(SyncJob, 'findOne', async () => existingOpenJob);
  t.mock.method(Repository, 'findById', async () => fakeRepo);
  t.mock.method(User, 'findById', () => ({ select: async () => fakeUser }));

  let docRefRequested = '';
  let postPullsCalled = false;
  let updatedPrBody = '';
  let commentBody = '';
  let patchedBranchRef = '';

  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const u = decodeURIComponent(String(url));
    const method = (options.method || 'GET').toUpperCase();

    if (u === 'https://api.openai.com/v1/chat/completions') {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  driftScore: 64,
                  driftSummary: '- Documented rate limit configuration on rolling branch',
                  updatedMarkdown: '# Billing API\n\n## Endpoints\n- `GET /api/v1/usage`\n\n## Rate Limits\n15 req/min',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (u.endsWith('/user') && method === 'GET') {
      return new Response(JSON.stringify({ login: 'docsync-bot' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/commits/998877665544') && method === 'GET') {
      return new Response(
        JSON.stringify({
          sha: '998877665544',
          author: { login: 'alice' },
          commit: { message: 'feat: add webhook rate limits', author: { name: 'alice' } },
          files: [
            { filename: 'server/queues/docSyncQueue.js', status: 'modified', patch: '+limiter' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.endsWith('/pulls/44') && method === 'GET') {
      return new Response(
        JSON.stringify({
          number: 44,
          state: 'open',
          merged: false,
          html_url: 'https://github.com/acme/billing-api/pull/44',
          head: { ref: 'docs/sync-rolling', sha: 'sync-commit-2' },
          body: '## Prior PR Body\n- commit def1234',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/contents/.github/CODEOWNERS')) {
      return new Response(
        JSON.stringify({
          sha: 'co-sha',
          content: Buffer.from('/server/queues/ @queue-owner\n').toString('base64'),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/contents/documentations/PROJECT_DOCS.md')) {
      docRefRequested = new URL(String(url)).searchParams.get('ref') || '';
      return new Response(
        JSON.stringify({
          sha: 'rolling-doc-sha',
          content: Buffer.from('# Billing API\n\n## Endpoints\n- `GET /api/v1/usage`\n').toString('base64'),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/git/ref/heads/docs/sync-rolling') && method === 'GET') {
      return new Response(JSON.stringify({ object: { sha: 'sync-commit-2' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/commits/sync-commit-2') && method === 'GET') {
      return new Response(JSON.stringify({ sha: 'sync-commit-2', tree: { sha: 'sync-tree-2' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/trees') && method === 'POST') {
      return new Response(JSON.stringify({ sha: 'rolling-tree-3' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/commits') && method === 'POST') {
      return new Response(JSON.stringify({ sha: 'rolling-commit-3' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/git/refs/heads/') && method === 'PATCH') {
      patchedBranchRef = u;
      return new Response(JSON.stringify({ object: { sha: 'rolling-commit-3' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.endsWith('/pulls/44') && method === 'PATCH') {
      updatedPrBody = JSON.parse(options.body).body;
      return new Response(JSON.stringify({ number: 44 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.endsWith('/issues/44/comments') && method === 'POST') {
      commentBody = JSON.parse(options.body).body;
      return new Response(JSON.stringify({ id: 9001 }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/pulls/44/requested_reviewers') && method === 'POST') {
      return new Response(JSON.stringify({ id: 44 }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.endsWith('/pulls') && method === 'POST') {
      postPullsCalled = true;
      return new Response(JSON.stringify({ number: 99 }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ message: `Not Found: ${method} ${u}` }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  try {
    const result = await processDocSyncJob({
      data: {
        syncJobId: 'job-sync-rolling-2',
        repoId: 'repo-1',
        commitSha: '998877665544',
        jobType: 'COMMIT_SYNC',
        eventType: 'push',
      },
    });

    assert.equal(result.reusedRollingPr, true);
    assert.equal(postPullsCalled, false);
    assert.equal(docRefRequested, 'docs/sync-rolling');
    assert.match(patchedBranchRef, /docs\/sync-rolling$/);
    assert.equal(fakeSyncJob.prNumber, 44);
    assert.equal(fakeSyncJob.branchName, 'docs/sync-rolling');
    assert.match(updatedPrBody, /998877665544/);
    assert.match(commentBody, /9988776/);
    assert.deepEqual(fakeSyncJob.assignedReviewers, ['feature-dev', 'queue-owner']);
  } finally {
    env.geminiApiKey = prevGeminiKey;
  }
});

test('POST /api/webhooks/github handles merged pull_request events and ignores DocSync rolling PRs', async (t) => {
  const secret = 'test-merged-pr-secret';
  t.mock.method(Repository, 'find', async () => [
    {
      _id: 'repo-1',
      owner: 'acme',
      repoName: 'billing-api',
      webhookSecret: secret,
      isActive: true,
    },
  ]);

  const app = createApp();

  // 1. Unmerged closed pull_request should be ignored
  const unmergedPayload = JSON.stringify({
    action: 'closed',
    number: 11,
    pull_request: {
      merged: false,
      title: 'Aborted PR',
      head: { ref: 'feat/test', sha: 'aaa111' },
      base: { ref: 'main' },
      user: { login: 'dev' },
    },
    repository: { owner: { login: 'acme' }, name: 'billing-api', default_branch: 'main' },
  });

  const unmergedRes = await request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', 'pull_request')
    .set('X-GitHub-Delivery', 'deliv-pr-unmerged')
    .set('X-Hub-Signature-256', signGitHubPayload(unmergedPayload, secret))
    .send(unmergedPayload);

  assert.equal(unmergedRes.status, 200);
  assert.equal(unmergedRes.body.ignored, true);

  // 2. DocSync rolling branch pull_request should be ignored to prevent recursion
  const rollingLoopPayload = JSON.stringify({
    action: 'closed',
    number: 44,
    pull_request: {
      merged: true,
      title: '[DocSync AI] Sync documentation updates',
      head: { ref: 'docs/sync-rolling', sha: 'bbb222' },
      base: { ref: 'main' },
      user: { login: 'docsync-bot' },
    },
    repository: { owner: { login: 'acme' }, name: 'billing-api', default_branch: 'main' },
  });

  const loopRes = await request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', 'pull_request')
    .set('X-GitHub-Delivery', 'deliv-pr-loop')
    .set('X-Hub-Signature-256', signGitHubPayload(rollingLoopPayload, secret))
    .send(rollingLoopPayload);

  assert.equal(loopRes.status, 200);
  assert.equal(loopRes.body.ignored, true);
  assert.match(loopRes.body.reason, /internal branch/i);

  // 3. Real feature PR merged into main should pass validation and enqueue doc sync cleanly
  t.mock.method(SyncJob, 'findOne', async () => null);
  let createdJobPayload = null;
  t.mock.method(SyncJob, 'create', async (doc) => {
    createdJobPayload = doc;
    return { _id: 'job-merged-pr-1', ...doc };
  });
  t.mock.method(SyncJob, 'findByIdAndUpdate', async () => null);
  const redisClient = getRedisClient();
  t.mock.method(redisClient, 'get', async () => null);
  t.mock.method(redisClient, 'set', async () => 'OK');
  let queuedPayload = null;
  t.mock.method(queueActions, 'enqueueDocSyncJob', async (jobPayload) => {
    queuedPayload = jobPayload;
    return { id: 'mock-bullmq-job' };
  });

  const mergedPayload = JSON.stringify({
    action: 'closed',
    number: 78,
    pull_request: {
      merged: true,
      merge_commit_sha: 'mergedsha789',
      title: 'feat: add billing webhook',
      head: { ref: 'feat/billing-webhook', sha: 'headsha123' },
      base: { ref: 'main' },
      user: { login: 'skishore04' },
    },
    repository: { owner: { login: 'acme' }, name: 'billing-api', default_branch: 'main' },
  });

  const mergedRes = await request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', 'pull_request')
    .set('X-GitHub-Delivery', 'deliv-pr-merged-78')
    .set('X-Hub-Signature-256', signGitHubPayload(mergedPayload, secret))
    .send(mergedPayload);

  assert.equal(mergedRes.status, 202);
  assert.equal(createdJobPayload.commitSha, 'mergedsha789');
  assert.equal(createdJobPayload.eventType, 'pull_request');
  assert.equal(createdJobPayload.prNumber, 78);
  assert.equal(queuedPayload.pullNumber, 78);
});
