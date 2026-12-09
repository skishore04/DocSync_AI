import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import { env } from '../config/env.js';
import { scrubFileEntries, scrubSecrets } from '../utils/secretScrubber.js';

const MAX_DIFF_CHARS = 24000;
const MAX_DOC_CHARS = 18000;
const MAX_BOOTSTRAP_CHARS = 34000;

const aiResponseSchema = z.object({
  driftScore: z.number().min(0).max(100),
  driftSummary: z.string().min(1),
  updatedMarkdown: z.string().min(1),
});

function truncateText(text, maxChars) {
  if (!text || text.length <= maxChars) return text || '';
  return `${text.slice(0, maxChars)}\n\n... [truncated for token budget]`;
}

function formatDiffPayload(files = []) {
  const scrubbedFiles = scrubFileEntries(files);
  const sections = scrubbedFiles.map((file) => {
    const header = `### File: ${file.filename} (${file.status || 'modified'}, +${file.additions || 0}/-${file.deletions || 0})`;
    const patch = file.patch ? `\n\`\`\`diff\n${file.patch}\n\`\`\`` : '\n(No unified patch text available)';
    return `${header}${patch}`;
  });
  return truncateText(sections.join('\n\n'), MAX_DIFF_CHARS);
}

function formatBootstrapPayload(files = []) {
  const scrubbedFiles = scrubFileEntries(files);
  const sections = scrubbedFiles.map((file) => {
    return `### File: ${file.filename}\n\`\`\`\n${file.content || ''}\n\`\`\``;
  });
  return truncateText(sections.join('\n\n'), MAX_BOOTSTRAP_CHARS);
}

function buildAnalysisPrompt({
  owner,
  repoName,
  targetDocPath,
  commitSha,
  commitMessage,
  author,
  files,
  originalDoc,
}) {
  const diffText = formatDiffPayload(files);
  const safeCommitMessage = scrubSecrets(commitMessage || '(no commit message)');
  const currentDocText = truncateText(
    scrubSecrets(originalDoc) || `# ${repoName}\n\n_No existing documentation found at ${targetDocPath}._`,
    MAX_DOC_CHARS
  );

  return `You are a Principal Technical Writer & Staff Software Engineer maintaining developer documentation for "${owner}/${repoName}".

Analyze the following functional git commit diff and perform a SURGICAL update to "${targetDocPath}" so it stays in sync with the source code.

Commit Metadata:
- SHA: ${commitSha}
- Author: ${author}
- Commit Message: ${safeCommitMessage}

Filtered Functional Code Diff (secrets redacted):
${diffText}

Current Documentation (${targetDocPath}):
\`\`\`markdown
${currentDocText}
\`\`\`

Instructions:
1. Evaluate documentation drift strictly based on real API, signature, route, config, CLI, environment variable, or behavioral changes in the diff.
2. Perform a surgical update: preserve the existing document structure, headings, and unaffected sections, updating only what changed or is newly introduced.
3. Return a JSON object with exactly these keys:
   - "driftScore": integer from 0 to 100 (0-15 = negligible/internal refactor; 16-45 = minor doc tweak; 46-75 = notable API/behavior change; 76-100 = major new endpoints, breaking signature changes, or missing critical docs).
   - "driftSummary": concise Markdown bullet-point summary explaining specifically what code changed and how it impacts the docs.
   - "updatedMarkdown": the COMPLETE, cleanly updated Markdown content for "${targetDocPath}".

Return ONLY valid JSON.`;
}

