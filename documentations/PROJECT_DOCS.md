# DocSync_AI — Project documentation

## Project overview

DocSync AI is a full-stack documentation automation platform engineered around a zero-data-retention, stateless architecture where GitHub serves as the single source of truth. The system addresses the ubiquitous engineering challenge of documentation drift, wherein codebases evolve rapidly while accompanying documentation grows stale, inaccurate, or missing altogether. DocSync AI automatically intercepts repository activity—such as push events, pull requests, or manual simulation triggers—filters out non-functional noise, scrubs sensitive secrets from payload diffs, evaluates documentation drift using an AI analysis pipeline powered by Google Gemini or OpenAI, and opens reviewable GitHub Pull Requests containing both diffable Markdown (`documentations/PROJECT_DOCS.md`) and sanitized standalone HTML (`documentations/PROJECT_DOCS.html`).

The platform interacts with multiple actors and external services. Developers and maintainers authenticate via the React frontend dashboard (`client/src/App.jsx`), configure their repositories (`server/routes/repos.js`), and provide personal access tokens or LLM API keys (`server/routes/auth.js`). GitHub interacts with the backend by dispatching cryptographically signed webhook events (`server/routes/webhooks.js`), which are verified using HMAC SHA-256 signatures (`server/utils/crypto.js`). The backend coordinates asynchronous tasks using BullMQ and Redis (`server/queues/docSyncQueue.js`), while background workers (`server/workers/docSyncWorker.js`) fetch repository contents, evaluate diffs, and interact with the GitHub REST API (`server/services/githubService.js`).

DocSync AI's major capabilities are strictly bounded by its zero-retention philosophy: the platform never stores source code, repository file contents, or generated documentation in its MongoDB database. Instead, database models like `SyncJob` (`server/models/SyncJob.js`) store only pipeline execution metadata, status pointers, and GitHub Pull Request numbers. The frontend provides a comprehensive workspace where teams can inspect live side-by-side GitHub diffs, edit Markdown directly onto open PR branches, preview documentation across HTML, A4 print PDF, and Microsoft Word (`.docx`) formats, and squash-merge Pull Requests in a single click.

To illustrate the entire lifecycle, consider the following concrete end-to-end example: A developer pushes a commit adding a new Express.js billing route to an active repository (`acme/billing-api`). GitHub fires a `push` webhook to `POST /api/webhooks/github`. The webhook handler verifies the `X-Hub-Signature-256` header, checks delivery deduplication cache in Redis, and enqueues a `COMMIT_SYNC` job into BullMQ. The background worker picks up the job, fetches the commit diff, filters out formatting and lockfile noise using `server/utils/noiseFilter.js`, scrubs any accidental API keys or connection strings using `server/utils/secretScrubber.js`, and sends the sanitized diff alongside the existing target document (`documentations/PROJECT_DOCS.md`) to the AI service (`server/services/aiService.js`). The AI engine computes a drift score, summarizes the changes, and generates updated Markdown. Finally, the worker creates a new branch (`docs/sync-rolling`), commits `documentations/PROJECT_DOCS.md` and its sibling HTML file `documentations/PROJECT_DOCS.html`, and opens a GitHub Pull Request with assigned CODEOWNERS reviewers.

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

Building an accurate mental model of DocSync AI requires understanding its core project-specific terms, architectural actors, entity states, and persistence rules. Because the platform adheres strictly to a zero-data-retention model, understanding how state is distributed between GitHub, Redis, MongoDB, and ephemeral stores is essential.

### Architectural Entities and Models

The system revolves around three primary Mongoose data models defined in `server/models/`:

