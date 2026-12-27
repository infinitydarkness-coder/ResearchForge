from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app.routes.research import owner, scheduler
from app.schemas.intelligence import (
    Check,
    Comparison,
    Coverage,
    Gaps,
    Matrix,
    Scope,
    Selection,
    Timeline,
    Verification,
)
from app.schemas.pipeline import Report
from app.services.assessment import check, matrix, unique
from app.services.cloud import lookup
from app.services.gaps import gaps
from app.services.insights import coverage, timeline
from app.services.jobs import Jobs
from app.services.papers import compare

router = APIRouter(prefix="/api")
User = Annotated[str, Depends(owner)]
Store = Annotated[Jobs, Depends(scheduler)]


def completed(session_id, user, jobs):
    job = lookup(jobs, user, session_id)
    if not job:
        raise HTTPException(404, "job_not_found")
    if not job.result:
        raise HTTPException(409, "job_not_ready")
    return job.result


def validate(report: Report):
    if (
        len(report.sources) > 100
        or len(report.findings) > 200
        or len(report.sources) * len(report.findings) > 2000
        or len(report.model_dump_json()) > 2000000
    ):
        raise HTTPException(422, "analysis_too_large")
    return report


def selection(body, user, jobs):
    sources = body.sources
    if body.session_id:
        sources = completed(body.session_id, user, jobs).sources
        if body.source_ids:
            ids = set(body.source_ids)
            sources = [s for s in sources if s.id in ids]
            if len(sources) != len(ids):
                raise HTTPException(404, "source_not_found")
    validate(Report(sources=sources, findings=[]))
    return unique(sources)


@router.post("/verify-citation")
def verification(body: Verification, user: User, jobs: Store) -> Check:
    sources = selection(body, user, jobs)
    result = check(body.claim, sources, bool(body.unresolved))
    return Check(sources=sources, **result.model_dump())


@router.post("/compare")
def comparison(body: Selection, user: User, jobs: Store) -> Comparison:
    sources = selection(body, user, jobs)
    if not 2 <= len(sources) <= 5:
        raise HTTPException(422, "select_two_to_five")
    return compare(sources)


@router.post("/research-gaps")
def explore(body: Scope, user: User, jobs: Store) -> Gaps:
    return gaps(validate(body.snapshot or completed(body.session_id, user, jobs)))


@router.get("/research/{session_id}/evidence-matrix")
def get_matrix(session_id: UUID, user: User, jobs: Store) -> Matrix:
    return matrix(validate(completed(session_id, user, jobs)))


@router.post("/snapshots/evidence-matrix")
def local_matrix(body: Report, user: User) -> Matrix:
    return matrix(validate(body))


@router.get("/research/{session_id}/coverage")
def get_coverage(session_id: UUID, user: User, jobs: Store) -> Coverage:
    return coverage(validate(completed(session_id, user, jobs)))


@router.get("/research/{session_id}/timeline")
def get_timeline(session_id: UUID, user: User, jobs: Store) -> Timeline:
    return timeline(validate(completed(session_id, user, jobs)))


@router.post("/snapshots/coverage")
def local_coverage(body: Report, user: User) -> Coverage:
    return coverage(validate(body))


@router.post("/snapshots/timeline")
def local_timeline(body: Report, user: User) -> Timeline:
    return timeline(validate(body))
