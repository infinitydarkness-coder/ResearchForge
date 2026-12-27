"""ReportLab input is plain text except for renderer-owned, escaped link tags."""

import re
from html import escape
from io import BytesIO
from pathlib import Path
from threading import Lock

import reportlab
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Flowable,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents

from app.schemas.publication import Publication

LOCK = Lock()
W, H = A4
INK = "#172341"
PURPLE = "#5746c8"
MUTED = "#455370"
WIDTH = W - 108


def fonts():
    if "Forge" in pdfmetrics.getRegisteredFontNames():
        return
    vera = Path(reportlab.__file__).parent / "fonts"
    for name, choices in {
        "Forge": [
            "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            vera / "Vera.ttf",
        ],
        "ForgeBold": [
            "C:/Windows/Fonts/arialbd.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            vera / "VeraBd.ttf",
        ],
        "ForgeExtra": [
            "C:/Windows/Fonts/ARIALUNI.TTF",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            vera / "Vera.ttf",
        ],
    }.items():
        pdfmetrics.registerFont(
            TTFont(name, str(next(p for p in choices if Path(p).is_file())))
        )


def safe(value, font):
    text = re.sub(r"[\x00-\x1f\x7f]", " ", value)
    primary = pdfmetrics.getFont(font).face.charWidths
    extra = pdfmetrics.getFont("ForgeExtra").face.charWidths
    parts = []
    for c in text:
        if ord(c) in primary:
            parts.append(escape(c))
        elif ord(c) in extra:
            parts.append('<font name="ForgeExtra">' + escape(c) + "</font>")
        else:
            parts.append(f"(U+{ord(c):04X})")
    return "".join(parts)


def style(size=10, bold=False, color=INK, **kwargs):
    return ParagraphStyle(
        "forge",
        fontName="ForgeBold" if bold else "Forge",
        fontSize=size,
        leading=size * 1.42,
        textColor=colors.HexColor(color),
        spaceAfter=kwargs.pop("spaceAfter", 6),
        splitLongWords=True,
        **kwargs,
    )


def para(text, size=10, bold=False, color=INK, link=None, **kwargs):
    st = style(size, bold, color, **kwargs)
    content = safe(text, st.fontName)
    if link:
        content = f'<link href="{escape(link, quote=True)}">{content}</link>'
    return Paragraph(content, st)


class Document(SimpleDocTemplate):
    def afterFlowable(self, flowable):
        if hasattr(flowable, "section"):
            key = "s" + str(flowable.index)
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(flowable.section, key)
            self.notify("TOCEntry", (0, flowable.section, self.page, key))


def grid(section):
    num = len(section.columns)
    ratios = [0.27, 0.24, 0.26, 0.23] if num == 4 else [0.28, 0.24, 0.48]
    if section.name == "Knowledge graph":
        ratios = [0.38, 0.24, 0.38]
    rows = [[para(s, 9, True, "#ffffff", spaceAfter=0) for s in section.columns]]
    for row in section.rows:
        # Break long cells into short continuation rows, including unbroken strings.
        for start in range(0, max(map(len, row)), 360):
            rows.append(
                [
                    para(cell[start : start + 360] or " ", 8.5, spaceAfter=0)
                    for cell in row
                ]
            )
    table = Table(
        rows,
        colWidths=[WIDTH * r for r in ratios],
        repeatRows=1,
        splitByRow=1,
        splitInRow=1,
    )
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(INK)),
                (
                    "ROWBACKGROUNDS",
                    (0, 1),
                    (-1, -1),
                    [colors.HexColor("#f0f3fb"), colors.white],
                ),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ("LINEBELOW", (0, 1), (-1, -1), 0.4, colors.HexColor("#dce2ef")),
            ]
        )
    )
    return table


def page(canvas, doc):
    canvas.saveState()
    canvas.setFont("ForgeBold", 11)
    canvas.setFillColor(colors.HexColor(PURPLE))
    canvas.drawString(54, H - 40, "ResearchForge")
    canvas.setFont("Forge", 8.5)
    canvas.setFillColor(colors.HexColor(MUTED))
    canvas.drawRightString(W - 54, H - 40, doc.label)
    canvas.setStrokeColor(colors.HexColor("#d1d9ea"))
    canvas.line(54, H - 51, W - 54, H - 51)
    canvas.line(54, 49, W - 54, 49)
    canvas.drawString(54, 32, "ResearchForge   /   " + doc.provenance)
    canvas.drawRightString(W - 54, 32, f"Page {doc.page}")
    canvas.restoreState()


