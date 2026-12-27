# Phase 7 · Initial implementation notes

**Update** · See [the release notes](release.md) for the hosted deployment, automatic saving, account features and durable job storage added after this initial milestone.

Local mode remains the default. The connected remote project was left untouched. No hosted sign-in or migration has been verified.

## Implemented for local evaluation

- An optional sign-in screen for existing email/password accounts. Next.js uses server-side cookies with HttpOnly and SameSite protection. The proxy keeps its loopback and origin checks. FastAPI obtains the account UUID from the configured Supabase Auth service for protected requests. It rejects anonymous users and does not fall back to local tokens in account mode.
- GET /api/account retrieves the signed-in workspace. POST /api/account/login accepts email and password. POST /api/account/logout signs out the current session. POST /api/account/save accepts id, revision, sessions and preferences. The server compares the id with the authenticated user. The database derives ownership from auth.uid(). Stale saves fail with HTTP 409. Reloading discards unsaved edits.
- **Save workspace** explicitly persists history, saved sources and bookmarks. Account mode keeps unsaved data in memory and does not import browser history. Saved copies remain user-editable snapshots. The save function limits workspace payloads to 100 sessions and 10 MB. 
- The migration creates 14 owner-scoped tables with timestamps, composite keys, indexed parent relationships, row security and transactional read/save functions. Saved data currently lives in profiles and research_sessions. Other tables reserve space for later normalized records. Usage controls still use the backend ledger.
- Run node --test tests/rls.mjs from frontend. This applies the actual migration to ephemeral PGlite with simulated authentication roles. It checks anonymous denial, user isolation, stale saves, rollback, parent keys and cascading deletion. Backend identity tests use mocked HTTP responses.

## Configuration for a dedicated development project

Use a separate, confirmed ResearchForge Supabase development project. Review and apply supabase/migrations/202612260001_workspace.sql only there. Supply RESEARCHFORGE_AUTH_MODE=supabase, SUPABASE_URL (HTTPS project origin without trailing slash) and SUPABASE_PUBLISHABLE_KEY (sb_publishable_ prefix) in the parent environment of both processes. Restart the launcher. No administrative key is needed. Omit the mode variable to return to local mode.

Implementation references include [server-side auth](https://supabase.com/docs/guides/auth/server-side/nextjs), [getUser](https://supabase.com/docs/reference/javascript/auth-getuser) and [row security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Remaining work

1. Confirm a dedicated project and run two-account browser checks for sign-in, refresh, sign-out, revoked sessions, stale tabs and recovery. Validate malformed stored data before hydration.
2. Add onboarding and recovery, account settings, research depth and theme preferences. Expose usage from a trusted server source.
3. Persist authenticated jobs and normalized evidence independently from editable snapshots. Add retention controls, per-user rate limits, conflict recovery and security tests. Keep paid access disabled.

## Files

Added supabase/migrations/202612260001_workspace.sql, frontend/tests/rls.mjs, frontend/src/lib/account-server.ts, frontend/src/components/account.tsx, backend/app/services/identity.py, backend/tests/test_identity.py and docs/phase-7.md. Updated scripts/check.ps1, backend/app/main.py, backend/app/routes/research.py, frontend/package.json and lockfile, frontend/src/app/layout.tsx, frontend/src/app/api/[...path]/route.ts, frontend/src/lib/api.ts and frontend/src/components/{studio,intelligence,knowledge}.tsx.
