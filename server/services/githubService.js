import { Octokit } from '@octokit/rest';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { deriveHtmlDocPath } from '../utils/docRenderer.js';
import { normalizeRepoPath } from '../utils/noiseFilter.js';
import { scrubSecrets } from '../utils/secretScrubber.js';

export const ROLLING_DOCS_BRANCH = 'docs/sync-rolling';
const VALID_GITHUB_LOGIN_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

export function createOctokitClient(token) {
  const effectiveToken = token || env.githubToken || undefined;
  return new Octokit({
    auth: effectiveToken,
    userAgent: 'DocSync-AI/2.0.0',
  });
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function codeownersPatternToRegex(rawPattern) {
  let pattern = String(rawPattern || '').trim();
  if (!pattern) return null;
  if (pattern === '*') return /^.*$/;

  const anchored = pattern.startsWith('/');
  if (anchored) {
    pattern = pattern.slice(1);
  }

  const directoryOnly = pattern.endsWith('/');
  if (directoryOnly) {
    pattern = pattern.slice(0, -1);
  }

  let regexStr = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          regexStr += '(?:.*/)?';
          i += 2;
        } else {
          regexStr += '.*';
          i += 1;
        }
      } else {
        regexStr += '[^/]*';
      }
    } else if (ch === '?') {
      regexStr += '[^/]';
    } else {
      regexStr += escapeRegExp(ch);
    }
  }

  const prefix = anchored ? '^' : '(?:^|.*/)';
  const suffix = directoryOnly ? '/.*$' : '(?:/.*)?$';
  return new RegExp(`${prefix}${regexStr}${suffix}`);
}

/**
 * Parse `.github/CODEOWNERS` content and return deduplicated GitHub user handles
 * matching the changed files (following GitHub's last-matching-rule-wins precedence).
 */
export function parseCodeownersMatches(codeownersContent = '', changedFiles = []) {
  if (!codeownersContent || !Array.isArray(changedFiles) || changedFiles.length === 0) {
    return [];
  }

  const rules = [];
  for (const rawLine of String(codeownersContent).split(/\r?\n/)) {
    const cleaned = rawLine.replace(/(^|\s)#.*$/, '').trim();
    if (!cleaned) continue;

    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length < 2) continue;

    const pattern = parts[0];
    const regex = codeownersPatternToRegex(pattern);
    if (!regex) continue;

    const owners = parts
      .slice(1)
      .filter((owner) => owner.startsWith('@') && !owner.includes('/'))
      .map((owner) => owner.slice(1).trim())
      .filter((handle) => VALID_GITHUB_LOGIN_RE.test(handle));

    if (owners.length > 0) {
      rules.push({ regex, owners });
    }
  }

  if (rules.length === 0) return [];

  const matched = new Set();
  for (const rawFile of changedFiles) {
    const file = normalizeRepoPath(rawFile);
    if (!file) continue;

    let fileOwners = [];
    for (const rule of rules) {
      if (rule.regex.test(file)) {
        fileOwners = rule.owners;
      }
    }
    for (const handle of fileOwners) {
      matched.add(handle);
    }
  }

  return Array.from(matched);
}

function normalizeReviewerCandidate(handle, tokenOwnerLogin = '') {
  const clean = String(handle || '').replace(/^@/, '').trim();
  if (!clean || clean === 'unknown' || clean.endsWith('[bot]')) return '';
  if (!VALID_GITHUB_LOGIN_RE.test(clean)) return '';
  if (tokenOwnerLogin && clean.toLowerCase() === tokenOwnerLogin.toLowerCase()) return '';
  return clean;
}

