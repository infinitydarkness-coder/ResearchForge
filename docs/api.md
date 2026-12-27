# ResearchForge API

Run one local FastAPI process as described in the README. Open /docs for the interactive schema. Only the health endpoint is public among the application routes.

## Local access

Set RESEARCHFORGE_LOCAL_TOKEN in backend/.env to an independent, randomly generated secret of at least 32 characters. Keep it separate from YOU_API_KEY. Supply the local token with Authorization: Bearer <token>. Use localhost only. Anyone with this token shares the same local workspace. For opt-in Supabase authentication see [Phase 7](phase-7.md).

## Graph and publication endpoints

All paths use the /api prefix. In hosted mode the proxy checks the configured HTTPS application origin and passes a user-scoped token to FastAPI. The browser proxy requires the X-ResearchForge header with value web and checks the origin. FastAPI expects a bearer credential from the proxy.

| Method | Path | Result |
| --- | --- | --- |
| GET | /research/{id}/graph | Title, origin, nodes, directional edges and numbered references |
| GET | /research/{id}/graph/node/{node_id} | One vertex with its citations and excerpts |
| POST | /snapshots/graph | Graph from a supplied question and report, marked unverified |
| GET | /reports/templates | Ordered section names by template and optional additions |
| POST | /reports/preview | Structured publication with ordered sections and references |
| POST | /reports/export | Private download with sanitized filename and matching MIME type |

Both report POSTs take the same JSON options. Replace the illustrative UUID with an owned completed job.

```json
{
  "session_id": "00000000-0000-4000-8000-000000000000",
  "template": "brief",
  "title": "Literature brief",
  "author": "",
  "sections": ["Research question", "Major findings", "References"],
  "source_ids": [1, 2],
  "format": "pdf"
}
```

Choose exactly one origin. Supply session_id or a snapshot object containing question and report. The latter accepts the existing Report schema and cannot establish ownership. Valid templates are brief, academic and gaps. Formats are pdf, md and json. Omit sections to use template defaults. Omit source_ids for all sources or send an empty list to exclude all. Lists must be unique. When present the title page comes first. Selected references remain attached. Unknown or inaccessible sessions and nodes return 404. Malformed options return 422. See the [live schema](http://127.0.0.1:8000/docs) for field constraints.

## Research endpoints

No token configured returns 503. Invalid credentials return 401. Malformed authenticated inputs return 422. Unknown or inaccessible job IDs return 404. The provider spending controls in [the integration guide](you.md) still apply. Keep paid mode off without separate spending approval.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | /api/health | Local service status, no upstream call |
| POST | /api/research | 202 with the job ID, plan and current stage |
| GET | /api/research/{job_id} | Read progress, result or failure code |
| POST | /api/research/{job_id}/cancel | Stop remaining work and return job status |
| POST | /api/answer | Synchronous quick answer with citation checks |

## Job lifecycle

Example request body for POST /api/research

```json
{"question":"How do researchers measure urban heat islands?", "depth":"standard", "freshness":"year"}
```

Depth defaults to standard. Lite, standard, deep and exhaustive select up to 2, 4, 6 and 10 pages respectively. Optional freshness values day, week, month and year apply to Search. The Research service may independently discover other sources. A self-contained follow-up can use POST /api/answer with a query of up to 400 characters and optional freshness.

Poll the returned ID through queued, searching, extracting, analyzing and verifying. Progress indicates stage milestones. Completed jobs have a result. Failed jobs expose a safe error code, including paid_disabled when provider access is off. Cancelled jobs stop the pipeline. Cancelling cannot refund a request already sent. Identical active and successful jobs share an ID within the same owner namespace. Up to four active jobs and 64 records are retained per process. Terminal jobs expire after 15 minutes with cleanup on access. Restarting clears jobs.

## Interpreting evidence

Each source has a local ID and passage origin. The text field preserves provider citation numbering. Use source_ids to navigate the merged source list, since its order may differ. Unresolved numbers remain visible. Page age is provider metadata, not a verified publication date.

Verification compares statements with literal cited sentences after whitespace, case and punctuation normalization. It requires three distinct content tokens. Exact matches in every cited source are Supported. Mixed or incomplete matching citations are Partially Supported when at least one matches. Direct auxiliary-verb negation can yield Contradicted. Other cases including keyword overlap alone remain Insufficient Evidence. These checks do not establish factual truth or semantic entailment. Review excerpts for scope, context and source quality.

Provider-proposed conflicts and candidate gaps remain separate from locally detected disagreements. The latter connect a zero-based finding_index to opposing passages in distinct sources. A cited sentence can be supported by its citation while another source disagrees. Lite provides unstructured text, so structured gap analysis requires a higher depth. No result establishes global novelty.

## Planned later

Standalone search, extraction, graph and export routes remain pending. Search and extraction run internally in the research pipeline.


## Phase 5 extensions

The [advanced evidence API guide](phase-5.md) covers the six authenticated analysis endpoints and three snapshot fallbacks, input limits, verification statuses, gap strength and evidence provenance.
