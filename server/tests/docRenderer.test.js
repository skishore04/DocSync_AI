import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveHtmlDocPath, renderStandaloneDocsHtml } from '../utils/docRenderer.js';

test('deriveHtmlDocPath converts markdown targetDocPath to sibling .html path', () => {
  assert.equal(
    deriveHtmlDocPath('documentations/PROJECT_DOCS.md'),
    'documentations/PROJECT_DOCS.html'
  );
  assert.equal(deriveHtmlDocPath('README.md'), 'README.html');
});

test('renderStandaloneDocsHtml generates standalone sanitized HTML5 without executing injected scripts', () => {
  const markdown = `# Billing API

Overview with <script>alert("xss")</script> and [bad link](javascript:alert(1)).

## Endpoints
- \`GET /api/v1/health\` — Health check

\`\`\`js
console.log("ok");
\`\`\`
`;

  const html = renderStandaloneDocsHtml({
    markdown,
    repoName: 'acme/billing-api',
    branchName: 'docs/init-documentation-123',
    commitSha: 'abcdef1234567',
    targetDocPath: 'documentations/PROJECT_DOCS.md',
  });

  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<h1>Billing API<\/h1>/);
  assert.match(html, /acme\/billing-api/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.match(html, /&lt;script&gt;alert/);
});


test('manual contents link to chapter headings and reference tables keep every column', () => {
  const html = renderStandaloneDocsHtml({
    markdown: '# Project\n\n## Contents\n\n- [Configuration reference](#configuration-reference)\n\n## Configuration reference\n\n| Name | Default | Purpose |\n| --- | :---: | --- |\n| PORT | 5000 | HTTP listener |',
  });
  assert.match(html, /<a href="#configuration-reference">Configuration reference<\/a>/);
  assert.match(html, /<h2 id="configuration-reference">/);
  assert.match(html, /<thead><tr><th>Name<\/th><th>Default<\/th><th>Purpose<\/th><\/tr><\/thead>/);
  assert.match(html, /<tr><td>PORT<\/td><td>5000<\/td><td>HTTP listener<\/td><\/tr>/);
});
