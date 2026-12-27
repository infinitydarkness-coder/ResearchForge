# ResearchForge deployment

## Components

```mermaid
flowchart LR
 Browser -->|same origin| Web[Next.js on Vercel]
 Web -->|HTTP-only cookies| Auth[Supabase Auth]
 Web -->|user-scoped RPC| DB[(PostgreSQL with RLS)]
 Web -->|verified bearer| API[FastAPI]
 API -->|verify identity| Auth
 API -->|worker proof and user identity| DB
 API -. disabled .-> You[You.com]
 API --> Report[ReportLab and graph assembly]
```

```mermaid
sequenceDiagram
 participant U as Researcher
 participant W as Next.js
 participant A as FastAPI
 participant D as Supabase
 U->>W: Open saved session
 W->>D: Authenticate and load owned workspace
 D-->>W: Revision and history
 W->>A: Generate report for session UUID
 A->>D: Verify user and retrieve owned job
 A->>A: Regroup sources and recompute support
 A->>D: Save structured publication
 A-->>W: Private download
 W-->>U: PDF, Markdown or JSON
```

## Vercel

Use two projects rooted at backend and frontend with Python 3.13 and Node 22. Both require RESEARCHFORGE_AUTH_MODE=supabase, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Restrict RF_WORKER_KEY to the API. Set YOU_PAID_ENABLED=false. The frontend requires RESEARCHFORGE_ORIGIN and API_BASE_URL as exact HTTPS origins without trailing slashes. Configure the canonical production origin as a Supabase Auth redirect destination. Enable RF_GOOGLE only after configuring the Google provider. The callback uses the initiating browser for PKCE.

## Fresh database

Apply the SQL in supabase/migrations in filename order. Generate a 32-byte random secret in a secret manager. Store its lowercase SHA-256 hex digest in rf_private.worker.digest on the singleton row. Supply the original value only to the API as RF_WORKER_KEY. Never commit a key, user session or database dump. The migration creates no provider credentials.

## Containers and Cloud Run

Build from the repository root with `docker build -t researchforge-api backend` and `docker build -t researchforge-web frontend`. Both require runtime environment configuration. Keep a reverse proxy in front of the web image for HTTPS. The API image binds the injected PORT. The [Cloud Run manifest](../deploy/cloud-run.yaml) is a template. Replace PROJECT_ID and RELEASE, bind the referenced secrets and scope the service identity before rollout. Confirm billing authorization separately. No Cloud Run deployment is part of this release.

## Release checks

Run scripts/check.ps1, launch node scripts/local.mjs --offline, then run npm.cmd --prefix frontend run test:e2e. The dedicated cloud tests require two isolated, verified fixture accounts in an ignored backend/.venv/rf-fixtures.json array with email and password fields. Use a dedicated testing project for future checks. Never run fixtures against existing user records.

Check API health, rejection of anonymous requests, session refresh, ownership isolation, downloadable evidence and the disabled provider gate. Keep a known-good deployment for rollback. Database changes must remain backward-compatible during rollback. Do not enable paid jobs on serverless hosts until a durable queue with lease renewal and exactly-once spending controls is deployed.
