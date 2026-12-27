from httpx import ASGITransport, AsyncClient

from app.main import app


async def test_bootstrap():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/openapi.json")
        assert response.status_code == 200
        schema = response.json()
        assert schema["info"]["title"] == "ResearchForge"
        assert "/api/research" in schema["paths"]
        assert (await client.get("/api/health")).json() == {"status": "ok"}
