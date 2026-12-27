"""Extract literal passages. Citation positions are local to each provider response."""

import re

from app.schemas.pipeline import Claim, Disagreement, Evidence, Match, Passage, Verdict
from app.schemas.you import Source

MARKER = re.compile(r"\[\[(\d{1,6})\]\]|\[(\d{1,6}(?:,\s*\d{1,6})*)\](?!\()")
NEGATION = re.compile(
    r"\b(is|are|was|were|can|will|has|have|does|do|did) not\b", re.IGNORECASE
)
STOP = {
    "and",
    "the",
    "or",
    "an",
    "are",
    "was",
    "were",
    "with",
    "this",
    "from",
    "that",
    "does",
    "how",
    "what",
    "for",
    "into",
    "not",
}


def tokens(text):
    return {
        w for w in re.findall(r"\w+", text.casefold()) if len(w) > 1 and w not in STOP
    }


def normalize(text):
    return " ".join(text.split()).casefold().rstrip(".")


def excerpts(text, query):
    words = tokens(query)
    chunks = re.split(r"[\r\n]+|(?<=[.!?])\s+", text[:160000])
    relevant = [line.strip() for line in chunks if 20 <= len(line.strip()) <= 1200]
    return sorted(
        dict.fromkeys(relevant), key=lambda s: len(words & tokens(s)), reverse=True
    )[:6]


class Library:
    def __init__(self):
        self.sources: dict[str, Evidence] = {}

    def add(self, source: Source, origin: str):
        url = str(source.url).split("#")[0]
        if url not in self.sources:
            self.sources[url] = Evidence(id=len(self.sources) + 1, url=url)
        item = self.sources[url]
        item.title = item.title or source.title
        item.page_age = item.page_age or source.page_age
        for text in source.passages[:6]:
            passage = Passage(origin=origin, text=text[:2500])
            if text.strip() and passage not in item.passages:
                item.passages.append(passage)
        return item


def verify(text: str, ordered: list[Evidence]) -> Claim:
    numbers = list(
        dict.fromkeys(
            int(n)
            for marker in MARKER.finditer(text)
            for n in (marker[1] or marker[2]).split(",")
        )
    )
    cited = {
        ordered[n - 1].id: ordered[n - 1] for n in numbers if 1 <= n <= len(ordered)
    }
    unresolved = [n for n in numbers if n < 1 or n > len(ordered)]
    claim = normalize(MARKER.sub("", text).strip().rstrip(".").strip())
    words = tokens(claim)
    matches = []
    for source in cited.values():
        for passage in source.passages:
            sentences = [
                normalize(s) for s in re.split(r"[\r\n]+|(?<=[.!?])\s+", passage.text)
            ]
            relations = []
            if len(words) >= 3 and claim in sentences:
                relations.append("exact")
            if len(words) >= 3 and any(
                NEGATION.sub(r"\1", s) == NEGATION.sub(r"\1", claim)
                and bool(NEGATION.search(s)) != bool(NEGATION.search(claim))
                for s in sentences
            ):
                relations.append("negation")
            if not relations and len(words & tokens(passage.text)) >= 3:
                relations.append("related")
            for relation in relations:
                matches.append(
                    Match(source_id=source.id, passage=passage, relation=relation)
                )
    yes = {m.source_id for m in matches if m.relation == "exact"}
    no = {m.source_id for m in matches if m.relation == "negation"}
    status = Verdict.insufficient
    if yes:
        status = (
            Verdict.partial
            if no or unresolved or yes != set(cited)
            else Verdict.supported
        )
    elif no:
        status = Verdict.contradicted
    return Claim(
        text=text,
        source_ids=list(cited),
        unresolved=unresolved,
        status=status,
        matches=sorted(matches, key=lambda m: m.relation == "related")[:8],
        conflicting=bool(yes and no),
    )


def disagreements(findings: list[Claim], sources: list[Evidence]) -> list[Disagreement]:
    """Compare cited findings against independent sources without changing attribution."""
    index = {}
    for source in sources:
        for passage in source.passages:
            for sentence in re.split(r"[\r\n]+|(?<=[.!?])\s+", passage.text):
                line = normalize(sentence)
                key = (NEGATION.sub(r"\1", line), bool(NEGATION.search(line)))
                index.setdefault(key, {}).setdefault(source.id, passage)
    pairs = []
    for i, finding in enumerate(findings):
        support = next((m for m in finding.matches if m.relation == "exact"), None)
        if not support:
            continue
        text = normalize(MARKER.sub("", finding.text).strip().rstrip(".").strip())
        key = (NEGATION.sub(r"\1", text), not NEGATION.search(text))
        for other, passage in index.get(key, {}).items():
            if other != support.source_id:
                finding.conflicting = True
                pairs.append(
                    Disagreement(
                        finding_index=i,
                        supporting=support,
                        opposing=Match(
                            source_id=other, passage=passage, relation="negation"
                        ),
                    )
                )
                break
    return pairs
