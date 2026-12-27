# Accounts and release verification

ResearchForge uses a dedicated Supabase project in Mumbai. The workspace and durable migrations cover 14 public tables with row-level policies. Profiles store preferences and saved source, gap and graph bookmarks. History snapshots update automatically with revision checks. The transaction indexes sources, passages, findings, citations, gaps and disagreements. Graph generation stores nodes and edges for collected sessions. Report exports save a structured copy available through Settings. The synthetic demo stays separate.

The API validates the signed-in user, scopes job reads to that owner and supplies a backend-only proof for job and cost writes. A serialized ledger checks global limits before reserving estimated spend. Estimates are distinct from invoices. Paid calls remain disabled. Previously completed jobs survive process replacement. A stale active job is marked interrupted on access after twelve minutes. It will not silently repeat a paid request.

## Account endpoints

All browser requests use the same-origin Next.js proxy. GET /api/account loads the workspace. POST /api/account/save requires the user ID, the observed revision, preferences and sessions. Stale writes return 409. GET /api/account/stats and /api/account/library return personal usage and recent exports. POST account actions include login, logout, register, resend, exchange, recovery and password under /api/account. Google is hidden until credentials are configured.

## Verification and limitations

- Local regression checks cover the analysis pipeline, reports, citations, graph filters, permissions, offline workflows and mobile layouts.
- Two isolated accounts with synthetic data exercised cloud authentication, persistence, cross-account denial, export and logout. The hosted API test restarts the FastAPI lifespan with an empty scheduler.
- The sign-up, verification and password-reset flows need a deliverable address and correct production redirects to validate delivery. Hosted tests used pre-confirmed fixture users and did not send external email. No Google credentials were supplied.
- Supabase flagged leaked-password protection as disabled. The worker digest table intentionally has no direct client policy. Newly added indexes may remain unused in a small test database.
- Payment, long-running worker recovery, independent backup restoration, email delivery and high-concurrency load testing are outside the verified demonstration. Keep provider access off.
- Source paths include backend/app/services/cloud.py, jobs.py, pipeline.py and you.py, backend/app/routes, frontend/src/components/account.tsx and account.css, frontend/src/lib/account-server.ts, frontend/src/app/api, supabase/migrations, frontend/tests, backend/tests/test_cloud.py, both Dockerfiles, both vercel.json files and deploy/cloud-run.yaml.
