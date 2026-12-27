from hashlib import sha256

from fastapi import HTTPException

from app.schemas.publication import Edge, Graph, Quote, Vertex
from app.services.citations import Collection, canonical, plain, quotes


def identifier(kind, key):
    return kind + "-" + sha256(key.encode()).hexdigest()[:20]


def graph(data: Collection):
    nodes = {}
    edges = {}

    def add(kind, title, description, key=None, **attrs):
        uid = identifier(kind, key or title)
        if uid not in nodes:
            nodes[uid] = Vertex(
                id=uid, kind=kind, title=title, description=description, **attrs
            )
        return uid

    def link(source, target, relationship):
        key = identifier("edge", f"{source}|{target}|{relationship}")
        edges[key] = Edge(id=key, source=source, target=target, relation=relationship)

    root = add("topic", data.question, "Research question · " + data.origin)
    sources = {}
    for ref, source in zip(data.refs, data.report.sources, strict=True):
        kind = "paper" if ref.kind in ("Academic paper", "Preprint") else "web"
        item = add(
            kind,
            ref.title,
            ref.kind or "Source type not reported",
            canonical(ref.urls[0]),
            refs=[ref.number],
            evidence=[
                Quote(
                    number=ref.number,
                    origin=p.origin,
                    text=plain(p.text),
                    relation="excerpt",
                    reason="Stored passage",
                )
                for p in source.passages
            ],
        )
        sources[ref.number] = item
        link(root, item, "Contains")
        if ref.authors:
            # No name-based identity matching across papers.
            author = add(
                "author",
                ref.authors,
                "Byline from extracted text",
                item + ref.authors,
                refs=[ref.number],
            )
            link(item, author, "Authored by")

    findings = {}
    for i, row in enumerate(data.table.rows):
        evidence = quotes(
            t
            for t in row.overall.traces
            if t.relation != "context" or t.source_id in row.cited
        )
        ids = list(dict.fromkeys(row.cited + [t.number for t in evidence]))
        finding = add(
            "finding",
            row.text,
            " ".join(row.overall.reasons),
            str(i) + row.text,
            refs=ids,
            status=row.overall.status,
            evidence=evidence,
        )
        findings[row.text] = finding
        if not ids:
            link(root, finding, "Contains")
        for n in ids:
            cell = row.cells[n - 1]
            kinds = {t.relation for t in cell.traces}
            if "supports" in kinds:
                link(
                    sources[n],
                    finding,
                    "Partially supports"
                    if cell.status == "Partially Supported"
                    else "Supports",
                )
            if "opposes" in kinds:
                link(sources[n], finding, "Contradicts")
            if not kinds.intersection({"supports", "opposes"}):
                link(root, finding, "Contains")
        if row.overall.status in ("Mixed Evidence", "Contradicted"):
            opposite = add(
                "contradiction",
                "Disputed claim · " + row.text,
                data.context(ids),
                finding,
                refs=ids,
                status=row.overall.status,
                evidence=evidence,
            )
            link(opposite, finding, "Contradicts")
            for t in evidence:
                if t.relation == "opposes":
                    link(sources[t.number], opposite, "Provides evidence for")

    for c in data.report.conflicts:
        if not c.source_ids:
            continue
        item = add(
            "contradiction",
            c.text,
            "Reported conflict. " + data.context(c.source_ids),
            refs=c.source_ids,
            status="Unverified conflict",
        )
        link(root, item, "Contains")
        for n in c.source_ids:
            link(sources[n], item, "Provides evidence for")

    for gap in data.gaps:
        refs = list(dict.fromkeys(t.source_id for t in gap.evidence))
        item = add(
            "gap",
            gap.title,
            gap.description + " · " + gap.attribution + ". " + gap.uncertainty,
            gap.category + gap.description,
            refs=refs,
            status=gap.strength,
            evidence=quotes(gap.evidence),
            question=gap.question,
        )
        if gap.description in findings:
            link(findings[gap.description], item, "Suggests research gap")
        elif not refs:
            link(root, item, "Contains")
        for n in refs:
            link(
                sources[n],
                item,
                "Identifies limitation"
                if gap.attribution != "Inferred by ResearchForge"
                else "Suggests research gap",
            )
        direction = add(
            "direction",
            gap.direction,
            "Proposal · " + gap.methodology,
            item,
            refs=refs,
            question=gap.question,
        )
        link(item, direction, "Proposes research direction")
    result = Graph(
        title=data.question,
        origin=data.origin,
        nodes=list(nodes.values()),
        edges=list(edges.values()),
        references=data.refs,
    )
    if len(result.model_dump_json()) > 6000000:
        raise HTTPException(422, "analysis_too_large")
    return result
