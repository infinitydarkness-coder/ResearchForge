import re
from uuid import UUID

from fastapi import APIRouter, HTTPException, Path, Response

from app.routes.intelligence import Store, User, validate
from app.schemas.publication import Graph, Options, Publication, Snapshot, Vertex
from app.services.citations import Collection
from app.services.cloud import current, lookup
from app.services.graph import graph
from app.services.pdf import pdf
from app.services.publication import OPTIONAL, TEMPLATES, assemble
from app.services.render import markdown, structured

router = APIRouter(prefix="/api")


def collection(body, user, jobs):
    if body.snapshot:
        question = body.snapshot.question
        report = body.snapshot.report
        origin = (
            "Synthetic demonstration (unverified)"
            if question.startswith("Synthetic demo")
            else "Local browser snapshot (unverified)"
        )
    else:
        job = lookup(jobs, user, body.session_id)
        if not job:
            raise HTTPException(404, "job_not_found")
        if not job.result:
            raise HTTPException(409, "job_not_ready")
        report = job.result
        question = job.request.question
        origin = "Research collected via You.com"
    return Collection(question, validate(report), origin, body.source_ids)


@router.get("/research/{session_id}/graph")
def get_graph(session_id: UUID, user: User, jobs: Store) -> Graph:
    result = graph(collection(Options(session_id=session_id), user, jobs))
    if store := current.get():
        store.graph(session_id, result)
    return result


@router.get("/research/{session_id}/graph/node/{node_id}")
def node(
    session_id: UUID,
    user: User,
    jobs: Store,
    node_id: str = Path(pattern=r"^[a-z]{3,14}-[a-f0-9]{20}$"),
) -> Vertex:
    result = get_graph(session_id, user, jobs)
    for item in result.nodes:
        if item.id == node_id:
            return item
    raise HTTPException(404, "node_not_found")


@router.post("/snapshots/graph")
def local_graph(body: Snapshot, user: User, jobs: Store) -> Graph:
    return graph(collection(Options(snapshot=body), user, jobs))


@router.get("/reports/templates")
def templates(user: User) -> dict[str, list[str]]:
    return {**TEMPLATES, "optional": OPTIONAL}


@router.post("/reports/preview")
def preview(body: Options, user: User, jobs: Store) -> Publication:
    return assemble(collection(body, user, jobs), body)


@router.post("/reports/export")
def export(body: Options, user: User, jobs: Store) -> Response:
    document = preview(body, user, jobs)
    name = re.sub("[^A-Za-z0-9]+", "-", document.title).strip("-")[:65] or "report"
    if body.format == "pdf":
        mime, raw = "application/pdf", pdf(document)
    elif body.format == "md":
        mime, raw = "text/markdown", markdown(document).encode()
    else:
        mime, raw = "application/json", structured(document)
    if body.session_id and (store := current.get()):
        store.report(body.session_id, document)
    filename = f"ResearchForge-{name}.{body.format}"
    return Response(
        raw,
        media_type=mime,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
