from uuid import uuid4

import httpx
import pytest

from app.main import app
from app.schemas.pipeline import Evidence, Inquiry, Job, Passage, Report, Stage, Verdict
from app.services.assessment import check, matrix
from app.services.evidence import verify
from app.services.gaps import gaps
from app.services.jobs import Jobs
from app.services.papers import compare, describe
from app.services.pipeline import plan

CLAIM = "The test group reached 80% accuracy in 2021"
OTHER = CLAIM.replace("80", "65")
LIMIT = "Limitations: Our study was limited to a small sample."
TOKEN = "mock-auth-only-" * 4


def source(i, *lines):
    return Evidence(
        id=i,
        url=f"https://example.org/{i}",
        extraction="extracted",
        page_age="2001-02-03",
        passages=[Passage(origin="markdown", text=line) for line in lines],
    )


@pytest.mark.parametrize(
    "text,passages,status",
    [
        (CLAIM, [CLAIM], Verdict.supported),
        (CLAIM, [OTHER], Verdict.contradicted),
        (CLAIM, [CLAIM, OTHER], Verdict.mixed),
        (CLAIM + "; The participants were adults", [CLAIM], Verdict.partial),
        (CLAIM, [CLAIM.replace("2021", "2022")], Verdict.insufficient),
        ("The mass was 13 kg", ["The mass was 13 mg"], Verdict.insufficient),
        ("The mass was 13 kg", ["The mass was 13.0 kg"], Verdict.supported),
        (
            "The study was randomized",
            ["The study was not randomized"],
            Verdict.contradicted,
        ),
        (
            "The study was not randomized",
            ["The study was randomized"],
            Verdict.contradicted,
        ),
        (CLAIM, ["The test group evaluated accuracy in 2021"], Verdict.insufficient),
        (CLAIM, [], Verdict.insufficient),
    ],
)
def test_assessment(text, passages, status):
    result = check(text, [source(1, *passages)])
    assert result.status == status
    assert all(t.source_id == 1 and t.passage.text in passages for t in result.traces)


def report():
    sources = [
        source(
            1,
            CLAIM,
            LIMIT,
            "Published: 2023-02-20",
            "Authors: Test byline",
            "Source type: Preprint",
        ),
        source(2, OTHER, "Published: 2020"),
        source(3, "Published: 2020-02-30"),
    ]
    return Report(
        sources=sources,
        findings=[
            verify(CLAIM + " [1]", sources),
            verify("Something is missing [99]", sources),
        ],
        candidate_gaps=[verify("Unexplored combinations of methods [1]", sources)],
    )


def test_citations_and_matrix():
    r = report()
    table = matrix(r)
    assert table.rows[0].overall.status == Verdict.mixed
    assert table.rows[0].cited == [1]
    assert [c.status for c in table.rows[0].cells] == [
        Verdict.supported,
        Verdict.contradicted,
        Verdict.insufficient,
    ]
    assert table.rows[1].overall.status == Verdict.insufficient
    assert check(CLAIM, r.sources[:1], True).status == Verdict.partial


def test_negated_action():
    result = check(
        "The intervention improved outcomes",
        [source(1, "The intervention did not improve outcomes")],
    )
    assert result.status == Verdict.contradicted


def test_gaps():
    r = report()
    result = gaps(r)
    assert result.gaps[0].attribution.startswith("Author-stated")
    assert result.gaps[0].strength == "Moderate"
    assert result.gaps[1].strength == "Strong"
    assert result.gaps[-1].strength == "Insufficient"
    assert result.gaps[-1].category == "Unexplored combinations"
    assert result.gaps[-1].attribution.startswith("Inferred")


def test_comparison():
    r = report()
    assert (
        describe(r.sources[0]).fields["Verified authors"].excerpt
        == "Authors: Test byline"
    )
    assert "Publication date" not in describe(r.sources[2]).fields
    assert "Methodology" not in describe(r.sources[1]).fields
    a = source(1, "Dataset: A", "Results: " + CLAIM)
    b = source(2, "Dataset: B", "Results: " + OTHER)
    result = compare([a, b, a])
    assert len(result.papers) == 2 and result.warnings
    assert "Contradictions" not in result.papers[0].fields
    common = ["Dataset: A", "Method: Evaluation", "Metric: accuracy"]
    result = compare(
        [
            source(1, *common, "Results: " + CLAIM),
            source(2, *common, "Results: " + OTHER),
        ]
    )
    assert "Contradictions" in result.papers[1].fields


