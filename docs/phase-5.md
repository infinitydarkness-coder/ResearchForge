# Phase 5 · Advanced research intelligence

Run the [local launcher](../README.md) with one browser profile. Paid access stays off. Choose a completed research session. Verification and comparison also accept saved sources. A gap opens a prefilled draft for review. Only submitting the draft starts a new research request.

## Data boundary

Each route uses the existing bearer dependency. The local launcher supplies one random, shared token to FastAPI and the Next.js server. Never expose this server as multi-user hosting. The server checks the job owner when looking up an ID. Reports expire with the original job. On a missing job the UI can submit the **browser's own saved report** for isolated analysis. This does not recreate a job, grant access to other records or establish authenticity. Browser evidence can be edited by anyone with access to the profile. A snapshot is labeled in the UI. Verification and comparison operate on local selections so that one selection can span sessions and bookmarks. Source URLs are links only. These operations make no calls to You.com or another model.

## API reference

The request bodies below use the existing Evidence and Report schemas. See [OpenAPI](http://127.0.0.1:8000/docs) for response fields. Use application/json. Call FastAPI directly with a local bearer credential, or use the Next.js browser client with its existing custom header.

| Method and path | Request and result |
| --- | --- |
| POST /api/verify-citation | claim and either session_id with optional source_ids or sources. Optional unresolved holds missing citation numbers from a selected finding. Returns status, per-clause reasons, matched passages and sources. |
| POST /api/research-gaps | Either session_id or snapshot containing a Report. Returns attributed suggestions, limitations, proposed questions and methods, strength and uncertainty. |
| POST /api/compare | Same source selection as verification, without claim or unresolved. Requires two to five distinct URLs. Returns source-linked fields, warnings and differing fields. |
| GET /api/research/{id}/evidence-matrix | Findings against all report sources, with original citations, individual cell assessments and an aggregate assessment per finding. |
| GET /api/research/{id}/coverage | Status counts and claims, percentage, extracted source count, distinct URLs and candidate gap count. |
| GET /api/research/{id}/timeline | Dated source events and a separate list of undated sources. |
| POST /api/snapshots/{kind} | A local Report as the body. Supported kinds are evidence-matrix, coverage and timeline. Same response as the corresponding GET. |

Unknown and inaccessible jobs return 404. Pending jobs return 409. Missing credentials return 401 with the launcher configured. Invalid requests and oversized analyses return 422. Limits include 100 sources, 200 findings, 2,000 finding/source pairs, 32 clauses per claim and 2 million serialized characters per report. The local backend does not follow links during analysis.

## Verification method

The dedicated pages perform heuristic analysis. There is no semantic entailment model. Existing workspace checks continue to describe the original cited subset. Matrix cells evaluate each individual source independently. The aggregate uses the whole selected collection, so it can disagree with the original citation-only check.

1. Remove numeric citation markers and split on sentence boundaries, semicolons and selected conjunctions. Preserve the enclosing passage, origin and source ID alongside the normalized clause.
2. Use term overlap to find candidate passages. Retain the best matching passage per clause, source and relation. Shared terms without a matching assertion yield context only.
3. Require matching normalized wording for support, allowing equivalent decimal formatting and percent notation. Check negation and compare numerical assertions only when wording aligns. Different dates or units do not establish a contradiction. Unit conversion, scope inference, nuanced negation and paraphrase understanding remain unsupported.
4. Matching all clauses with no opposition or unresolved reference yields Supported. Some matched clauses or unresolved citations with support yield Partially Supported. Opposing evidence alone yields Contradicted. Positive and negative evidence together yield Mixed Evidence. Other cases yield Insufficient Evidence. No confidence score is calculated.

Coverage is 100 times the number of fully supported findings divided by all session findings. It is N/A for an empty set. It measures passage coverage, not factual truth. A source counts as extracted when it has an extracted status and nonempty Markdown.

## Gap strength

A direct source is a distinct URL with an explicit matching limitation in extracted Markdown or a matching side of a detected conflict. URL fragments are ignored. A repeated URL cannot raise the score.

| Label | Rule |
| --- | --- |
| Strong | At least two direct URLs |
| Moderate | One direct URL |
| Limited | Related excerpts or snippets only |
| Insufficient | No linked excerpt |

This rubric counts available evidence. It does not measure quality, independence or novelty. First-person limitation wording is labeled separately from general source wording and machine-inferred gaps. A first-person match does not authenticate the author. Category-specific research questions, methodologies and directions are proposals. Missing evidence in an article does not prove a gap in the literature.

## Comparison and timeline

Fields require explicit labels in stored text. A missing or inconsistent field stays unreported. Byline, publication date and publication type require extracted Markdown. Verification means checking a source label against its original passage, without external identity or publisher verification. Publication dates must be nonfuture ISO dates or four-digit years. The system never substitutes page age. A year-only event has year precision. Method changes describe differences between dated sources and do not imply scientific progress.

Agreements and contradictions require matching dataset, method and evaluation metric labels and consistent detected units. A comparison warning blocks automatic result pairing. Differences in wording alone are highlighted for inspection. Check the original study design and cohorts before drawing conclusions.

## Pages and files

| Page | Desktop | Mobile |
| --- | --- | --- |
| [Citation Verification](http://127.0.0.1:3000/verification) | [Desktop](screenshots/verification-desktop.png) | [Mobile](screenshots/verification-mobile.png) |
| [Research Gap Explorer](http://127.0.0.1:3000/gaps) | [Desktop](screenshots/gaps-desktop.png) | [Mobile](screenshots/gaps-mobile.png) |
| [Paper Comparison](http://127.0.0.1:3000/compare) | [Desktop](screenshots/compare-desktop.png) | [Mobile](screenshots/compare-mobile.png) |
| [Evidence Matrix](http://127.0.0.1:3000/matrix) | [Desktop](screenshots/matrix-desktop.png) | [Mobile](screenshots/matrix-mobile.png) |
| [Research Timeline](http://127.0.0.1:3000/timeline) | [Desktop](screenshots/timeline-desktop.png) | [Mobile](screenshots/timeline-mobile.png) |
| [Evidence Coverage](http://127.0.0.1:3000/coverage) | [Desktop](screenshots/coverage-desktop.png) | [Mobile](screenshots/coverage-mobile.png) |

The screenshots use deterministic, synthetic test data in an isolated browser context. They are not research results and are never inserted into the user's history. The comparison table scrolls horizontally on phones and vertically for long fields.

New backend files under backend/

- app/schemas/intelligence.py and app/routes/intelligence.py
- app/services/assessment.py, gaps.py, papers.py and insights.py
- tests/test_intelligence.py

Modified backend files include app/main.py, app/schemas/pipeline.py and app/services/pipeline.py. The existing You.com clients and billing settings are unchanged.

New files under frontend/

- src/components/intelligence.tsx, intelligence.css and insights.tsx
- src/lib/intelligence.ts and intelligence.test.ts
- e2e/intelligence.spec.ts

Modified frontend files include src/app/[[...view]]/page.tsx, src/app/api/[...path]/route.ts, src/components/studio.tsx and src/lib/api.ts. No package changes are required. Documentation changes include README.md, docs/api.md, this guide and the screenshot directory.

## Next phase proposal

Build a React Flow knowledge graph from the linked records, then implement structured reports with Markdown and ReportLab PDF export. Carry uncertainty, missing metadata, provenance and disagreement into both views. Test graph navigation, report fidelity and access boundaries before deployment.

## Final checks

The Windows check script passed Ruff, all 67 backend tests, TypeScript, ESLint, seven Vitest cases and the Next.js production build. All seven Chrome Playwright tests passed against the final local build. This includes the original 51 tests. The new browser cases used 1440 × 960 and 390 × 844 viewports with a synthetic completed report, blocked provider-backed actions and actual FastAPI analysis routes. No live verification was requested. The ledger remained at four earlier reservations totaling an estimated $0.061. Vite warned about future native config loading, and Next.js ignored an unrelated lockfile outside the repository.
