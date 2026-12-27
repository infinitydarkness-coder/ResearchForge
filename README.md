# ResearchForge

Trace research findings to their sources. Inspect conflicting evidence, explore candidate gaps and export a report a reviewer can check.

[Demo script](docs/submission.md) · [Architecture and deployment](docs/deployment.md) · [Authentication](docs/phase-7.md) · [API](docs/api.md) · [Example PDF](docs/samples/synthetic-report.pdf)

![Synthetic evidence path](docs/screenshots/inspector-desktop.png)

Hack the Flame 2.0 · You.com Special Track

Open the [knowledge graph](http://127.0.0.1:3000/graph) or [report builder](http://127.0.0.1:3000/reports) and select **Explore synthetic demo** to try exports without a provider call. The [Phase 6 guide](docs/phase-6.md) includes example files and implementation details. [Phase 7](docs/phase-7.md) adds opt-in accounts and workspace persistence for local testing.

ResearchForge is a research workspace for tracing claims to source passages, comparing evidence and exploring candidate research gaps. The dashboard and three-panel workspace now include six offline analysis pages. See the [Phase 5 guide](docs/phase-5.md) for the evidence model, endpoint contracts and limitations. See the [API guide](docs/api.md).

## Local setup

Use Node 22.18 or later in the 22.x series, npm 11, Python 3.13 and uv. From the repository root in PowerShell install the locked dependencies.

```powershell
npm.cmd --prefix frontend ci --ignore-scripts --no-fund --no-audit
uv sync --project backend --locked
```

Build and start both services from the repository root.

```powershell
npm.cmd --prefix frontend run build
node scripts/local.mjs --offline
```

For cloud mode configure both servers from their example files and the [deployment guide](docs/deployment.md). Use `node scripts/local.mjs` without the offline flag. Use localhost for email callbacks, including when opening verification and recovery links.

Open the [landing page](http://127.0.0.1:3000), [dashboard](http://127.0.0.1:3000/dashboard), [workspace](http://127.0.0.1:3000/workspace) or [API schema](http://127.0.0.1:8000/openapi.json). Keep the launcher running. It binds both processes to loopback, creates a temporary shared local bearer token and forces paid access off. Stop it with Ctrl+C before rebuilding.

The interface uses real API responses. A submitted job with the local launcher will show the disabled billing state. The automated browser tests supply mocked results for exploring the full presentation without credits. See [workspace notes](docs/phase-4.md) and [Phase 5 screenshots](docs/screenshots).

## Configuration

Local checks and the preview need no credentials. For manual startup outside the launcher, give both servers the same independent RESEARCHFORGE_LOCAL_TOKEN of at least 32 characters. Future local settings belong in frontend/.env.local and backend/.env using the corresponding .env.example as a guide. Never put private keys in NEXT_PUBLIC_* variables.

| Location | Reserved variables | Intended use |
| --- | --- | --- |
| Next.js server | API_BASE_URL | FastAPI origin |
| Both servers | RESEARCHFORGE_AUTH_MODE, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY | Optional Supabase account mode |
| API | FRONTEND_ORIGIN | Browser origin for CORS |
| API | SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY | User-scoped database access |
| API | YOU_API_KEY | Server-only provider credential |
| API | YOU_PAID_ENABLED, YOU_ESTIMATED_BUDGET_USD, YOU_REQUESTS_PER_MINUTE | Local controls, default false, 0 and 5 |

The backend loads its local token and provider settings at startup. Keep paid access disabled until explicitly approved.

## Checks and design

Run `./scripts/check.ps1` on Windows after installation. It checks the Python lock, Ruff, Pytest, installed frontend packages, ESLint, TypeScript, Vitest and the production build. See the [initialization report](docs/phase-1.md), [architecture](docs/architecture.md), [API plan](docs/api.md) and [test layout](tests/README.md). The supabase/migrations directory contains the owner-scoped workspace and durable job migrations.

See the [You.com integration and smoke test guide](docs/you.md). No paid requests run during automated checks.