export async function assignPullRequestReviewers({
  owner,
  repoName,
  prNumber,
  changedFiles = [],
  commitAuthor = '',
  ref = 'main',
  token,
}) {
  const effectiveToken = token || env.githubToken;
  if (!effectiveToken || !prNumber) {
    return [];
  }

  try {
    const octokit = createOctokitClient(effectiveToken);

    let tokenOwnerLogin = '';
    try {
      const { data: me } = await octokit.rest.users.getAuthenticated();
      tokenOwnerLogin = me?.login || '';
    } catch {
      tokenOwnerLogin = '';
    }

    let candidateHandles = [];
    try {
      const codeowners = await fetchTargetDocument({
        owner,
        repoName,
        targetDocPath: '.github/CODEOWNERS',
        ref,
        token: effectiveToken,
      });
      if (codeowners.exists && codeowners.content) {
        candidateHandles = parseCodeownersMatches(codeowners.content, changedFiles)
          .map((h) => normalizeReviewerCandidate(h, tokenOwnerLogin))
          .filter(Boolean);
      }
    } catch {
      candidateHandles = [];
    }

    if (candidateHandles.length === 0) {
      const fallbackAuthor = normalizeReviewerCandidate(commitAuthor, tokenOwnerLogin);
      if (fallbackAuthor) {
        candidateHandles = [fallbackAuthor];
      }
    }

    const reviewers = Array.from(new Set(candidateHandles)).slice(0, 5);
    if (reviewers.length === 0) {
      return [];
    }

    await octokit.rest.pulls.requestReviewers({
      owner,
      repo: repoName,
      pull_number: prNumber,
      reviewers,
    });

    return reviewers;
  } catch (err) {
    console.warn(
      `[GitHub] Non-fatal reviewer assignment skipped for ${owner}/${repoName}#${prNumber}: ${err.message}`
    );
    return [];
  }
}

export async function fetchCommitFiles({ owner, repoName, commitSha, token }) {
  const octokit = createOctokitClient(token);
  const { data } = await octokit.rest.repos.getCommit({
    owner,
    repo: repoName,
    ref: commitSha,
  });

  const files = (data.files || []).map((file) => ({
    filename: file.filename,
    status: file.status,
    patch: file.patch || '',
    additions: file.additions || 0,
    deletions: file.deletions || 0,
  }));

  return {
    commitSha: data.sha || commitSha,
    commitMessage: data.commit?.message || '',
    author:
      data.author?.login ||
      data.commit?.author?.name ||
      data.commit?.author?.email ||
      'unknown',
    files,
  };
}

export async function fetchPullRequestFiles({ owner, repoName, pullNumber, token }) {
  const octokit = createOctokitClient(token);
  const { data } = await octokit.rest.pulls.listFiles({
    owner,
    repo: repoName,
    pull_number: pullNumber,
    per_page: 100,
  });

  return data.map((file) => ({
    filename: file.filename,
    status: file.status,
    patch: file.patch || '',
    additions: file.additions || 0,
    deletions: file.deletions || 0,
  }));
}

export async function fetchTargetDocument({ owner, repoName, targetDocPath, ref, token }) {
  const octokit = createOctokitClient(token);
  const cleanPath = normalizeRepoPath(targetDocPath) || 'documentations/PROJECT_DOCS.md';
  try {
    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo: repoName,
      path: cleanPath,
      ref,
    });

    if (Array.isArray(data) || !('content' in data)) {
      return { exists: false, content: '', sha: null };
    }

    const decoded = Buffer.from(data.content, 'base64').toString('utf8');
    return { exists: true, content: decoded, sha: data.sha };
  } catch (err) {
    if (err.status === 404) {
      return { exists: false, content: '', sha: null };
    }
    throw err;
  }
}

export async function checkPullRequestStatus({ owner, repoName, prNumber, token }) {
  if (!prNumber) {
    return { isOpen: false, merged: false };
  }
  const octokit = createOctokitClient(token);
  try {
    const { data } = await octokit.rest.pulls.get({
      owner,
      repo: repoName,
      pull_number: prNumber,
    });
    return {
      isOpen: data.state === 'open',
      merged: Boolean(data.merged),
      prNumber: data.number,
      prUrl: data.html_url,
      branchName: data.head?.ref || '',
      headSha: data.head?.sha || '',
      body: data.body || '',
    };
  } catch (err) {
    if (err.status === 404) {
      return { isOpen: false, merged: false };
    }
    throw err;
  }
}

export async function checkRepoAndDocStatus({
  owner,
  repoName,
  defaultBranch = 'main',
  targetDocPath = 'documentations/PROJECT_DOCS.md',
  token,
}) {
  const octokit = createOctokitClient(token);
  try {
    await octokit.rest.repos.get({ owner, repo: repoName });
  } catch (err) {
    if (err.status === 404 || err.status === 401 || err.status === 403) {
      return { reachable: false, docExists: false, headSha: '', reason: err.message };
    }
    throw err;
  }

  let headSha = '';
  try {
    const { data: refData } = await octokit.rest.git.getRef({
      owner,
      repo: repoName,
      ref: `heads/${defaultBranch}`,
    });
    headSha = refData.object?.sha || '';
  } catch (err) {
    if (err.status === 404) {
      return {
        reachable: false,
        docExists: false,
        headSha: '',
        reason: `Branch "${defaultBranch}" not found`,
      };
    }
    throw err;
  }

  const doc = await fetchTargetDocument({
    owner,
    repoName,
    targetDocPath,
    ref: defaultBranch,
    token,
  });

  return {
    reachable: true,
    docExists: doc.exists,
    headSha,
    docSha: doc.sha,
  };
}

