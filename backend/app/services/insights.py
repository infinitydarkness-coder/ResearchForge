from app.schemas.intelligence import Coverage, Milestone, Timeline
from app.schemas.pipeline import Verdict
from app.services.assessment import matrix
from app.services.gaps import gaps
from app.services.papers import describe


def coverage(report):
    table = matrix(report)
    total = len(table.rows)
    claims = {v: [r.text for r in table.rows if r.overall.status == v] for v in Verdict}
    counts = {k: len(v) for k, v in claims.items()}
    return Coverage(
        total=total,
        counts=counts,
        claims=claims,
        supported_percent=round(100 * counts[Verdict.supported] / total, 2)
        if total
        else None,
        unique_sources=len(table.sources),
        extracted=sum(
            s.extraction == "extracted"
            and any(p.origin == "markdown" and p.text.strip() for p in s.passages)
            for s in table.sources
        ),
        candidate_gaps=len(gaps(report, table).gaps),
    )


def timeline(report):
    table = matrix(report)
    events = []
    unknown = []
    for i, source in enumerate(table.sources):
        paper = describe(source)
        date = paper.fields.get("Publication date")
        if not date:
            unknown.append(paper)
            continue
        findings = [
            row.text for row in table.rows if row.cells[i].status == Verdict.supported
        ]
        if "Key findings" in paper.fields:
            findings.append(paper.fields["Key findings"].value)
        conflicts = [
            row.text
            for row in table.rows
            if row.overall.status == Verdict.mixed
            and row.cells[i].status in (Verdict.contradicted, Verdict.mixed)
        ]
        events.append(
            Milestone(
                paper=paper,
                date=date.value,
                findings=list(dict.fromkeys(findings)),
                changes=[],
                conflicts=conflicts,
            )
        )
    events.sort(key=lambda e: e.date)
    previous = None
    for event in events:
        method = event.paper.fields.get("Methodology")
        if method:
            if (
                previous
                and previous[1] != method.value
                and previous[0][:4] != event.date[:4]
            ):
                event.changes.append(
                    f"Method differs from {previous[0]} ({previous[1]})."
                )
            previous = (event.date, method.value)
    return Timeline(events=events, unknown=unknown)
