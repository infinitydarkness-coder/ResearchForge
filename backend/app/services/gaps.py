import re

from app.schemas.intelligence import Gap, Gaps, Trace
from app.services.assessment import matrix
from app.services.evidence import MARKER, tokens

CATEGORIES = [
    (
        "Missing datasets",
        r"(?:lack|no |missing|unavailable|limited).{0,32}(?:data|benchmark)|data(?:set)?s? (?:are |were )?(?:missing|unavailable)",
        "Collect and document a representative dataset, then repeat the evaluation.",
    ),
    (
        "Underrepresented populations",
        r"underrepresented|excluded populations|lack of diversity|unrepresentative|limited diversity",
        "Recruit stratified cohorts and compare subgroup outcomes.",
    ),
    (
        "Conflicting findings",
        r"conflict|contradict|disagree|inconsistent results",
        "Replicate the disputed comparison under matched conditions.",
    ),
    (
        "Real-world evaluation",
        r"real.world|field (?:test|trial)|deployment|laboratory only",
        "Run a prospective field study with a prespecified baseline.",
    ),
    (
        "Experimental validation",
        r"validation|not tested|unvalidated|replicat|untested",
        "Repeat the experiment using an independent holdout and preregistered metrics.",
    ),
    (
        "Unexplored combinations",
        r"combin|hybrid|joint approach|integration of",
        "Use a factorial design to test individual and combined approaches.",
    ),
    (
        "Methodological limitations",
        r"method|sample|bias|confound|small cohort|control group",
        "Compare alternative study designs with controls for identified biases.",
    ),
    (
        "Unanswered questions",
        r".",
        "Define a measurable outcome and test the question against a baseline.",
    ),
]
LIMIT = re.compile(
    r"\b(?:limitations?|underrepresented|unanswered|unknown|unclear|unavailable|lack(?:s|ing)?|not tested|not validated|remains open|future work|unexplored|not evaluated|missing datasets?|limited to|insufficient|unvalidated)\b",
    re.IGNORECASE,
)


NEXT_STEPS = {
    "Missing datasets": (
        "What additional data would resolve this limitation",
        "Release a documented benchmark with held-out cases.",
    ),
    "Underrepresented populations": (
        "How do outcomes vary across populations omitted from this study",
        "Test whether results generalize across cohorts.",
    ),
    "Conflicting findings": (
        "Which experimental conditions explain the disagreement over this claim",
        "Isolate one difference at a time and publish a replication protocol.",
    ),
    "Real-world evaluation": (
        "Does this result hold under routine field conditions",
        "Track performance and failure modes across deployment sites.",
    ),
    "Experimental validation": (
        "Can an independent team reproduce the reported result",
        "Publish replication data and examine sources of variation.",
    ),
    "Unexplored combinations": (
        "Does combining the approaches outperform each component alone",
        "Compare interaction effects against single-method baselines.",
    ),
    "Methodological limitations": (
        "How would correcting this limitation change the result",
        "Test whether the conclusion survives alternative study designs.",
    ),
    "Unanswered questions": (
        "What evidence would resolve the following open issue",
        "Specify observations that would distinguish competing explanations.",
    ),
}


def gaps(report, table=None):
    table = table or matrix(report)
    sources = table.sources
    items = []
    seen = set()

    def add(text, traces, attribution, category=None, limitations=None):
        clean = MARKER.sub("", text).strip()
        key = (clean.casefold(), category)
        if not clean or key in seen:
            return
        seen.add(key)
        label, _, method = next(
            c
            for c in CATEGORIES
            if (c[0] == category if category else re.search(c[1], clean, re.IGNORECASE))
        )
        direct = {
            t.source_id
            for t in traces
            if t.passage.origin == "markdown" and t.relation != "context"
        }
        strength = (
            "Strong"
            if len(direct) >= 2
            else "Moderate"
            if direct
            else "Limited"
            if traces
            else "Insufficient"
        )
        stem, direction = NEXT_STEPS[label]
        subject = re.sub(
            r"^(?:limitations?|future work):\s*", "", clean, flags=re.IGNORECASE
        ).rstrip(".")
        question = clean if clean.endswith("?") else f"{stem} — “{subject[:750]}”?"
        items.append(
            Gap(
                title=clean[:104] + ("…" if len(clean) > 104 else ""),
                category=label,
                description=clean,
                attribution=attribution,
                evidence=traces,
                limitations=limitations or [],
                question=question,
                methodology=method,
                direction=direction,
                strength=strength,
                uncertainty=f"{len(direct)} distinct full-text sources with direct matches. Source independence, completeness and novelty remain unverified.",
            )
        )

    grouped = {}
    for s in sources:
        for p in s.passages:
            if p.origin != "markdown":
                continue
            for line in p.text.splitlines():
                if not LIMIT.search(line):
                    continue
                grouped.setdefault(line.strip(), []).append(
                    Trace(
                        source_id=s.id,
                        clause=line,
                        passage=p,
                        relation="supports",
                        reason="Explicit wording on the extracted page.",
                    )
                )
    for line, traces in grouped.items():
        author = bool(
            re.search(
                r"\b(?:our (?:study|work|sample)|we (?:did not|could not|were unable))\b",
                line,
                re.IGNORECASE,
            )
        )
        add(
            line,
            traces,
            "Author-stated limitation (first-person wording)"
            if author
            else "Explicit source wording",
            None,
            [line],
        )
    for row in table.rows:
        if row.overall.status == "Mixed Evidence":
            add(
                MARKER.sub("", row.text),
                [t for t in row.overall.traces if t.relation != "context"],
                "Inferred by ResearchForge",
                "Conflicting findings",
            )
    for c in report.candidate_gaps + report.limitations + report.conflicts:
        traces = []
        for s in sources:
            if s.id not in c.source_ids:
                continue
            relevant = sorted(
                s.passages,
                key=lambda p: len(tokens(c.text) & tokens(p.text)),
                reverse=True,
            )
            if relevant and len(tokens(c.text) & tokens(relevant[0].text)) >= 2:
                traces.append(
                    Trace(
                        source_id=s.id,
                        clause=c.text,
                        passage=relevant[0],
                        relation="context",
                        reason="Related cited excerpt only. Review the inference.",
                    )
                )
        limits = [
            l.text for l in report.limitations if set(l.source_ids) & set(c.source_ids)
        ]
        add(
            c.text,
            traces,
            "Inferred by ResearchForge",
            "Conflicting findings" if c in report.conflicts else None,
            limits,
        )
    return Gaps(sources=sources, gaps=items)