function buildBootstrapPrompt({ owner, repoName, defaultBranch, targetDocPath, files }) {
  const codebaseSnapshot = formatBootstrapPayload(files);

  return `You are a Principal Technical Writer & Staff Software Engineer creating comprehensive, production-grade initial project documentation for "${owner}/${repoName}" (branch: ${defaultBranch}).

Inspect the repository source and configuration files below (secrets have been redacted) and author the complete "${targetDocPath}" document.

Repository Files Snapshot:
${codebaseSnapshot}

Instructions:
1. Author a beautifully structured, beginner-friendly yet technically accurate Markdown document grounded strictly in the observed codebase files.
2. Structure "${targetDocPath}" with ALL of the following clear sections (adapted accurately to this project's actual stack):
   - **Project Title, Badges, & Executive Summary** (concise overview + what problem it solves)
   - **Key Features & Tech Stack Table** (Markdown table listing Layer / Technology / Purpose)
   - **System Architecture** (clean folder & module breakdown explaining how components interact)
   - **API Endpoints Reference Table** (Markdown table with columns: \`Method\` | \`Route\` | \`Description\` | \`Parameters / Auth\`, or exported SDK functions/CLI commands if this is not an HTTP API)
   - **Local Setup & Environment Variables Guide** (step-by-step installation, run commands, and environment variables table)
3. Never invent endpoints, packages, or environment variables not visible in the snapshot above.
4. Return a JSON object with exactly these keys:
   - "driftScore": 100
   - "driftSummary": concise Markdown bullet-point summary highlighting the architecture, tech stack, and endpoints/modules documented.
   - "updatedMarkdown": the COMPLETE Markdown content for "${targetDocPath}".

Return ONLY valid JSON.`;
}

function parseJsonResponse(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI provider returned an empty response');
  }

  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  const parsed = JSON.parse(cleaned);
  const validated = aiResponseSchema.parse({
    driftScore: Math.round(Number(parsed.driftScore)),
    driftSummary: String(parsed.driftSummary || '').trim(),
    updatedMarkdown: String(parsed.updatedMarkdown ?? ''),
  });

  return {
    driftScore: Math.max(0, Math.min(100, validated.driftScore)),
    driftSummary: validated.driftSummary,
    updatedMarkdown: validated.updatedMarkdown,
  };
}

async function analyzeWithGemini(prompt, { apiKey = env.geminiApiKey, model = env.geminiModel } = {}) {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          driftScore: {
            type: Type.INTEGER,
            description: 'Documentation drift score between 0 and 100.',
          },
          driftSummary: {
            type: Type.STRING,
            description: 'Concise bullet-point summary of code changes impacting documentation.',
          },
          updatedMarkdown: {
            type: Type.STRING,
            description: 'Complete updated Markdown document preserving existing tone and structure.',
          },
        },
        required: ['driftScore', 'driftSummary', 'updatedMarkdown'],
      },
    },
  });

  return {
    ...parseJsonResponse(response.text),
    provider: `gemini:${model}`,
  };
}

async function analyzeWithOpenAI(prompt, { apiKey = env.openaiApiKey, model = env.openaiModel } = {}) {
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured');
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a Principal Technical Writer generating developer documentation from codebases and git diffs. Always output valid JSON with keys driftScore, driftSummary, and updatedMarkdown.',
        },
        { role: 'user', content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenAI API error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;

  return {
    ...parseJsonResponse(content),
    provider: `openai:${model}`,
  };
}

/**
 * Deterministic diff-aware fallback used ONLY during simulated demo runs when no LLM API key is configured.
 */