1. **User (`server/models/User.js`)**: Represents an authenticated platform user. It stores user credentials (`passwordHash`), profile metadata, encrypted GitHub Personal Access Tokens (`githubAccessToken`), and optional encrypted LLM API keys (`geminiApiKey`, `openaiApiKey`). Sensitive tokens are protected at rest using AES-256-GCM encryption (`server/utils/crypto.js`).
2. **Repository (`server/models/Repository.js`)**: Represents a connected GitHub repository linked to a specific user (`userId`). It tracks `owner`, `repoName`, `defaultBranch`, `targetDocPath` (defaulting to `documentations/PROJECT_DOCS.md`), and a unique cryptographically generated `webhookSecret` used for verifying incoming GitHub webhook payloads.
3. **SyncJob (`server/models/SyncJob.js`)**: Represents a documentation synchronization pipeline execution. Crucially, **SyncJob stores zero source code or document content**. It records pipeline metadata such as `repoId`, `jobType` (`INIT_DOCS` or `COMMIT_SYNC`), `status`, `commitSha`, `eventType`, `prNumber`, `driftScore`, `driftSummary`, and `assignedReviewers`.

| Entity Model | Primary Purpose | Retained Data / State Boundaries |
| --- | --- | --- |
| `User` | Authentication & credential management | Email, password hash, encrypted GitHub PAT & AI API keys. |
| `Repository` | GitHub repository configuration | Owner, repo name, default branch, target doc path, webhook secret. |
| `SyncJob` | Asynchronous pipeline execution tracking | Status (`QUEUED`, `PROCESSING`, `PR_OPEN`, `MERGED`, `SKIPPED_NOISE`, `FAILED`), commit SHA, PR number, drift score, summary. |

### Pipeline Lifecycle and States

Sync jobs transition through distinct states governed by the worker and queue infrastructure:

- **QUEUED**: The job has been enqueued into BullMQ (`server/queues/docSyncQueue.js`) following a webhook event, manual retry, or simulation trigger.
- **PROCESSING**: The background worker (`server/workers/docSyncWorker.js`) has dequeued the task, fetched file diffs from GitHub, scrubbed secrets, and invoked the AI analysis service.
- **PR_OPEN**: The AI detected meaningful documentation drift (or initialized documentation), rendered the corresponding HTML file, and successfully opened or updated a GitHub Pull Request.
- **MERGED**: The Pull Request was squash-merged into the base branch, either via the GitHub UI or through the platform's one-click merge API (`server/routes/jobs.js` and `server/services/githubService.js`).
- **SKIPPED_NOISE**: The incoming commit contained only non-functional changes (such as lockfiles, static assets, test files, or whitespace adjustments evaluated by `server/utils/noiseFilter.js`), terminating the pipeline early without opening a redundant PR.
- **FAILED**: An unrecoverable error occurred during GitHub API calls, LLM generation, or database operations, triggering BullMQ exponential backoff retries up to configured limits.

### Security and Stateless Boundaries

DocSync AI enforces strict security invariants across all operations. The **Secret Scrubber** (`server/utils/secretScrubber.js`) inspects all file patches and content strings before they are transmitted to external LLMs (Google Gemini or OpenAI). It automatically detects and masks GitHub PATs, API keys, AWS keys, JWTs, private PEM keys, and sensitive `.env` key-value assignments, replacing them with `[REDACTED_SECRET]` placeholders. Concurrently, the **Noise Filter** (`server/utils/noiseFilter.js`) inspects file paths and diff patches to eliminate lockfiles (`package-lock.json`, `yarn.lock`), stylesheets (`.css`), binary assets, and unit test suites from triggering unnecessary documentation updates.

## How the project is built

DocSync AI is structured as a full-stack monorepository comprising a Node.js/Express backend API, a BullMQ background worker system, and a React/Vite single-page application dashboard. The project uses ES modules (`type: "module"`) across server and client packages, with a root `package.json` coordinating setup, development scripts, and production builds.

### Directory Organization and Module Mapping

The codebase is partitioned into distinct server and client hierarchies, mapping concrete responsibilities to specific source files:

