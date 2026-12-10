import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { Repository } from '../models/Repository.js';
import { SyncJob } from '../models/SyncJob.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { decryptSecret, generateWebhookSecret } from '../utils/crypto.js';
import { env } from '../config/env.js';
import { checkPullRequestStatus, checkRepoAndDocStatus } from '../services/githubService.js';
import { enqueueDocSyncJob } from '../queues/docSyncQueue.js';

const router = express.Router();

const DEFAULT_DOC_PATH = 'documentations/PROJECT_DOCS.md';

const createRepoSchema = z.object({
  owner: z.string().trim().min(1, 'GitHub owner/org is required').max(100),
  repoName: z.string().trim().min(1, 'Repository name is required').max(150),
  defaultBranch: z.string().trim().min(1).max(100).optional().default('main'),
  targetDocPath: z.string().trim().min(1).max(255).optional().default(DEFAULT_DOC_PATH),
});

const updateRepoSchema = z.object({
  defaultBranch: z.string().trim().min(1).max(100).optional(),
  targetDocPath: z.string().trim().min(1).max(255).optional(),
  isActive: z.boolean().optional(),
  regenerateSecret: z.boolean().optional(),
});

const bootstrapSchema = z
  .object({
    force: z.boolean().optional().default(false),
  })
  .optional()
  .default({});

function buildWebhookUrl(req) {
  if (env.publicWebhookBaseUrl) {
    const normalizedBase = env.publicWebhookBaseUrl
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/api\/webhooks\/github$/i, '');
    return `${normalizedBase}/api/webhooks/github`;
  }
  return `${req.protocol}://${req.get('host')}/api/webhooks/github`;
}

function parseGitHubRepoSegment(value) {
  const trimmed = String(value || '').trim();
  if (trimmed.includes('github.com/')) {
    const cleaned = trimmed
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$/i, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return { owner: parts[0], repoName: parts[1] };
    }
  }
  if (trimmed.includes('/')) {
    const parts = trimmed.replace(/\.git$/i, '').split('/').filter(Boolean);
    if (parts.length === 2) {
      return { owner: parts[0], repoName: parts[1] };
    }
  }
  return null;
}

function sanitizeRepoInput(raw) {
  let owner = raw.owner.trim().replace(/^@/, '');
  let repoName = raw.repoName.trim().replace(/\.git$/i, '');

  const parsedFromRepo = parseGitHubRepoSegment(repoName);
  const parsedFromOwner = parseGitHubRepoSegment(owner);

  if (parsedFromRepo) {
    owner = parsedFromRepo.owner;
    repoName = parsedFromRepo.repoName;
  } else if (parsedFromOwner) {
    owner = parsedFromOwner.owner;
    repoName = parsedFromOwner.repoName;
  }

  return {
    owner,
    repoName,
    defaultBranch: raw.defaultBranch.trim() || 'main',
    targetDocPath: raw.targetDocPath.trim().replace(/^\/+/, '') || DEFAULT_DOC_PATH,
  };
}

async function resolveUserGithubToken(userId) {
  const userWithToken = await User.findById(userId).select('+githubAccessToken');
  let decrypted = '';
  if (userWithToken?.githubAccessToken) {
    try {
      decrypted = decryptSecret(userWithToken.githubAccessToken);
    } catch {
      decrypted = '';
    }
  }
  return decrypted || env.githubToken || '';
}