@pytest.fixture
async def local(monkeypatch):
    jobs = Jobs(None)
    monkeypatch.setattr(app.state, "token", TOKEN, raising=False)
    monkeypatch.setattr(app.state, "jobs", jobs, raising=False)
    q = Inquiry(question="fixture")
    job = Job(
        id=uuid4(), request=q, stage=Stage.completed, result=report(), plan=plan(q)
    )
    jobs.records[("local", job.id)] = job
    jobs.records[("other", uuid4())] = job
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
        headers={"Authorization": "Bearer " + TOKEN},
    ) as client:
        yield (
            client,
            str(job.id),
            str(next(key[1] for key in jobs.records if key[0] == "other")),
        )


async def test_access(local):
    c, sid, foreign = local
    body = {"session_id": sid, "source_ids": [1], "claim": CLAIM}
    res = await c.post("/api/verify-citation", json=body)
    assert res.json()["status"] == Verdict.supported
    assert (
        await c.post("/api/compare", json={"session_id": sid, "source_ids": [1, 1]})
    ).status_code == 422
    assert (
        await c.post("/api/research-gaps", json={"session_id": foreign})
    ).status_code == 404
    assert (await c.get("/api/research/wrong/evidence-matrix")).status_code == 422
    assert (await c.get(f"/api/research/{foreign}/evidence-matrix")).status_code == 404
    assert (await c.get(f"/api/research/{sid}/evidence-matrix")).status_code == 200
    c.headers.clear()
    assert (await c.post("/api/verify-citation", json=body)).status_code == 401
    assert (await c.get(f"/api/research/{sid}/evidence-matrix")).status_code == 401


async def test_session_insights(local):
    c, sid, foreign = local
    for kind in ("timeline", "coverage"):
        path = f"/api/research/{sid}/{kind}"
        assert (await c.get(path.replace(sid, foreign))).status_code == 404
        response = await c.get(path)
        assert response.status_code == 200
        local_response = await c.post(
            "/api/snapshots/" + kind, json=report().model_dump(mode="json")
        )
        assert response.json() == local_response.json()
    data = (await c.get(f"/api/research/{sid}/timeline")).json()
    assert [item["date"] for item in data["events"]] == ["2020", "2023-02-20"]
    assert len(data["unknown"]) == 1
    assert data["events"][0]["conflicts"]


async def test_coverage(local):
    c, _, _ = local
    r = report()
    r.findings.append(verify(LIMIT + " [1]", r.sources))
    url = "/api/snapshots/coverage"
    data = (await c.post(url, json=r.model_dump(mode="json"))).json()
    assert data["total"] == 3 and data["supported_percent"] == 33.33
    assert data["counts"]["Mixed Evidence"] == 1
    assert data["counts"]["Insufficient Evidence"] == 1
    assert data["unique_sources"] == 3 and data["extracted"] == 3
    data = (await c.post(url, json={"sources": [], "findings": []})).json()
    assert data["supported_percent"] is None


def test_duplicate_ids_and_missing_citations():
    r = report()
    copy = r.sources[0].model_copy(update={"id": 8})
    r.sources.append(copy)
    r.findings[0].source_ids = [8]
    r.findings[1].text = LIMIT
    r.findings[1].source_ids = [77]
    r.findings[1].unresolved = []
    result = matrix(r)
    assert len(result.sources) == 3
    assert result.rows[0].cited == [1]
    assert result.rows[1].overall.status == Verdict.partial


@pytest.mark.parametrize(
    "line,category",
    [
        ("Limitations: No dataset was available.", "Missing datasets"),
        ("Older adults were underrepresented.", "Underrepresented populations"),
        ("Real-world evaluation remains open.", "Real-world evaluation"),
        ("Future work: independent validation.", "Experimental validation"),
        ("Future work: combined approaches.", "Unexplored combinations"),
        ("Future work: open questions.", "Unanswered questions"),
    ],
)
def test_gap_categories(line, category):
    result = gaps(Report(sources=[source(1, line)], findings=[]))
    assert result.gaps[0].category == category
    assert result.gaps[0].evidence[0].passage.text == line
