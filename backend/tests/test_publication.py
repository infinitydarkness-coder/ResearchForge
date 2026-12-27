from io import BytesIO
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from pypdf import PdfReader

from app.main import app
from app.schemas.pipeline import Evidence, Inquiry, Job, Passage, Report, Stage
from app.schemas.publication import Graph, Options, Snapshot
from app.services.citations import Collection
from app.services.evidence import verify
from app.services.graph import graph
from app.services.jobs import Jobs
from app.services.pdf import pdf
from app.services.pipeline import plan
from app.services.publication import assemble
from app.services.render import markdown, structured

QUESTION = "Synthetic demonstration · Test α and β"
CLAIM = "The example score reached 75%"


def src(n, *text):
    return Evidence(
        id=n,
        url=f"https://example.org/demo/{n}",
        passages=[Passage(origin="markdown", text=s) for s in text],
    )


def example():
    sources = [
        src(
            7,
            CLAIM,
            "Authors: Test team",
            "Source type: Preprint",
            "Dataset: Red",
            "Published: 2024",
            "Limitations: Our sample was small.",
        ),
        src(8, CLAIM.replace("75", "60"), "Dataset: Blue"),
    ]
    return Report(sources=sources, findings=[verify(CLAIM + " [1]", sources)])


def sample(r=None, ids=None):
    return Collection(QUESTION, r or example(), "Synthetic demonstration", ids)


def test_graph():
    g = graph(sample())
    assert g == graph(sample())
    assert {n.kind for n in g.nodes} == {
        "finding",
        "paper",
        "web",
        "author",
        "contradiction",
        "gap",
        "direction",
        "topic",
    }
    assert any(e.relation == "Contradicts" for e in g.edges)
    assert any("Context differs" in v.description for v in g.nodes)
    assert len({e.id for e in g.edges}) == len(g.edges)
    g.edges[0].target = "missing"
    with pytest.raises(ValidationError):
        Graph.model_validate(g.model_dump())


def test_empty():
    assert len(graph(sample(Report(sources=[], findings=[]))).nodes) == 1
    data = sample(ids=[])
    assert (
        not data.refs and data.table.rows[0].overall.status == "Insufficient Evidence"
    )
    assert not any(n.kind == "author" for n in graph(data).nodes)


def test_mirrors():
    r = example()
    r.sources.append(r.sources[0].model_copy(update={"id": 9, "url": src(9).url}))
    r.sources.append(
        Evidence(id=12, url="https://example.org/demo/7?utm_campaign=copy#copy")
    )
    data = sample(r)
    assert len(data.refs) == 2 and len(data.refs[0].urls) == 3
    assert data.gaps[0].strength == "Moderate"


@pytest.mark.parametrize("template", ["brief", "academic", "gaps"])
def test_formats(template):
    opts = Options(session_id=uuid4(), template=template, author="Renée <b>Smith</b>")
    doc = assemble(sample(), opts)
    assert "https://example.org/demo/7" in markdown(doc)
    assert b"references" in structured(doc)
    reader = PdfReader(BytesIO(pdf(doc)))
    text = " ".join(p.extract_text() for p in reader.pages)
    assert "Renée" in text and "α" in text and "<b>Smith</b>" in text
    assert all(p.extract_text().strip() for p in reader.pages)
    assert any(p.get("/Annots") for p in reader.pages)
    if template == "brief":
        assert len(reader.pages) <= 2
    else:
        assert "Contents" in text


def test_filter():
    doc = assemble(sample(ids=[8]), Options(session_id=uuid4()))
    assert len(doc.references) == 1 and doc.references[0].number == 1
    assert not doc.references[0].authors
    assert "Contradicted" in markdown(doc)
    assert "demo/7" not in markdown(doc) and "[2]" not in markdown(doc)
    with pytest.raises(HTTPException):
        sample(ids=[99])


def test_large_table():
    r = example()
    r.sources = [
        src(i, f"Method: Test {i} " + ("Long description " * 65)) for i in range(1, 81)
    ]
    data = sample(r)
    assert len(graph(data).nodes) >= 81
    doc = assemble(
        data,
        Options(
            session_id=uuid4(),
            title="Long title " * 45,
            sections=["Source comparison", "References"],
        ),
    )
    reader = PdfReader(BytesIO(pdf(doc)))
    assert len(reader.pages) > 5
    assert sum("Dataset" in p.extract_text() for p in reader.pages) > 3


def test_transitive_mirrors():
    a, b, c = (
        src(1, "First extraction"),
        src(2, "Second extraction"),
        src(3, "Second extraction"),
    )
    c.url = a.url
    data = Collection(QUESTION, Report(sources=[a, b, c], findings=[]), "test")
    assert len(data.refs) == 1 and len(data.refs[0].urls) == 2
    assert len(data.report.sources[0].passages) == 2


def test_markup():
    r = example()
    r.sources[0].title = '<img src="file:///private" />'
    doc = assemble(sample(r), Options(session_id=uuid4()))
    assert b"%PDF" in pdf(doc)[:10]
    assert "<img" not in markdown(doc)
    r.sources[0] = Evidence(id=14, url="http://127.0.0.1/")
    with pytest.raises(HTTPException):
        sample(r)


async def test_routes(monkeypatch):
    jobs = Jobs(None)
    token = "fake-token" * 6
    monkeypatch.setattr(app.state, "token", token, raising=False)
    monkeypatch.setattr(app.state, "jobs", jobs, raising=False)
    user = "local"
    q = Inquiry(question=QUESTION)
    j = Job(
        id=uuid4(), request=q, plan=plan(q), stage=Stage.completed, result=example()
    )
    jobs.records[(user, j.id)] = j
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as c:
        path = f"/api/research/{j.id}/graph"
        post = "/api/reports/export"
        body = {"session_id": str(j.id)}
        assert (await c.post(post, json=body)).status_code == 401
        c.headers["Authorization"] = "Bearer " + token
        assert (await c.post(post, json={**body, "format": "exe"})).status_code == 422
        assert (
            await c.post(post, json={**body, "sections": ["Invalid"]})
        ).status_code == 422
        r = await c.get(path)
        uid = r.json()["nodes"][0]["id"]
        assert (await c.get(path + "/node/" + uid)).json()["title"] == QUESTION
        assert (await c.get(path + "/node/bad")).status_code == 422
        assert (await c.post(post, json={**body, "format": "md"})).status_code == 200
        jobs.records[("other", j.id)] = jobs.records.pop((user, j.id))
        assert (await c.get(path)).status_code == 404
        assert (await c.post(post, json=body)).status_code == 404
        snap = Snapshot(question=QUESTION, report=example())
        res = await c.post(
            "/api/reports/preview", json={"snapshot": snap.model_dump(mode="json")}
        )
        assert "unverified" in res.json()["origin"]