| Directory / Path | Primary Responsibility | Key Implementation Symbols |
| --- | --- | --- |
| `server/index.js` | Backend entry point and graceful shutdown manager | `startServer()`, `shutdown()` |
| `server/app.js` | Express application factory, middleware wiring, and route mounting | `createApp()` |
| `server/routes/` | HTTP endpoint handlers for authentication, repositories, jobs, and webhooks | `authRoutes`, `repoRoutes`, `jobRoutes`, `githubWebhookHandler`, `simulateRouter` |
| `server/models/` | Mongoose schemas defining MongoDB data models and access rules | `User`, `Repository`, `SyncJob` |
| `server/services/` | External integrations for GitHub REST API, AI analysis, and provider fallbacks | `createOctokitClient`, `analyzeDocDrift`, `analyzeInitialRepoDocs` |
| `server/queues/` | BullMQ asynchronous job queue definition and connection management | `getDocSyncQueue()`, `enqueueDocSyncJob()`, `DOC_SYNC_RATE_LIMITER` |
| `server/workers/` | Background worker processing pipeline execution and Git operations | `startDocSyncWorker()`, `stopDocSyncWorker()` |
| `server/utils/` | Cryptographic utilities, secret scrubbers, noise filters, and documentation renderers | `encryptSecret()`, `decryptSecret()`, `scrubSecrets()`, `filterMeaningfulFiles()`, `renderStandaloneDocsHtml()` |
| `client/src/App.jsx` | React frontend route definitions and layout wrappers | `ProtectedRoute`, `App` |
| `client/src/pages/` | Frontend dashboard views for overview, repositories, inspector, settings, and onboarding | `DashboardPage`, `RepositoriesPage`, `JobDetailPage`, `SettingsPage` |
| `client/src/utils/` | Client-side export utilities and Markdown formatting helpers | `exportDocToFormat()`, `renderSanitizedDocHtml()` |

### Languages, Frameworks, and Dependencies

The backend relies on Node.js and Express (`server/package.json`), utilizing Mongoose (`^8.12.1`) for MongoDB interaction, ioredis and BullMQ (`^5.41.0`) for asynchronous task management, `@google/genai` (`^0.10.0`) alongside `@octokit/rest` (`^21.1.1`) for AI inference and GitHub operations, and Zod (`^3.24.2`) for runtime schema validation. The frontend (`client/package.json`) is built with React (`^18.3.1`), Vite (`^6.0.11`), Tailwind CSS (`^3.4.17`), React Router (`^6.28.2`), Axios (`^1.7.9`), marked (`^18.4.1`), DOMPurify (`^3.5.1`), and react-diff-viewer-continued (`^3.4.0`), along with document export libraries (`docx`, `html2pdf.js`, `file-saver`).

### Entry Points and Initialization

The backend execution begins at `server/index.js`, which imports `createApp` from `server/app.js`, connects to MongoDB via `connectDatabase()` (`server/config/db.js`), starts the Express HTTP listener on `PORT`, and conditionally initializes the background worker via `startDocSyncWorker()` (`server/workers/docSyncWorker.js`) if `RUN_WORKER_IN_PROCESS` is enabled. On the frontend, execution starts at `client/src/main.jsx`, mounting the root `App` component (`client/src/App.jsx`) which wraps authentication, theme, and toast contexts around a React Router DOM browser router.

## System architecture

DocSync AI implements a zero-data-retention, stateless architecture where GitHub serves as the single source of truth. State is strictly segregated across persistent storage, ephemeral caches, and external version control.

### Runtime Components and Boundaries

The system comprises four primary runtime boundaries: the React Single-Page Application (SPA) running in the user's browser, the Express REST API server handling user interactions and webhooks, the BullMQ background worker pool processing documentation synchronization tasks asynchronously, and external managed stores (MongoDB and Redis) running via Docker Compose (`docker-compose.yml`).

- **Synchronous Boundaries**: Client HTTP requests to `/api/auth/*`, `/api/repos/*`, `/api/jobs/*`, and `/api/webhooks/*` are handled synchronously by Express route handlers, returning JSON responses or HTTP 202 Accepted status codes.
- **Asynchronous Boundaries**: Incoming GitHub webhook events (`server/routes/webhooks.js`) and manual simulation triggers are verified, recorded as metadata-only `SyncJob` documents in MongoDB, and enqueued into BullMQ (`server/queues/docSyncQueue.js`). Background workers (`server/workers/docSyncWorker.js`) poll the queue, interact with GitHub and Gemini/OpenAI APIs, and update job execution statuses asynchronously.
- **State Boundaries**: MongoDB stores zero source code or document content; it retains only user authentication profiles, repository configurations, and execution metadata (`SyncJob`). Redis provides delivery deduplication caches (`server/routes/webhooks.js`), ephemeral simulation document stores (`server/utils/ephemeralDocStore.js`), and BullMQ queue backing (`server/config/redis.js`).