async function createAndQueueBootstrapJob({ repo, user, headSha = 'HEAD' }) {
  const deliveryId = `init-${crypto.randomUUID()}`;
  const syncJob = await SyncJob.create({
    repoId: repo._id,
    jobType: 'INIT_DOCS',
    deliveryId,
    commitSha: headSha || 'HEAD',
    commitMessage: `Generate project documentation at ${repo.targetDocPath}`,
    author: user.githubUsername || user.name || 'docsync-ai',
    branch: repo.defaultBranch,
    eventType: 'bootstrap',
    status: 'QUEUED',
    changedFiles: [],
    isSimulation: false,
  });

  await enqueueDocSyncJob({
    syncJobId: syncJob._id.toString(),
    repoId: repo._id.toString(),
    deliveryId,
    jobType: 'INIT_DOCS',
    commitSha: headSha || 'HEAD',
    eventType: 'bootstrap',
  });

  return SyncJob.findById(syncJob._id)
    .populate('repoId', 'owner repoName defaultBranch targetDocPath')
    .lean();
}

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const repos = await Repository.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
    const repoIds = repos.map((r) => r._id);

    const jobAgg = repoIds.length
      ? await SyncJob.aggregate([
          { $match: { repoId: { $in: repoIds } } },
          {
            $group: {
              _id: '$repoId',
              totalJobs: { $sum: 1 },
              prsCreated: {
                $sum: {
                  $cond: [{ $in: ['$status', ['PR_OPEN', 'MERGED']] }, 1, 0],
                },
              },
              prsMerged: {
                $sum: {
                  $cond: [{ $eq: ['$status', 'MERGED'] }, 1, 0],
                },
              },
              avgDriftScore: { $avg: '$driftScore' },
            },
          },
        ])
      : [];

    const statsByRepo = new Map(jobAgg.map((item) => [item._id.toString(), item]));
    const webhookUrl = buildWebhookUrl(req);

    const enriched = repos.map((repo) => {
      const stats = statsByRepo.get(repo._id.toString()) || {
        totalJobs: 0,
        prsCreated: 0,
        prsMerged: 0,
        avgDriftScore: 0,
      };
      return {
        ...repo,
        webhookUrl,
        stats: {
          totalJobs: stats.totalJobs,
          prsCreated: stats.prsCreated,
          prsMerged: stats.prsMerged,
          avgDriftScore: Math.round(stats.avgDriftScore || 0),
        },
      };
    });

    return res.json({ repositories: enriched, webhookUrl });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createRepoSchema.parse(req.body);
    const cleaned = sanitizeRepoInput(parsed);

    const existing = await Repository.findOne({
      userId: req.user._id,
      owner: cleaned.owner,
      repoName: cleaned.repoName,
    });

    if (existing) {
      return res.status(409).json({
        error: `Repository ${cleaned.owner}/${cleaned.repoName} is already connected.`,
      });
    }

    const webhookSecret = generateWebhookSecret();
    const repository = await Repository.create({
      userId: req.user._id,
      owner: cleaned.owner,
      repoName: cleaned.repoName,
      defaultBranch: cleaned.defaultBranch,
      targetDocPath: cleaned.targetDocPath,
      webhookSecret,
      isActive: true,
    });

    // Automatically check if targetDocPath exists on GitHub; if missing, queue INIT_DOCS bootstrap
    let bootstrapJob = null;
    let bootstrapStatus = 'skipped_unreachable';

    try {
      const token = await resolveUserGithubToken(req.user._id);
      const statusCheck = await checkRepoAndDocStatus({
        owner: repository.owner,
        repoName: repository.repoName,
        defaultBranch: repository.defaultBranch,
        targetDocPath: repository.targetDocPath,
        token,
      });

      if (statusCheck.reachable) {
        if (statusCheck.docExists) {
          bootstrapStatus = 'already_exists';
        } else if (token) {
          bootstrapJob = await createAndQueueBootstrapJob({
            repo: repository,
            user: req.user,
            headSha: statusCheck.headSha,
          });
          bootstrapStatus = 'queued';
        } else {
          bootstrapStatus = 'missing_token';
        }
      }
    } catch {
      bootstrapStatus = 'skipped_unreachable';
    }

    const webhookUrl = buildWebhookUrl(req);
    return res.status(201).json({
      repository: {
        ...repository.toObject(),
        webhookUrl,
      },
      webhookUrl,
      bootstrapStatus,
      bootstrapJob,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/bootstrap', async (req, res, next) => {
  try {
    const { force } = bootstrapSchema.parse(req.body);
    const repo = await Repository.findOne({ _id: req.params.id, userId: req.user._id });
    if (!repo) {
      return res.status(404).json({ error: 'Repository not found.' });
    }

    const token = await resolveUserGithubToken(req.user._id);
    if (!token) {
      return res.status(400).json({
        error: 'GitHub Personal Access Token is required to bootstrap documentation. Add your PAT in Settings.',
      });
    }

    const statusCheck = await checkRepoAndDocStatus({
      owner: repo.owner,
      repoName: repo.repoName,
      defaultBranch: repo.defaultBranch,
      targetDocPath: repo.targetDocPath,
      token,
    });

    if (!statusCheck.reachable) {
      return res.status(400).json({
        error: `Unable to reach ${repo.owner}/${repo.repoName} (${repo.defaultBranch}) on GitHub: ${statusCheck.reason}`,
      });
    }

    if (statusCheck.docExists && !force) {
      return res.json({
        status: 'already_exists',
        message: `${repo.targetDocPath} already exists on branch "${repo.defaultBranch}". Incremental commits will synchronize it automatically.`,
      });
    }

    const existingJobs = await SyncJob.find({
      repoId: repo._id,
      ...(force ? {} : { jobType: 'INIT_DOCS' }),
      isSimulation: { $ne: true },
      status: { $in: ['QUEUED', 'PROCESSING', 'PR_OPEN'] },
    })
      .sort({ createdAt: -1 })
      .populate('repoId', 'owner repoName defaultBranch targetDocPath')
      .lean();

    for (const existingJob of existingJobs) {
      const inProgress = existingJob.status !== 'PR_OPEN';
      const pullRequest = !inProgress && existingJob.prNumber ? await checkPullRequestStatus({
        owner: repo.owner,
        repoName: repo.repoName,
        prNumber: existingJob.prNumber,
        token,
      }) : null;
      if (inProgress || pullRequest?.isOpen) {
        return res.json({
          status: 'already_open',
          message: `A documentation job for ${repo.owner}/${repo.repoName} is already ${inProgress ? existingJob.status.toLowerCase() : 'open for review'}.`,
          job: existingJob,
        });
      }
    }

    const job = await createAndQueueBootstrapJob({
      repo,
      user: req.user,
      headSha: statusCheck.headSha,
    });

    return res.status(202).json({
      status: 'accepted',
      message: `Project documentation queued for ${repo.owner}/${repo.repoName} (${repo.targetDocPath}).`,
      job,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const input = updateRepoSchema.parse(req.body);
    const repo = await Repository.findOne({ _id: req.params.id, userId: req.user._id });

    if (!repo) {
      return res.status(404).json({ error: 'Repository not found.' });
    }

    if (input.defaultBranch !== undefined) repo.defaultBranch = input.defaultBranch;
    if (input.targetDocPath !== undefined) {
      repo.targetDocPath = input.targetDocPath.replace(/^\/+/, '') || DEFAULT_DOC_PATH;
    }
    if (input.isActive !== undefined) repo.isActive = input.isActive;
    if (input.regenerateSecret) repo.webhookSecret = generateWebhookSecret();

    await repo.save();

    return res.json({
      repository: {
        ...repo.toObject(),
        webhookUrl: buildWebhookUrl(req),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const repo = await Repository.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!repo) {
      return res.status(404).json({ error: 'Repository not found.' });
    }

    await SyncJob.deleteMany({ repoId: repo._id });

    return res.json({
      message: `Disconnected ${repo.owner}/${repo.repoName} and cleaned up its sync history.`,
      deletedId: repo._id,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
