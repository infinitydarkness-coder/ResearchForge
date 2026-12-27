import asyncio
import secrets
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.schemas.pipeline import Inquiry, Job, Report
from app.schemas.you import Answer
from app.services.cloud import Cloud, current, lookup
from app.services.identity import identity
from app.services.jobs import Jobs
from app.services.pipeline import quick_answer

router = APIRouter(prefix="/api")
bearer = HTTPBearer(auto_error=False)


async def owner(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
):
    remote = getattr(request.app.state, "identity", None)
    if remote is not None:
        token = credentials.credentials if credentials else ""
        user = await identity(*remote, token)
        current.set(Cloud(*remote, token, request.app.state.proof, user))
        return user
    current.set(None)
    token = request.app.state.token
    if len(token) < 32:
        raise HTTPException(503, "local_auth_disabled")
    if not credentials or not secrets.compare_digest(
        token.encode(), credentials.credentials.encode()
    ):
        raise HTTPException(401, "unauthorized", headers={"WWW-Authenticate": "Bearer"})
    return "local"


def scheduler(request: Request):
    return request.app.state.jobs


@router.get("/health")
async def health():
    return {"status": "ok"}


@router.post("/research", status_code=202)
async def start(
    body: Inquiry,
    user: Annotated[str, Depends(owner)],
    jobs: Annotated[Jobs, Depends(scheduler)],
) -> Job:
    return await jobs.submit(user, body) if current.get() else jobs.start(user, body)


@router.get("/research/{job_id}")
async def read(
    job_id: UUID,
    user: Annotated[str, Depends(owner)],
    jobs: Annotated[Jobs, Depends(scheduler)],
) -> Job:
    job = await asyncio.to_thread(lookup, jobs, user, job_id)
    if not job:
        raise HTTPException(404, "job_not_found")
    return job


@router.post("/research/{job_id}/cancel")
async def cancel(
    job_id: UUID,
    user: Annotated[str, Depends(owner)],
    jobs: Annotated[Jobs, Depends(scheduler)],
) -> Job:
    job = await asyncio.to_thread(lookup, jobs, user, job_id, True)
    if not job:
        raise HTTPException(404, "job_not_found")
    return job


@router.post("/answer")
async def answer(
    body: Answer,
    user: Annotated[str, Depends(owner)],
    jobs: Annotated[Jobs, Depends(scheduler)],
) -> Report:
    return await quick_answer(jobs.client, user, body)
