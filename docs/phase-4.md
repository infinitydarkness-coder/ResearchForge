# Phase 4 web workspace

## Local workflow

Use the [root setup instructions](../README.md). The launcher keeps You.com disabled. Use one origin consistently because localhost and 127.0.0.1 have different browser storage. An online API indicator means FastAPI is reachable, independent of provider billing.

- The landing page includes an interactive four-step guide and three question templates. Edit the text before starting. Enter submits and Shift+Enter inserts a line break.
- Overview calculates counts from browser sessions and saved URLs. The history controls rename or remove a local record. Removal does not delete backend records. Bookmarks persist independently.
- An active workspace polls its job about every 1.2 seconds until a terminal state, error or ten-minute pause. Leaving the session stops polling without cancelling server work. Reopening resumes checks. Cancellation cannot refund work already sent upstream.
- The executive summary selects up to two uncontested, text-supported findings when available. Original findings, warnings and limitations remain visible. Citation buttons use the merged source IDs returned by FastAPI. The inspector shows excerpts and the claim-level text check. On smaller screens the inspector opens in a drawer.
- Follow-ups combine the initial question and new question within the Answer API limit of 400 characters. They do not send all previous turns.

## Scope and security

Next.js proxies the five documented application routes. The proxy restricts the host to loopback, requires a custom request header, checks browser origin when present and sends the local token server-side. This is a local single-user setup. Other processes and users on the same computer can reach the proxy. Do not deploy it as a public authentication mechanism.

Queries, results and saved passages are stored in localStorage on this device, without account separation or encryption. Avoid shared browser profiles for sensitive research. Storage limits can prevent persistence. Jobs are in memory and expire per the [API guide](api.md). Knowledge Graph, Reports, Settings and the dedicated verification, gap and comparison pages are marked as upcoming.

## Reproduce the checks

Run scripts/check.ps1 before starting the launcher. With the launcher running, use `npm.cmd --prefix frontend run test:e2e` in another terminal. Tests use installed Chrome through Playwright. They intercept job and answer requests with fixtures. Separate checks use the real local health endpoint and verify proxy restrictions and access to a nonexistent job. Screenshots in [screenshots](screenshots/) use the mocked browser session and do not show live findings.

## Phase 5 proposal

1. Add an independent claim entry and selection workflow with evidence, explicit reasons for insufficient support and conflicting passages.
2. Connect candidate gaps to limitations and sources. Surface uncertainty and possible research directions without asserting novelty.
3. Add a source comparison table with attributable study objectives, methods, results, limitations and missing fields. Cover disagreement, invalid references and small screens with fixtures.

## Validation record

The final Windows check script passed Ruff, 42 Pytest cases, ESLint, Next.js route type generation, TypeScript, four Vitest cases and the production build. Playwright passed five tests in installed Chrome at 1440 × 900, 820 × 1024 and 390 × 844. A separate local POST and GET through Next.js reached FastAPI and returned the expected paid_disabled state. The spending ledger stayed at four Phase 2 reservations totaling 61 thousandths of a dollar. No additional provider traffic was authorized or used.

## Phase 4 file inventory

Created under frontend/

- src/app/[[...view]]/page.tsx and src/app/api/[...path]/route.ts
- src/components/home.tsx, landscape.tsx, studio.tsx, workspace.tsx and ui/button.tsx
- src/lib/api.ts and src/lib/api.test.ts
- vitest.config.ts, playwright.config.ts and e2e/studio.spec.ts

Updated under frontend/

- src/app/layout.tsx and src/app/globals.css
- src/lib/utils.ts and src/lib/utils.test.ts (formatting only)
- package.json, package-lock.json and .env.example
- Replaced the previous src/app/page.tsx preview with the optional catch-all page above.

Added scripts/local.mjs, docs/phase-4.md and eleven PNGs in docs/screenshots/. Updated README.md. Backend source, settings and tests were left intact.
