"""Bounded workers with durable cloud checkpoints and local-only fallback."""

import asyncio
import time
from uuid import uuid4

from app.schemas.pipeline import Inquiry, Job, Stage
from app.services.cloud import current, job_scope
from app.services.pipeline import advance, plan, run
from app.services.usage import ProviderError


class Jobs:
    def __init__(self, client):
        self.client = client
        self.submitting = asyncio.Lock()
        self.records = {}
        self.tasks = {}
        self.expiry = {}

    def prune(self):
        for key, expiry in list(self.expiry.items()):
            if expiry <= time.monotonic():
                self.records.pop(key, None)
                del self.expiry[key]

    async def submit(self, owner, request):
        async with self.submitting:
            return await self._submit(owner, request)

    async def _submit(self, owner, request):
        job = self.start(owner, request, defer=True)
        key = (owner, job.id)
        if key in self.tasks or job.stage != Stage.queued:
            return job
        try:
            await asyncio.to_thread(current.get().write, job)
        except Exception:
            self.records.pop(key, None)
            raise
        self.launch(owner, job)
        if not self.client.settings.paid_enabled:
            # A serverless instance may freeze after returning the response.
            await self.tasks[key]
            if key not in self.records:
                raise ProviderError("sync_failed")
            return self.records[key]
        return job

    def start(self, owner: str, request: Inquiry, defer=False):
        self.prune()
        for (user, _), job in self.records.items():
            if (
                user == owner
                and request == job.request
                and job.stage not in (Stage.failed, Stage.cancelled)
            ):
                return job
        if (
            sum(
                j.stage not in (Stage.failed, Stage.cancelled, Stage.completed)
                for j in self.records.values()
            )
            >= 4
            or len(self.records) >= 64
        ):
            raise ProviderError("queue_full")
        job = Job(id=uuid4(), request=request, plan=plan(request))
        key = (owner, job.id)
        self.records[key] = job
        if not defer:
            self.launch(owner, job)
        return job

    def launch(self, owner, job):
        key = (owner, job.id)
        task = asyncio.create_task(self.work(owner, job))
        self.tasks[key] = task

        def finish(_):
            self.tasks.pop(key, None)
            self.expiry[key] = time.monotonic() + 900

        task.add_done_callback(finish)
        return job

    async def work(self, owner, job):
        job_scope.set(job.id)
        store = current.get()
        if store:
            job = job.model_copy(deep=True)
        try:
            job.result = await run(self.client, owner, job)
            advance(job, Stage.completed, 100)
        except asyncio.CancelledError:
            job.stage = Stage.cancelled
            raise
        except ProviderError as exc:
            job.stage, job.error = Stage.failed, exc.code
        except Exception:  # noqa: BLE001 - sanitize unexpected failures at task boundary
            job.stage, job.error = Stage.failed, "pipeline_error"

        finally:
            if store:
                try:
                    self.records[(owner, job.id)] = await asyncio.to_thread(
                        store.write, job
                    )
                except (ValueError, ProviderError):
                    self.records.pop((owner, job.id), None)
                    job.error = "sync_failed"

    def get(self, owner, job_id, cancel=False):
        self.prune()
        key = (owner, job_id)
        job = self.records.get(key)
        if (
            job
            and cancel
            and job.stage not in (Stage.failed, Stage.completed, Stage.cancelled)
        ):
            job.stage = Stage.cancelled
            self.tasks[key].cancel()
        return job

    async def close(self):
        tasks = list(self.tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
