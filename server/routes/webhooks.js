import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { Repository } from '../models/Repository.js';
import { SyncJob } from '../models/SyncJob.js';
import { requireAuth } from '../middleware/auth.js';
import { getRedisClient } from '../config/redis.js';
import { enqueueDocSyncJob } from '../queues/docSyncQueue.js';
import { verifyGitHubSignature } from '../utils/crypto.js';
import { getSimulationScenario } from '../utils/simulationScenarios.js';

const DELIVERY_TTL_SECONDS = 60 * 60 * 24;

function extractWebhookMetadata(eventType, payload) {
  if (eventType === 'pull_request') {
    const pr = payload.pull_request || {};
    const isMergedClose = payload.action === 'closed' && Boolean(pr.merged);
    return {
      commitSha: (isMergedClose ? pr.merge_commit_sha || pr.head?.sha : pr.head?.sha) || '',
      commitMessage:
        (isMergedClose && pr.title ? `Merged PR #${pr.number || payload.number || ''}: ${pr.title}`.trim() : pr.title) ||
        'Pull request update',
      author: pr.user?.login || payload.sender?.login || 'unknown',
      branch: pr.base?.ref || payload.repository?.default_branch || 'main',
      headBranch: pr.head?.ref || '',
      pullNumber: pr.number || payload.number || null,
      changedFiles: [],
    };
  }

  const headCommit = payload.head_commit || {};
  const commits = Array.isArray(payload.commits) ? payload.commits : [];
  const fileSet = new Set();
  for (const commit of commits) {
    for (const f of commit.added || []) fileSet.add(f);
    for (const f of commit.modified || []) fileSet.add(f);
    for (const f of commit.removed || []) fileSet.add(f);
  }

  const ref = payload.ref || '';
  const branch = ref.startsWith('refs/heads/')
    ? ref.slice('refs/heads/'.length)
    : payload.repository?.default_branch || 'main';

  return {
    commitSha: headCommit.id || payload.after || '',
    commitMessage: headCommit.message || commits[commits.length - 1]?.message || 'Push event',
    author:
      headCommit.author?.username ||
      headCommit.author?.name ||
      payload.pusher?.name ||
      payload.sender?.login ||
      'unknown',
    branch,
    pullNumber: null,
    changedFiles: Array.from(fileSet),
  };
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseWebhookPayload(req, rawBody) {
  const rawText = rawBody.toString('utf8');
  const contentType = String(req.get('Content-Type') || '').toLowerCase();

  if (contentType.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(rawText);
    const encodedPayload = params.get('payload');
    if (!encodedPayload) {
      throw new Error('Missing form payload field');
    }
    return JSON.parse(encodedPayload);
  }

  return JSON.parse(rawText);
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      timer.unref?.();
    }),
  ]);
}

/**
 * GitHub Webhook Receiver (mounted with express.raw BEFORE express.json).
 */
