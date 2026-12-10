import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { Worker } from 'bullmq';
import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { createRedisConnection } from '../config/redis.js';
import { DOC_SYNC_QUEUE_NAME, DOC_SYNC_RATE_LIMITER } from '../queues/docSyncQueue.js';
import { Repository } from '../models/Repository.js';
import { SyncJob } from '../models/SyncJob.js';
import { User } from '../models/User.js';
import { decryptSecret } from '../utils/crypto.js';
import { filterMeaningfulFiles, selectBootstrapFiles } from '../utils/noiseFilter.js';
import { renderStandaloneDocsHtml } from '../utils/docRenderer.js';
import { setEphemeralSimulationDocs } from '../utils/ephemeralDocStore.js';
import {
  ROLLING_DOCS_BRANCH,
  assignPullRequestReviewers,
  checkPullRequestStatus,
  createDocsPullRequest,
  fetchCommitFiles,
  fetchFileContentsBatch,
  fetchPullRequestFiles,
  fetchRepoTree,
  fetchTargetDocument,
  updateRollingDocsPullRequest,
} from '../services/githubService.js';
import { analyzeDocDrift, analyzeInitialRepoDocs } from '../services/aiService.js';

function safeDecrypt(ciphertext) {
  if (!ciphertext) return '';
  try {
    return decryptSecret(ciphertext);
  } catch {
    return '';
  }
}

async function findExistingOpenPrJob(repoId, excludeSyncJobId) {
  if (mongoose.connection.readyState !== 1 && !SyncJob.findOne?.mock) {
    return null;
  }
  try {
    const queryOrDoc = SyncJob.findOne({
      repoId,
      status: 'PR_OPEN',
      isSimulation: false,
      _id: { $ne: excludeSyncJobId },
    });
    const doc =
      typeof queryOrDoc?.sort === 'function'
        ? await queryOrDoc.sort({ createdAt: -1 })
        : await queryOrDoc;
    return doc || null;
  } catch {
    return null;
  }
}

async function runInitDocsBootstrap({
  syncJob,
  repo,
  effectiveToken,
  userAiConfig,
}) {
  const { headSha, tree, truncated: treeTruncated } = await fetchRepoTree({
    owner: repo.owner,
    repoName: repo.repoName,
    ref: repo.defaultBranch,
    token: effectiveToken,
  });

  const { selectedFiles, ignoredFiles, inventory } = selectBootstrapFiles(tree, { targetDocPath: repo.targetDocPath });

  if (selectedFiles.length === 0) {
    syncJob.jobType = 'INIT_DOCS';
    syncJob.status = 'SKIPPED_NOISE';
    syncJob.commitSha = headSha || syncJob.commitSha || 'HEAD';
    syncJob.changedFiles = [];
    syncJob.ignoredFiles = ignoredFiles.map((f) => f.filename);
    syncJob.driftScore = 0;
    syncJob.driftSummary =
      'Skipped bootstrap: no analyzable source or structural files found outside ignored directories.';
    await syncJob.save();

    repo.lastSyncedAt = new Date();
    await repo.save();
    return { status: 'SKIPPED_NOISE', syncJobId: syncJob._id.toString() };
  }

  const fetchedFiles = await fetchFileContentsBatch({
    owner: repo.owner,
    repoName: repo.repoName,
    paths: selectedFiles.map((f) => f.path),
    ref: headSha,
    token: effectiveToken,
    maxCharsPerFile: 6500,
  });

  if (fetchedFiles.length === 0) {
    throw new Error(
      `Unable to read source files from ${repo.owner}/${repo.repoName} on branch "${repo.defaultBranch}". Verify repository access and GitHub PAT.`
    );
  }

  const kinds = new Map(selectedFiles.map(({ path, kind }) => [path, kind]));
  const aiResult = await analyzeInitialRepoDocs({
    owner: repo.owner,
    repoName: repo.repoName,
    defaultBranch: repo.defaultBranch,
    targetDocPath: repo.targetDocPath,
    commitSha: headSha,
    files: fetchedFiles.map((file) => ({ ...file, kind: kinds.get(file.filename) })),
    inventory,
    treeTruncated,
    ...userAiConfig,
  });

  const htmlDoc = renderStandaloneDocsHtml({
    markdown: aiResult.updatedMarkdown,
    repoName: `${repo.owner}/${repo.repoName}`,
    branchName: repo.defaultBranch,
    commitSha: headSha || syncJob.commitSha,
    targetDocPath: repo.targetDocPath,
  });

  const prResult = await createDocsPullRequest({
    owner: repo.owner,
    repoName: repo.repoName,
    defaultBranch: repo.defaultBranch,
    targetDocPath: repo.targetDocPath,
    updatedContent: aiResult.updatedMarkdown,
    updatedHtmlContent: htmlDoc,
    commitSha: headSha || syncJob.commitSha,
    driftScore: 100,
    driftSummary: aiResult.driftSummary,
    jobType: 'INIT_DOCS',
    prTitle: '[DocSync AI] Generate project documentation',
    token: effectiveToken,
  });

  const assignedReviewers = await assignPullRequestReviewers({
    owner: repo.owner,
    repoName: repo.repoName,
    prNumber: prResult.prNumber,
    changedFiles: fetchedFiles.map((f) => f.filename),
    commitAuthor: syncJob.author,
    ref: repo.defaultBranch,
    token: effectiveToken,
  });

  syncJob.jobType = 'INIT_DOCS';
  syncJob.status = 'PR_OPEN';
  syncJob.commitSha = headSha || syncJob.commitSha || 'HEAD';
  syncJob.changedFiles = fetchedFiles.map((f) => f.filename);
  syncJob.ignoredFiles = ignoredFiles.map((f) => f.filename);
  syncJob.driftScore = 100;
  syncJob.driftSummary = aiResult.driftSummary;
  syncJob.branchName = prResult.branchName;
  syncJob.prNumber = prResult.prNumber;
  syncJob.prUrl = prResult.prUrl;
  syncJob.assignedReviewers = assignedReviewers;
  syncJob.aiProvider = aiResult.provider;
  syncJob.errorMessage = null;
  await syncJob.save();

  repo.lastSyncedAt = new Date();
  await repo.save();

  return {
    status: 'PR_OPEN',
    jobType: 'INIT_DOCS',
    syncJobId: syncJob._id.toString(),
    driftScore: 100,
    branchName: prResult.branchName,
    prNumber: prResult.prNumber,
    prUrl: prResult.prUrl,
    assignedReviewers,
  };
}

