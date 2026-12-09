import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignPullRequestReviewers,
  parseCodeownersMatches,
} from '../services/githubService.js';
import { DOC_SYNC_RATE_LIMITER } from '../queues/docSyncQueue.js';
import { SyncJob } from '../models/SyncJob.js';

test('parseCodeownersMatches resolves matching handles with last-match-wins precedence', () => {
  const codeowners = [
    '# Global fallback owner',
    '* @global-owner',
    '/server/routes/ @api-maintainer @skishore04',
    '*.md @docs-writer',
    '/server/services/aiService.js @ai-lead @org/platform-team',
  ].join('\n');

  assert.deepEqual(
    parseCodeownersMatches(codeowners, ['server/routes/jobs.js']),
    ['api-maintainer', 'skishore04']
  );

  // Team handles with slashes are skipped while user handles are retained cleanly
  assert.deepEqual(
    parseCodeownersMatches(codeowners, ['server/services/aiService.js', 'README.md']),
    ['ai-lead', 'docs-writer']
  );

  // Unmatched specific paths fall back to wildcard rule *
  assert.deepEqual(
    parseCodeownersMatches(codeowners, ['client/src/App.jsx']),
    ['global-owner']
  );
});

test('assignPullRequestReviewers prioritizes CODEOWNERS and excludes self-reviews', async (t) => {
  let requestedReviewers = null;

  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const u = decodeURIComponent(String(url));
    const method = (options.method || 'GET').toUpperCase();

    if (u.endsWith('/user') && method === 'GET') {
      return new Response(JSON.stringify({ login: 'admin-owner' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/contents/.github/CODEOWNERS') && method === 'GET') {
      return new Response(
        JSON.stringify({
          sha: 'co-1',
          content: Buffer.from('/server/ @admin-owner @teammate1\n').toString('base64'),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.endsWith('/pulls/12/requested_reviewers') && method === 'POST') {
      requestedReviewers = JSON.parse(options.body).reviewers;
      return new Response(JSON.stringify({ id: 12 }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ message: 'Not Found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const assigned = await assignPullRequestReviewers({
    owner: 'acme',
    repoName: 'docsync-test',
    prNumber: 12,
    changedFiles: ['server/routes/repos.js'],
    commitAuthor: 'someone-else',
    ref: 'main',
    token: 'ghp_dummy_token',
  });

  assert.deepEqual(assigned, ['teammate1']);
  assert.deepEqual(requestedReviewers, ['teammate1']);
});

test('assignPullRequestReviewers falls back to commit author and stays non-fatal on errors or self-author', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const u = decodeURIComponent(String(url));
    const method = (options.method || 'GET').toUpperCase();

    if (u.endsWith('/user') && method === 'GET') {
      return new Response(JSON.stringify({ login: 'skishore04' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/contents/.github/CODEOWNERS')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.endsWith('/pulls/15/requested_reviewers') && method === 'POST') {
      return new Response(JSON.stringify({ message: 'Validation Failed' }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ message: 'Not Found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  // Self-author skipped without even calling requestReviewers
  const selfResult = await assignPullRequestReviewers({
    owner: 'acme',
    repoName: 'docsync-test',
    prNumber: 15,
    changedFiles: ['server/index.js'],
    commitAuthor: 'skishore04',
    token: 'ghp_dummy_token',
  });
  assert.deepEqual(selfResult, []);

  // GitHub 422 rejection caught non-fatally and returns []
  const errorResult = await assignPullRequestReviewers({
    owner: 'acme',
    repoName: 'docsync-test',
    prNumber: 15,
    changedFiles: ['server/index.js'],
    commitAuthor: 'outside-contributor',
    token: 'ghp_dummy_token',
  });
  assert.deepEqual(errorResult, []);
});

test('BullMQ queue limiter and SyncJob assignedReviewers metadata invariants', () => {
  assert.equal(DOC_SYNC_RATE_LIMITER.max, 15);
  assert.equal(DOC_SYNC_RATE_LIMITER.duration, 60000);
  assert.ok('assignedReviewers' in SyncJob.schema.paths);
});