export const githubWebhookHandler = async (req, res, next) => {
  try {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || ''));

    const signatureHeader = req.get('X-Hub-Signature-256');
    const eventType = req.get('X-GitHub-Event') || 'push';
    const deliveryId = req.get('X-GitHub-Delivery');

    console.log(`[Webhook] Incoming event=${eventType} delivery=${deliveryId || 'none'}`);

    if (!signatureHeader) {
      return res.status(401).json({ error: 'Missing X-Hub-Signature-256 header.' });
    }

    let payload;
    try {
      payload = parseWebhookPayload(req, rawBody);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON webhook payload.' });
    }

    const owner = payload?.repository?.owner?.login || payload?.repository?.owner?.name || '';
    const repoName = payload?.repository?.name || '';

    if (!owner || !repoName) {
      return res.status(400).json({ error: 'Missing repository owner or name in payload.' });
    }

    const candidateRepos = await Repository.find({
      owner: { $regex: `^${escapeRegex(owner)}$`, $options: 'i' },
      repoName: { $regex: `^${escapeRegex(repoName)}$`, $options: 'i' },
      isActive: true,
    });

    const verifiedRepo = candidateRepos.find((candidate) =>
      verifyGitHubSignature(rawBody, signatureHeader, candidate.webhookSecret)
    );

    if (!verifiedRepo) {
      return res.status(401).json({ error: 'Invalid GitHub webhook signature.' });
    }

    if (eventType === 'ping') {
      return res.status(200).json({
        ok: true,
        message: `DocSync AI webhook verified for ${verifiedRepo.owner}/${verifiedRepo.repoName}`,
      });
    }

    if (!['push', 'pull_request'].includes(eventType)) {
      return res.status(200).json({ ignored: true, reason: `Unsupported event type: ${eventType}` });
    }

    if (eventType === 'pull_request') {
      const action = payload.action;
      const isMergedClose = action === 'closed' && Boolean(payload.pull_request?.merged);
      const isSupportedAction = ['opened', 'synchronize', 'reopened'].includes(action) || isMergedClose;
      if (!isSupportedAction) {
        return res.status(200).json({
          ignored: true,
          reason: `Ignored pull_request action: ${action}${action === 'closed' ? ' (unmerged)' : ''}`,
        });
      }

      const headRef = payload.pull_request?.head?.ref || '';
      if (/^docs\/(sync-rolling|init-documentation-)/i.test(headRef)) {
        return res.status(200).json({
          ignored: true,
          reason: `Ignored DocSync internal branch pull_request (${headRef}) to prevent recursion`,
        });
      }
    }

    // Skip branch deletion pushes (zeroed after SHA)
    if (eventType === 'push' && payload.deleted && /^0+$/.test(payload.after || '')) {
      return res.status(200).json({ ignored: true, reason: 'Branch deletion push ignored' });
    }

    if (!deliveryId) {
      return res.status(400).json({ error: 'Missing X-GitHub-Delivery header.' });
    }

    // Idempotency check in Redis and MongoDB
    const redis = getRedisClient();
    const idempotencyKey = `webhook:delivery:${deliveryId}`;
    const alreadyInRedis = await withTimeout(
      redis.get(idempotencyKey),
      1500,
      'Redis idempotency check'
    ).catch(() => null);
    if (alreadyInRedis) {
      return res.status(200).json({
        status: 'duplicate',
        message: 'Delivery already processed.',
        deliveryId,
      });
    }

    const existingJob = await SyncJob.findOne({ deliveryId });
    if (existingJob) {
      await withTimeout(
        redis.set(idempotencyKey, existingJob._id.toString(), 'EX', DELIVERY_TTL_SECONDS),
        1500,
        'Redis idempotency set'
      ).catch(() => {});
      return res.status(200).json({
        status: 'duplicate',
        message: 'Delivery already processed.',
        deliveryId,
        jobId: existingJob._id,
      });
    }

    const meta = extractWebhookMetadata(eventType, payload);
    if (!meta.commitSha) {
      return res.status(400).json({ error: 'Unable to determine commit SHA from webhook payload.' });
    }

    let syncJob;
    try {
      syncJob = await SyncJob.create({
        repoId: verifiedRepo._id,
        jobType: 'COMMIT_SYNC',
        deliveryId,
        commitSha: meta.commitSha,
        commitMessage: meta.commitMessage,
        author: meta.author,
        branch: meta.branch,
        eventType,
        prNumber: meta.pullNumber,
        status: 'QUEUED',
        changedFiles: meta.changedFiles,
        isSimulation: false,
      });
    } catch (err) {
      if (err?.code === 11000) {
        return res.status(200).json({
          status: 'duplicate',
          message: 'Delivery already processed concurrently.',
          deliveryId,
        });
      }
      throw err;
    }

    await withTimeout(
      redis.set(idempotencyKey, syncJob._id.toString(), 'EX', DELIVERY_TTL_SECONDS),
      1500,
      'Redis idempotency set'
    ).catch(() => {});

    try {
      await withTimeout(
        enqueueDocSyncJob({
          syncJobId: syncJob._id.toString(),
          repoId: verifiedRepo._id.toString(),
          deliveryId,
          jobType: 'COMMIT_SYNC',
          commitSha: meta.commitSha,
          eventType,
          pullNumber: meta.pullNumber,
        }),
        4500,
        'BullMQ enqueue'
      );
    } catch (queueErr) {
      console.error(`[Webhook] Queue enqueue failed for ${deliveryId}:`, queueErr.message);
      await SyncJob.findByIdAndUpdate(syncJob._id, {
        status: 'FAILED',
        errorMessage: `Queue enqueue error: ${queueErr.message}`,
      }).catch(() => {});
      return res.status(503).json({
        error: 'Webhook received, but Redis/BullMQ queue failed or timed out.',
        details: queueErr.message,
        jobId: syncJob._id,
      });
    }

    console.log(
      `[Webhook] Queued SyncJob ${syncJob._id} for ${verifiedRepo.owner}/${verifiedRepo.repoName} (${meta.commitSha.slice(0, 7)})`
    );

    return res.status(202).json({
      status: 'accepted',
      message: 'Webhook verified and queued for asynchronous documentation analysis.',
      deliveryId,
      jobId: syncJob._id,
    });
  } catch (err) {
    return next(err);
  }
};

