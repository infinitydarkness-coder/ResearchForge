# ResearchForge · Phase 6

[Graph](http://127.0.0.1:3000/graph) · [Reports](http://127.0.0.1:3000/reports) · [API reference](api.md) · [Phase 7 status and plan](phase-7.md)

Select a completed session or choose **Explore synthetic demo**. All examples below are synthetic. The fictional papers and example.org links illustrate interactions only.

| View | Desktop | Tablet | Mobile |
| --- | --- | --- | --- |
| Knowledge graph | [Desktop](screenshots/graph-desktop.png) | [Tablet](screenshots/graph-tablet.png) | [Mobile](screenshots/graph-mobile.png) |
| Evidence inspector | [Desktop](screenshots/inspector-desktop.png) | [Tablet](screenshots/inspector-tablet.png) | [Mobile](screenshots/inspector-mobile.png) |
| Report builder | [Desktop](screenshots/report-desktop.png) | [Tablet](screenshots/report-tablet.png) | [Mobile](screenshots/report-mobile.png) |

[Report PDF](samples/synthetic-report.pdf) · [Markdown](samples/synthetic-report.md) · [Structured JSON](samples/synthetic-report.json) · [Graph SVG](samples/synthetic-graph.svg) · [PNG](samples/synthetic-graph.png) · [Graph JSON](samples/synthetic-graph.json)

## How a session becomes a graph

1. Resolve a completed job through the existing ownership check. On expiration the UI can submit its saved copy for unverified analysis. The service does not retrieve source URLs.
2. Select sources, canonicalize URLs and group linked duplicates using a union of URL and normalized passage-set matches. Ignore metadata-only lines when comparing content. Preserve original links and remap references in input order. Recompute the evidence matrix and candidate gaps for that selection.
3. Create a topic, sources, explicit bylines, findings, conflicts, candidate gaps and proposals where the data supports them. A byline remains scoped to its source. The graph makes no inference about citations between papers. Directional edges carry the relationship. Typed identifiers use a category and 20 hex characters of SHA-256 over a deterministic key. Validation checks duplicates, endpoints and reference numbers.
4. React Flow renders the selected subgraph with left-to-right Dagre placement. Start with up to 36 nodes, then expand or search. Search retains neighbors. Modes isolate evidence, conflicts or gaps. Use the category legend to hide or restore groups. Select a node to focus, inspect excerpts, follow links or bookmark it. Drafting a question does not submit research.
5. Export the whole graph or the current filtered subset. The renderer builds escaped vector artwork with a title and legend. PNG dimensions are capped. JSON retains the evidence model.

## Report assembly

The builder debounces previews and sends ordered sections and included source IDs. The server assembles a new document from the scoped evidence for each export. References follow the selected sources even when the section is omitted. Removing evidence can downgrade a finding. No shared cache stores private reports. PDF, Markdown and JSON use one typed publication model. ReportLab builds A4 pages with escaped text, embedded fonts, numbered sections, repeated table headings and clickable source URLs. The academic sample includes a contents page. The PDF graph is a compact path illustration and relationship table. Use the standalone SVG for the full visualization.

## Limits

- Deterministic text matching can miss paraphrases and near-duplicate mirrors. Shared text alone cannot establish independence. Context differences flag possible incompatibility. Review primary evidence before accepting a contradiction or a claim of novelty.
- Evidence coverage measures textual support. It cannot establish factual accuracy. Source metadata comes from stored fields. Missing information stays missing.
- Stable IDs apply to unchanged inputs. Filtering can renumber references. Large graphs can still have crossing edges. On small screens zoom in or use the inspector. PNG resolution decreases for very large graphs.
- The brief targets one to two pages. Long material or custom sections can extend it. Missing font glyphs are represented by Unicode code points. DOCX and BibTeX were deferred.
- Live jobs remain in process memory. Browser and synced snapshots can be edited and are marked unverified. No paid API calls are required.

## File inventory

Paths below are relative to the repository root.

| Change | Files |
| --- | --- |
| New Python modules | backend/app/schemas/publication.py, backend/app/routes/publication.py, backend/app/services/{citations,graph,publication,pdf,render}.py |
| API and dependencies | backend/app/main.py, backend/pyproject.toml, backend/uv.lock |
| New frontend | frontend/src/components/{publication,knowledge,reports}.tsx, frontend/src/components/publication.css, frontend/src/lib/{publication,layout,graph-export}.ts |
| Integration | frontend/src/components/studio.tsx, frontend/src/lib/api.ts, frontend/src/app/[[...view]]/page.tsx, frontend/src/app/api/[...path]/route.ts |
| Tooling | frontend/package.json, frontend/package-lock.json, frontend/next.config.mjs, frontend/vitest.config.ts renamed to vitest.config.mts |
| Tests | backend/tests/test_publication.py, frontend/src/lib/layout.test.ts, frontend/e2e/output.spec.ts |
| Documentation | README.md, docs/api.md, docs/phase-6.md, docs/screenshots and docs/samples files linked above |

Run scripts/check.ps1, then start node scripts/local.mjs and run npm.cmd --prefix frontend run test:e2e. The browser suite uses synthetic or mocked data. The local launcher keeps paid calls disabled.