### Architecture Diagram

```text
+---------------------------------------------------------------------------------+
| React Frontend Dashboard (client/src/App.jsx)                                   | 
| - Axios Client (client/src/api/client.js)                                       | 
| - Markdown & Diff Viewers (client/src/components/)                              | 
+---------------------------------------------------------------------------------+
         |                                                           |
         | HTTP / REST (Bearer Auth)                                 | Simulation / SPA
         v                                                           v
+---------------------------------+                 +-----------------------------+
| Express API Server              |                 | Ephemeral Simulation Store  | 
| (server/app.js)                 |                 | (server/utils/ephemeralDoc-| 
| - Auth / Repos / Jobs / Webhooks|                 |  Store.js)                  | 
+---------------------------------+                 +-----------------------------+
         |                                                                 ^
         | Enqueue Job                                                     | Read/Write
         v                                                                 |
+-------------------------------------------------------+                 |
| BullMQ & Redis Queue (server/queues/docSyncQueue.js)  |-----------------+
+-------------------------------------------------------+
         |
         | Dequeue / Process Task
         v
+-------------------------------------------------------+
| Background Worker (server/workers/docSyncWorker.js)   |
| - Noise Filter (server/utils/noiseFilter.js)          |
| - Secret Scrubber (server/utils/secretScrubber.js)    |
| - AI Service (server/services/aiService.js)           |
| - GitHub Service (server/services/githubService.js)   |
+-------------------------------------------------------+
         |
         +---> GitHub REST API (@octokit/rest) [Single Source of Truth]
         +---> Google Gemini / OpenAI APIs
         +---> MongoDB (Metadata & Job State via server/models/)
```

## How it works end to end

To understand the execution flow across the system, consider the concrete end-to-end lifecycle of a code push event triggering documentation synchronization.

### 1. Trigger and Webhook Verification
A developer pushes commits to a connected repository (`acme/billing-api`). GitHub dispatches a `push` webhook payload to `POST /api/webhooks/github` (handled in `server/routes/webhooks.js`).
- The webhook handler extracts the `X-Hub-Signature-256` header and `X-GitHub-Delivery` ID.
- It queries Redis to verify delivery deduplication (`DELIVERY_TTL_SECONDS`).
- It looks up the target repository in MongoDB (`server/models/Repository.js`) to retrieve the cryptographically generated `webhookSecret`.
- It verifies the HMAC SHA-256 signature using `verifyGitHubSignature` (`server/utils/crypto.js`). If verification fails, the request is rejected with HTTP 401.

### 2. Job Enqueuing and Metadata Recording
Upon successful signature verification, the webhook route extracts commit metadata and creates a `SyncJob` document in MongoDB with status `QUEUED` and jobType `COMMIT_SYNC` (`server/models/SyncJob.js`). It then invokes `enqueueDocSyncJob` (`server/queues/docSyncQueue.js`), adding the task to BullMQ and returning an HTTP 202 Accepted response to GitHub.

### 3. Worker Processing and File Filtering
The background worker (`server/workers/docSyncWorker.js`) picks up the job from BullMQ, updating its status to `PROCESSING` in MongoDB.
- The worker initializes an Octokit client (`server/services/githubService.js`) using the repository owner's decrypted personal access token (`server/utils/crypto.js`).
- It fetches commit diff files or repository file trees.
- It filters out non-functional noise (e.g., lockfiles like `package-lock.json`, stylesheets, binary assets, and test suites) using `filterMeaningfulFiles` (`server/utils/noiseFilter.js`). If no meaningful files remain, the job status transitions to `SKIPPED_NOISE` and execution terminates early.

