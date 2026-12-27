from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException

from app.services.identity import identity

URL = "https://example.supabase.co"
KEY = "sb_publishable_test"


async def test_verified_owner():
    owner = str(uuid4())

    def verify(request):
        assert request.url == URL + "/auth/v1/user"
        assert request.headers["authorization"] == "Bearer test"
        return httpx.Response(200, json={"id": owner, "role": "authenticated"})

    assert (
        await identity(URL, KEY, "test", transport=httpx.MockTransport(verify)) == owner
    )


@pytest.mark.parametrize(
    "url,status,expected",
    [(URL, 401, 401), (URL, 200, 401), (URL, 302, 503), (URL + ".invalid", 200, 503)],
)
async def test_closed(url, status, expected):
    with pytest.raises(HTTPException) as exc:
        await identity(
            url,
            KEY,
            "test",
            transport=httpx.MockTransport(lambda r: httpx.Response(status, json={})),
        )
    assert exc.value.status_code == expected
