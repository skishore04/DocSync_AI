# DocSync_AI — Project documentation

## Project overview

**DocSync AI** is a full-stack documentation automation platform designed to solve the perennial problem of documentation drift in software development. As codebases evolve through feature additions, refactoring, and configuration changes, project documentation frequently falls out of sync, leading to developer friction and outdated instructions. DocSync AI addresses this by establishing a **Zero-Data-Retention (stateless)** workflow where **GitHub is the single source of truth**. The platform interacts with developers, GitHub webhooks, AI analysis providers (Google Gemini and OpenAI), and a React frontend dashboard. It produces reviewable GitHub Pull Requests containing both diffable Markdown (`documentations/PROJECT_DOCS.md`) and sanitized standalone HTML (`documentations/PROJECT_DOCS.html`), alongside live preview formats.

The major capabilities of DocSync AI include verifying GitHub webhook signatures (`server/utils/crypto.js`), filtering out non-functional noise such as lockfiles, asset binaries, and test files (`server/utils/noiseFilter.js`), scrubbing sensitive secrets like API keys and database credentials before any payload reaches an LLM (`server/utils/secretScrubber.js`), and running an AI analysis pipeline that evaluates documentation drift and generates synchronized documentation (`server/services/aiService.js`). Its system boundaries are strictly defined by its stateless architecture: MongoDB and Redis store only user configurations, repository metadata pointers, and BullMQ queue states (`server/models/Repository.js`, `server/models/SyncJob.js`, `server/config/redis.js`), while actual source files and documentation reside solely in GitHub repositories.

A concrete example illustrates the entire project lifecycle: a developer pushes a commit introducing a new Express.js route to an online repository. GitHub dispatches a `push` webhook to DocSync AI's endpoint (`server/routes/webhooks.js`). The backend validates the HMAC signature, and a BullMQ background worker (`server/workers/docSyncWorker.js`) fetches the commit diff, filters out insignificant changes, scrubs secrets, and invokes the AI service to analyze documentation drift. The AI service generates updated documentation, and the worker opens or updates a Pull Request on GitHub. The engineering team can then review the side-by-side diff in the React dashboard (`client/src/pages/JobDetailPage.jsx`), inspect rendered HTML/PDF/Word previews, edit the Markdown directly onto the PR branch, and squash-merge the Pull Request in one click.

## Contents

