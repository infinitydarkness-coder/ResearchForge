from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.schemas.pipeline import Evidence, Passage, Report, Verdict
from app.schemas.you import Question, Request


class Selection(Request):
    session_id: UUID | None = None
    source_ids: list[int] | None = Field(None, min_length=1, max_length=100)
    sources: list[Evidence] | None = Field(None, min_length=1, max_length=100)

    @model_validator(mode="after")
    def scope(self):
        if (self.session_id is None) == (self.sources is None) or (
            self.sources and self.source_ids
        ):
            raise ValueError("Provide either a session or local evidence")
        return self


class Verification(Selection):
    claim: Question = Field(max_length=8000)
    unresolved: list[int] = Field(default_factory=list, max_length=100)


class Scope(Request):
    session_id: UUID | None = None
    snapshot: Report | None = None

    @model_validator(mode="after")
    def scope(self):
        if (self.session_id is None) == (self.snapshot is None):
            raise ValueError("Choose one scope")
        return self


class Trace(BaseModel):
    source_id: int
    clause: str
    passage: Passage
    relation: Literal["supports", "opposes", "context"]
    reason: str


class Assessment(BaseModel):
    status: Verdict
    reasons: list[str]
    traces: list[Trace]


class Check(Assessment):
    sources: list[Evidence]


class MatrixRow(BaseModel):
    text: str
    cited: list[int]
    cells: list[Assessment]
    overall: Assessment


class Matrix(BaseModel):
    sources: list[Evidence]
    rows: list[MatrixRow]


class Gap(BaseModel):
    title: str
    category: str
    description: str
    attribution: str
    evidence: list[Trace]
    limitations: list[str]
    question: str
    methodology: str
    direction: str
    strength: Literal["Strong", "Moderate", "Limited", "Insufficient"]
    uncertainty: str


class Gaps(BaseModel):
    sources: list[Evidence]
    gaps: list[Gap]


class Fact(BaseModel):
    value: str
    excerpt: str


class Paper(BaseModel):
    source: Evidence
    fields: dict[str, Fact]


class Comparison(BaseModel):
    papers: list[Paper]
    warnings: list[str]
    differences: list[str]


class Coverage(BaseModel):
    total: int
    counts: dict[Verdict, int]
    supported_percent: float | None
    unique_sources: int
    extracted: int
    candidate_gaps: int
    claims: dict[Verdict, list[str]]


class Milestone(BaseModel):
    paper: Paper
    date: str
    changes: list[str]
    findings: list[str]
    conflicts: list[str]


class Timeline(BaseModel):
    events: list[Milestone]
    unknown: list[Paper]