const simulateSchema = z.object({
  repoId: z.string().min(1, 'repoId is required'),
  scenario: z
    .enum(['new-express-route', 'signature-change', 'noise-only'])
    .optional()
    .default('new-express-route'),
  commitMessage: z.string().trim().optional(),
  author: z.string().trim().optional(),
  files: z
    .array(
      z.object({
        filename: z.string().min(1),
        status: z.string().optional().default('modified'),
        patch: z.string().optional().default(''),
        additions: z.number().optional().default(0),
        deletions: z.number().optional().default(0),
      })
    )
    .optional(),
  currentDoc: z.string().optional(),
});

export const simulateRouter = express.Router();

simulateRouter.post('/simulate', requireAuth, async (req, res, next) => {
  try {
    const input = simulateSchema.parse(req.body);
    const repo = await Repository.findOne({ _id: input.repoId, userId: req.user._id });
    if (!repo) {
      return res.status(404).json({ error: 'Repository not found.' });
    }

    const template = getSimulationScenario(input.scenario, repo);
    const deliveryId = `sim-${crypto.randomUUID()}`;
    const files = input.files?.length ? input.files : template.files;
    const commitMessage = input.commitMessage || template.commitMessage;
    const author = input.author || req.user.githubUsername || template.author;
    const fallbackOriginalDoc =
      input.currentDoc !== undefined ? input.currentDoc : template.fallbackOriginalDoc;

    const syncJob = await SyncJob.create({
      repoId: repo._id,
      jobType: 'COMMIT_SYNC',
      deliveryId,
      commitSha: template.commitSha,
      commitMessage,
      author,
      branch: repo.defaultBranch,
      eventType: 'simulation',
      status: 'QUEUED',
      changedFiles: files.map((f) => f.filename),
      isSimulation: true,
    });

    await enqueueDocSyncJob({
      syncJobId: syncJob._id.toString(),
      repoId: repo._id.toString(),
      deliveryId,
      jobType: 'COMMIT_SYNC',
      commitSha: template.commitSha,
      eventType: 'simulation',
      simulation: {
        scenario: template.scenario,
        files,
        fallbackOriginalDoc,
      },
    });

    const populatedJob = await SyncJob.findById(syncJob._id)
      .populate('repoId', 'owner repoName defaultBranch targetDocPath')
      .lean();

    return res.status(202).json({
      status: 'accepted',
      message: `Simulated "${input.scenario}" push event queued for ${repo.owner}/${repo.repoName}.`,
      job: populatedJob,
    });
  } catch (err) {
    return next(err);
  }
});