function buildDemoSimulationAnalysis({ repoName, targetDocPath, commitMessage, files, originalDoc }) {
  const baseDoc = (originalDoc || `# ${repoName}\n\n## Overview\n\nProject documentation.`).trimEnd();
  const addedRoutes = [];
  const addedFunctions = [];

  for (const file of files) {
    const patch = file.patch || '';
    for (const line of patch.split('\n')) {
      if (!line.startsWith('+') || line.startsWith('+++')) continue;
      const code = line.slice(1);

      const routeMatch = code.match(/\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/i);
      if (routeMatch) {
        addedRoutes.push(`\`${routeMatch[1].toUpperCase()} ${routeMatch[2]}\` (${file.filename})`);
      }

      const fnMatch = code.match(/(?:export\s+(?:async\s+)?function\s+|const\s+)([a-zA-Z0-9_]+)\s*(?:=\s*(?:async\s*)?)?\(([^)]*)\)/);
      if (fnMatch && !['router', 'app', 'req', 'res'].includes(fnMatch[1])) {
        addedFunctions.push(`\`${fnMatch[1]}(${fnMatch[2].trim()})\` in \`${file.filename}\``);
      }
    }
  }

  const bullets = [];
  if (addedRoutes.length > 0) {
    bullets.push(`- Added or updated HTTP endpoints: ${addedRoutes.join(', ')}`);
  }
  if (addedFunctions.length > 0) {
    bullets.push(`- Updated exported function signatures: ${addedFunctions.join(', ')}`);
  }
  if (bullets.length === 0) {
    bullets.push(`- Functional code changes detected across ${files.map((f) => `\`${f.filename}\``).join(', ')}`);
  }
  if (commitMessage) {
    bullets.push(`- Commit context: "${commitMessage.split('\n')[0]}"`);
  }

  let updatedSection = '';
  if (addedRoutes.length > 0) {
    const routeRows = addedRoutes
      .map((r) => `- ${r} — Synchronized from latest commit diff`)
      .join('\n');
    updatedSection = `\n\n### Recently Added API Endpoints\n\n${routeRows}\n`;
  } else if (addedFunctions.length > 0) {
    const fnRows = addedFunctions
      .map((fn) => `- ${fn} — Updated signature and options`)
      .join('\n');
    updatedSection = `\n\n### Updated SDK / Function Signatures\n\n${fnRows}\n`;
  } else {
    updatedSection = `\n\n### Recent Changes\n\n- Updated ${files.map((f) => `\`${f.filename}\``).join(', ')}\n`;
  }

  const driftScore = Math.min(92, 42 + addedRoutes.length * 18 + addedFunctions.length * 14 + files.length * 6);

  return {
    driftScore,
    driftSummary: bullets.join('\n'),
    updatedMarkdown: `${baseDoc}${updatedSection}`.replace(/\n{3,}/g, '\n\n'),
    provider: 'demo-diff-synthesizer (no API key configured)',
    targetDocPath,
  };
}

async function runProvidersWithFallback(prompt, input) {
  const errors = [];
  const geminiApiKey = input.geminiApiKey || env.geminiApiKey;
  const geminiModel = input.geminiModel || env.geminiModel;
  const openaiApiKey = input.openaiApiKey || env.openaiApiKey;
  const openaiModel = input.openaiModel || env.openaiModel;

  const preferOpenAi =
    (Boolean(input.openaiApiKey) && !input.geminiApiKey) ||
    (Boolean(input.openaiModel) && !input.geminiModel && !input.geminiApiKey && Boolean(openaiApiKey));

  const tryGemini = async () => {
    if (!geminiApiKey) {
      errors.push('Primary AI key not set');
      return null;
    }
    try {
      return await analyzeWithGemini(prompt, { apiKey: geminiApiKey, model: geminiModel });
    } catch (err) {
      errors.push(`Primary AI failed: ${err.message}`);
      console.warn(`[AI] Primary AI failed, checking fallback: ${err.message}`);
      return null;
    }
  };

  const tryOpenAi = async () => {
    if (!openaiApiKey) {
      errors.push('Secondary AI key not set');
      return null;
    }
    try {
      return await analyzeWithOpenAI(prompt, { apiKey: openaiApiKey, model: openaiModel });
    } catch (err) {
      errors.push(`Secondary AI failed: ${err.message}`);
      console.warn(`[AI] Secondary AI fallback failed: ${err.message}`);
      return null;
    }
  };

  const order = preferOpenAi ? [tryOpenAi, tryGemini] : [tryGemini, tryOpenAi];
  for (const runProvider of order) {
    const output = await runProvider();
    if (output) return output;
  }

  return { failed: true, errors };
}

export async function analyzeDocDrift(input) {
  const prompt = buildAnalysisPrompt(input);
  const result = await runProvidersWithFallback(prompt, input);

  if (!result.failed) {
    return result;
  }

  if (input.isSimulation && env.allowDemoAiFallback) {
    return buildDemoSimulationAnalysis(input);
  }

  throw new Error(`Unable to analyze documentation drift. ${result.errors.join(' | ')}`);
}

export async function analyzeInitialRepoDocs(input) {
  const prompt = buildBootstrapPrompt(input);
  const result = await runProvidersWithFallback(prompt, input);

  if (!result.failed) {
    return {
      ...result,
      driftScore: 100,
    };
  }

  throw new Error(`Unable to generate initial repository documentation. ${result.errors.join(' | ')}`);
}
