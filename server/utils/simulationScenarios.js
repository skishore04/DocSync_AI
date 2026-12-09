import crypto from 'node:crypto';

export function getSimulationScenario(scenarioKey = 'new-express-route', repo) {
  const repoTitle = repo?.repoName || 'express-billing-api';
  const shortSha = crypto.randomBytes(20).toString('hex');

  if (scenarioKey === 'signature-change') {
    return {
      scenario: 'signature-change',
      commitSha: shortSha,
      commitMessage: 'feat(billing): support multi-currency proration in calculateBillingCycle',
      author: 'alex-dev',
      branch: repo?.defaultBranch || 'main',
      files: [
        {
          filename: 'src/services/billingService.js',
          status: 'modified',
          additions: 14,
          deletions: 5,
          patch: `@@ -12,11 +12,20 @@ import { StripeError } from '../errors.js';
-export async function calculateBillingCycle(accountId, planTier) {
-  if (!accountId || !planTier) {
-    throw new Error('accountId and planTier are required');
+export async function calculateBillingCycle(accountId, planTier, options = {}) {
+  const { currency = 'USD', prorate = true, dryRun = false } = options;
+  if (!accountId || !planTier) {
+    throw new Error('accountId and planTier are required');
+  }
+  if (!['USD', 'EUR', 'GBP'].includes(currency)) {
+    throw new Error('ERR_INVALID_CURRENCY: Supported currencies are USD, EUR, GBP');
   }
-  return computeInvoice(accountId, planTier);
+  return computeInvoice(accountId, planTier, { currency, prorate, dryRun });
 }`,
        },
        {
          filename: 'package-lock.json',
          status: 'modified',
          additions: 120,
          deletions: 98,
          patch: '@@ -1,3 +1,3 @@\n-  "version": "1.0.0"\n+  "version": "1.0.1"',
        },
      ],
      fallbackOriginalDoc: `# ${repoTitle}

A Node.js billing calculation module for subscription management.

## Usage

\`\`\`js
import { calculateBillingCycle } from './src/services/billingService.js';

const invoice = await calculateBillingCycle('acct_123', 'pro');
\`\`\`

### Parameters

- \`accountId\` (string, required): Customer billing identifier.
- \`planTier\` (string, required): Subscription tier (\`starter\`, \`pro\`, \`enterprise\`).
`,
    };
  }

  if (scenarioKey === 'noise-only') {
    return {
      scenario: 'noise-only',
      commitSha: shortSha,
      commitMessage: 'chore(ui): format whitespace, update CSS theme and lockfile',
      author: 'alex-dev',
      branch: repo?.defaultBranch || 'main',
      files: [
        {
          filename: 'package-lock.json',
          status: 'modified',
          additions: 45,
          deletions: 40,
          patch: '@@ -1,2 +1,2 @@\n-  "lockfileVersion": 2\n+  "lockfileVersion": 3',
        },
        {
          filename: 'src/styles/dashboard.css',
          status: 'modified',
          additions: 4,
          deletions: 2,
          patch: '@@ -10,4 +10,6 @@\n-.card { color: #fafafa; }\n+.card {\n+  color: #f4f4f5;\n+}',
        },
        {
          filename: 'src/components/Button.test.jsx',
          status: 'modified',
          additions: 8,
          deletions: 2,
          patch: '@@ -1,2 +1,6 @@\n+test("renders button", () => {});',
        },
        {
          filename: 'src/utils/format.js',
          status: 'modified',
          additions: 2,
          deletions: 2,
          patch: '@@ -1,3 +1,3 @@\n-export function trimId(id){return id.trim();}\n+export function trimId(id) { return id.trim(); }',
        },
      ],
      fallbackOriginalDoc: `# ${repoTitle}\n\nNo code changes affecting documentation.`,
    };
  }

  // Default: new-express-route
  return {
    scenario: 'new-express-route',
    commitSha: shortSha,
    commitMessage: 'feat(api): add webhook verification & usage analytics endpoints',
    author: 'alex-dev',
    branch: repo?.defaultBranch || 'main',
    files: [
      {
        filename: 'src/routes/analytics.js',
        status: 'added',
        additions: 28,
        deletions: 0,
        patch: `@@ -0,0 +1,28 @@
+import express from 'express';
+import { requireApiKey } from '../middleware/apiKey.js';
+import { getUsageMetrics } from '../services/metricsService.js';
+
+const router = express.Router();
+
+/**
+ * GET /api/v1/analytics/usage?window=7d&repoId=...
+ * Returns aggregated webhook throughput and latency percentiles.
+ */
+router.get('/api/v1/analytics/usage', requireApiKey, async (req, res) => {
+  const { window = '7d', repoId } = req.query;
+  const metrics = await getUsageMetrics({ window, repoId, userId: req.user.id });
+  res.json({ window, metrics });
+});
+
+/**
+ * POST /api/v1/webhooks/verify
+ * Validates an HMAC-SHA256 webhook signature payload in sandbox mode.
+ */
+router.post('/api/v1/webhooks/verify', requireApiKey, async (req, res) => {
+  const { signature, payload } = req.body;
+  res.json({ verified: Boolean(signature && payload) });
+});
+
+export default router;`,
      },
      {
        filename: 'src/styles/app.css',
        status: 'modified',
        additions: 3,
        deletions: 1,
        patch: '@@ -1,2 +1,4 @@\n-.badge { padding: 2px; }\n+.badge { padding: 4px; }',
      },
    ],
    fallbackOriginalDoc: `# ${repoTitle}

Production Express.js service for webhook ingestion and event routing.

## Installation

\`\`\`bash
npm install
npm run dev
\`\`\`

## API Endpoints

### Health Check
- \`GET /api/health\` — Returns service uptime and database connectivity status.

### Events
- \`POST /api/v1/events\` — Ingests a structured JSON event payload (requires \`X-API-Key\` header).
`,
  };
}
