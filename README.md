# DocSync AI — Automated Git-to-Docs Synchronization Platform

**DocSync AI** is a full-stack documentation automation platform built around a **Zero-Data-Retention (stateless)** workflow where **GitHub is the single source of truth**. Whenever code changes are pushed or a new repository is connected, DocSync AI verifies GitHub webhooks, filters out non-functional noise and loops, scrubs sensitive secrets, evaluates documentation drift with an AI analysis pipeline, and opens reviewable Pull Requests containing both diffable Markdown (`documentations/PROJECT_DOCS.md`) and sanitized standalone HTML (`documentations/PROJECT_DOCS.html`).

From the React workspace, teams can inspect live side-by-side GitHub diffs, edit Markdown directly onto the open PR branch, preview documentation across **HTML**, **A4 Print PDF**, and **Microsoft Word (`.docx`)**, download client-side exports in any format, and squash-merge the Pull Request in one click.

---

## Key Capabilities

### Zero-Data-Retention Architecture (GitHub Single Source of Truth)
- **No Source or Docs Stored in Database**: For real GitHub repositories, [SyncJob.js](server/models/SyncJob.js) stores only pipeline metadata (`repoId`, `jobType`, `deliveryId`, `commitSha`, `commitMessage`, `author`, `status`, `changedFiles`, `ignoredFiles`, `driftScore`, `driftSummary`, `branchName`, `prNumber`, `prUrl`, `aiProvider`).
- **Live On-Demand Streaming**: Viewing a sync job (`GET /api/jobs/:id`) streams both the base branch document and the PR branch document live from GitHub via the GitHub REST API without writing file contents to MongoDB.
- **Direct PR Commits**: Saving inline edits from the studio (`PUT /api/jobs/:id`) commits the updated `documentations/PROJECT_DOCS.md` and regenerated `documentations/PROJECT_DOCS.html` directly to the job's GitHub PR branch.

### Dual Documentation Workflows (`INIT_DOCS` & `COMMIT_SYNC`)
- **Project Documentation (`INIT_DOCS`)**: Connecting a repository with a missing target document or selecting **Generate docs** starts a bounded GitHub scan at a specific commit. DocSync explains the problem the project solves, its core concepts, how its source and runtime components are assembled, and what happens through an end-to-end example. It also documents data and state, interfaces, design behavior, and implementation references. The pull request contains Markdown and standalone HTML with linked contents and source coverage. For an existing document, **Regenerate documentation** proposes a replacement for review.
- **Incremental Commit Sync (`COMMIT_SYNC`)**: Incoming `push` and `pull_request` webhooks enqueue an incremental sync. The worker compares source changes with the current documentation and updates the rolling docs pull request. Long documents and generated documentation receive targeted section replacements so unaffected sections stay intact. If the target document is missing, the worker generates project documentation.

### Security, Loop Prevention & Noise Filtering
- **Timing-Safe Webhook Verification & Idempotency**: `POST /api/webhooks/github` captures raw buffers before JSON/form parsing (`application/json` and `application/x-www-form-urlencoded`), validates `X-Hub-Signature-256` with HMAC-SHA256 (`crypto.timingSafeEqual`), and deduplicates deliveries via Redis (`24h` TTL) plus MongoDB unique index checks.
- **Infinite-Loop Guard & Noise Filtering**: [noiseFilter.js](server/utils/noiseFilter.js) explicitly ignores everything inside `documentations/` and `targetDocPath` (so merging DocSync AI PRs never triggers recursive syncs), along with `node_modules/`, lockfiles, stylesheets, images/fonts, test suites, build artifacts, and whitespace-only diffs (`SKIPPED_NOISE`).
- **Pre-LLM Secret Scrubber**: [secretScrubber.js](server/utils/secretScrubber.js) redacts GitHub PATs (`ghp_...`, `github_pat_...`), API keys (`AIza...`, `sk-...`, `AKIA...`), MongoDB/Redis URIs with embedded credentials, JWTs, Bearer tokens, PEM private keys, and `.env` secret values with `[REDACTED_SECRET]` before sending diffs or files to an LLM.
- **Encrypted User Credentials**: GitHub Personal Access Tokens and optional custom AI API keys are encrypted at rest with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) in [crypto.js](server/utils/crypto.js) and omitted from public JSON responses.

