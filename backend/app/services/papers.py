"""Keep comparisons extractive and link every value to the originating page."""

import re
from datetime import date

from app.schemas.intelligence import Comparison, Fact, Paper
from app.services.assessment import UNIT, compare_sentence, pieces, unique

LABELS = {
    "Verified authors": "authors?|byline",
    "Publication date": "published(?: on)?|publication date|datepublished",
    "Source type": "article type|publication type|source type",
    "Research objective": "aim|objective|purpose|research objective",
    "Methodology": "methods?|methodology|study design",
    "Dataset": "dataset|data set|data source",
    "Sample size": "sample size|participants|n",
    "Evaluation metrics": "evaluation metrics?|metrics?|outcome measures?",
    "Key findings": "key findings?|findings?|results?|conclusions?",
    "Limitations": "limitations?|study limitations",
    "Future scope": "future work|future research|future scope|next steps",
}
TYPES = {
    "preprint": "Preprint",
    "scholarlyarticle": "Academic paper",
    "academic paper": "Academic paper",
    "journal article": "Academic paper",
    "newsarticle": "News article",
    "news article": "News article",
    "webpage": "Web source",
    "web page": "Web source",
}


def publication(value):
    if not re.fullmatch(r"(?:18|19|20)\d{2}(?:-\d{2}-\d{2})?", value):
        return False
    try:
        return (
            date.fromisoformat(value if len(value) == 10 else value + "-01-01")
            <= date.today()
        )
    except ValueError:
        return False


def describe(source):
    facts = {}
    for passage in source.passages:
        for line in passage.text.splitlines():
            for field, pattern in LABELS.items():
                match = re.fullmatch(
                    rf"(?:{pattern})\s*:\s*(.+)", line.strip(" #*"), re.IGNORECASE
                )
                if not match:
                    continue
                value = match[1].strip(" *.")
                if not value:
                    continue
                if (
                    field in ("Publication date", "Verified authors", "Source type")
                    and passage.origin != "markdown"
                ):
                    continue
                if field == "Publication date" and not publication(value):
                    continue
                if field == "Source type":
                    value = TYPES.get(value.casefold())
                    if not value:
                        continue
                facts.setdefault(field, {})[value] = passage.text
    fields = {
        field: Fact(value=next(iter(values)), excerpt=next(iter(values.values())))
        for field, values in facts.items()
        if len(values) == 1
    }
    if "Publication date" in fields:
        published = fields["Publication date"]
        fields["Publication year"] = Fact(
            value=published.value[:4], excerpt=published.excerpt
        )
    return Paper(source=source, fields=fields)


def compare(sources):
    papers = [describe(s) for s in unique(sources)]
    warnings = []
    differences = []
    for field in LABELS:
        vals = {p.fields[field].value.casefold() for p in papers if field in p.fields}
        if len(vals) > 1:
            differences.append(field)
        if field in ("Dataset", "Methodology", "Evaluation metrics") and (
            len(vals) != 1 or any(field not in p.fields for p in papers)
        ):
            warnings.append(f"{field} differs or is not reported.")
    units = {
        tuple(u for _, u in UNIT.findall(p.fields["Key findings"].value.lower()))
        for p in papers
        if "Key findings" in p.fields
    }
    if len(units) > 1:
        warnings.append("Reported units differ.")
    if warnings:
        warnings.append("Comparability is unverified. Do not rank these results.")
    for i, p in enumerate(papers):
        if "Key findings" not in p.fields:
            continue
        for label, relation in [
            ("Agreements", "supports"),
            ("Contradictions", "opposes"),
        ]:
            others = []
            for j, q in enumerate(papers):
                if i == j or "Key findings" not in q.fields or warnings:
                    continue
                if any(
                    (compare_sentence(a, b) or (None,))[0] == relation
                    for a in pieces(p.fields["Key findings"].value)
                    for b in pieces(q.fields["Key findings"].value)
                ):
                    others.append(str(j + 1))
            if others:
                p.fields[label] = Fact(
                    value="With column " + ", ".join(others),
                    excerpt=p.fields["Key findings"].excerpt,
                )
    return Comparison(papers=papers, warnings=warnings, differences=differences)
