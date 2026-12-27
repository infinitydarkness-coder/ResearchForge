"""A fresh, immutable-by-convention projection for each requested source subset."""

import ipaddress
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import HTTPException

from app.schemas.pipeline import Report
from app.schemas.publication import Quote, Reference
from app.services.assessment import matrix
from app.services.evidence import MARKER, normalize
from app.services.gaps import gaps
from app.services.papers import describe


def plain(value):
    return " ".join(MARKER.sub("", value).split())


def canonical(url):
    parsed = urlsplit(str(url))
    host = parsed.hostname or ""
    if (
        parsed.scheme not in {"http", "https"}
        or parsed.username
        or parsed.password
        or "." not in host
        or host.endswith((".local", ".internal", ".localhost"))
    ):
        raise HTTPException(422, "invalid_source")
    try:
        addr = ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        if not addr.is_global or addr.is_multicast:
            raise HTTPException(422, "invalid_source")
    query = sorted(
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        if not k.lower().startswith("utm_") and k.lower() not in {"gclid", "fbclid"}
    )
    return urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path.rstrip("/"), urlencode(query), "")
    )


def reference(s, urls):
    fields = describe(s).fields

    def get(key):
        return plain(fields[key].value) if key in fields else ""

    populations = {
        line.partition(":")[2].strip()
        for p in s.passages
        for line in p.text.splitlines()
        if line.lower().startswith("population:")
    }
    return Reference(
        number=s.id,
        title=plain(s.title or urlsplit(urls[0]).hostname),
        urls=urls,
        authors=get("Verified authors"),
        published=get("Publication date"),
        kind=get("Source type"),
        method=get("Methodology"),
        dataset=get("Dataset"),
        metric=get("Evaluation metrics"),
        sample=get("Sample size"),
        population=next(iter(populations)) if len(populations) == 1 else "",
        results=get("Key findings"),
        limits=get("Limitations"),
    )


def mirrors(s):
    # Dates and bylines alone cannot establish identical content.
    lines = {
        normalize(p.text)
        for p in s.passages
        if p.text.strip()
        and not re.match(
            r"^(published|authors?|publication date|source type|byline)\s*:",
            p.text,
            re.IGNORECASE,
        )
    }
    return tuple(sorted(lines))


class Collection:
    def __init__(self, question, report, origin, selected=None):
        self.question = question
        self.origin = origin
        ids = {s.id for s in report.sources}
        if len(ids) != len(report.sources) or (
            selected is not None and not set(selected) <= ids
        ):
            raise HTTPException(422, "invalid_source")
        if sum(len(f.text) for f in report.findings) > 160000 or any(
            len(group) > 200
            for group in [report.conflicts, report.candidate_gaps, report.limitations]
        ):
            raise HTTPException(422, "analysis_too_large")
        groups = []
        urls = []
        # Resolve transitive matches before numbering. A later mirror can
        # join two groups through a URL match and a content match.
        parents = {}

        def root(key):
            parents.setdefault(key, key)
            while parents[key] != key:
                parents[key] = parents[parents[key]]
                key = parents[key]
            return key

        chosen = [s for s in report.sources if selected is None or s.id in selected]
        for s in chosen:
            key = canonical(s.url)
            fingerprint = mirrors(s)
            if fingerprint:
                parents[root(fingerprint)] = root(key)
        by_url = {}
        mapping = {}
        for s in chosen:
            key = root(canonical(s.url))
            index = by_url.get(key)
            if index is None:
                index = len(groups)
                groups.append(s.model_copy(deep=True, update={"id": index + 1}))
                urls.append([])
            else:
                target = groups[index]
                for passage in s.passages:
                    if passage not in target.passages:
                        target.passages.append(passage)
            by_url[key] = index
            if str(s.url) not in urls[index]:
                urls[index].append(str(s.url))
            mapping[s.id] = index + 1

        def remap(items, keep=False):
            result = []
            for c in items:
                refs = list(
                    dict.fromkeys(mapping[i] for i in c.source_ids if i in mapping)
                )
                if not keep and c.source_ids and not refs:
                    continue
                result.append(
                    c.model_copy(
                        update={
                            "text": plain(c.text),
                            "source_ids": refs,
                            "matches": [],
                            "conflicting": False,
                            "unresolved": c.unresolved
                            + [i for i in c.source_ids if i not in ids],
                        }
                    )
                )
            return result

        self.report = Report(
            sources=groups,
            findings=remap(report.findings, True),
            limitations=remap(report.limitations),
            conflicts=remap(report.conflicts),
            candidate_gaps=remap(report.candidate_gaps),
        )
        self.table = matrix(self.report)
        self.refs = [reference(s, urls[i]) for i, s in enumerate(groups)]
        self.gaps = gaps(self.report, self.table).gaps
        if len(self.gaps) > 250:
            raise HTTPException(422, "analysis_too_large")

    def context(self, refs):
        items = [self.refs[i - 1] for i in refs]
        differences = [
            key
            for key in ("dataset", "population", "method", "metric", "sample")
            if len({getattr(r, key).casefold() for r in items if getattr(r, key)}) > 1
        ]
        if differences:
            return (
                "Context differs ("
                + ", ".join(differences)
                + "). Do not interpret this as a direct contradiction."
            )
        if not items or any(
            not (r.dataset and r.method and r.metric and r.population) for r in items
        ):
            return "Textual disagreement only. Dataset, population, method or metric comparability is unknown."
        return "Reported contexts align. Review the opposing passages before drawing conclusions."


def quotes(traces):
    return [
        Quote(
            number=t.source_id,
            text=plain(t.passage.text),
            origin=t.passage.origin,
            relation=t.relation,
            reason=t.reason,
        )
        for t in traces
    ]


def cite(ids):
    return " ".join(f"[{n}]" for n in dict.fromkeys(ids))
