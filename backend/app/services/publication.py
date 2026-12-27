"""All output renderers consume the same numbered, source-scoped document."""

from fastapi import HTTPException

from app.schemas.publication import Options, Publication, Section
from app.services.citations import Collection, cite, plain
from app.services.graph import graph

TEMPLATES = {
    "brief": [
        "Research question",
        "Executive summary",
        "Major findings",
        "Key contradictions",
        "Candidate research gaps",
        "Limitations",
        "References",
    ],
    "academic": [
        "Title page",
        "Abstract",
        "Research question",
        "Background",
        "Research objectives",
        "Research collection methodology",
        "Literature review",
        "Source comparison",
        "Key findings",
        "Evidence analysis",
        "Citation verification",
        "Contradictory findings",
        "Candidate research gaps",
        "Suggested future work",
        "Limitations",
        "Conclusion",
        "References",
    ],
    "gaps": [
        "Research topic",
        "Existing approaches",
        "Identified limitations",
        "Candidate research gaps",
        "Supporting evidence",
        "Suggested research questions",
        "Proposed methodologies",
        "Potential evaluation metrics",
        "Uncertainty and limitations",
        "References",
    ],
}
OPTIONAL = [
    "Evidence coverage",
    "Research timeline",
    "Knowledge graph",
    "Source comparison",
]
DISCLOSURE = "Citation assessment uses deterministic textual heuristics on stored passages. Coverage measures text support, not factual accuracy. Candidate gaps do not establish novelty. Suggestions are proposals, not completed experiments."