### 4-Format Documentation Studio & UI/UX
- **4 Live Studio Tabs** ([JobDetailPage.jsx](client/src/pages/JobDetailPage.jsx) + [docExporter.js](client/src/utils/docExporter.js)):
  1. **Diff / Edit**: Split or unified word-level Git diff viewer (`react-diff-viewer-continued`) plus inline Markdown editor that commits updates directly to the PR branch.
  2. **HTML View**: Responsive web-documentation preview with auto-extracted sidebar outline and sanitized rendering (`marked` + `DOMPurify`), plus `.html` download.
  3. **PDF View**: Realistic A4 print frame preview and 100% client-side PDF generation via `html2pdf.js`.
  4. **Word `.docx` View**: Styled Word document canvas preview and client-side structured `.docx` export (`docx` + `file-saver`) converting Markdown headings, lists, tables, blockquotes, and shaded code blocks.
- **Light & Dark Mode + Guided Onboarding**: Persistent theme switcher (`ThemeContext`), interactive **How to Use** 4-step walkthrough (`/how-to-use`), dashboard KPI metrics, Recharts drift trend charts, clickable status breakdown filters, smart GitHub URL paste auto-split in **Repositories**, and unified **Settings** (`AI Model` + `AI Model API Key` using server defaults out of the box with optional `Edit` override and `Reset to Default`).

---

## System Architecture

```mermaid
flowchart LR
    GH["GitHub (Push / PR Webhook)"] -->|"X-Hub-Signature-256 & X-GitHub-Delivery"| WH["Express Webhook API (/api/webhooks/github)"]
    WH -->|"HMAC Verify + Redis/Mongo Idempotency"| Q["BullMQ Queue (doc-sync-queue / Redis)"]
    WH -->|"202 Accepted"| GH
    Q -->|"Concurrency=3, Exp Backoff"| W["docSyncWorker.js"]
    W -->|"Fetch Tree or Diff"| GHAPI["GitHub REST API (@octokit/rest)"]
    W -->|"Loop Guard & Noise Filter"| NF{"Meaningful Changes?"}
    NF -->|"No"| SKIP["SyncJob -> SKIPPED_NOISE"]
    NF -->|"Yes"| SCRUB["secretScrubber.js -> Redact Secrets"]
    SCRUB --> AI["aiService.js (Primary AI -> Fallback)"]
    AI -->|"Markdown + docRenderer HTML"| PR["Create Branch + Commit .md & .html + Open PR"]
    PR --> GHAPI
    PR -->|"Metadata & PR Link Only"| DB[("MongoDB (SyncJob)")]
    UI["React Dashboard + 4-Format Studio"] <-->|"Stream Docs & Diff Live via API"| GHAPI
    UI -->|"PUT /api/jobs/:id (Edit Branch) / Merge PR"| GHAPI
```

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend UI** | React 18, Vite 6, Tailwind CSS 3 | Dual-theme developer dashboard & responsive SPA |
| **Data Viz & Diff** | Recharts, `react-diff-viewer-continued`, `lucide-react` | Drift trend charts, side-by-side/unified code diffs, icons |
| **Client Doc Studio** | `marked`, `dompurify`, `html2pdf.js`, `docx`, `file-saver` | Sanitized live previews & client-side HTML/PDF/DOCX export |
| **Backend API** | Node.js (ESM), Express 4, Zod | REST APIs, request validation, rate limiting, Helmet, CORS |
| **Database & Queue** | Mongoose (MongoDB), BullMQ, `ioredis` | Metadata persistence, webhook idempotency, async worker queue |
| **GitHub Integration** | `@octokit/rest` | Live file/tree reads, PR creation, commits, squash merges |
| **AI & Validation** | `@google/genai`, OpenAI Chat Completions API, Zod | Structured JSON drift analysis & initial repo doc synthesis |
| **Security & Auth** | `jsonwebtoken`, `bcryptjs`, Node `crypto` | JWT auth, password hashing, AES-256-GCM encryption, HMAC-SHA256 |
| **Local Infra** | Docker Compose (`mongo:7.0`, `redis:7.4-alpine`) | Reproducible local datastore and Redis queue containers |

