import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDocDrift } from '../services/aiService.js';
import { getSimulationScenario } from '../utils/simulationScenarios.js';
import { env } from '../config/env.js';

test('analyzeDocDrift synthesizes valid drift output in simulation mode when no API keys are configured', async () => {
  const scenario = getSimulationScenario('new-express-route', {
    owner: 'acme',
    repoName: 'billing-api',
    defaultBranch: 'main',
  });

  const result = await analyzeDocDrift({
    owner: 'acme',
    repoName: 'billing-api',
    targetDocPath: 'README.md',
    commitSha: scenario.commitSha,
    commitMessage: scenario.commitMessage,
    author: scenario.author,
    files: scenario.files.filter((f) => f.filename.endsWith('.js')),
    originalDoc: scenario.fallbackOriginalDoc,
    isSimulation: true,
  });

  assert.ok(result.driftScore >= 0 && result.driftScore <= 100);
  assert.match(result.driftSummary, /analytics\/usage|webhooks\/verify/i);
  assert.match(result.updatedMarkdown, /\/api\/v1\/analytics\/usage/);
  assert.match(result.updatedMarkdown, /\/api\/v1\/webhooks\/verify/);
});

test('analyzeDocDrift uses custom OpenAI API key and model when provided', async (t) => {
  const prevGeminiKey = env.geminiApiKey;
  env.geminiApiKey = '';

  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer sk-custom-user-key');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'gpt-4.1-mini');

    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                driftScore: 55,
                driftSummary: '- Updated route documentation',
                updatedMarkdown: '# Updated Docs',
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  });

  try {
    const result = await analyzeDocDrift({
      owner: 'acme',
      repoName: 'billing-api',
      targetDocPath: 'README.md',
      commitSha: 'abc1234',
      commitMessage: 'feat: add route',
      author: 'dev',
      files: [{ filename: 'src/index.js', status: 'modified', patch: '+app.get("/x")' }],
      originalDoc: '# Old Docs',
      isSimulation: false,
      openaiApiKey: 'sk-custom-user-key',
      openaiModel: 'gpt-4.1-mini',
    });

    assert.equal(fetchMock.mock.callCount(), 1);
    assert.equal(result.provider, 'openai:gpt-4.1-mini');
    assert.equal(result.driftScore, 55);
    assert.equal(result.updatedMarkdown, '# Updated Docs');
  } finally {
    env.geminiApiKey = prevGeminiKey;
  }
});

test('analyzeDocDrift scrubs secrets from patches before calling LLM provider', async (t) => {
  const prevGeminiKey = env.geminiApiKey;
  env.geminiApiKey = '';

  let sentPromptBody = '';
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    sentPromptBody = String(options.body || '');
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                driftScore: 30,
                driftSummary: '- Updated auth config',
                updatedMarkdown: '# Docs',
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  });

  try {
    await analyzeDocDrift({
      owner: 'acme',
      repoName: 'billing-api',
      targetDocPath: 'documentations/PROJECT_DOCS.md',
      commitSha: '1234567',
      commitMessage: 'chore: update db config',
      author: 'dev',
      files: [
        {
          filename: 'src/config.js',
          status: 'modified',
          patch:
            '+const token = "ghp_secretTokenValue1234567890abcdef";\n+const db = "mongodb+srv://user:pass123@cluster0.mongodb.net/app";',
        },
      ],
      originalDoc: '# Docs',
      isSimulation: false,
      openaiApiKey: 'sk-custom-user-key',
      openaiModel: 'gpt-4o-mini',
    });

    assert.doesNotMatch(sentPromptBody, /ghp_secretTokenValue/);
    assert.doesNotMatch(sentPromptBody, /user:pass123/);
    assert.match(sentPromptBody, /\[REDACTED_SECRET\]/);
  } finally {
    env.geminiApiKey = prevGeminiKey;
  }
});