export async function fetchRepoTree({ owner, repoName, ref = 'main', token }) {
  const octokit = createOctokitClient(token);
  const { data: refData } = await octokit.rest.git.getRef({
    owner,
    repo: repoName,
    ref: `heads/${ref}`,
  });

  const headSha = refData.object.sha;
  const { data: treeData } = await octokit.rest.git.getTree({
    owner,
    repo: repoName,
    tree_sha: headSha,
    recursive: 'true',
  });

  return {
    headSha,
    tree: treeData.tree || [],
    truncated: Boolean(treeData.truncated),
  };
}

export async function fetchFileContentsBatch({
  owner,
  repoName,
  paths = [],
  ref = 'main',
  token,
  maxCharsPerFile = 4500,
}) {
  const results = [];
  const concurrency = 6;

  for (let index = 0; index < paths.length; index += concurrency) {
    const batch = await Promise.all(paths.slice(index, index + concurrency).map(async (filePath) => {
      try {
        const file = await fetchTargetDocument({ owner, repoName, targetDocPath: filePath, ref, token });
        if (!file.exists || !file.content || file.content.includes('\0')) return null;

        const source = scrubSecrets(file.content);
        const truncated = source.length > maxCharsPerFile;
        const headLength = Math.floor(maxCharsPerFile * 0.7);
        const content = truncated
          ? `${source.slice(0, headLength)}\n\n[Middle of source omitted]\n\n${source.slice(-(maxCharsPerFile - headLength))}`
          : source;
        return { filename: filePath, content, truncated };
      } catch (error) {
        if (error.status === 404 || error.status === 422) return null;
        throw error;
      }
    }));
    results.push(...batch.filter(Boolean));
  }
  return results;
}

export async function commitFilesToBranch({
  owner,
  repoName,
  branchName,
  baseSha,
  commitMessage,
  files = [],
  token,
}) {
  const effectiveToken = token || env.githubToken;
  if (!effectiveToken) {
    throw new AppError(
      'GitHub Personal Access Token is required to commit documentation to GitHub.',
      400
    );
  }

  const octokit = createOctokitClient(effectiveToken);

  let parentSha = baseSha;
  if (!parentSha) {
    const { data: branchRef } = await octokit.rest.git.getRef({
      owner,
      repo: repoName,
      ref: `heads/${branchName}`,
    });
    parentSha = branchRef.object.sha;
  }

  const { data: parentCommit } = await octokit.rest.git.getCommit({
    owner,
    repo: repoName,
    commit_sha: parentSha,
  });

  const treeEntries = files.map((file) => ({
    path: normalizeRepoPath(file.path),
    mode: '100644',
    type: 'blob',
    content: file.content,
  }));

  const { data: createdTree } = await octokit.rest.git.createTree({
    owner,
    repo: repoName,
    base_tree: parentCommit.tree.sha,
    tree: treeEntries,
  });

  const { data: createdCommit } = await octokit.rest.git.createCommit({
    owner,
    repo: repoName,
    message: commitMessage,
    tree: createdTree.sha,
    parents: [parentSha],
  });

  await octokit.rest.git.updateRef({
    owner,
    repo: repoName,
    ref: `heads/${branchName}`,
    sha: createdCommit.sha,
  });

  return {
    branchName,
    commitSha: createdCommit.sha,
  };
}

function formatPrBody({
  jobType,
  commitSha,
  normalizedDocPath,
  htmlDocPath,
  driftScore,
  driftSummary,
  previousBody = '',
  isRollingUpdate = false,
}) {
  const shortSha = String(commitSha || 'manual').slice(0, 7);
  const heading = isRollingUpdate
    ? '## DocSync AI Rolling Documentation Update'
    : `## DocSync AI Automated Documentation ${jobType === 'INIT_DOCS' ? 'Bootstrap' : 'Update'}`;

  const latestSection = [
    heading,
    '',
    `- **Job Type:** \`${jobType}\``,
    `- **Latest Source Commit:** \`${commitSha || shortSha}\``,
    `- **Markdown Source:** \`${normalizedDocPath}\``,
    `- **Standalone HTML:** \`${htmlDocPath}\``,
    `- **Detected Drift Score:** **${driftScore}/100**`,
    '',
    '### Latest Summary of Changes',
    driftSummary || '_Synchronized documentation with repository codebase._',
  ].join('\n');

  if (!isRollingUpdate || !previousBody) {
    return [
      latestSection,
      '',
      '---',
      '_Zero-Data-Retention Mode: Documentation lives exclusively in GitHub via DocSync AI._',
    ].join('\n');
  }

  return [
    latestSection,
    '',
    '<details>',
    `<summary>Previous Rolling Updates (before ${shortSha})</summary>`,
    '',
    previousBody,
    '',
    '</details>',
  ].join('\n');
}

