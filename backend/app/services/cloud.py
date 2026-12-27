"""User-scoped PostgREST access. Only verified requests bind a cloud context."""

from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx

from app.schemas.pipeline import Job, Stage
from app.services.usage import PRICES, ProviderError

current = ContextVar("research_store", default=None)
job_scope = ContextVar("job_scope", default=None)
TERMINAL = {Stage.completed, Stage.cancelled, Stage.failed}


@dataclass(frozen=True, repr=False)
class Cloud:
    url: str
    key: str
    token: str
    proof: str
    owner: str
    transport: object = field(default=None)

    def request(self, path, body=None, prefer="return=minimal"):
        try:
            with httpx.Client(
                timeout=9, trust_env=False, transport=self.transport
            ) as client:
                response = client.request(
                    "GET" if body is None else "POST",
                    self.url + "/rest/v1/" + path,
                    headers={
                        "apikey": self.key,
                        "Authorization": "Bearer " + self.token,
                        "Prefer": prefer,
                    },
                    json=body,
                )
                response.raise_for_status()
                return response.json() if response.content else None
        except (httpx.HTTPError, ValueError):
            raise ProviderError("sync_failed") from None

    def event(self, sid, event, item):
        return self.request(
            "rpc/rf_event",
            {"proof": self.proof, "sid": str(sid), "event": event, "item": item},
            "return=representation",
        )

    def reserve(self, settings, operation, units):
        result = self.event(
            job_scope.get() or uuid4(),
            "reserve",
            {
                "operation": operation,
                "mills": PRICES[operation] * units,
                "budget": int(settings.estimated_budget_usd * 1000),
                "rpm": settings.requests_per_minute,
            },
        )
        if result != "ok":
            raise ProviderError(
                result
                if result in ("rate_limited", "budget_exceeded")
                else "usage_unavailable"
            )

    def write(self, job):
        saved = self.event(job.id, "job", job.model_dump(mode="json"))
        return Job.model_validate(saved)

    def read(self, sid, cancel=False):
        rows = self.request(
            f"research_jobs?select=payload,updated_at&owner_id=eq.{self.owner}&session_id=eq.{sid}&id=eq.current"
        )
        if not rows:
            return None
        job = Job.model_validate(rows[0]["payload"])
        if job.id != sid:
            raise ProviderError("sync_failed")
        if job.stage not in TERMINAL:
            if cancel:
                job.stage = Stage.cancelled
                return self.write(job)
            if datetime.fromisoformat(rows[0]["updated_at"]) < datetime.now(
                UTC
            ) - timedelta(minutes=12):
                job.stage = Stage.failed
                job.error = "interrupted"
                return self.write(job)
        return job

    def graph(self, sid, data):
        self.request(
            "rpc/rf_graph", {"sid": str(sid), "document": data.model_dump(mode="json")}
        )

    def report(self, sid, doc):
        self.request(
            "reports",
            {
                "owner_id": self.owner,
                "session_id": str(sid),
                "id": str(uuid4()),
                "payload": doc.model_dump(mode="json"),
            },
        )


def lookup(jobs, owner, sid, cancel=False):
    store = current.get()
    job = jobs.get(owner, sid, cancel)
    if not store:
        return job
    if store.owner != owner:
        return None
    return store.read(sid, cancel)
