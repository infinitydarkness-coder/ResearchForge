# You.com adapter and verification

The internal async client in backend/app/services/you.py takes Settings and an owner namespace supplied by trusted server code. Use it as an async context manager. The local bearer token selects one private workspace. Future Supabase routes must derive the owner from the verified user identity.

All four endpoints use JSON POST with X-API-Key. ResearchForge maps the backend-only YOU_API_KEY setting to this header. The following contracts were checked against the linked official references and exercised in a live smoke run.

| Operation and reference | Endpoint | Sent | Parsed | Estimated USD |
| --- | --- | --- | --- | --- |
| [Search](https://you.com/docs/api-reference/search/v1-search) | https://ydc-index.io/v1/search | query, count, optional freshness, highlights extraction | results.web, titles, URLs, descriptions, page_age, highlights, metadata | 0.005 per call |
| [Contents](https://you.com/docs/api-reference/contents) | https://ydc-index.io/v1/contents | urls, formats for Markdown and metadata | array matched by URL, title, markdown, metadata | 0.001 per page |
| [Answer](https://you.com/docs/api-reference/answer/v1-answer) | https://api.you.com/v1/answer | query, optional freshness | answer, ordered citations with source and excerpts, results.web | 0.005 per call |
| [Research](https://you.com/docs/api-reference/research/v1-research) | https://api.you.com/v1/research | input, research_effort, optional output_schema | output.content, content_type and ordered sources with snippets | lite 0.012, standard 0.050, deep 0.100, exhaustive 0.450 per call |

[Provider billing](https://you.com/docs/administration/billing) lists Contents as deprecated but operational. This adapter retains the requested interface. A migration to [Extract](https://you.com/docs/guides/extract) would require revisiting PDF charges, response handling and estimates. Search uses highlights without full-page retrieval. No balance is assumed.

## Scope and limits

- Search accepts operators in the query and up to 50 results. Freshness supports day, week, month and year. Answer accepts up to 400 characters. Supply a self-contained follow-up query. Session context belongs to the future orchestrator.
- ResearchForge caps Search at 1,000 characters, Research at 39,000 before instructions and Contents at ten URLs. [Structured output](https://you.com/docs/guides/research/structured-output) is requested for standard, deep and exhaustive. Lite returns text. Frontier background jobs are outside this client.
- No claim is verified by parsing a provider response. Preserve citation order and treat all retrieved text as data. Missing Markdown or unmatched URLs produce unavailable pages. No browser rendering or direct local page fetch occurs. Local DNS checks cannot control provider-side resolution or redirects.
- The response cache holds up to 32 entries for five minutes per client. Identical calls by one owner share a task. A cancelled waiter does not abort other waiters. Cache and coalescing are process-local.
- One connection setup retry is allowed. No replay after HTTP errors or read timeouts. HTTP 402 blocks further uncached requests on that client. 403 remains a generic forbidden error. Validate account access before retrying.
- backend/.you-usage.sqlite3 stores time, operation and cost reservations in thousandths of a dollar. The configured cap is cumulative for that file, including failed attempts. It is an estimate, not an account balance. The local database serializes reservations across processes sharing the file. Replace it with shared PostgreSQL accounting before multi-instance deployment. No purchases or auto-recharge are implemented.

## Live smoke procedure

Run only with explicit spending approval. Recheck prices first. One Search, one Contents URL, one Answer and one standard Research cost an estimated $0.061 combined. The runner stops on the first failure and prints only status messages. No live requests run in Pytest.

From backend, configure YOU_API_KEY privately, set YOU_PAID_ENABLED=true, set YOU_ESTIMATED_BUDGET_USD to the approved cumulative cap and allow at least four requests per minute. Then run `uv run --locked python -m app.smoke --confirm-paid`. Disable paid access afterward. Check the provider billing dashboard for actual charges. Do not commit .env or the ledger.

## Live smoke result

The approved run of `python -m app.smoke --confirm-paid` exited successfully. Search returned web results, Contents returned Markdown for the IANA example domains page, Answer returned citations and standard Research returned structured findings and sources. This checks response shape and presence of data. It does not establish whether each citation supports the corresponding claim.

The local ledger recorded one reservation per operation, totaling $0.061 against the $0.10 cap. Actual billing was not independently checked. Paid access was enabled only for the smoke process and verified disabled afterward. Future runs must account for existing reservations in the cumulative cap.

## Test coverage

The mocked suite covers request and header contracts, all four effort tiers, citation decoding, empty and duplicate results, unavailable pages, untrusted text, URL rejection, malformed inputs, cache isolation, simultaneous duplicates, timeouts, connection retries, HTTP failures, credit exhaustion, rate limits and persistence of estimates. It cannot establish live correctness, factual support or model resistance to prompt injection.