function stubDocumentationProvider(t, respond) {
  return t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const prompt = JSON.parse(options.body).messages[1].content;
    return Response.json({ choices: [{ message: { content: JSON.stringify(respond(prompt)) } }] });
  });
}

test('project documentation explains concepts and the implementation with a shared example', async (t) => {
  const { analyzeInitialRepoDocs } = await import('../services/aiService.js');
  const provider = stubDocumentationProvider(t, (prompt) => {
    assert.match(prompt, /config\/environment\.js/);
    assert.match(prompt, /\[REDACTED_SECRET\]/);
    assert.doesNotMatch(prompt, /ghp_privateValue12345678901234/);
    if (!prompt.includes('## Project overview')) {
      assert.match(prompt, /Earlier overview and concepts draft/);
      assert.match(prompt, /A successful invoice starts the settlement flow/);
    }
    return {
      driftScore: 100,
      driftSummary: '- Documented repository evidence',
      updatedMarkdown: Array.from(prompt.matchAll(/^## (.+)$/gm), ([, title]) =>
        `## ${title}\n\nA successful invoice starts the settlement flow described in \`config/environment.js\`.`
      ).join('\n\n'),
    };
  });
  const { updatedMarkdown } = await analyzeInitialRepoDocs({
    owner: 'studio',
    repoName: 'billing',
    targetDocPath: 'documentations/PROJECT_DOCS.md',
    commitSha: 'abc123',
    defaultBranch: 'main',
    files: [{ filename: 'config/environment.js', content: 'PORT=5000\nGITHUB_TOKEN=ghp_privateValue12345678901234', kind: 'runtime' }],
    inventory: [{ path: 'config/environment.js' }, { path: 'src/handler.js' }],
    treeTruncated: true,
    openaiApiKey: 'mock-openai-key',
  });
  assert.equal(provider.mock.callCount(), 3);
  assert.match(updatedMarkdown, /# billing — Project documentation/);
  assert.match(updatedMarkdown, /\[How it works end to end\]\(#how-it-works-end-to-end\)/);
  assert.match(updatedMarkdown, /## Project overview[\s\S]*## Contents[\s\S]*## Core concepts[\s\S]*## How the project is built[\s\S]*## System architecture[\s\S]*## How it works end to end/);
  assert.match(updatedMarkdown, /## Data and state[\s\S]*## Interfaces and integrations[\s\S]*## Design decisions and behavior[\s\S]*## Implementation map/);
  assert.doesNotMatch(updatedMarkdown, /^## (?:Installation and setup|Troubleshooting)$/m);
  assert.match(updatedMarkdown, /## Source coverage[\s\S]*found 2 eligible paths[\s\S]*partial repository tree/);
});

test('documentation sync updates the targeted section and preserves a long document tail verbatim', async (t) => {
  const architecture = 'Architecture details stay as written.\n'.repeat(1600);
  const operations = 'Operations details stay as written.\n'.repeat(500);
  const originalDoc = `# Billing\n\n## Architecture\n\n${architecture}\n## Interface reference\n\nBefore.\n\n## Operations\n\n${operations}`;
  const provider = stubDocumentationProvider(t, (prompt) => {
    assert.match(prompt, /sectionEdits/);
    const sections = JSON.parse(prompt.split('Editable sections with numeric IDs:\n')[1].split('\n\nReturn JSON')[0]);
    const target = sections.find(({ markdown }) => markdown.startsWith('## Interface reference'));
    return {
      driftScore: target ? 40 : 0,
      driftSummary: '- Updated the interface contract',
      sectionEdits: target ? [{ id: target.id, markdown: '## Interface reference\n\nAfter.' }] : [],
    };
  });
  const result = await analyzeDocDrift({
    owner: 'studio', repoName: 'billing', targetDocPath: 'docs/manual.md', commitSha: 'abc123',
    files: [], originalDoc, openaiApiKey: 'mock-openai-key',
  });
  assert.equal(provider.mock.callCount(), 2);
  assert.equal(result.updatedMarkdown, originalDoc.replace('Before.', 'After.'));
});