---

## Project Structure

```text
docsync-ai/
├── docker-compose.yml                  # Local MongoDB 7.0 + Redis 7.4 containers
├── package.json                        # Root workspace convenience scripts
├── server/
│   ├── app.js                          # Express app setup (raw webhook route before express.json)
│   ├── index.js                        # API + optional in-process BullMQ worker entrypoint
│   ├── config/
│   │   ├── db.js                       # Mongoose connection & lifecycle helpers
│   │   ├── env.js                      # Environment config & defaults
│   │   └── redis.js                    # Shared ioredis client & BullMQ connection factory
│   ├── middleware/
│   │   ├── auth.js                     # JWT bearer verification
│   │   └── errorHandler.js             # 404 & centralized error responses
│   ├── models/
│   │   ├── User.js                     # User profile, encrypted GitHub PAT & custom AI config
│   │   ├── Repository.js               # Repo coordinates, webhook secret, targetDocPath
│   │   └── SyncJob.js                  # Zero-data-retention metadata & PR pointers
│   ├── queues/
│   │   └── docSyncQueue.js             # BullMQ queue & retry configuration
│   ├── routes/
│   │   ├── auth.js                     # Register, login, profile & credential management
│   │   ├── repos.js                    # Connect repos, bootstrap docs, update/rotate secrets
│   │   ├── jobs.js                     # Analytics, filtering, live GitHub stream, save & merge PR
│   │   └── webhooks.js                 # Signed GitHub webhook receiver & simulate endpoint
│   ├── services/
│   │   ├── aiService.js                # Prompt construction, Zod parsing, fallback routing
│   │   └── githubService.js            # Octokit tree/commit/doc fetches, PR creation & merge
│   ├── utils/
│   │   ├── crypto.js                   # AES-256-GCM encryption & GitHub HMAC verification
│   │   ├── docRenderer.js              # Sanitized standalone HTML5 doc generator
│   │   ├── ephemeralDocStore.js        # Short-TTL Redis storage for simulated demo jobs
│   │   ├── noiseFilter.js              # documentations/ loop guard, noise filter & bootstrap selector
│   │   ├── secretScrubber.js           # Pre-LLM token/URI/PEM redactor
│   │   └── simulationScenarios.js      # Built-in diff scenarios for offline simulation tests
│   ├── workers/
│   │   └── docSyncWorker.js            # Async BullMQ processor for INIT_DOCS & COMMIT_SYNC
│   └── tests/                          # 7 Node test files (unit & Supertest integration tests)
└── client/
    ├── index.html                      # Theme-flicker prevention script & font imports
    ├── tailwind.config.js              # Dark mode class strategy, colors, typography & keyframes
    └── src/
        ├── App.jsx                     # Protected & guest routing (/ , /repos, /how-to-use, /jobs/:id, /settings)
        ├── index.css                   # Theme utilities, animations, studio paper & Word canvas CSS
        ├── api/client.js               # Axios instance & typed endpoint helpers
        ├── context/
        │   ├── AuthContext.jsx         # Auth state & profile updates
        │   ├── ThemeContext.jsx        # Light/Dark mode persistence (docsync_theme)
        │   └── ToastContext.jsx        # Dismissible toast notification system
        ├── components/
        │   ├── Layout.jsx              # Responsive sidebar, service status popover & sticky bar
        │   ├── MarkdownPreview.jsx     # Sanitized HTML renderer
        │   ├── OnboardingGuide.jsx     # 4-step setup checklist on Overview
        │   ├── StatusBadge.jsx         # Status, JobType (INIT_DOCS/COMMIT_SYNC) & Drift badges
        │   ├── ThemeToggle.jsx         # Segmented Light/Dark theme switch
        │   └── WorkflowStrip.jsx       # Compact workflow strip for auth showcase
        ├── pages/
        │   ├── DashboardPage.jsx       # Overview KPIs, Drift Trend chart, Breakdown & Job feed
        │   ├── RepositoriesPage.jsx    # Distinct Add Repo panel, connected repo cards & webhook copy UI
        │   ├── HowItWorksPage.jsx      # Interactive "How to Use" 4-step user walkthrough
        │   ├── JobDetailPage.jsx       # 4-Format Live Documentation Studio, Edit & Squash Merge
        │   ├── SettingsPage.jsx        # Theme cards, unified AI Model & Key edit, GitHub profile
        │   ├── LoginPage.jsx           # Split showcase sign-in screen
        │   └── RegisterPage.jsx        # Split showcase account creation screen
        └── utils/
            ├── docExporter.js          # Client-side HTML, PDF & Word (.docx) generators
            └── markdownHelper.js       # Safe Marked + DOMPurify helpers & outline extractor
```

