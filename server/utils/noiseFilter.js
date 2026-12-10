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

const BOOTSTRAP_FILE_GROUPS = [
  ['setup', 5, /(?:^|\/)(?:readme(?:\.[\w-]+)?|package\.json|pyproject\.toml|requirements[^/]*\.txt|setup\.(?:py|cfg)|cargo\.toml|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|gemfile|composer\.json|mix\.exs|makefile|justfile|\.tool-versions)$/i],
  ['runtime', 4, /(?:^|\/)(?:\.github\/workflows\/|config\/|infra\/|deploy\/|k8s\/|dockerfile(?:\.|$)|(?:docker-)?compose\.ya?ml$|\.env\.(?:example|sample|template)$|[^/]+\.config\.[^/]+$)/i],
  ['interfaces', 8, /(?:^|\/)(?:routes?\/|controllers?\/|api\/|endpoints?\/|cli\/|openapi[^/]*\.|swagger[^/]*\.|[^/]+\.proto$|[^/]+\.graphqls?$)/i],
  ['data', 5, /(?:^|\/)(?:models?\/|schemas?\/|migrations?\/|database\/|prisma\/|[^/]+\.sql$)/i],
  ['entrypoints', 5, /(?:^|\/)(?:index|app|main|server|manage|program)\.(?:[cm]?[jt]sx?|py|go|rs|rb|php|java|kt|cs)$/i],
  ['verification', 4, /(?:^|\/)(?:tests?\/|__tests__\/|examples?\/)|\.(?:test|spec)\.[^/]+$/i],
  ['implementation', 11, /./],
];

const BOOTSTRAP_TEXT_FILE = /\.(?:[cm]?[jt]sx?|pyi?|rb|go|rs|java|kts?|scala|cs|fs|php|exs?|swift|dart|lua|sh|bash|ps1|vue|svelte|sql|prisma|proto|graphqls?|jsonc?|ya?ml|toml|ini|cfg|conf|xml|gradle|mdx?|rst|adoc|txt)$/i;
const PRIVATE_BOOTSTRAP_FILE = /(?:^|\/)(?:\.env(?:\.[^/]+)?|\.npmrc|\.pypirc|\.netrc|\.git-credentials|id_(?:rsa|ed25519|ecdsa)(?:\..+)?|(?:credentials|secrets?)(?:\.[^/]+)?)$|\.(?:pem|key|pfx|p12|jks)$/i;

export function selectBootstrapFiles(treeEntries = [], { targetDocPath = '', limit = 46 } = {}) {
  const ignoredFiles = [];
  const groups = new Map(BOOTSTRAP_FILE_GROUPS.map(([name]) => [name, []]));

  for (const entry of treeEntries) {
    if (entry.type && entry.type !== 'blob') continue;
    const filename = normalizeRepoPath(entry.path || entry.filename || '');
    if (!filename) continue;
    const lower = filename.toLowerCase();

    if (PRIVATE_BOOTSTRAP_FILE.test(lower) && !/\.env\.(?:example|sample|template)$/i.test(lower)) {
      ignoredFiles.push({ filename, reason: 'sensitive-file' });
      continue;
    }

    const check = isIgnoredFilename(filename, targetDocPath);
    if (check.ignored && check.reason !== 'test-file') {
      ignoredFiles.push({ filename, reason: check.reason });
      continue;
    }

    const [kind] = BOOTSTRAP_FILE_GROUPS.find(([, , pattern]) => pattern.test(lower));
    if ((entry.size && entry.size > 120000) || /\.min\./i.test(lower) ||
        (!BOOTSTRAP_TEXT_FILE.test(lower) && !['setup', 'runtime'].includes(kind))) {
      ignoredFiles.push({ filename, reason: 'unsupported-source-file' });
      continue;
    }

    groups.get(kind).push({ path: filename, size: entry.size || 0, kind });
  }

  for (const files of groups.values()) {
    files.sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
  }
  const selectedFiles = [];
  const inventory = [];
  for (const [name, quota] of BOOTSTRAP_FILE_GROUPS) {
    const group = groups.get(name);
    inventory.push(...group);
    selectedFiles.push(...group.splice(0, Math.min(quota, Math.max(0, limit - selectedFiles.length))));
  }

  // Give each category a turn before using the remaining slots on large modules.
  const overflowGroups = [...groups.values()].reverse().filter((group) => group.length);
  for (let index = 0; selectedFiles.length < limit && overflowGroups.length; index += 1) {
    const slot = index % overflowGroups.length;
    const group = overflowGroups[slot];
    selectedFiles.push(group.shift());
    if (!group.length) {
      overflowGroups.splice(slot, 1);
      index -= 1;
    }
  }

  return { selectedFiles, ignoredFiles, inventory };
}