- [Project overview](#project-overview)
- [Core concepts](#core-concepts)
- [How the project is built](#how-the-project-is-built)
- [System architecture](#system-architecture)
- [How it works end to end](#how-it-works-end-to-end)
- [Data and state](#data-and-state)
- [Interfaces and integrations](#interfaces-and-integrations)
- [Design decisions and behavior](#design-decisions-and-behavior)
- [Implementation map](#implementation-map)
- [Source coverage](#source-coverage)

## Core concepts

To build a mental model of DocSync AI, several project-specific terms, actors, entities, and states must be defined. These concepts govern how the system behaves and how its individual modules interact at runtime.

### Actors and Entities

| Concept | Definition | Governing Module | Implementation Details |
| --- | --- | --- | --- |
| **User** | A registered engineer or maintainer interacting with the platform. | `server/models/User.js` | Stores credentials, encrypted GitHub Personal Access Tokens (PATs), and LLM API keys. |
| **Repository** | A connected GitHub project tracked for documentation synchronization. | `server/models/Repository.js` | Links a user to a specific GitHub owner/repo pair, storing target document paths and webhook secrets. |
| **SyncJob** | An ephemeral execution record tracking a documentation synchronization run. | `server/models/SyncJob.js` | Stores job state, commit SHA, event type, and PR pointers without ever caching source code or documentation content. |
| **Noise Filter** | A utility rule engine that strips out non-functional code changes. | `server/utils/noiseFilter.js` | Ignores lockfiles, binary assets, stylesheets, and test files to optimize LLM token usage. |
| **Secret Scrubber** | A security utility that masks high-entropy secrets and credentials. | `server/utils/secretScrubber.js` | Uses regex patterns to redact API keys, private keys, JWTs, and connection strings before LLM transmission. |

### Job States and Lifecycle

Sync jobs transition through distinct states managed by the BullMQ queue (`server/queues/docSyncQueue.js`) and worker (`server/workers/docSyncWorker.js`). The defined lifecycle states are:

- `QUEUED`: The sync job has been received via webhook or manual trigger and enqueued in Redis.
- `PROCESSING`: The background worker is actively fetching commit diffs, scrubbing secrets, and communicating with the AI analysis service.
- `PR_OPEN`: The AI has evaluated documentation drift and successfully opened or updated a Pull Request on GitHub.
- `MERGED`: The documentation Pull Request has been squash-merged into the base branch.
- `SKIPPED_NOISE`: The incoming commit or push contained only filtered noise files, terminating the pipeline safely.
- `FAILED`: An unrecoverable error occurred during execution, subject to BullMQ exponential backoff retries.

### Zero-Data-Retention Relationship

Why these concepts matter is rooted in the platform's security and architecture guarantee: **GitHub is the single source of truth**. By ensuring that `SyncJob` records only retain metadata pointers (`repoId`, `commitSha`, `prNumber`, `status`) and never raw file contents or Markdown documents, DocSync AI eliminates data duplication and credential exposure risks. When a user views documentation diffs or workspace previews, the client and server fetch live data directly via Octokit (`server/services/githubService.js`) or ephemeral caches (`server/utils/ephemeralDocStore.js`), connecting the React frontend directly to GitHub's version-controlled reality.

## How the project is built

DocSync AI is organized as a full-stack JavaScript application split into a backend Node.js API/worker runtime and a single-page React frontend dashboard. The repository root contains orchestration configurations like `docker-compose.yml` (`docker-compose.yml`) alongside top-level package scripts (`package.json`) for managing dependencies and testing suites.

### Codebase Organization and Directory Responsibilities

The codebase is divided into two primary sub-projects (`server/` and `client/`), each maintaining independent dependencies and build workflows:

- `server/`: Contains the Express.js API server (`server/app.js`, `server/index.js`), Mongoose database models (`server/models/`), routing controllers (`server/routes/`), BullMQ queue definitions (`server/queues/docSyncQueue.js`), asynchronous worker logic (`server/workers/docSyncWorker.js`), and core business logic utilities (`server/utils/`).
- `client/`: Houses the React Single Page Application built with Vite (`client/vite.config.js`), Tailwind CSS (`client/tailwind.config.js`), React Router (`client/src/App.jsx`), and Axios API clients (`client/src/api/client.js`).

### Languages, Frameworks, and Key Dependencies

The project relies on modern JavaScript (ESM modules) across both client and server layers. Key dependencies and their roles include:

- **Express (`server/app.js`)**: Powers the REST API server, handling authentication middleware (`server/middleware/auth.js`), rate-limiting, and error handling (`server/middleware/errorHandler.js`).
- **Mongoose (`server/config/db.js`)**: Connects to MongoDB to persist user accounts (`server/models/User.js`), connected repository configurations (`server/models/Repository.js`), and ephemeral job pointers (`server/models/SyncJob.js`).
- **BullMQ & ioredis (`server/queues/docSyncQueue.js`, `server/config/redis.js`)**: Manages asynchronous, rate-limited background job queues backed by Redis to process documentation synchronization runs.
- **@octokit/rest (`server/services/githubService.js`)**: Interfaces directly with GitHub REST APIs to fetch commit diffs, inspect repository trees, open pull requests, and manage merge operations.
- **Google GenAI SDK & OpenAI (`server/services/aiService.js`)**: Provides multi-provider LLM integrations (Google Gemini as primary, OpenAI as fallback) to analyze documentation drift and synthesize synchronized markdown documentation.
- **React & Vite (`client/src/`)**: Renders the frontend management dashboard using a clean layout, providing side-by-side diff viewers (`react-diff-viewer-continued`), markdown rendering (`marked`), and document exporters (`docx`, `html2pdf.js`).

### Entry Points and Module Wiring

Execution begins at `server/index.js`, which connects to MongoDB, initializes the Express application via `createApp()` (`server/app.js`), starts the HTTP listener, and optionally boots the BullMQ worker (`server/workers/docSyncWorker.js`) when `RUN_WORKER_IN_PROCESS=true` or via the standalone worker script (`server/package.json`). Incoming GitHub webhooks hit `server/routes/webhooks.js`, where signatures are verified (`server/utils/crypto.js`) before enqueuing jobs into the BullMQ pipeline (`server/queues/docSyncQueue.js`).

## System architecture

DocSync AI operates on a strict **Zero-Data-Retention (stateless)** architectural boundary: GitHub serves as the single source of truth for all source code and documentation files. MongoDB and Redis store only user configurations, encrypted secrets, repository metadata pointers, and queue execution states (`server/models/Repository.js`, `server/models/SyncJob.js`, `server/config/redis.js`).

### Runtime Components and Boundaries

The system comprises four primary runtime components interacting across network and process boundaries:

1. **React Frontend (`client/`)**: Runs in the user's browser, communicating securely with the backend API via JSON over HTTP using Bearer token authentication (`client/src/api/client.js`).
2. **Express API Server (`server/app.js`)**: Handles user authentication, repository registration, manual job triggers, webhook ingress, and proxying live documentation fetches from GitHub.
3. **BullMQ Background Worker (`server/workers/docSyncWorker.js`)**: Asynchronous worker process that pulls jobs from Redis, executes code diff filtering, secret scrubbing, and communicates with AI providers and GitHub.
4. **External Services**: GitHub REST API (`@octokit/rest`), Google Gemini API, and OpenAI API.

### Component Interaction Diagram

```text
+-----------------------+
|    React Dashboard    |
+-----------------------+
            |
            | HTTP / REST (Bearer Auth)
            v
+-----------------------+       Enqueues Job        +-----------------------+
|   Express API Server  | ------------------------> |      Redis (BullMQ)   |
+-----------------------+                           +-----------------------+
            |                                                   |
            | GitHub Webhook (HMAC)                             | Pops Job
            v                                                   v
+-----------------------+                           +-----------------------+
| GitHub Webhook Route  |                           |  DocSync Background   |
+-----------------------+                           |        Worker         |
                                                    +-----------------------+
                                                        |               |
                                                        | Fetches Diffs | Calls LLM
                                                        v               v
                                                  +-----------+   +-----------+
                                                  |  GitHub   |   | AI Models |
                                                  | API (Rest)|   | (Gemini)  |
                                                  +-----------+   +-----------+
```

### Synchronous vs. Asynchronous Execution

- **Synchronous**: User authentication (`server/routes/auth.js`), repository management (`server/routes/repos.js`), live UI data fetching, and webhook signature verification (`server/utils/crypto.js`) execute synchronously within the Express request-response cycle.
- **Asynchronous**: Documentation drift analysis, file fetching, and Pull Request creation run asynchronously inside the BullMQ worker (`server/workers/docSyncWorker.js`), guarded by worker rate limiters (`server/queues/docSyncQueue.js`) to prevent API quota exhaustion.

## How it works end to end

To trace how DocSync AI behaves at runtime, consider the concrete lifecycle of a code push event that triggers a documentation synchronization run.

### 1. Webhook Ingress and Signature Verification

A developer pushes a commit to a connected GitHub repository. GitHub dispatches an HTTP `POST` request to `POST /api/webhooks/github` (`server/routes/webhooks.js`) containing the event payload and an `X-Hub-Signature-256` header. The endpoint retrieves the repository's configured `webhookSecret` from MongoDB (`server/models/Repository.js`) and invokes `verifyGitHubSignature` (`server/utils/crypto.js`) using `crypto.timingSafeEqual` to validate HMAC-SHA256 authenticity.

### 2. Job Enqueuing and Noise Filtering

Once verified, `server/routes/webhooks.js` extracts commit metadata (`commitSha`, `author`, `branch`) and enqueues a synchronization task into the BullMQ queue via `enqueueDocSyncJob` (`server/queues/docSyncQueue.js`). When the background worker (`server/workers/docSyncWorker.js`) picks up the job:

1. It fetches the commit diff and modified file list from GitHub using `fetchCommitFiles` (`server/services/githubService.js`).
2. It passes the files through `filterMeaningfulFiles` (`server/utils/noiseFilter.js`), which strips out non-functional noise such as lockfiles (`package-lock.json`), binary assets (`.png`, `.ico`), stylesheets (`.css`), and test files (`*.test.js`).
3. If all modified files are filtered out as noise, the job terminates early with status `SKIPPED_NOISE` (`server/models/SyncJob.js`).

### 3. Secret Scrubbing and AI Drift Analysis

If meaningful code changes are detected, the worker proceeds:

1. It fetches the existing project documentation file (e.g., `documentations/PROJECT_DOCS.md`) from the repository via `fetchTargetDocument` (`server/services/githubService.js`).
2. It runs `scrubSecrets` and `scrubFileEntries` (`server/utils/secretScrubber.js`) over all code patches and document contents to redact API keys, private keys, database connection strings, and JWT tokens before any payload leaves the boundary.
3. It invokes `analyzeDocDrift` (`server/services/aiService.js`), transmitting the scrubbed diff and original documentation to Google Gemini (or OpenAI as a fallback) with structured Zod schemas ensuring valid JSON output containing a `driftScore`, `driftSummary`, and `updatedMarkdown`.

### 4. Pull Request Creation and Dashboard Review

Upon receiving the AI-generated documentation:

1. The worker compiles standalone HTML documentation using `renderStandaloneDocsHtml` (`server/utils/docRenderer.js`).
2. It pushes the updated Markdown (`PROJECT_DOCS.md`) and sanitized HTML (`PROJECT_DOCS.html`) to a dedicated branch (e.g., `docs/sync-rolling`) on GitHub via `createDocsPullRequest` or `updateRollingDocsPullRequest` (`server/services/githubService.js`), assigning reviewers via `assignPullRequestReviewers` (`server/services/githubService.js`).
3. The job record updates its state to `PR_OPEN` in MongoDB (`server/models/SyncJob.js`).
4. Engineers can inspect the side-by-side diff in the React frontend (`client/src/pages/JobDetailPage.jsx`), view rendered PDF/Word/HTML previews (`client/src/utils/docExporter.js`), edit the markdown directly, and squash-merge the Pull Request directly from the dashboard.

## Data and state

DocSync AI operates under a **Zero-Data-Retention (stateless)** architecture where GitHub remains the definitive single source of truth for all code repositories, commit histories, and documentation files (`documentations/PROJECT_DOCS.md`). The project's persistent datastore—backed by MongoDB via Mongoose (`server/config/db.js`)—stores only user credentials, repository metadata pointers, and ephemeral job execution histories. Source files, git diffs, and generated Markdown documents are never cached permanently in database collections.

### Information Flow and Transformations

The platform processes information through a structured lifecycle from incoming triggers to emitted pull requests:

1. **Consumption**: The system consumes GitHub webhook payloads (`server/routes/webhooks.js`), user settings updates (`server/routes/auth.js`), repository connection registrations (`server/routes/repos.js`), and manual simulation parameters (`server/utils/simulationScenarios.js`).
2. **Transformation & Filtering**: Incoming file diffs are parsed and scrubbed. The noise filter (`server/utils/noiseFilter.js`) drops non-functional changes such as lockfiles (`package-lock.json`, `yarn.lock`), build outputs, stylesheets (`.css`), binary assets (`.png`, `.svg`), and test files (`.test.js`). The secret scrubber (`server/utils/secretScrubber.js`) scans file patches and environment assignments to redact high-entropy credentials—including GitHub PATs, Gemini/OpenAI API keys, AWS keys, JWTs, and database connection strings—replacing them with `[REDACTED_SECRET]` before transmission to any LLM.
3. **Storage**: MongoDB stores persistent Mongoose models, while Redis (via `server/config/redis.js` and `server/queues/docSyncQueue.js`) manages the BullMQ job queue state (`documentations/PROJECT_DOCS.md` is never cached here).
4. **Emission**: The worker emits documentation update requests to AI providers (Google Gemini via `@google/genai` or OpenAI) and opens or updates reviewable Pull Requests (`server/services/githubService.js`) containing diffable Markdown (`documentations/PROJECT_DOCS.md`) and sanitized HTML (`documentations/PROJECT_DOCS.html`).

### Core Data Models and Relationships

The system relies on three principal Mongoose models establishing strict relational boundaries:

| Model | Schema File | Key Fields | Relationships & Constraints |
| --- | --- | --- | --- |
| **User** | `server/models/User.js` | `name`, `email`, `passwordHash`, `githubAccessToken`, `geminiApiKey`, `openaiApiKey` | One-to-many with `Repository`. Sensitive tokens and API keys are stored encrypted via AES-256-GCM (`server/utils/crypto.js`) with explicit field projection exclusion (`select: false`). |
| **Repository** | `server/models/Repository.js` | `userId`, `owner`, `repoName`, `defaultBranch`, `webhookSecret`, `targetDocPath`, `isActive` | Many-to-one with `User`. Unique compound index on `{ userId: 1, owner: 1, repoName: 1 }`. Stores webhook secrets generated via cryptographic random bytes. |
| **SyncJob** | `server/models/SyncJob.js` | `repoId`, `jobType`, `deliveryId`, `commitSha`, `status`, `prNumber`, `assignedReviewers`, `isSimulation` | Many-to-one with `Repository`. Enforces a unique `deliveryId` constraint. Validated against `SYNC_JOB_STATUSES` (`QUEUED`, `PROCESSING`, `PR_OPEN`, `MERGED`, `SKIPPED_NOISE`, `FAILED`) and `SYNC_JOB_TYPES` (`INIT_DOCS`, `COMMIT_SYNC`). |

### Lifecycle Transitions

Sync jobs transition through explicit states orchestrated by BullMQ (`server/queues/docSyncQueue.js`) and executed by the background worker (`server/workers/docSyncWorker.js`):

- `QUEUED`: Enqueued in Redis following a verified GitHub webhook delivery or manual sync trigger.
- `PROCESSING`: The worker fetches commit diffs, applies noise filtering, scrubs secrets, and invokes `aiService.js` (`server/services/aiService.js`).
- `PR_OPEN`: Documentation drift has been evaluated and a Pull Request has been successfully opened or updated on GitHub.
- `MERGED`: The documentation Pull Request was squash-merged into the base branch, updating `targetDocPath` on GitHub.
- `SKIPPED_NOISE`: The incoming commit contained only filtered noise files (e.g. lockfiles or CSS assets), terminating the pipeline safely without calling LLM APIs.
- `FAILED`: Encountered an unrecoverable exception, subject to BullMQ exponential backoff retries (`attempts: 3`, `backoff: 2000ms`).

## Interfaces and integrations

DocSync AI exposes a RESTful HTTP API and integrates with GitHub webhooks, AI analysis providers, and an asynchronous Redis-backed queue.

### Public Boundaries and Crossings

The platform enforces authentication and payload validation across its service boundaries:

- **GitHub Webhook Endpoint (`POST /api/webhooks/github`)**: Receives push and pull request events from GitHub. Validates incoming requests using `X-Hub-Signature-256` HMAC-SHA256 verification (`server/utils/crypto.js`) against the repository's configured `webhookSecret`. Requests missing the signature header or failing validation are rejected with HTTP `401 Unauthorized` (`server/tests/api.test.js`).
- **REST API Routes (`/api/auth`, `/api/repos`, `/api/jobs`, `/api/webhooks`)**: Protected routes require a JSON Web Token (JWT) passed in the `Authorization: Bearer <token>` header (`server/middleware/auth.js`). All incoming request bodies are validated using Zod schemas (e.g., `registerSchema`, `createRepoSchema`, `updateJobSchema`), returning structured `400 Bad Validation` errors via `server/middleware/errorHandler.js` when validation fails.
- **Frontend API Client (`client/src/api/client.js`)**: Uses Axios interceptors to automatically inject stored Bearer tokens (`docsync_token`) and handle session expiration (`docsync:session-expired`).

### API Reference Table

| Endpoint | Method | Request Body / Parameters | Response | Governing Module |
| --- | --- | --- | --- | --- |
| `/api/auth/register` | `POST` | `{ name, email, password, githubUsername?, githubAccessToken? }` | `{ user, token }` (201) | `server/routes/auth.js` |
| `/api/auth/login` | `POST` | `{ email, password }` | `{ user, token }` (200) | `server/routes/auth.js` |
| `/api/repos` | `POST` | `{ owner, repoName, defaultBranch?, targetDocPath? }` | Created repository object (201) | `server/routes/repos.js` |
| `/api/webhooks/github` | `POST` | GitHub Webhook Payload (`push`, `pull_request`, `ping`) | `{ status: 'accepted', jobId }` (202) | `server/routes/webhooks.js` |
| `/api/jobs/:id/merge-pr` | `POST` | `{}` (Optional merge options) | Merge result summary (200) | `server/routes/jobs.js` |
| `/api/health` | `GET` | None | `{ status, services: { mongodb, redis }, ai }` (200/503) | `server/routes/jobs.js` (health check) |

### Worked Example: Webhook Verification Flow

When a developer pushes code to GitHub, GitHub dispatches an HTTP POST request containing the event payload and an `X-Hub-Signature-256` header. The backend extracts the repository identifier from the payload, retrieves the corresponding `Repository` document from MongoDB, and evaluates the cryptographic signature:

```javascript
// Verified implementation in server/utils/crypto.js
export function verifyGitHubSignature(rawBody, signatureHeader, secret) {
  if (!rawBody || !signatureHeader || !secret) return false;
  const expectedDigest = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const expected = Buffer.from(`sha256=${expectedDigest}`, 'utf8');
  const received = Buffer.from(String(signatureHeader).trim(), 'utf8');
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}
```

## Design decisions and behavior

### Security and Secret Scrubbing

To prevent accidental credential leaks during LLM analysis, DocSync AI runs strict regex-based scrubbing across all file diffs and contents before dispatching prompts to Google Gemini or OpenAI (`server/utils/secretScrubber.js`). Patterns target PEM private keys, database connection URIs (`mongodb+srv://user:pass@host`), JWTs, Bearer tokens, and sensitive `.env` keys (`API_KEY`, `SECRET`, `PASSWORD`). Unit tests in `server/tests/secretScrubber.test.js` verify that exposed keys are successfully masked as `[REDACTED_SECRET]` while preserving hostnames and protocols.

### Rate Limiting and Resilience

- **Worker Rate Limiter**: BullMQ worker execution is governed by `DOC_SYNC_RATE_LIMITER` (`server/queues/docSyncQueue.js`), configured with `max: 15` jobs per `duration: 60000ms` (60 seconds) to guard Gemini/OpenAI API quotas and GitHub API rate limits against bursts (`server/tests/reviewerAndRateLimit.test.js`).
- **Exponential Backoff**: Failed sync jobs automatically retry up to 3 times (`BULLMQ_ATTEMPTS=3`) with an exponential backoff delay (`BULLMQ_BACKOFF_MS=2000`) defined in `server/queues/docSyncQueue.js`.
- **API Rate Limiting**: Express HTTP routes use `express-rate-limit` middleware (`server/app.js`) to protect authentication and resource endpoints from flooding.

### XSS Protection and Document Rendering

Documentation previews are rendered into standalone HTML5 documents using `server/utils/docRenderer.js`. To protect users against cross-site scripting (XSS), all markdown text is passed through strict HTML entity escaping (`escapeHtml`), and hyperlinks are sanitized via `sanitizeHref()` to permit only http/https, relative paths, or anchor hashes while blocking `javascript:` URIs. Tests in `server/tests/docRenderer.test.js` confirm that injected `<script>alert("xss")</script>` payloads are safely neutralized.

### Codeowners Assignment

During documentation pull request creation (`server/services/githubService.js`), the system parses repository `CODEOWNERS` files using `parseCodeownersMatches()` (`server/tests/reviewerAndRateLimit.test.js`) to automatically assign matching maintainers and user handles (last-match-wins precedence) as PR reviewers.

## Implementation map

For engineers inspecting, debugging, or extending DocSync AI, the codebase is organized into dedicated modular directories:

- **Server Entrypoints & App**: `server/index.js` bootstraps MongoDB and starts the server; `server/app.js` configures the Express application, Helmet security headers, CORS, rate limiters, and error handling middleware (`server/middleware/errorHandler.js`).
- **Routing & Webhooks**: `server/routes/auth.js` handles user registration, login, and profile updates with encrypted tokens; `server/routes/repos.js` manages connected GitHub repositories; `server/routes/jobs.js` handles sync job inspection, manual re-queuing, and PR merging; `server/routes/webhooks.js` verifies GitHub webhooks and coordinates simulation test scenarios (`server/utils/simulationScenarios.js`).
- **Queue & Worker**: `server/queues/docSyncQueue.js` configures the BullMQ queue and Redis connection; `server/workers/docSyncWorker.js` executes background jobs, filtering noise (`server/utils/noiseFilter.js`), scrubbing secrets (`server/utils/secretScrubber.js`), and invoking AI analysis (`server/services/aiService.js`).
- **GitHub & AI Services**: `server/services/githubService.js` wraps Octokit (`@octokit/rest`) for branch management, commit diff fetching, PR creation, and CODEOWNERS parsing; `server/services/aiService.js` interacts with Google Gemini SDK (`@google/genai`) and OpenAI to evaluate documentation drift.
- **Utilities & Testing**: `server/utils/crypto.js` provides AES-256-GCM encryption and HMAC signature verification; `server/utils/docRenderer.js` generates sanitized standalone HTML previews; `server/utils/ephemeralDocStore.js` caches simulation documents in Redis/memory. Backend unit and API tests reside in `server/tests/*.test.js` (run via `npm run server:test`).
- **Frontend Dashboard**: Located in `client/`, built with Vite, React, and Tailwind CSS (`client/tailwind.config.js`). Key pages include `client/src/pages/DashboardPage.jsx`, `client/src/pages/JobDetailPage.jsx`, and `client/src/pages/RepositoriesPage.jsx`, supported by Markdown preview components (`client/src/components/MarkdownPreview.jsx`) and export utilities (`client/src/utils/docExporter.js`).

## Source coverage

This documentation is based on 46 source files read at [9bd6d870996d189bc0794073220cbfa91fb9593a](https://github.com/skishore04/DocSync_AI/tree/9bd6d870996d189bc0794073220cbfa91fb9593a). The scan found 66 eligible paths and sampled their contents. Some files may be represented by excerpts.