---

## Local Setup & Running

### 1. Start MongoDB & Redis

```bash
npm run infra:up
# or: docker compose up -d
```

Verify both containers are healthy (`mongo:7.0` on port `27017` and `redis:7.4-alpine` on port `6379`):

```bash
docker compose ps
```

### 2. Configure Environment Variables

Create `.env` files inside `server/` and `client/` (you can inspect `server/.env.example` and `client/.env.example` for reference — never commit real secrets to version control).

#### Backend (`server/.env`)

| Variable | Default / Example | Description |
| :--- | :--- | :--- |
| `PORT` | `5000` | Express HTTP port |
| `NODE_ENV` | `development` | Runtime environment (`development`, `production`, `test`) |
| `CLIENT_URL` | `http://localhost:5173` | Allowed CORS origin(s), comma-separated |
| `PUBLIC_WEBHOOK_BASE_URL` | `http://localhost:5000` | Public HTTPS base URL shown on generated GitHub Webhook URLs |
| `MONGODB_URI` | `mongodb://localhost:27017/docsync` | MongoDB connection URI |
| `REDIS_URL` | `redis://localhost:6379` | Redis / Upstash TLS URI (`rediss://...` supported) |
| `JWT_SECRET` | `<random-secret>` | Secret for signing user JWTs |
| `JWT_EXPIRES_IN` | `7d` | JWT expiration window |
| `TOKEN_ENCRYPTION_KEY` | `<32+-char-secret>` | Master secret for AES-256-GCM encryption of stored PATs and AI keys |
| `GEMINI_API_KEY` | *(optional)* | Default Google Gemini API key |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Default primary model identifier |
| `OPENAI_API_KEY` | *(optional)* | Optional fallback API key |
| `OPENAI_MODEL` | `gpt-4o-mini` | Optional fallback model identifier |
| `ALLOW_DEMO_AI_FALLBACK` | `true` | Enables deterministic diff synthesis for simulation mode when no API keys are set |
| `GITHUB_TOKEN` | *(optional)* | Server fallback GitHub PAT (users can store personal PATs in **Settings**) |
| `WORKER_CONCURRENCY` | `3` | BullMQ worker concurrency |
| `BULLMQ_ATTEMPTS` | `3` | Maximum job retry attempts |
| `BULLMQ_BACKOFF_MS` | `2000` | Exponential retry base delay (ms) |
| `RUN_WORKER` | `true` | Run BullMQ worker inside `server/index.js` (`false` to scale separately) |

#### Frontend (`client/.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `http://localhost:5000/api` | Backend REST API URL |
| `VITE_WEBHOOK_BASE_URL` | `http://localhost:5000` | Base URL for displaying webhook endpoints |

### 3. Install Dependencies & Launch

```bash
# Install backend & frontend packages
npm --prefix server install
npm --prefix client install

# Terminal 1: Start API + in-process BullMQ worker
npm run server:dev

# Terminal 2: Start Vite frontend dev server
npm run client:dev
```

- Frontend UI: `http://localhost:5173`
- Backend API: `http://localhost:5000`
- Health endpoint: `GET http://localhost:5000/api/health`

> **Standalone Worker Mode**: To run the worker in a dedicated process, set `RUN_WORKER=false` on the API server and run `npm run server:worker`.

### 4. Receiving Real GitHub Webhooks Locally