### 4. Secret Scrubbing and AI Analysis
For meaningful changes, the worker fetches the existing target document (e.g., `documentations/PROJECT_DOCS.md`) via `fetchTargetDocument` (`server/services/githubService.js`).
- The file diffs and target documentation text are passed through `scrubSecrets` and `scrubFileEntries` (`server/utils/secretScrubber.js`), which mask API keys, database connection strings, JWTs, private keys, and sensitive environment variables with `[REDACTED_SECRET]` placeholders.
- The scrubbed payload is sent to the AI service (`server/services/aiService.js`), which invokes Google Gemini (`@google/genai`) or falls back to OpenAI. The AI evaluates documentation drift, computing a numeric `driftScore` (0-100), a `driftSummary`, and an `updatedMarkdown` string matching `aiResponseSchema`.

### 5. Pull Request Creation and State Finalization
The worker takes the AI-generated Markdown, derives the sibling HTML path (`server/utils/docRenderer.js`) to generate sanitized standalone HTML (`documentations/PROJECT_DOCS.html`), and interacts with GitHub (`server/services/githubService.js`):
- It checks out or updates the rolling documentation branch (`docs/sync-rolling`).
- It commits both `documentations/PROJECT_DOCS.md` and `documentations/PROJECT_DOCS.html`.
- It opens or updates a GitHub Pull Request against the repository's default branch.
- It parses `.github/CODEOWNERS` files using `parseCodeownersMatches` and assigns reviewers via `assignPullRequestReviewers`.
- Finally, it updates the `SyncJob` document in MongoDB with status `PR_OPEN`, recording the `prNumber`, `driftScore`, and `driftSummary`.

### Error Handling, Retries, and Recovery
- **Retry Policy**: BullMQ is configured with exponential backoff (`bullmqBackoffMs: 2000`) and up to 3 retry attempts (`bullmqAttempts: 3`) defined in `server/queues/docSyncQueue.js`.
- **Validation Failures**: Zod schemas (`server/middleware/errorHandler.js`) catch malformed API requests and return structured 400 JSON errors with issue details.
- **Graceful Shutdown**: The server and worker entry points (`server/index.js`, `server/workers/docSyncWorker.js`) listen for `SIGINT` and `SIGTERM` signals, ensuring active HTTP connections, BullMQ queues, Redis clients, and Mongoose database connections are closed cleanly before process termination.

## Data and state

DocSync AI operates under a strict **Zero-Data-Retention** architecture where GitHub serves as the single source of truth for all source code, file contents, and documentation. The platform's MongoDB database (`server/models/`) is strictly restricted to storing user authentication credentials, connected repository configurations, and execution metadata. No source files, code diffs, or generated Markdown documents are ever persisted in MongoDB.

### Information Lifecycle and Schemas

1. **User (`server/models/User.js`)**: Captures account identity and configuration settings. Sensitive credentials—specifically `githubAccessToken`, `geminiApiKey`, and `openaiApiKey`—are encrypted at rest using AES-256-GCM (`server/utils/crypto.js`) with an authenticated tag before saving. Unencrypted plaintext tokens are never written to disk or database.
2. **Repository (`server/models/Repository.js`)**: Associates a GitHub repository (`owner`, `repoName`, `defaultBranch`) with an owning `userId`. It defines the target documentation path (`targetDocPath`, defaulting to `documentations/PROJECT_DOCS.md`) and a cryptographically generated `webhookSecret` used to validate incoming GitHub webhook payloads.
3. **SyncJob (`server/models/SyncJob.js`)**: Tracks asynchronous pipeline executions (`INIT_DOCS` or `COMMIT_SYNC`). Crucially, `SyncJob` contains **zero source code or document content**. It records pipeline telemetry: `repoId`, `deliveryId`, `commitSha`, `commitMessage`, `author`, `branch`, `eventType`, `status`, `prNumber`, `driftScore`, `driftSummary`, and `assignedReviewers`.