export async function updateRollingDocsPullRequest({
  owner,
  repoName,
  prNumber,
  prUrl,
  branchName = ROLLING_DOCS_BRANCH,
  targetDocPath = 'documentations/PROJECT_DOCS.md',
  updatedContent,
  updatedHtmlContent,
  commitSha,
  commitMessage,
  driftScore,
  driftSummary,
  previousBody = '',
  token,
}) {
  const effectiveToken = token || env.githubToken;
  if (!effectiveToken) {
    throw new AppError(
      'GitHub Personal Access Token is required to update the rolling Pull Request.',
      400
    );
  }

  const octokit = createOctokitClient(effectiveToken);
  const shortSha = String(commitSha || 'manual').slice(0, 7);
  const normalizedDocPath = normalizeRepoPath(targetDocPath) || 'documentations/PROJECT_DOCS.md';
  const htmlDocPath = deriveHtmlDocPath(normalizedDocPath);

  const filesToCommit = [{ path: normalizedDocPath, content: updatedContent }];
  if (updatedHtmlContent) {
    filesToCommit.push({ path: htmlDocPath, content: updatedHtmlContent });
  }

  await commitFilesToBranch({
    owner,
    repoName,
    branchName,
    commitMessage: `docs: roll forward ${normalizedDocPath} for commit ${shortSha}`,
    files: filesToCommit,
    token: effectiveToken,
  });

  const nextBody = formatPrBody({
    jobType: 'COMMIT_SYNC',
    commitSha,
    normalizedDocPath,
    htmlDocPath,
    driftScore,
    driftSummary,
    previousBody,
    isRollingUpdate: true,
  });

  try {
    await octokit.rest.pulls.update({
      owner,
      repo: repoName,
      pull_number: prNumber,
      body: nextBody,
    });
  } catch (err) {
    console.warn(`[GitHub] Non-fatal PR body update skipped for #${prNumber}: ${err.message}`);
  }

  try {
    await octokit.rest.issues.createComment({
      owner,
      repo: repoName,
      issue_number: prNumber,
      body: [
        `### Rolled Commit \`${shortSha}\``,
        commitMessage ? `> ${commitMessage.split('\n')[0]}` : '',
        `- **Drift Score:** **${driftScore}/100**`,
        '',
        driftSummary || '_Updated documentation on rolling PR branch._',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  } catch (err) {
    console.warn(`[GitHub] Non-fatal PR comment skipped for #${prNumber}: ${err.message}`);
  }

  return {
    prUrl,
    prNumber,
    branchName,
  };
}

export async function createDocsPullRequest({
  owner,
  repoName,
  defaultBranch = 'main',
  targetDocPath = 'documentations/PROJECT_DOCS.md',
  updatedContent,
  updatedHtmlContent,
  commitSha,
  driftScore,
  driftSummary,
  jobType = 'COMMIT_SYNC',
  desiredBranchName,
  prTitle,
  token,
}) {
  const effectiveToken = token || env.githubToken;
  if (!effectiveToken) {
    throw new AppError(
      'GitHub Personal Access Token is required to create a Pull Request. Add your PAT in Settings.',
      400
    );
  }

  const octokit = createOctokitClient(effectiveToken);
  const shortSha = String(commitSha || 'manual').slice(0, 7);
  const normalizedDocPath = normalizeRepoPath(targetDocPath) || 'documentations/PROJECT_DOCS.md';
  const htmlDocPath = deriveHtmlDocPath(normalizedDocPath);

  // 1. Resolve base branch HEAD SHA
  const { data: baseRef } = await octokit.rest.git.getRef({
    owner,
    repo: repoName,
    ref: `heads/${defaultBranch}`,
  });
  const baseSha = baseRef.object.sha;

  // 2. Create deterministic rolling branch (or unique init branch) cleanly
  const defaultBranchCandidate =
    jobType === 'INIT_DOCS'
      ? `docs/init-documentation-${Date.now().toString().slice(-6)}`
      : ROLLING_DOCS_BRANCH;
  let branchName = desiredBranchName || defaultBranchCandidate;
  let reuseHeadSha = baseSha;

  try {
    await octokit.rest.git.createRef({
      owner,
      repo: repoName,
      ref: `refs/heads/${branchName}`,
      sha: baseSha,
    });
  } catch (err) {
    if (err.status === 422) {
      if (branchName === ROLLING_DOCS_BRANCH) {
        // Check if an open PR already exists on GitHub for docs/sync-rolling
        try {
          const { data: openPrs } = await octokit.rest.pulls.list({
            owner,
            repo: repoName,
            state: 'open',
            head: `${owner}:${ROLLING_DOCS_BRANCH}`,
          });
          if (Array.isArray(openPrs) && openPrs.length > 0) {
            const existingPr = openPrs[0];
            return updateRollingDocsPullRequest({
              owner,
              repoName,
              prNumber: existingPr.number,
              prUrl: existingPr.html_url,
              branchName: ROLLING_DOCS_BRANCH,
              targetDocPath: normalizedDocPath,
              updatedContent,
              updatedHtmlContent,
              commitSha,
              driftScore,
              driftSummary,
              previousBody: existingPr.body || '',
              token: effectiveToken,
            });
          }
        } catch {
          // Proceed to force-reset stale closed rolling branch to baseSha
        }

        await octokit.rest.git.updateRef({
          owner,
          repo: repoName,
          ref: `heads/${branchName}`,
          sha: baseSha,
          force: true,
        });
        reuseHeadSha = baseSha;
      } else {
        branchName = `${branchName}-${Date.now().toString().slice(-4)}`;
        await octokit.rest.git.createRef({
          owner,
          repo: repoName,
          ref: `refs/heads/${branchName}`,
          sha: baseSha,
        });
      }
    } else {
      throw err;
    }
  }

  // 3. Atomically commit both Markdown and standalone HTML docs to the branch
  const filesToCommit = [{ path: normalizedDocPath, content: updatedContent }];
  if (updatedHtmlContent) {
    filesToCommit.push({ path: htmlDocPath, content: updatedHtmlContent });
  }

  const commitMessage =
    jobType === 'INIT_DOCS'
      ? `docs: initialize ${normalizedDocPath} and ${htmlDocPath}`
      : `docs: synchronize ${normalizedDocPath} for commit ${shortSha}`;

  await commitFilesToBranch({
    owner,
    repoName,
    branchName,
    baseSha: reuseHeadSha,
    commitMessage,
    files: filesToCommit,
    token: effectiveToken,
  });

  // 4. Open Pull Request against defaultBranch
  const prBody = formatPrBody({
    jobType,
    commitSha: commitSha || baseSha,
    normalizedDocPath,
    htmlDocPath,
    driftScore,
    driftSummary,
  });

  const resolvedTitle =
    prTitle ||
    (jobType === 'INIT_DOCS'
      ? '[DocSync AI] Initialize project documentation'
      : '[DocSync AI] Sync documentation updates');

  const { data: pr } = await octokit.rest.pulls.create({
    owner,
    repo: repoName,
    title: resolvedTitle,
    head: branchName,
    base: defaultBranch,
    body: prBody,
  });

  return {
    prUrl: pr.html_url,
    prNumber: pr.number,
    branchName,
  };
}

export async function mergeDocsPullRequest({
  owner,
  repoName,
  prNumber,
  branchName,
  defaultBranch = 'main',
  commitTitle,
  token,
}) {
  const effectiveToken = token || env.githubToken;
  if (!effectiveToken) {
    throw new AppError(
      'GitHub Personal Access Token is required to merge a Pull Request. Add your PAT in Settings.',
      400
    );
  }

  const octokit = createOctokitClient(effectiveToken);
  const { data: mergeData } = await octokit.rest.pulls.merge({
    owner,
    repo: repoName,
    pull_number: prNumber,
    merge_method: 'squash',
    commit_title: commitTitle || `docs: merge DocSync AI documentation PR #${prNumber}`,
  });

  let branchDeleted = false;
  if (branchName && branchName !== defaultBranch) {
    try {
      await octokit.rest.git.deleteRef({
        owner,
        repo: repoName,
        ref: `heads/${branchName}`,
      });
      branchDeleted = true;
    } catch {
      branchDeleted = false;
    }
  }

  return {
    merged: Boolean(mergeData.merged),
    sha: mergeData.sha || null,
    message: mergeData.message || 'Pull request squash-merged into base branch.',
    branchDeleted,
  };
}
