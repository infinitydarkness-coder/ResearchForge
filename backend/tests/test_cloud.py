import asyncio
import json
import os
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from app.main import LocalConfig, app
from app.schemas.pipeline import Inquiry, Job, Report
from app.services.cloud import Cloud
from app.services.pipeline import plan
from app.services.usage import ProviderError, Settings


def sample():
    q = Inquiry(
        question="Synthetic demonstration of research persistence", depth="lite"
    )
    return Job(id=uuid4(), request=q, plan=plan(q))


def test_interruption_never_replays():
    job = sample()

    def request(req):
        if req.method == "GET":
            return httpx.Response(
                200,
                json=[
                    {
                        "payload": job.model_dump(mode="json"),
                        "updated_at": (
                            datetime.now(UTC) - timedelta(hours=1)
                        ).isoformat(),
                    }
                ],
            )
        item = json.loads(req.content)["item"]
        assert item["stage"] == "failed"
        return httpx.Response(200, json=item)

    store = Cloud(
        "https://example.supabase.co",
        "key",
        "token",
        "proof",
        "owner",
        httpx.MockTransport(request),
    )
    assert store.read(job.id).error == "interrupted"


def test_ledger_fails_closed():
    store = Cloud(
        "https://example.supabase.co",
        "key",
        "token",
        "proof",
        "owner",
        httpx.MockTransport(lambda req: httpx.Response(503)),
    )
    with pytest.raises(ProviderError, match="sync_failed"):
        store.reserve(Settings(), "search", 1)


@pytest.mark.skipif(
    os.getenv("RF_HOSTED_TEST") != "1", reason="Dedicated test accounts only"
)
async def test_restart_and_isolation(monkeypatch):
    @asynccontextmanager
    async def server():
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client,
        ):
            yield client

    config = LocalConfig()
    assert config.researchforge_auth_mode == "supabase" and not Settings().paid_enabled
    users = json.loads(Path(".venv/rf-fixtures.json").read_text())
    headers = []
    for user in users:
        assert user["email"].endswith("@example.invalid")
        res = await asyncio.to_thread(
            httpx.post,
            config.supabase_url + "/auth/v1/token?grant_type=password",
            json=user,
            headers={"apikey": config.supabase_publishable_key},
            timeout=12,
        )
        assert res.status_code == 200
        headers.append({"Authorization": "Bearer " + res.json()["access_token"]})
    a, b = headers

    async def synthetic(*args):
        return Report(sources=[], findings=[])

    monkeypatch.setattr("app.services.jobs.run", synthetic)
    async with server() as client:
        result = await client.post(
            "/api/research", json=sample().request.model_dump(mode="json"), headers=a
        )
        assert result.status_code == 202, result.status_code
        sid = result.json()["id"]
        path = "/api/research/" + sid
        for _ in range(12):
            if (await client.get(path, headers=a)).json().get("stage") == "completed":
                break
            await asyncio.sleep(0.4)
        else:
            pytest.fail("Failed to persist synthetic terminal state")
    async with server() as client:
        assert not app.state.jobs.records
        assert (await client.get(path, headers=a)).json()["stage"] == "completed"
        assert (await client.get(path, headers=b)).status_code == 404
        assert (await client.get(path)).status_code == 401
        assert (await client.get(path + "/graph", headers=a)).status_code == 200
        assert (
            await client.post(
                "/api/reports/export",
                headers=a,
                json={"session_id": sid, "format": "json"},
            )
        ).status_code == 200
        assert (
            await client.post(
                "/api/reports/export", headers=b, json={"session_id": sid}
            )
        ).status_code == 404
    for head in headers:
        await asyncio.to_thread(
            httpx.post,
            config.supabase_url + "/auth/v1/logout?scope=local",
            headers={**head, "apikey": config.supabase_publishable_key},
            timeout=10,
        )