| Data Entity | Consumed / Transformed Data | Stored Fields (MongoDB) | Ephemeral / Stateless Store |
| --- | --- | --- | --- |
| `User` | Email, password, GitHub PAT, LLM keys | `name`, `email`, `passwordHash`, `githubAccessToken`, `hasGithubToken`, `geminiApiKey`, `openaiApiKey` | In-memory JWT session (`server/middleware/auth.js`) |
| `Repository` | Owner, repository name, target path | `userId`, `owner`, `repoName`, `defaultBranch`, `webhookSecret`, `targetDocPath`, `isActive` | None |
| `SyncJob` | Webhook payloads, git diffs, LLM analysis | `repoId`, `jobType`, `deliveryId`, `commitSha`, `status`, `prNumber`, `driftScore`, `assignedReviewers` | Redis queue / BullMQ job payloads (`server/queues/docSyncQueue.js`) |

### Concurrency and Deduplication

Asynchronous tasks are managed via BullMQ (`server/queues/docSyncQueue.js`) running on Redis (`server/config/redis.js`). To prevent race conditions and redundant API calls during webhook bursts, incoming webhook handlers (`server/routes/webhooks.js`) enforce a 24-hour delivery deduplication cache (`DELIVERY_TTL_SECONDS = 86400`) backed by Redis. Worker concurrency is bounded by `WORKER_CONCURRENCY=3` and rate-limited by `DOC_SYNC_RATE_LIMITER` (maximum 15 jobs per 60 seconds) to protect GitHub and LLM API endpoints.

## Interfaces and integrations

DocSync AI exposes a RESTful API (`server/app.js`) consumed by the React single-page application (`client/src/App.jsx`), alongside a secure webhook ingestion endpoint for GitHub events and an AI integration layer.

### Public Boundaries and Endpoints

- **Authentication (`server/routes/auth.js`)**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/profile`. Protected routes require a Bearer token (`server/middleware/auth.js`) verified against `env.jwtSecret`.
- **Repositories (`server/routes/repos.js`)**: `GET /api/repos`, `POST /api/repos`, `GET /api/repos/:id`, `PUT /api/repos/:id`, `DELETE /api/repos/:id`. Validates payloads using Zod schemas (`createRepoSchema`, `updateRepoSchema`).
- **Sync Jobs (`server/routes/jobs.js`)**: `GET /api/jobs`, `GET /api/jobs/:id`, `PUT /api/jobs/:id` (updates suggested doc), `POST /api/jobs/:id/merge-pr`, `POST /api/jobs/:id/retry`.
- **Webhooks & Simulation (`server/routes/webhooks.js`)**: `POST /api/webhooks/github` and `POST /api/webhooks/simulate`. GitHub webhook requests are cryptographically verified using HMAC SHA-256 (`server/utils/crypto.js` `verifyGitHubSignature`) matching the `X-Hub-Signature-256` header against the repository's `webhookSecret`.

### Integration Reference Table

| Integration Boundary | Protocol / Method | Authentication / Verification | Primary Purpose |
| --- | --- | --- | --- |
| GitHub Webhooks | `POST /api/webhooks/github` | `X-Hub-Signature-256` HMAC SHA-256 | Ingests `push` and `pull_request` events to trigger doc sync jobs. |
| GitHub REST API | Octokit (`@octokit/rest`) | GitHub Personal Access Token (PAT) | Fetches commit trees, diffs, target docs; opens and merges PRs (`server/services/githubService.js`). |
| Google Gemini / OpenAI | HTTPS SDK (`@google/genai`) | API Key (`geminiApiKey` or `openaiApiKey`) | Analyzes documentation drift, computes scores, and generates updated Markdown (`server/services/aiService.js`). |
| Frontend Client (`client/`) | REST / JSON via Axios | Bearer Token in `Authorization` header | React dashboard for viewing jobs, diffs, markdown previews, and exports (`client/src/api/client.js`). |

## Design decisions and behavior

### Security and Secret Scrubbing

Because repositories frequently contain sensitive environment files or accidental secret leaks, DocSync AI passes all diffs and file contents through `server/utils/secretScrubber.js` before they reach any LLM provider. The scrubber intercepts and replaces API keys (`AIzaSyD`, `sk-proj-`), GitHub tokens (`ghp_`, `github_pat_`), PEM private keys (`-----BEGIN PRIVATE KEY-----`), database connection URIs (`mongodb+srv://`, `postgres://`), and sensitive `.env` key assignments with `[REDACTED_SECRET]` placeholders.

