from enum import StrEnum
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, HttpUrl

from app.schemas.you import Effort, Freshness, Question, Request


class Inquiry(Request):
    question: Question = Field(max_length=1000)
    depth: Effort = "standard"
    freshness: Freshness | None = None


class Plan(BaseModel):
    intent: Literal["comparison", "limitations", "explanation", "overview"]
    query: str
    source_limit: int
    steps: list[str]


class Stage(StrEnum):
    queued = "queued"
    searching = "searching"
    extracting = "extracting"
    analyzing = "analyzing"
    verifying = "verifying"
    completed = "completed"
    cancelled = "cancelled"
    failed = "failed"


class Passage(BaseModel):
    origin: Literal["markdown", "search", "research", "answer"]
    text: str


class Evidence(BaseModel):
    id: int
    url: HttpUrl
    title: str | None = None
    page_age: str | None = None
    extraction: str = "not_requested"
    passages: list[Passage] = Field(default_factory=list)


class Verdict(StrEnum):
    mixed = "Mixed Evidence"
    supported = "Supported"
    partial = "Partially Supported"
    contradicted = "Contradicted"
    insufficient = "Insufficient Evidence"


class Match(BaseModel):
    source_id: int
    passage: Passage
    relation: Literal["exact", "negation", "related"]


class Claim(BaseModel):
    text: str
    source_ids: list[int]
    unresolved: list[int]
    status: Verdict
    matches: list[Match]
    conflicting: bool = False


class Disagreement(BaseModel):
    finding_index: int
    supporting: Match
    opposing: Match


class Report(BaseModel):
    sources: list[Evidence]
    findings: list[Claim]
    limitations: list[Claim] = Field(default_factory=list)
    candidate_gaps: list[Claim] = Field(default_factory=list)
    conflicts: list[Claim] = Field(default_factory=list)
    disagreements: list[Disagreement] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class Job(BaseModel):
    id: UUID
    request: Inquiry
    plan: Plan
    stage: Stage = Stage.queued
    progress: int = 0
    result: Report | None = None
    error: str | None = None
