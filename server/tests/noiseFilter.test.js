import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterMeaningfulFiles,
  isWhitespaceOnlyPatch,
  selectBootstrapFiles,
} from '../utils/noiseFilter.js';

test('isWhitespaceOnlyPatch detects formatting-only diffs', () => {
  const whitespacePatch = [
    '@@ -1,3 +1,3 @@',
    '-const a=1;',
    '+const a = 1;',
    '-  return a;',
    '+    return a;',
  ].join('\n');

  assert.equal(isWhitespaceOnlyPatch(whitespacePatch), true);

  const functionalPatch = [
    '@@ -1,2 +1,3 @@',
    ' const a = 1;',
    '+const b = 2;',
  ].join('\n');

  assert.equal(isWhitespaceOnlyPatch(functionalPatch), false);
});

test('filterMeaningfulFiles drops lockfiles, css, images, tests, target doc, and whitespace-only diffs', () => {
  const inputFiles = [
    { filename: 'package-lock.json', patch: '@@ -1 +1 @@\n-1\n+2' },
    { filename: 'yarn.lock', patch: '@@ -1 +1 @@\n-1\n+2' },
    { filename: 'src/styles/app.css', patch: '@@ -1 +1 @@\n-.a{}\n+.b{}' },
    { filename: 'public/logo.svg', patch: '' },
    { filename: 'assets/hero.png', patch: '' },
    { filename: 'src/utils/calc.test.js', patch: '@@ -1 +1 @@\n+test("ok",()=>{})' },
    { filename: 'README.md', patch: '@@ -1 +1 @@\n-old\n+new' },
    { filename: 'src/utils/format.js', patch: '@@ -1 +1 @@\n-const x=1;\n+const x = 1;' },
    {
      filename: 'src/routes/users.js',
      patch: '@@ -1,2 +1,5 @@\n+router.post("/api/users", createUser);',
    },
  ];

  const result = filterMeaningfulFiles(inputFiles, { targetDocPath: 'README.md' });

  assert.equal(result.hasMeaningfulChanges, true);
  assert.equal(result.meaningfulFiles.length, 1);
  assert.equal(result.meaningfulFiles[0].filename, 'src/routes/users.js');
  assert.equal(result.ignoredFiles.length, 8);
});

test('filterMeaningfulFiles returns hasMeaningfulChanges=false when only noise remains', () => {
  const result = filterMeaningfulFiles(
    [
      { filename: 'package-lock.json', patch: '@@ -1 +1 @@\n-1\n+2' },
      { filename: 'styles.css', patch: '@@ -1 +1 @@\n-a\n+b' },
      { filename: 'Button.test.jsx', patch: '@@ -1 +1 @@\n+it("works")' },
    ],
    { targetDocPath: 'README.md' }
  );

  assert.equal(result.hasMeaningfulChanges, false);
  assert.equal(result.meaningfulFiles.length, 0);
});

test('filterMeaningfulFiles enforces infinite-loop guard on documentations/ folder', () => {
  const result = filterMeaningfulFiles(
    [
      { filename: 'documentations/PROJECT_DOCS.md', patch: '@@ -1 +1 @@\n-old\n+new' },
      { filename: 'documentations/PROJECT_DOCS.html', patch: '@@ -1 +1 @@\n-old\n+new' },
      { filename: 'documentations/assets/diagram.md', patch: '@@ -1 +1 @@\n+hi' },
    ],
    { targetDocPath: 'documentations/PROJECT_DOCS.md' }
  );

  assert.equal(result.hasMeaningfulChanges, false);
  assert.equal(result.meaningfulFiles.length, 0);
  assert.equal(result.ignoredFiles.length, 3);
  assert.ok(result.ignoredFiles.every((item) => item.reason === 'generated-docs-dir'));
});

test('selectBootstrapFiles samples distinct repository areas and excludes generated or private files', () => {
  const tree = [
    { path: 'node_modules/express/index.js', type: 'blob', size: 1000 },
    { path: 'documentations/PROJECT_DOCS.md', type: 'blob', size: 1200 },
    { path: 'package-lock.json', type: 'blob', size: 50000 },
    { path: 'src/styles/app.css', type: 'blob', size: 300 },
    { path: 'server/tests/app.test.js', type: 'blob', size: 400 },
    { path: 'package.json', type: 'blob', size: 800 },
    { path: 'server/index.js', type: 'blob', size: 1200 },
    { path: 'server/routes/jobs.js', type: 'blob', size: 2200 },
    { path: 'server/.env.production', type: 'blob', size: 10 },
    { path: 'server/.env.example', type: 'blob', size: 10 },
    { path: 'server/keys/private.pem', type: 'blob', size: 10 },
    { path: 'server/models/SyncJob.js', type: 'blob', size: 10 },
  ];

  const { selectedFiles, inventory, ignoredFiles } = selectBootstrapFiles(tree, {
    targetDocPath: 'documentations/PROJECT_DOCS.md',
    limit: 10,
  });

  const paths = selectedFiles.map((f) => f.path);
  assert.deepEqual(paths, [
    'package.json', 'server/.env.example', 'server/routes/jobs.js',
    'server/models/SyncJob.js', 'server/index.js', 'server/tests/app.test.js',
  ]);
  assert.equal(inventory.length, paths.length);
  assert.ok(ignoredFiles.some(({ filename }) => filename === 'server/.env.production'));
  assert.ok(ignoredFiles.some(({ filename }) => filename.endsWith('.pem')));
});