### Noise Filtering and Token Optimization

To prevent irrelevant code changes from triggering expensive LLM token consumption or false documentation drift, `server/utils/noiseFilter.js` drops non-functional noise files such as lockfiles (`package-lock.json`, `yarn.lock`), build outputs (`dist/`, `build/`), asset binaries (`.png`, `.svg`, `.ico`), compiled stylesheets (`.css`), and unit test suites (`.test.js`, `__tests__/`). Furthermore, patches consisting entirely of whitespace changes (`isWhitespaceOnlyPatch`) are filtered out early, resulting in `SKIPPED_NOISE` job statuses.

### Resilience and Fallback Mechanisms

- **LLM Provider Fallback**: `server/services/aiService.js` implements provider cascading. If Google Gemini fails or is unconfigured, the pipeline automatically falls back to OpenAI if an API key is available, or enters simulation mode (`ALLOW_DEMO_SIMULATIONS=true`) in test/demo environments.
- **Ephemeral Document Cache**: For simulated runs and pre-commit previews, `server/utils/ephemeralDocStore.js` caches original and suggested documentation states in Redis with a 1-hour TTL (with an in-memory `Map` fallback).

## Implementation map

To navigate, audit, or extend DocSync AI, consult the following key modules and test suites:

- **Entry Points & App Setup**:
  - `server/index.js`: Initializes database connections, starts the Express server, and registers graceful shutdown handlers (`SIGINT`, `SIGTERM`).
  - `server/app.js`: Configures Express middleware (Helmet, CORS, rate limiting) and mounts API route routers.
- **Core Services & Business Logic**:
  - `server/services/aiService.js`: Interacts with Google Gemini and OpenAI APIs, enforcing Zod validation (`aiResponseSchema`) on LLM outputs.
  - `server/services/githubService.js`: Manages Octokit operations including tree fetching, branch creation (`docs/sync-rolling`), PR opening, CODEOWNERS parsing (`parseCodeownersMatches`), and squash-merging.
  - `server/workers/docSyncWorker.js`: BullMQ background worker processing `commit-sync` and `init-docs` jobs.
- **Utilities & Security**:
  - `server/utils/crypto.js`: Implements AES-256-GCM token encryption (`encryptSecret`, `decryptSecret`) and HMAC SHA-256 webhook verification (`verifyGitHubSignature`).
  - `server/utils/secretScrubber.js`: Sanitizes diffs and file entries to prevent credential leakage.
  - `server/utils/noiseFilter.js`: Identifies and filters out non-functional files and whitespace-only diffs.
  - `server/utils/docRenderer.js`: Renders standalone sanitized HTML5 documents and derives sibling HTML paths (`deriveHtmlDocPath`).
- **Testing Suites** (`server/tests/`):
  - `server/tests/aiService.test.js`: Verifies AI drift analysis and prompt sanitization.
  - `server/tests/api.test.js`: Tests API endpoints, authentication boundaries, and error handlers.
  - `server/tests/crypto.test.js`: Confirms round-trip AES encryption and webhook signature verification.
  - `server/tests/noiseFilter.test.js`: Validates noise and whitespace filtering logic.
  - `server/tests/secretScrubber.test.js`: Asserts comprehensive redaction of API keys, tokens, and URIs.
  - `server/tests/workerAndWebhook.test.js`: Verifies GitHub signature checks, webhook processing, and job queuing.

## Source coverage

This documentation is based on 46 source files read at [fae059f8af80095ebebf2febbf063db2499c8a49](https://github.com/skishore04/DocSync_AI/tree/fae059f8af80095ebebf2febbf063db2499c8a49). The scan found 63 eligible paths and sampled their contents. Some files may be represented by excerpts.
