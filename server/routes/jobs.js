import express from 'express';
import { z } from 'zod';
import { Repository } from '../models/Repository.js';
import { SyncJob, SYNC_JOB_STATUSES } from '../models/SyncJob.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { decryptSecret } from '../utils/crypto.js';
import { env } from '../config/env.js';
import { deriveHtmlDocPath, renderStandaloneDocsHtml } from '../utils/docRenderer.js';
import {
  getEphemeralSimulationDocs,
  setEphemeralSimulationDocs,
} from '../utils/ephemeralDocStore.js';
import { enqueueDocSyncJob } from '../queues/docSyncQueue.js';
import {
  commitFilesToBranch,
  fetchTargetDocument,
  mergeDocsPullRequest,
} from '../services/githubService.js';

const router = express.Router();

const updateJobSchema = z.object({
  suggestedDoc: z.string(),
});

router.use(requireAuth);

async function getOwnedRepoIds(userId) {
  const repos = await Repository.find({ userId }).select('_id').lean();
  return repos.map((r) => r._id);
}

async function resolveUserGithubToken(userId) {
  const userWithToken = await User.findById(userId).select('+githubAccessToken');
  let decryptedToken = '';
  if (userWithToken?.githubAccessToken) {
    try {
      decryptedToken = decryptSecret(userWithToken.githubAccessToken);
    } catch {
      decryptedToken = '';
    }
  }
  return decryptedToken || env.githubToken || '';
}

async function streamJobDocsFromGitHub(job, repo, token) {
  const targetDocPath = repo?.targetDocPath || 'documentations/PROJECT_DOCS.md';
  const defaultBranch = repo?.defaultBranch || 'main';
  let originalDoc = '';
  let suggestedDoc = '';
  let streamError = null;

  if (!['PR_OPEN', 'MERGED'].includes(job.status)) {
    return { originalDoc, suggestedDoc, streamedFromGitHub: false, streamError };
  }

  try {
    const baseDoc = await fetchTargetDocument({
      owner: repo.owner,
      repoName: repo.repoName,
      targetDocPath,
      ref: job.jobType === 'INIT_DOCS' ? job.commitSha || defaultBranch : defaultBranch,
      token,
    });
    originalDoc = baseDoc.content || '';

    if (job.branchName) {
      const prDoc = await fetchTargetDocument({
        owner: repo.owner,
        repoName: repo.repoName,
        targetDocPath,
        ref: job.branchName,
        token,
      });

      if (prDoc.exists) {
        suggestedDoc = prDoc.content;
      } else if (job.status === 'MERGED') {
        const mergedDoc = await fetchTargetDocument({
          owner: repo.owner,
          repoName: repo.repoName,
          targetDocPath,
          ref: defaultBranch,
          token,
        });
        suggestedDoc = mergedDoc.content || '';
      }
    }
  } catch (err) {
    streamError = err.message;
  }

  return {
    originalDoc,
    suggestedDoc,
    streamedFromGitHub: true,
    streamError,
  };
}

