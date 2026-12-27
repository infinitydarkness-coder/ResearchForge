# Initial architecture proposal

The [current architecture and deployment guide](deployment.md) supersedes this historical proposal.

Hack the Flame 2.0 · You.com Special Track

ResearchForge will help researchers trace findings to retrieved passages, inspect disagreement and investigate possible gaps in the literature.

## Current boundary

Phase 3 implements a [local job API](api.md) on top of the [provider adapters](you.md). Jobs run in memory with a single local bearer token. Budget estimates use a local SQLite ledger. The design below describes the target deployment.

## Runtime boundaries

- Vercel will serve the Next.js App Router application. Use server components for the shell and client components for progress, source inspection, Framer Motion, React Flow and Recharts. Tailwind v4 and shadcn/ui share the alias configuration in frontend/components.json.
- Supabase Auth will issue user sessions. Only its publishable key and public URLs belong in the web bundle. FastAPI will validate bearer tokens against the configured project's signing keys, issuer, audience and expiry. Derive ownership from the validated subject. Allow only configured UI origins.
- Cloud Run will host FastAPI. Routes validate Pydantic inputs and delegate to services. A shared HTTPX client handles You.com traffic with fixed provider endpoints. Keep secrets in server environment settings. Never forward user bearer tokens to You.com.
- PostgreSQL will own durable job state. For deployment use an authenticated task queue and a private worker so research can continue after an HTTP response. Queue only job identifiers. Workers must atomically acquire a lease, check ownership and cancellation at every stage and persist progress. Reconcile stale jobs without replaying uncertain billable requests.

## Planned workflow

1. Validate question, depth and filters. Record an idempotency key per owner and generate a visible plan with research intent.
2. Search with freshness and refinement options. Deduplicate normalized URLs while preserving meaningful query parameters and original links.
3. Extract selected pages through Contents. Validate URL scheme, credentials, port, DNS results and redirect destinations. Reject private, reserved and local networks. Avoid direct server fetches. Mark unavailable pages explicitly.
4. Use Research for deeper analysis and Answer for quick questions. Treat retrieved text as quoted, untrusted data. Keep it separate from instructions and deny it authority to trigger tools or change settings.
5. Link each claim to a source version and exact excerpt. Check citation existence separately from semantic support. Use Supported, Partially Supported, Contradicted or Insufficient Evidence. Flag disagreement and preserve context such as study design and population. Leave unverified metadata empty.
6. Generate candidate gaps with scope and uncertainty. Derive graph nodes and report sections from the same records. Export Markdown and ReportLab PDFs from a consistent snapshot.

## Planned storage and isolation

profiles will reference auth.users. A user owns research_projects, each with research_sessions and research_jobs. Store sources, evidence, claims and citations under the project. Derive research_gaps, contradictions, graph_nodes, graph_edges and reports. Record usage_logs per provider operation.

Every private table needs timestamps, indexed ownership and parent references, owner-consistent foreign keys and RLS for reads and writes using auth.uid(). Enforce write ownership with WITH CHECK. Use user-scoped Supabase access for interactive requests. Restrict workers to job-scoped operations. Test with two users before deployment. Keep cache keys scoped by owner, operation, normalized inputs and freshness.

## Credit controls

Disable paid traffic by default. Before activation require explicit approval, verified endpoint-specific prices, a positive budget and a server-side key. The reported $100 starter balance is unverified and grants no spending permission. Never enable auto-recharge. Reserve estimated cost atomically before requests, reject unknown or excessive costs and separate estimates from provider billing. Coalesce identical requests. Apply per-user throttling and global limits. Bound timeouts and retry only safe requests with backoff. Stop on credit exhaustion. Log operation, timing, status and cost metadata without questions, source text, tokens or keys.
