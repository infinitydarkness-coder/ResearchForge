import re
from html import escape

from app.schemas.publication import Publication


def md(value):
    return (
        re.sub(
            r"([\\*_\x60|!#~])", r"\\\1", escape(" ".join(value.split()), quote=False)
        )
        .replace("](", "]\\(")
        .replace("]:", "]\\:")
        .replace("][", "]\\[")
    )


def markdown(report: Publication):
    lines = [
        "# " + md(report.title),
        md(report.author),
        md(report.origin),
        md(report.disclosure),
    ]
    n = 0
    for s in report.sections:
        if s.name == "Title page":
            continue
        n += 1
        lines.append(f"## {n}. {s.name}")
        lines.extend(md(line) for line in s.paragraphs)
        if s.rows:
            lines.append(
                "\n".join(
                    "| " + " | ".join(map(md, row)) + " |"
                    for row in [s.columns, ["---"] * len(s.columns), *s.rows]
                )
            )
        if s.name == "References":
            for ref in report.references:
                meta = " · ".join(filter(None, [ref.title, ref.authors, ref.published]))
                lines.append(
                    f"[{ref.number}] {md(meta)}  \n"
                    + "  \n".join(f"<{u}>" for u in ref.urls)
                )
            if not report.references:
                lines.append("No selected sources.")
    return "\n\n".join(filter(None, lines)) + "\n"


def structured(report: Publication):
    return report.model_dump_json(indent=2).encode("utf-8")