export async function processDocSyncJob(job) {
  const {
    syncJobId,
    repoId,
    commitSha,
    eventType,
    pullNumber,
    simulation,
    jobType: requestedJobType,
  } = job.data;

  const syncJob = await SyncJob.findById(syncJobId);
  if (!syncJob) {
    throw new Error(`SyncJob ${syncJobId} not found`);
  }

  const repo = await Repository.findById(repoId);
  if (!repo) {
    throw new Error(`Repository ${repoId} not found`);
  }

  const ownerUser = await User.findById(repo.userId).select(
    '+githubAccessToken +geminiApiKey +openaiApiKey'
  );
  const userToken = safeDecrypt(ownerUser?.githubAccessToken);
  const userGeminiKey = safeDecrypt(ownerUser?.geminiApiKey);
  const userOpenaiKey = safeDecrypt(ownerUser?.openaiApiKey);
  const effectiveToken = userToken || env.githubToken || '';

  const userAiConfig = {
    geminiApiKey: userGeminiKey,
    geminiModel: ownerUser?.geminiModel || '',
    openaiApiKey: userOpenaiKey,
    openaiModel: ownerUser?.openaiModel || '',
  };

  syncJob.status = 'PROCESSING';
  syncJob.errorMessage = null;
  await syncJob.save();

  const effectiveJobType = requestedJobType || syncJob.jobType || 'COMMIT_SYNC';
  if (effectiveJobType === 'INIT_DOCS' && !simulation) {
    return runInitDocsBootstrap({
      syncJob,
      repo,
      effectiveToken,
      userAiConfig,
    });
  }

  let rawFiles = [];
  let resolvedCommitMessage = syncJob.commitMessage;
  let resolvedAuthor = syncJob.author;

  if (simulation && Array.isArray(simulation.files)) {
    rawFiles = simulation.files;
  } else if (eventType === 'pull_request' && pullNumber) {
    rawFiles = await fetchPullRequestFiles({
      owner: repo.owner,
      repoName: repo.repoName,
      pullNumber,
      token: effectiveToken,
    });
  } else {
    const commitData = await fetchCommitFiles({
      owner: repo.owner,
      repoName: repo.repoName,
      commitSha,
      token: effectiveToken,
    });
    rawFiles = commitData.files;
    resolvedCommitMessage = commitData.commitMessage || resolvedCommitMessage;
    resolvedAuthor = commitData.author || resolvedAuthor;
  }

  const { meaningfulFiles, ignoredFiles, hasMeaningfulChanges } = filterMeaningfulFiles(rawFiles, {
    targetDocPath: repo.targetDocPath,
  });

  if (!hasMeaningfulChanges) {
    syncJob.status = 'SKIPPED_NOISE';
    syncJob.changedFiles = rawFiles.map((f) => f.filename).filter(Boolean);
    syncJob.ignoredFiles = ignoredFiles.map((f) => f.filename);
    syncJob.driftScore = 0;
    syncJob.driftSummary =
      'Skipped: only non-functional changes (documentations/, lockfiles, assets, stylesheets, tests, target doc edits, or whitespace-only diffs) were detected.';
    await syncJob.save();

    repo.lastSyncedAt = new Date();
    await repo.save();

    return { status: 'SKIPPED_NOISE', syncJobId: syncJob._id.toString() };
  }

  // Simulated demo runs have no remote GitHub PR branch — use ephemeral Redis TTL cache (zero MongoDB doc storage)
  if (simulation) {
    const originalDoc = simulation.fallbackOriginalDoc || '';
    const aiResult = await analyzeDocDrift({
      owner: repo.owner,
      repoName: repo.repoName,
      targetDocPath: repo.targetDocPath,
      commitSha,
      commitMessage: resolvedCommitMessage,
      author: resolvedAuthor,
      files: meaningfulFiles,
      originalDoc,
      isSimulation: true,
      ...userAiConfig,
    });

    await setEphemeralSimulationDocs(syncJob._id.toString(), {
      originalDoc,
      suggestedDoc: aiResult.updatedMarkdown,
    });

    const demoPrNumber = Math.floor(100 + Math.random() * 900);
    const demoBranchName = ROLLING_DOCS_BRANCH;

    syncJob.jobType = 'COMMIT_SYNC';
    syncJob.status = 'PR_OPEN';
    syncJob.commitMessage = resolvedCommitMessage;
    syncJob.author = resolvedAuthor;
    syncJob.changedFiles = meaningfulFiles.map((f) => f.filename);
    syncJob.ignoredFiles = ignoredFiles.map((f) => f.filename);
    syncJob.driftScore = aiResult.driftScore;
    syncJob.driftSummary = aiResult.driftSummary;
    syncJob.branchName = demoBranchName;
    syncJob.prNumber = demoPrNumber;
    syncJob.prUrl = `https://github.com/${repo.owner}/${repo.repoName}/pull/${demoPrNumber}`;
    syncJob.aiProvider = aiResult.provider;
    syncJob.errorMessage = null;
    await syncJob.save();

    repo.lastSyncedAt = new Date();
    await repo.save();

    return {
      status: 'PR_OPEN',
      jobType: 'COMMIT_SYNC',
      syncJobId: syncJob._id.toString(),
      driftScore: aiResult.driftScore,
    };
  }

  // Real COMMIT_SYNC with Single Rolling PR per Repo:
  // 1. Check if this repository already has an open PR on GitHub via SyncJob + pulls.get
  let openRollingPr = null;
  const existingOpenJob = await findExistingOpenPrJob(repo._id, syncJob._id);
  if (existingOpenJob?.prNumber) {
    const prStatus = await checkPullRequestStatus({
      owner: repo.owner,
      repoName: repo.repoName,
      prNumber: existingOpenJob.prNumber,
      token: effectiveToken,
    }).catch(() => ({ isOpen: false, merged: false }));

    if (prStatus.isOpen) {
      openRollingPr = {
        ...prStatus,
        branchName: prStatus.branchName || existingOpenJob.branchName || ROLLING_DOCS_BRANCH,
        existingReviewers: existingOpenJob.assignedReviewers || [],
      };
    } else if (typeof existingOpenJob.save === 'function') {
      existingOpenJob.status = prStatus.merged ? 'MERGED' : existingOpenJob.status;
      await existingOpenJob.save().catch(() => {});
    }
  }

  if (openRollingPr) {
    // 2A. Open rolling PR exists -> fetch latest targetDocPath from the rolling branch first
    const rollingDoc = await fetchTargetDocument({
      owner: repo.owner,
      repoName: repo.repoName,
      targetDocPath: repo.targetDocPath,
      ref: openRollingPr.branchName,
      token: effectiveToken,
    });

    const baseDoc = rollingDoc.exists
      ? rollingDoc
      : await fetchTargetDocument({
          owner: repo.owner,
          repoName: repo.repoName,
          targetDocPath: repo.targetDocPath,
          ref: repo.defaultBranch,
          token: effectiveToken,
        });

    if (!baseDoc.exists) {
      return runInitDocsBootstrap({
        syncJob,
        repo,
        effectiveToken,
        userAiConfig,
      });
    }

    const aiResult = await analyzeDocDrift({
      owner: repo.owner,
      repoName: repo.repoName,
      targetDocPath: repo.targetDocPath,
      commitSha,
      commitMessage: resolvedCommitMessage,
      author: resolvedAuthor,
      files: meaningfulFiles,
      originalDoc: baseDoc.content,
      isSimulation: false,
      ...userAiConfig,
    });

    const htmlDoc = renderStandaloneDocsHtml({
      markdown: aiResult.updatedMarkdown,
      repoName: `${repo.owner}/${repo.repoName}`,
      branchName: openRollingPr.branchName,
      commitSha,
      targetDocPath: repo.targetDocPath,
    });

    const prResult = await updateRollingDocsPullRequest({
      owner: repo.owner,
      repoName: repo.repoName,
      prNumber: openRollingPr.prNumber,
      prUrl: openRollingPr.prUrl,
      branchName: openRollingPr.branchName,
      targetDocPath: repo.targetDocPath,
      updatedContent: aiResult.updatedMarkdown,
      updatedHtmlContent: htmlDoc,
      commitSha,
      commitMessage: resolvedCommitMessage,
      driftScore: aiResult.driftScore,
      driftSummary: aiResult.driftSummary,
      previousBody: openRollingPr.body,
      token: effectiveToken,
    });

    const newlyAssigned = await assignPullRequestReviewers({
      owner: repo.owner,
      repoName: repo.repoName,
      prNumber: prResult.prNumber,
      changedFiles: meaningfulFiles.map((f) => f.filename),
      commitAuthor: resolvedAuthor,
      ref: repo.defaultBranch,
      token: effectiveToken,
    });
    const combinedReviewers = Array.from(
      new Set([...(openRollingPr.existingReviewers || []), ...newlyAssigned])
    );

    syncJob.jobType = 'COMMIT_SYNC';
    syncJob.status = 'PR_OPEN';
    syncJob.commitMessage = resolvedCommitMessage;
    syncJob.author = resolvedAuthor;
    syncJob.changedFiles = meaningfulFiles.map((f) => f.filename);
    syncJob.ignoredFiles = ignoredFiles.map((f) => f.filename);
    syncJob.driftScore = aiResult.driftScore;
    syncJob.driftSummary = aiResult.driftSummary;
    syncJob.branchName = prResult.branchName;
    syncJob.prNumber = prResult.prNumber;
    syncJob.prUrl = prResult.prUrl;
    syncJob.assignedReviewers = combinedReviewers;
    syncJob.aiProvider = aiResult.provider;
    syncJob.errorMessage = null;
    await syncJob.save();

    repo.lastSyncedAt = new Date();
    await repo.save();

    return {
      status: 'PR_OPEN',
      jobType: 'COMMIT_SYNC',
      reusedRollingPr: true,
      syncJobId: syncJob._id.toString(),
      driftScore: aiResult.driftScore,
      branchName: prResult.branchName,
      prNumber: prResult.prNumber,
      prUrl: prResult.prUrl,
      assignedReviewers: combinedReviewers,
    };
  }

  // 2B. No open rolling PR exists -> fetch live doc from defaultBranch (fallback to INIT_DOCS if missing)
  const remoteDoc = await fetchTargetDocument({
    owner: repo.owner,
    repoName: repo.repoName,
    targetDocPath: repo.targetDocPath,
    ref: repo.defaultBranch,
    token: effectiveToken,
  });

  if (!remoteDoc.exists) {
    return runInitDocsBootstrap({
      syncJob,
      repo,
      effectiveToken,
      userAiConfig,
    });
  }

  const aiResult = await analyzeDocDrift({
    owner: repo.owner,
    repoName: repo.repoName,
    targetDocPath: repo.targetDocPath,
    commitSha,
    commitMessage: resolvedCommitMessage,
    author: resolvedAuthor,
    files: meaningfulFiles,
    originalDoc: remoteDoc.content,
    isSimulation: false,
    ...userAiConfig,
  });

  const htmlDoc = renderStandaloneDocsHtml({
    markdown: aiResult.updatedMarkdown,
    repoName: `${repo.owner}/${repo.repoName}`,
    branchName: ROLLING_DOCS_BRANCH,
    commitSha,
    targetDocPath: repo.targetDocPath,
  });

  const prResult = await createDocsPullRequest({
    owner: repo.owner,
    repoName: repo.repoName,
    defaultBranch: repo.defaultBranch,
    targetDocPath: repo.targetDocPath,
    updatedContent: aiResult.updatedMarkdown,
    updatedHtmlContent: htmlDoc,
    commitSha,
    driftScore: aiResult.driftScore,
    driftSummary: aiResult.driftSummary,
    jobType: 'COMMIT_SYNC',
    desiredBranchName: ROLLING_DOCS_BRANCH,
    prTitle: '[DocSync AI] Sync documentation updates',
    token: effectiveToken,
  });

  const assignedReviewers = await assignPullRequestReviewers({
    owner: repo.owner,
    repoName: repo.repoName,
    prNumber: prResult.prNumber,
    changedFiles: meaningfulFiles.map((f) => f.filename),
    commitAuthor: resolvedAuthor,
    ref: repo.defaultBranch,
    token: effectiveToken,
  });

  syncJob.jobType = 'COMMIT_SYNC';
  syncJob.status = 'PR_OPEN';
  syncJob.commitMessage = resolvedCommitMessage;
  syncJob.author = resolvedAuthor;
  syncJob.changedFiles = meaningfulFiles.map((f) => f.filename);
  syncJob.ignoredFiles = ignoredFiles.map((f) => f.filename);
  syncJob.driftScore = aiResult.driftScore;
  syncJob.driftSummary = aiResult.driftSummary;
  syncJob.branchName = prResult.branchName;
  syncJob.prNumber = prResult.prNumber;
  syncJob.prUrl = prResult.prUrl;
  syncJob.assignedReviewers = assignedReviewers;
  syncJob.aiProvider = aiResult.provider;
  syncJob.errorMessage = null;
  await syncJob.save();

  repo.lastSyncedAt = new Date();
  await repo.save();

  return {
    status: 'PR_OPEN',
    jobType: 'COMMIT_SYNC',
    reusedRollingPr: false,
    syncJobId: syncJob._id.toString(),
    driftScore: aiResult.driftScore,
    branchName: prResult.branchName,
    prNumber: prResult.prNumber,
    prUrl: prResult.prUrl,
    assignedReviewers,
  };
}

