from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.schemas.pipeline import Report
from app.schemas.you import Question, Request

Kind = Literal[
    "topic", "paper", "web", "author", "finding", "contradiction", "gap", "direction"
]
Relation = Literal[
    "Contains",
    "Authored by",
    "Supports",
    "Contradicts",
    "Partially supports",
    "Provides evidence for",
    "Identifies limitation",
    "Suggests research gap",
    "Proposes research direction",
]
Template = Literal["brief", "academic", "gaps"]


class Snapshot(Request):
    question: Question = Field(max_length=1000)
    report: Report


class Options(Request):
    session_id: UUID | None = None
    snapshot: Snapshot | None = None
    template: Template = "academic"
    title: str = Field("", max_length=500)
    author: str = Field("", max_length=140)
    sections: list[str] | None = Field(None, min_length=1, max_length=30)
    source_ids: list[int] | None = Field(None, max_length=100)
    format: Literal["pdf", "md", "json"] = "pdf"

    @model_validator(mode="after")
    def scope(self):
        if (self.session_id is None) == (self.snapshot is None):
            raise ValueError("One origin required")
        for items in [self.sections, self.source_ids]:
            if items and len(items) != len(set(items)):
                raise ValueError("Duplicate selection")
        return self


class Reference(BaseModel):
    number: int
    title: str
    urls: list[str]
    authors: str = ""
    published: str = ""
    kind: str = ""
    method: str = ""
    dataset: str = ""
    metric: str = ""
    population: str = ""
    sample: str = ""
    results: str = ""
    limits: str = ""


class Quote(BaseModel):
    number: int
    text: str
    origin: str
    relation: str
    reason: str


class Vertex(BaseModel):
    id: str = Field(pattern=r"^[a-z]+-[a-f0-9]{20}$")
    kind: Kind
    title: str
    description: str
    status: str = ""
    refs: list[int] = Field(default_factory=list)
    evidence: list[Quote] = Field(default_factory=list)
    question: str = ""


class Edge(BaseModel):
    id: str = Field(pattern=r"^edge-[a-f0-9]{20}$")
    source: str
    target: str
    relation: Relation


class Graph(BaseModel):
    title: str
    origin: str
    nodes: list[Vertex]
    edges: list[Edge]
    references: list[Reference]

    @model_validator(mode="after")
    def integrity(self):
        ids = {n.id for n in self.nodes}
        if len(ids) != len(self.nodes) or len({e.id for e in self.edges}) != len(
            self.edges
        ):
            raise ValueError("Duplicate graph identifiers")
        if any(
            e.source not in ids or e.target not in ids or e.source == e.target
            for e in self.edges
        ):
            raise ValueError("Invalid edge")
        numbers = {r.number for r in self.references}
        if any(
            not numbers.issuperset(n.refs)
            or any(t.number not in numbers for t in n.evidence)
            for n in self.nodes
        ):
            raise ValueError("Invalid citation")
        return self


class Section(BaseModel):
    name: str
    paragraphs: list[str] = Field(default_factory=list)
    columns: list[str] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)


class Publication(BaseModel):
    template: Template
    title: str
    author: str
    question: str
    origin: str
    disclosure: str
    sections: list[Section]
    references: list[Reference]
    graph: Graph | None = None
