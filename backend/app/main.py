from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.routes.intelligence import router as intelligence
from app.routes.publication import router as publications
from app.routes.research import router
from app.services.jobs import Jobs
from app.services.usage import ProviderError, Settings
from app.services.you import YouClient


class LocalConfig(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Settings.model_config["env_file"], extra="ignore"
    )
    researchforge_local_token: SecretStr = SecretStr("")
    researchforge_auth_mode: Literal["local", "supabase"] = "local"
    rf_worker_key: SecretStr = SecretStr("")
    supabase_url: str = ""
    supabase_publishable_key: str = ""


@asynccontextmanager
async def lifespan(app):
    config = LocalConfig()
    app.state.proof = config.rf_worker_key.get_secret_value()
    if config.researchforge_auth_mode == "supabase" and len(app.state.proof) < 32:
        raise RuntimeError("Missing API worker configuration")
    app.state.identity = (
        (config.supabase_url, config.supabase_publishable_key)
        if config.researchforge_auth_mode == "supabase"
        else None
    )
    app.state.token = config.researchforge_local_token.get_secret_value()
    async with YouClient(Settings()) as client:
        app.state.jobs = Jobs(client)
        try:
            yield
        finally:
            await app.state.jobs.close()


app = FastAPI(title="ResearchForge", version="0.3.0", lifespan=lifespan)
app.include_router(router)
app.include_router(intelligence)
app.include_router(publications)


@app.exception_handler(RequestValidationError)
async def invalid_request(request, exc):
    return JSONResponse({"detail": "invalid_request"}, status_code=422)


@app.exception_handler(ProviderError)
async def provider_error(request, exc):
    status = {
        "sync_failed": 503,
        "queue_full": 429,
        "rate_limited": 429,
        "budget_exceeded": 402,
        "credits_exhausted": 402,
        "paid_disabled": 503,
        "timeout": 504,
    }.get(exc.code, 502)
    return JSONResponse({"detail": exc.code}, status_code=status)
