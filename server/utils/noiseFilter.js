import path from 'node:path';

const IGNORED_EXACT_FILENAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'npm-shrinkwrap.json',
  'poetry.lock',
  'cargo.lock',
  'gemfile.lock',
  'composer.lock',
  'go.sum',
]);

const IGNORED_EXTENSIONS = new Set([
  '.css',
  '.scss',
  '.sass',
  '.less',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.map',
  '.snap',
  '.pdf',
  '.docx',
  '.zip',
]);

const IGNORED_DIRECTORIES = [
  /(^|\/)node_modules\//i,
  /(^|\/)\.git\//i,
  /(^|\/)dist\//i,
  /(^|\/)build\//i,
  /(^|\/)\.next\//i,
  /(^|\/)coverage\//i,
];

const DOCUMENTATIONS_DIR_PATTERN = /(^|\/)documentations\//i;

const TEST_FILE_PATTERNS = [
  /\.test\.[cm]?[jt]sx?$/i,
  /\.spec\.[cm]?[jt]sx?$/i,
  /(^|\/)__tests__\//i,
  /(^|\/)__mocks__\//i,
];

export function normalizeRepoPath(filePath) {
  return String(filePath || '').replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

export function isIgnoredFilename(filename, targetDocPath = '') {
  const normalized = normalizeRepoPath(filename);
  const lower = normalized.toLowerCase();
  const base = path.posix.basename(lower);

  if (!normalized) return { ignored: true, reason: 'empty-filename' };

  // Infinite-loop guard: never process generated docs inside documentations/
  if (DOCUMENTATIONS_DIR_PATTERN.test(normalized)) {
    return { ignored: true, reason: 'generated-docs-dir' };
  }

  if (targetDocPath && normalized === normalizeRepoPath(targetDocPath)) {
    return { ignored: true, reason: 'target-doc-self-change' };
  }

  if (IGNORED_DIRECTORIES.some((pattern) => pattern.test(normalized))) {
    return { ignored: true, reason: 'ignored-directory' };
  }

  if (IGNORED_EXACT_FILENAMES.has(base)) {
    return { ignored: true, reason: 'lockfile' };
  }

  const ext = path.posix.extname(base);
  if (IGNORED_EXTENSIONS.has(ext)) {
    return { ignored: true, reason: 'asset-or-style' };
  }

  if (TEST_FILE_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return { ignored: true, reason: 'test-file' };
  }

  return { ignored: false, reason: null };
}

/**
 * Checks whether a unified git diff patch only contains whitespace or formatting-only edits.
 */
export function isWhitespaceOnlyPatch(patch) {
  if (typeof patch !== 'string' || !patch.trim()) {
    return false;
  }

  const added = [];
  const removed = [];

  for (const line of patch.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) {
      continue;
    }
    if (line.startsWith('+')) {
      added.push(line.slice(1).replace(/\s+/g, ''));
    } else if (line.startsWith('-')) {
      removed.push(line.slice(1).replace(/\s+/g, ''));
    }
  }

  if (added.length === 0 && removed.length === 0) {
    return true;
  }

  return added.join('\n') === removed.join('\n');
}

/**
 * Filters commit file objects down to meaningful functional code changes.
 * Each file item may include: { filename, status, patch, additions, deletions }.
 */
export function filterMeaningfulFiles(files = [], options = {}) {
  const { targetDocPath = '' } = options;
  const meaningfulFiles = [];
  const ignoredFiles = [];

  for (const file of files) {
    const filename = normalizeRepoPath(file.filename || file.path || '');
    const fileCheck = isIgnoredFilename(filename, targetDocPath);

    if (fileCheck.ignored) {
      ignoredFiles.push({ filename, reason: fileCheck.reason });
      continue;
    }

    if (typeof file.patch === 'string' && isWhitespaceOnlyPatch(file.patch)) {
      ignoredFiles.push({ filename, reason: 'whitespace-only' });
      continue;
    }

    meaningfulFiles.push({
      ...file,
      filename,
    });
  }

  return {
    meaningfulFiles,
    ignoredFiles,
    hasMeaningfulChanges: meaningfulFiles.length > 0,
  };
}

/**
 * Selects up to `limit` high-signal structural/source files from a repository tree for INIT_DOCS bootstrap.
 */
export function selectBootstrapFiles(treeEntries = [], { targetDocPath = '', limit = 18 } = {}) {
  const candidates = [];
  const ignored = [];

  for (const entry of treeEntries) {
    if (entry.type && entry.type !== 'blob') continue;
    const filename = normalizeRepoPath(entry.path || entry.filename || '');
    if (!filename) continue;

    // Never read raw .env secret files (allow .env.example / .env.sample templates)
    const base = path.posix.basename(filename.toLowerCase());
    if (/^\.env(?:\..+)?$/i.test(base) && !/^\.env\.(example|sample|template)$/i.test(base)) {
      ignored.push({ filename, reason: 'env-secret-file' });
      continue;
    }

    const check = isIgnoredFilename(filename, targetDocPath);
    if (check.ignored) {
      ignored.push({ filename, reason: check.reason });
      continue;
    }

    // Skip huge files (> 120 KB) or non-text/minified bundles
    if ((entry.size && entry.size > 120000) || /\.min\./i.test(filename)) {
      ignored.push({ filename, reason: 'oversized-or-minified' });
      continue;
    }

    const lower = filename.toLowerCase();
    let score = 10;
    if (/(^|\/)(package\.json|pyproject\.toml|cargo\.toml|go\.mod|pom\.xml)$/i.test(lower)) score = 100;
    else if (/(^|\/)(readme\.md|docker-compose\.ya?ml|dockerfile)$/i.test(lower)) score = 92;
    else if (/(^|\/)(server\/)?(index|app|main|server)\.[cm]?[jt]sx?$/i.test(lower)) score = 88;
    else if (/(^|\/)(main|app|manage)\.(py|go|rs)$/i.test(lower)) score = 88;
    else if (/(^|\/)(routes|controllers|api|endpoints)\//i.test(lower)) score = 80;
    else if (/(^|\/)(models|schemas|services|workers|queues)\//i.test(lower)) score = 72;
    else if (/(^|\/)(pages|views|screens|components)\//i.test(lower)) score = 62;
    else if (/(^|\/)(src|lib|app)\//i.test(lower)) score = 50;
    else if (/\.(json|ya?ml|env\.example)$/i.test(lower)) score = 25;

    candidates.push({
      path: filename,
      size: entry.size || 0,
      score,
    });
  }

  candidates.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));

  return {
    selectedFiles: candidates.slice(0, limit),
    ignoredFiles: ignored,
  };
}