router.get('/analytics', async (req, res, next) => {
  try {
    const repoIds = await getOwnedRepoIds(req.user._id);

    if (repoIds.length === 0) {
      return res.json({
        kpis: {
          connectedRepos: 0,
          totalCommitsAnalyzed: 0,
          avgDriftScore: 0,
          prsOpen: 0,
          prsMerged: 0,
          prsCreated: 0,
          skippedNoiseCount: 0,
        },
        recentTrend: [],
        statusBreakdown: {},
      });
    }

    const [jobs, statusCounts] = await Promise.all([
      SyncJob.find({ repoId: { $in: repoIds } })
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('repoId', 'owner repoName')
        .lean(),
      SyncJob.aggregate([
        { $match: { repoId: { $in: repoIds } } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const statusBreakdown = {};
    let totalJobs = 0;
    for (const item of statusCounts) {
      statusBreakdown[item._id] = item.count;
      totalJobs += item.count;
    }

    const scoredJobsAgg = await SyncJob.aggregate([
      {
        $match: {
          repoId: { $in: repoIds },
          status: { $in: ['PR_OPEN', 'MERGED'] },
        },
      },
      {
        $group: {
          _id: null,
          avgDriftScore: { $avg: '$driftScore' },
        },
      },
    ]);

    const avgDriftScore = Math.round(scoredJobsAgg[0]?.avgDriftScore || 0);

    const recentTrend = jobs
      .filter((job) => ['PR_OPEN', 'MERGED', 'SKIPPED_NOISE'].includes(job.status))
      .slice(0, 12)
      .reverse()
      .map((job) => ({
        id: job._id.toString(),
        shortSha: job.commitSha.slice(0, 7),
        driftScore: job.driftScore,
        status: job.status,
        jobType: job.jobType || 'COMMIT_SYNC',
        repoName: job.repoId ? `${job.repoId.owner}/${job.repoId.repoName}` : 'unknown',
        createdAt: job.createdAt,
        label: `${job.commitSha.slice(0, 7)}`,
      }));

    const prsOpen = statusBreakdown.PR_OPEN || 0;
    const prsMerged = statusBreakdown.MERGED || 0;

    return res.json({
      kpis: {
        connectedRepos: repoIds.length,
        totalCommitsAnalyzed: totalJobs,
        avgDriftScore,
        prsOpen,
        prsMerged,
        prsCreated: prsOpen + prsMerged,
        skippedNoiseCount: statusBreakdown.SKIPPED_NOISE || 0,
      },
      recentTrend,
      statusBreakdown,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const ownedRepoIds = await getOwnedRepoIds(req.user._id);
    if (ownedRepoIds.length === 0) {
      return res.json({ jobs: [], pagination: { page: 1, limit: 25, total: 0 } });
    }

    const { repoId, status, search } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

    const filter = {};
    if (repoId) {
      const isOwned = ownedRepoIds.some((id) => id.toString() === String(repoId));
      if (!isOwned) {
        return res.status(404).json({ error: 'Repository not found.' });
      }
      filter.repoId = repoId;
    } else {
      filter.repoId = { $in: ownedRepoIds };
    }

    if (status && SYNC_JOB_STATUSES.includes(String(status))) {
      filter.status = String(status);
    }

    if (search && String(search).trim()) {
      const q = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { commitMessage: { $regex: q, $options: 'i' } },
        { commitSha: { $regex: q, $options: 'i' } },
        { author: { $regex: q, $options: 'i' } },
      ];
    }

    const [jobs, total] = await Promise.all([
      SyncJob.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('repoId', 'owner repoName defaultBranch targetDocPath')
        .lean(),
      SyncJob.countDocuments(filter),
    ]);

    return res.json({
      jobs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const ownedRepoIds = await getOwnedRepoIds(req.user._id);
    const job = await SyncJob.findOne({
      _id: req.params.id,
      repoId: { $in: ownedRepoIds },
    })
      .populate('repoId', 'owner repoName defaultBranch targetDocPath')
      .lean();

    if (!job) {
      return res.status(404).json({ error: 'Sync job not found.' });
    }

    if (job.isSimulation) {
      const simDocs = await getEphemeralSimulationDocs(job._id.toString());
      return res.json({
        job: {
          ...job,
          originalDoc: simDocs.originalDoc,
          suggestedDoc: simDocs.suggestedDoc,
          streamedFromGitHub: false,
        },
      });
    }

    const token = await resolveUserGithubToken(req.user._id);
    const streamed = await streamJobDocsFromGitHub(job, job.repoId, token);

    return res.json({
      job: {
        ...job,
        originalDoc: streamed.originalDoc,
        suggestedDoc: streamed.suggestedDoc,
        streamedFromGitHub: streamed.streamedFromGitHub,
        streamError: streamed.streamError,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const input = updateJobSchema.parse(req.body);
    const ownedRepoIds = await getOwnedRepoIds(req.user._id);

    const job = await SyncJob.findOne({
      _id: req.params.id,
      repoId: { $in: ownedRepoIds },
    })
      .populate('repoId', 'owner repoName defaultBranch targetDocPath')
      .lean();

    if (!job) {
      return res.status(404).json({ error: 'Sync job not found.' });
    }

    if (job.isSimulation) {
      const existingSim = await getEphemeralSimulationDocs(job._id.toString());
      await setEphemeralSimulationDocs(job._id.toString(), {
        originalDoc: existingSim.originalDoc,
        suggestedDoc: input.suggestedDoc,
      });

      return res.json({
        job: {
          ...job,
          originalDoc: existingSim.originalDoc,
          suggestedDoc: input.suggestedDoc,
          streamedFromGitHub: false,
        },
      });
    }

    const repo = job.repoId;
    if (!repo || !job.branchName) {
      return res.status(400).json({
        error: 'No GitHub PR branch is associated with this sync job yet.',
      });
    }

    const token = await resolveUserGithubToken(req.user._id);
    if (!token) {
      return res.status(400).json({
        error: 'GitHub Personal Access Token is required to commit edits to GitHub. Add your PAT in Settings.',
      });
    }

    const targetDocPath = repo.targetDocPath || 'documentations/PROJECT_DOCS.md';
    const htmlDocPath = deriveHtmlDocPath(targetDocPath);
    const htmlDoc = renderStandaloneDocsHtml({
      markdown: input.suggestedDoc,
      repoName: `${repo.owner}/${repo.repoName}`,
      branchName: job.branchName,
      commitSha: job.commitSha,
      targetDocPath,
    });

    const commitResult = await commitFilesToBranch({
      owner: repo.owner,
      repoName: repo.repoName,
      branchName: job.branchName,
      commitMessage: `docs: manual update to ${targetDocPath} and ${htmlDocPath}`,
      files: [
        { path: targetDocPath, content: input.suggestedDoc },
        { path: htmlDocPath, content: htmlDoc },
      ],
      token,
    });

    const defaultBranch = repo.defaultBranch || 'main';
    const baseDoc = await fetchTargetDocument({
      owner: repo.owner,
      repoName: repo.repoName,
      targetDocPath,
      ref: job.jobType === 'INIT_DOCS' ? job.commitSha || defaultBranch : defaultBranch,
      token,
    }).catch(() => ({ content: '' }));

    return res.json({
      commitSha: commitResult.commitSha,
      job: {
        ...job,
        originalDoc: baseDoc.content || '',
        suggestedDoc: input.suggestedDoc,
        streamedFromGitHub: true,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/merge-pr', async (req, res, next) => {
  try {
    const ownedRepoIds = await getOwnedRepoIds(req.user._id);
    const job = await SyncJob.findOne({
      _id: req.params.id,
      repoId: { $in: ownedRepoIds },
    });

    if (!job) {
      return res.status(404).json({ error: 'Sync job not found.' });
    }

    const repo = await Repository.findById(job.repoId);
    if (!repo) {
      return res.status(404).json({ error: 'Associated repository not found.' });
    }

    if (job.status === 'MERGED') {
      const populated = await SyncJob.findById(job._id)
        .populate('repoId', 'owner repoName defaultBranch targetDocPath')
        .lean();
      return res.json({
        job: populated,
        merged: true,
        prNumber: job.prNumber,
        prUrl: job.prUrl,
      });
    }

    if (job.isSimulation) {
      job.status = 'MERGED';
      await job.save();
      const simDocs = await getEphemeralSimulationDocs(job._id.toString());
      const populated = await SyncJob.findById(job._id)
        .populate('repoId', 'owner repoName defaultBranch targetDocPath')
        .lean();
      return res.json({
        job: {
          ...populated,
          originalDoc: simDocs.originalDoc,
          suggestedDoc: simDocs.suggestedDoc,
          streamedFromGitHub: false,
        },
        merged: true,
        dryRun: true,
        prNumber: job.prNumber,
        prUrl: job.prUrl,
      });
    }

    if (!job.prNumber) {
      return res.status(400).json({ error: 'No open GitHub Pull Request found for this sync job.' });
    }

    const token = await resolveUserGithubToken(req.user._id);
    const mergeResult = await mergeDocsPullRequest({
      owner: repo.owner,
      repoName: repo.repoName,
      prNumber: job.prNumber,
      branchName: job.branchName,
      defaultBranch: repo.defaultBranch,
      token,
    });

    job.status = 'MERGED';
    await job.save();

    // Mark all open jobs sharing this rolling PR as MERGED as well
    await SyncJob.updateMany(
      { repoId: job.repoId, prNumber: job.prNumber, status: 'PR_OPEN' },
      { status: 'MERGED' }
    ).catch(() => {});

    const populated = await SyncJob.findById(job._id)
      .populate('repoId', 'owner repoName defaultBranch targetDocPath')
      .lean();
    const streamed = await streamJobDocsFromGitHub(populated, repo, token);

    return res.json({
      job: {
        ...populated,
        originalDoc: streamed.originalDoc,
        suggestedDoc: streamed.suggestedDoc,
        streamedFromGitHub: streamed.streamedFromGitHub,
      },
      merged: mergeResult.merged,
      prNumber: job.prNumber,
      prUrl: job.prUrl,
      branchDeleted: mergeResult.branchDeleted,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/retry', async (req, res, next) => {
  try {
    const ownedRepoIds = await getOwnedRepoIds(req.user._id);
    const job = await SyncJob.findOne({
      _id: req.params.id,
      repoId: { $in: ownedRepoIds },
    });

    if (!job) {
      return res.status(404).json({ error: 'Sync job not found.' });
    }

    if (job.isSimulation) {
      return res.status(400).json({
        error: 'Simulated jobs cannot be retried directly. Re-run the scenario from Repositories.',
      });
    }

    if (job.status === 'QUEUED' || job.status === 'PROCESSING') {
      return res.status(409).json({ error: 'This sync job is already in progress.' });
    }

    job.status = 'QUEUED';
    job.errorMessage = null;
    await job.save();

    await enqueueDocSyncJob({
      syncJobId: job._id.toString(),
      repoId: job.repoId.toString(),
      deliveryId: job.deliveryId,
      queueJobId: `${job.deliveryId}-retry-${Date.now()}`,
      jobType: job.jobType || 'COMMIT_SYNC',
      commitSha: job.commitSha,
      eventType: job.eventType,
      pullNumber: job.prNumber || null,
    });

    const populated = await SyncJob.findById(job._id)
      .populate('repoId', 'owner repoName defaultBranch targetDocPath')
      .lean();

    return res.status(202).json({
      message: 'Sync job re-queued for AI documentation analysis.',
      job: populated,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