let activeWorker = null;
let workerConnection = null;

export function startDocSyncWorker() {
  if (activeWorker) return activeWorker;

  workerConnection = createRedisConnection();
  activeWorker = new Worker(DOC_SYNC_QUEUE_NAME, processDocSyncJob, {
    connection: workerConnection,
    concurrency: env.workerConcurrency,
    limiter: DOC_SYNC_RATE_LIMITER,
  });

  activeWorker.on('completed', (job, result) => {
    console.log(`[Worker] Job ${job.id} finished -> ${result?.status} (${result?.jobType || 'SYNC'})`);
  });

  activeWorker.on('failed', async (job, err) => {
    console.error(`[Worker] Job ${job?.id} attempt failed: ${err.message}`);
    const attemptsAllowed = job?.opts?.attempts || env.bullmqAttempts;
    if (job && job.attemptsMade >= attemptsAllowed && job.data?.syncJobId) {
      try {
        await SyncJob.findByIdAndUpdate(job.data.syncJobId, {
          status: 'FAILED',
          errorMessage: err.message,
        });
      } catch (updateErr) {
        console.error('[Worker] Failed to mark SyncJob as FAILED:', updateErr.message);
      }
    }
  });

  console.log(
    `[Worker] BullMQ docSyncWorker started (concurrency=${env.workerConcurrency}, limiter=${DOC_SYNC_RATE_LIMITER.max}/${DOC_SYNC_RATE_LIMITER.duration}ms)`
  );
  return activeWorker;
}

export async function stopDocSyncWorker() {
  if (activeWorker) {
    await activeWorker.close();
    activeWorker = null;
  }
  if (workerConnection) {
    await workerConnection.quit();
    workerConnection = null;
  }
}

const isMainEntry =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainEntry) {
  connectDatabase()
    .then(() => {
      startDocSyncWorker();
    })
    .catch((err) => {
      console.error('[Worker] Fatal startup error:', err);
      process.exit(1);
    });

  const shutdown = async () => {
    console.log('[Worker] Shutting down...');
    await stopDocSyncWorker();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
