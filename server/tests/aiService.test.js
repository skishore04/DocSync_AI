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
