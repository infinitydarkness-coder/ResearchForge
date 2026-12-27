"""Conservative, offline checks on the passages already attached to a report."""

import re
from decimal import Decimal

from fastapi import HTTPException

from app.schemas.intelligence import Assessment, Matrix, MatrixRow, Trace
from app.schemas.pipeline import Evidence, Report, Verdict
from app.services.evidence import MARKER, normalize, tokens

NUMBER = re.compile(r"(?<!\w)[+-]?\d+(?:\.\d+)?")
DATE = re.compile(
    r"\b(?:19|20)\d{2}(?:-\d{2}(?:-\d{2})?)?\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun[e]?|jul[y]?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b"
)
NEG = re.compile(r"\b(?:not|never|no|cannot)\b")
UNIT = re.compile(
    r"(\d)\s*(%|kg|mg|g|km|cm|mm|m|ms|seconds?|hours?|days?|years?|ml|litres?|°[cf])(?=\W|$)"
)
LABEL = re.compile(
    r"^(?:key findings?|results?|conclusions?|findings?)\s*:\s*", re.IGNORECASE
)
SPLIT = re.compile(
    r"(?:[\n;]+|(?<=[.!?])\s+|\s+(?:and|but|whereas)\s+(?=[^.;\n]{1,70}\b(?:is|are|was|were|did|can|has|have|increased|decreased|improved|reduced|reached|showed)\b))",
    re.IGNORECASE,
)


def unique(sources: list[Evidence]):
    merged = {}
    used = set()
    for s in sources:
        if (
            s.url.username
            or s.url.password
            or len(s.passages) > 64
            or any(len(p.text) > 8000 for p in s.passages)
        ):
            raise HTTPException(422, "invalid_source")
        key = str(s.url).split("#")[0]
        if key not in merged:
            item = s.model_copy(deep=True)
            if item.id in used:
                item.id = max(used) + 1
            used.add(item.id)
            merged[key] = item
        else:
            item = merged[key]
            for p in s.passages:
                if p not in item.passages:
                    item.passages.append(p)
            if s.extraction == "extracted":
                item.extraction = "extracted"
    return list(merged.values())


def clean(text):
    text = normalize(LABEL.sub("", MARKER.sub("", text.strip()).strip()))
    text = re.sub(r"(\d)\s*(?:per cent|percent)\b", r"\1%", text)
    text = re.sub(
        r"\b(can)not\b",
        r"\1 not",
        text.replace("can't", "can not")
        .replace("won't", "will not")
        .replace("n't", " not"),
    )
    text = re.sub(
        r"\b(does|did|do) not (increase|decrease|improve|reduce|change|affect|support)\b",
        lambda m: (
            "not "
            + m[2]
            + (
                {"does": "s", "did": "d" if m[2].endswith("e") else "ed", "do": ""}[
                    m[1]
                ]
            )
        ),
        text,
    )
    return UNIT.sub(r"\1\2", text)


def pieces(text):
    return [part for s in SPLIT.split(MARKER.sub("", text)) if (part := clean(s))]


def compare_sentence(a, b):
    if len(tokens(a)) < 2 or a.endswith("?"):
        return None
    if a == b:
        return "supports", "The complete clause matches the source text."
    if DATE.findall(a) != DATE.findall(b):
        return "context", "Publication or observation dates differ or are missing."
    if [m[1] for m in UNIT.findall(a)] != [m[1] for m in UNIT.findall(b)]:
        return "context", "Measurement units differ or are missing."

    def plain(s):
        return " ".join(NEG.sub("", s).split())

    if (
        plain(a) == plain(b)
        and abs(len(NEG.findall(a)) - len(NEG.findall(b))) == 1
        and "not only" not in a + b
    ):
        return "opposes", "Matching wording with opposite negation."
    if NUMBER.sub("#", a) == NUMBER.sub("#", b) and NUMBER.findall(a):
        if list(map(Decimal, NUMBER.findall(a))) == list(
            map(Decimal, NUMBER.findall(b))
        ):
            return "supports", "The clause and numerical values match."
        if not re.search(
            r"\b(about|over|under|at least|more than|less than|approximately|not)\b|[<>]",
            a,
        ):
            return "opposes", "The same statement reports a different numerical value."
    return None


def index(source):
    return [(s, tokens(s), p) for p in source.passages for s in pieces(p.text)]


def assess(clauses, evidence, unresolved=False):
    yes = set()
    no = set()
    traces = []
    reasons = []
    for clause in clauses:
        terms = tokens(clause)
        for source_id, entries in evidence:
            best = {}
            for sentence, words, p in entries:
                score = len(terms & words)
                if not score and clause != sentence:
                    continue
                relation = compare_sentence(clause, sentence)
                if relation and relation[0] == "context" and score < 2:
                    continue
                if not relation:
                    if score < 2:
                        continue
                    relation = (
                        "context",
                        "Shared terms alone do not establish support.",
                    )
                kind, why = relation
                if kind not in best or score > best[kind][0]:
                    best[kind] = (
                        score,
                        Trace(
                            source_id=source_id,
                            clause=clause,
                            passage=p,
                            relation=kind,
                            reason=why,
                        ),
                    )
            for kind, (_, trace) in best.items():
                if kind == "supports":
                    yes.add(clause)
                elif kind == "opposes":
                    no.add(clause)
                elif len(best) > 1:
                    continue
                traces.append(trace)
        if clause not in yes | no:
            reasons.append("No matching assertion for “" + clause + "”.")
    if unresolved:
        reasons.append("One or more original citations could not be resolved.")
    if yes and no:
        status = Verdict.mixed
    elif no:
        status = Verdict.contradicted
    elif yes and (unresolved or len(yes) < len(set(clauses))):
        status = Verdict.partial
    elif yes:
        status = Verdict.supported
    else:
        status = Verdict.insufficient
    if not clauses:
        reasons.append("No assessable text.")
    reasons.insert(
        0, f"{len(yes)} of {len(set(clauses))} clauses matched. {len(no)} opposed."
    )
    return Assessment(status=status, reasons=reasons, traces=traces)


def check(text, sources, unresolved=False):
    clauses = pieces(text)
    if len(clauses) > 32:
        raise HTTPException(422, "too_many_clauses")
    return assess(clauses, [(s.id, index(s)) for s in sources], unresolved)


def matrix(report: Report):
    sources = unique(report.sources)
    canonical = {str(s.url).split("#")[0]: s.id for s in sources}
    aliases = {s.id: canonical[str(s.url).split("#")[0]] for s in report.sources}
    entries = [(s.id, index(s)) for s in sources]
    rows = []
    for finding in report.findings:
        clauses = pieces(finding.text)
        if len(clauses) > 32:
            raise HTTPException(422, "too_many_clauses")
        cells = [assess(clauses, [e]) for e in entries]
        missing = bool(finding.unresolved) or any(
            i not in aliases for i in finding.source_ids
        )
        overall = assess(clauses, entries, missing)
        rows.append(
            MatrixRow(
                text=finding.text,
                cited=list(
                    dict.fromkeys(
                        aliases[i] for i in finding.source_ids if i in aliases
                    )
                ),
                cells=cells,
                overall=overall,
            )
        )
    return Matrix(rows=rows, sources=sources)