class PathDiagram(Flowable):
    """Vector view of up to five evidence paths. The table preserves the full graph."""

    def __init__(self, graph):
        super().__init__()
        self.width = WIDTH
        nodes = {n.id: n for n in graph.nodes}
        self.paths = [
            (nodes[e.source], e.relation, nodes[e.target])
            for e in graph.edges
            if e.relation
            in (
                "Supports",
                "Partially supports",
                "Contradicts",
                "Identifies limitation",
                "Suggests research gap",
            )
        ][:5]
        self.height = len(self.paths) * 57 + 20

    def draw(self):
        c = self.canv
        c.setFont("ForgeBold", 9)
        c.setFillColor(colors.HexColor(MUTED))
        c.drawString(0, self.height - 10, "Selected paths")
        for i, (left, relation, right) in enumerate(self.paths):
            y = self.height - 61 - 57 * i
            c.setStrokeColor(colors.HexColor(PURPLE))
            c.line(177, y + 18, 306, y + 18)
            c.line(301, y + 22, 306, y + 18)
            c.line(301, y + 14, 306, y + 18)
            c.setFont("Forge", 8)
            c.drawCentredString(241, y + 24, relation)
            for x, n in [(0, left), (309, right)]:
                c.setFillColor(colors.HexColor("#eef0fa"))
                c.roundRect(x, y, 176, 43, 5, stroke=0, fill=1)
                p = para(n.title[:38] + ("…" if len(n.title) > 38 else ""), 8, True)
                _, h = p.wrap(160, 42)
                p.drawOn(c, x + 8, y + 39 - h)
                c.setFillColor(colors.HexColor(MUTED))


def pdf(report: Publication):
    with LOCK:
        fonts()
        buf = BytesIO()
        doc = Document(
            buf,
            pagesize=A4,
            leftMargin=48,
            rightMargin=48,
            topMargin=64,
            bottomMargin=60,
            title=report.title,
            author=report.author,
            pageCompression=1,
        )
        doc.label = {
            "brief": "Executive brief",
            "academic": "Academic research report",
            "gaps": "Research gap report",
        }[report.template]
        doc.provenance = report.origin
        brief = report.template == "brief"
        cover = report.sections[0].name == "Title page"
        story = []
        if cover:
            story.append(Spacer(1, 64))
        story.extend(
            [
                para(doc.label, 11, True, PURPLE),
                para(report.title, 24 if len(report.title) < 180 else 16, True),
            ]
        )
        if report.author:
            story.append(para(report.author, 12, False, MUTED))
        story.append(para(report.origin, 9, True, PURPLE))
        story.append(para(report.disclosure, 8.5, False, MUTED))
        if cover:
            story.extend(
                [
                    Spacer(1, 20),
                    para("Research question", 12, True, PURPLE),
                    para(report.question, 12),
                ]
            )
        long = not brief and (
            len(report.sections) >= 9 or sum(len(s.rows) for s in report.sections) > 35
        )
        if long:
            if cover:
                story.append(PageBreak())
            toc = TableOfContents()
            toc.levelStyles = [style(10, spaceAfter=3)]
            toc.dotsMinLevel = 0
            story.extend([para("Contents", 20, True), toc])
        if long or cover:
            story.append(PageBreak())
        number = 0
        for section in report.sections:
            if section.name == "Title page":
                continue
            number += 1
            label = f"{number:02}   {section.name}"
            heading = para(
                label,
                12 if brief else 14,
                True,
                PURPLE,
                spaceBefore=7 if brief else 14,
                keepWithNext=True,
            )
            heading.section = label
            heading.index = number
            story.append(heading)
            for line in section.paragraphs:
                story.append(para(line, 9 if brief else 10))
            if section.name == "Knowledge graph" and report.graph:
                drawing = PathDiagram(report.graph)
                if drawing.paths:
                    story.append(drawing)
            if section.rows:
                story.append(grid(section))
            if section.name == "References":
                if not report.references:
                    story.append(para("No selected sources."))
                for ref in report.references:
                    meta = " · ".join(
                        filter(None, [ref.title, ref.authors, ref.published])
                    )
                    story.append(para(f"[{ref.number}] {meta}", 9, True, spaceAfter=2))
                    for url in ref.urls:
                        story.append(para(url, 8.5, False, PURPLE, link=url))
        doc.multiBuild(story, onFirstPage=page, onLaterPages=page)
        return buf.getvalue()