def assemble(data: Collection, options: Options):
    names = options.sections or TEMPLATES[options.template]
    if not set(names) <= set(TEMPLATES[options.template] + OPTIONAL):
        raise HTTPException(422, "invalid_section")
    if "Title page" in names and names[0] != "Title page":
        raise HTTPException(422, "invalid_section")
    if "References" not in names and data.refs:
        names = [*names, "References"]
    short = options.template == "brief"
    findings = []
    supported = []
    verification = []
    issues = []
    evidence = []
    for row in data.table.rows:
        traces = [t for t in row.overall.traces if t.relation != "context"]
        linked = list(dict.fromkeys(t.source_id for t in traces))
        suffix = cite(linked)
        statement = f"{row.text} {suffix}".strip()
        findings.append(f"{row.overall.status} · {statement}")
        if row.overall.status == "Supported":
            supported.append(statement)
        if row.overall.status in ("Mixed Evidence", "Contradicted"):
            issues.append(statement + " — " + data.context(linked))
        verification.append(
            [row.text, row.overall.status, " ".join(row.overall.reasons) + " " + suffix]
        )
        for t in traces:
            evidence.append(
                [
                    f"[{t.source_id}] {t.passage.origin}",
                    t.relation,
                    plain(t.passage.text),
                ]
            )
    issues.extend(
        f"Reported conflict, unverified · {c.text} {cite(c.source_ids)}"
        for c in data.report.conflicts
    )
    summary = supported[:2] or [
        "No fully supported finding was identified in the selected passages."
    ]
    limits = [f"{c.text} {cite(c.source_ids)}" for c in data.report.limitations]
    limits.extend(f"{r.limits} [{r.number}]" for r in data.refs if r.limits)
    limits.append(
        "The analysis is limited to the selected sources and available excerpts. Missing details may appear in the full texts."
    )
    candidates = []
    for gap in data.gaps:
        marker = cite(t.source_id for t in gap.evidence)
        candidates.append(
            f"{gap.strength} · {gap.description} {marker} — {gap.attribution}. "
            + ("" if short else gap.uncertainty)
        )
        for t in gap.evidence:
            entry = [
                f"[{t.source_id}] {t.passage.origin}",
                t.relation,
                plain(t.passage.text),
            ]
            if entry not in evidence:
                evidence.append(entry)
    total = len(findings)
    pct = f"{len(supported) / total:.1%}" if total else "N/A"
    methods = [f"{r.method} [{r.number}]" for r in data.refs if r.method]
    overview = f"{len(data.refs)} distinct source groups and {total} findings were assessed. {len(supported)} findings have full textual support."
    sources = [
        f"{r.title} [{r.number}] — "
        + (
            r.results
            or r.method
            or "No labeled result or methodology in the selected excerpts."
        )
        for r in data.refs
    ]
    paragraphs = {
        "Research question": [data.question],
        "Research topic": [data.question],
        "Executive summary": [overview, *summary[:1]],
        "Abstract": [overview, *summary],
        "Background": sources[:3],
        "Research objectives": [
            "Assess the available evidence for the research question and identify limitations and disagreements."
        ],
        "Research collection methodology": [
            data.origin
            + ". Stored passages were grouped by normalized URL and matching extracted text. Selected references were reassessed without a new web search.",
            DISCLOSURE,
        ],
        "Literature review": sources,
        "Major findings": findings[:3],
        "Key findings": findings,
        "Key contradictions": issues[:2],
        "Contradictory findings": issues,
        "Candidate research gaps": candidates[:2] if short else candidates,
        "Suggested future work": [
            "Proposal · " + g.direction + " " + cite(t.source_id for t in g.evidence)
            for g in data.gaps
        ],
        "Limitations": limits[:2] if short else limits,
        "Conclusion": [overview, *summary],
        "Existing approaches": methods,
        "Identified limitations": limits,
        "Suggested research questions": [
            "Suggestion · " + g.question for g in data.gaps
        ],
        "Proposed methodologies": ["Proposal · " + g.methodology for g in data.gaps],
        "Potential evaluation metrics": [
            "Suggested metric for replication · " + r.metric + f" [{r.number}]"
            for r in data.refs
            if r.metric
        ]
        or [
            "Suggestion · Define an outcome measure and a baseline before collecting new data."
        ],
        "Uncertainty and limitations": [
            *limits,
            *dict.fromkeys(g.uncertainty for g in data.gaps),
        ],
        "Evidence coverage": [
            f"{pct} fully supported ({len(supported)} of {total}). Coverage is not accuracy."
        ],
        "Source comparison": [
            "Methods, populations and metrics can differ. Do not infer a ranking from these excerpts."
        ],
        "Research timeline": [
            "Only explicitly labeled publication dates are used. Unknown dates appear last."
        ],
    }
    tables = {
        "Source comparison": (
            ["Source", "Method", "Dataset", "Metric"],
            [
                [
                    f"[{r.number}] {r.title}",
                    r.method or "Not reported",
                    r.dataset or "Not reported",
                    r.metric or "Not reported",
                ]
                for r in data.refs
            ],
        ),
        "Research timeline": (
            ["Publication", "Source", "Finding or method"],
            [
                [
                    r.published or "Unknown",
                    f"[{r.number}] {r.title}",
                    r.results or r.method or "Not reported",
                ]
                for r in sorted(data.refs, key=lambda r: r.published or "z")
            ],
        ),
        "Citation verification": (["Finding", "Status", "Reason"], verification),
        "Evidence analysis": (["Source", "Relation", "Passage"], evidence),
        "Supporting evidence": (["Source", "Relation", "Passage"], evidence),
    }
    network = graph(data) if "Knowledge graph" in names else None
    if network:
        labels = {n.id: n.title for n in network.nodes}
        tables["Knowledge graph"] = (
            ["From", "Relation", "To"],
            [[labels[e.source], e.relation, labels[e.target]] for e in network.edges],
        )
    sections = []
    for name in names:
        cols, rows = tables.get(name, ([], []))
        lines = paragraphs.get(name, [])
        if not lines and not rows and name not in ("Title page", "References"):
            lines = ["No entries supported by the selected evidence."]
        sections.append(Section(name=name, paragraphs=lines, columns=cols, rows=rows))
    document = Publication(
        template=options.template,
        title=options.title.strip() or data.question,
        author=options.author.strip(),
        question=data.question,
        origin=data.origin,
        disclosure=DISCLOSURE,
        sections=sections,
        references=data.refs,
        graph=network,
    )
    if (
        len(document.model_dump_json()) > 1500000
        or sum(len(s.rows) for s in sections) > 1200
    ):
        raise HTTPException(422, "analysis_too_large")
    return document