GitHub cannot deliver webhooks to `localhost`. When testing real pushes locally:
1. Start an HTTPS tunnel pointing at port `5000` (for example `cloudflared tunnel --url http://localhost:5000` or `ngrok http 5000`).
2. Set `PUBLIC_WEBHOOK_BASE_URL` in `server/.env` to the tunnel's HTTPS URL and restart the backend.
3. In your GitHub repo **Settings → Webhooks → Add webhook**, paste the **Payload Webhook URL** and **Webhook Secret** shown on your DocSync repository card, select **Just the push event**, and save.

---

## REST API Reference

| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Returns MongoDB/Redis readiness (`ok` / `degraded`) and AI default flags |
| `POST /api/auth/register` | Public | Create user account and encrypt optional initial GitHub PAT |
| `POST /api/auth/login` | Public | Authenticate user and return JWT |
| `GET /api/auth/me` | JWT | Fetch authenticated user profile (never returns decrypted secrets) |
| `PUT /api/auth/me` | JWT | Update profile, GitHub PAT, or custom AI model/API key overrides |
| `GET /api/repos` | JWT | List user's connected repositories with job/PR statistics |
| `POST /api/repos` | JWT | Connect a repo, generate webhook secret, and auto-queue `INIT_DOCS` if target doc is missing |
| `POST /api/repos/:id/bootstrap` | JWT | Manually queue full-repo documentation bootstrap (`INIT_DOCS`) if doc is absent |
| `PATCH /api/repos/:id` | JWT | Update `defaultBranch`, `targetDocPath`, `isActive`, or rotate `webhookSecret` |
| `DELETE /api/repos/:id` | JWT | Disconnect repository and delete associated `SyncJob` metadata |
| `POST /api/webhooks/github` | HMAC | Signed GitHub webhook receiver (`ping`, `push`, `pull_request`) with Redis/DB idempotency |
| `POST /api/webhooks/simulate` | JWT | Queue a simulated diff scenario (`new-express-route`, `signature-change`, `noise-only`) |
| `GET /api/jobs/analytics` | JWT | Overview KPI metrics, status counts, and recent drift trend points |
| `GET /api/jobs` | JWT | Filter sync jobs by `repoId`, `status`, or `search` |
| `GET /api/jobs/:id` | JWT | Stream `originalDoc` (base branch) and `suggestedDoc` (PR branch) live from GitHub |
| `PUT /api/jobs/:id` | JWT | Commit edited Markdown + regenerated `.html` directly to the open GitHub PR branch |
| `POST /api/jobs/:id/merge-pr` | JWT | Squash-merge the open GitHub PR into `defaultBranch` and mark job `MERGED` |
| `POST /api/jobs/:id/retry` | JWT | Re-enqueue a `FAILED` sync job into BullMQ |

---

## Data Models & Sync Lifecycle

- **`User`** (`server/models/User.js`): Stores `name`, `email`, hashed password, `githubUsername`, AES-256-GCM encrypted `githubAccessToken`, `geminiApiKey`/`geminiModel`, `openaiApiKey`/`openaiModel`, plus non-secret boolean flags (`hasGithubToken`, `hasGeminiApiKey`, `hasOpenaiApiKey`).
- **`Repository`** (`server/models/Repository.js`): Stores `userId`, `owner`, `repoName`, `defaultBranch` (default `'main'`), `webhookSecret`, `targetDocPath` (default `'documentations/PROJECT_DOCS.md'`), `isActive`, and `lastSyncedAt`.
- **`SyncJob`** (`server/models/SyncJob.js`):
  - **Job Types**: `INIT_DOCS` | `COMMIT_SYNC`
  - **Statuses**: `QUEUED` → `PROCESSING` → `PR_OPEN` → `MERGED` (or `SKIPPED_NOISE` / `FAILED`)
  - **Stateless Design**: Never stores repository source code, commit patches, or Markdown document bodies for real GitHub runs.

---

## Testing & Production Build

The backend test suite runs using Node's built-in test runner (`node --test tests/*.test.js`), covering crypto round-trips & HMAC signatures, sanitized HTML rendering, `documentations/` loop prevention & noise filtering, secret scrubbing, AI fallback/routing, HTTP auth & webhook integration, and zero-retention worker execution:

```bash
# Run all backend unit and API tests (30 tests across 7 suites)
NODE_ENV=test npm run server:test

# Build optimized client production bundle into client/dist/
npm run client:build
```
