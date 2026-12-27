FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.9.18 /uv /usr/local/bin/uv
WORKDIR /srv
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 YOU_PAID_ENABLED=false RESEARCHFORGE_AUTH_MODE=supabase PORT=8080
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/* && useradd -m -u 10001 forge
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY app ./app
USER forge
EXPOSE 8080
CMD ["sh", "-c", "exec .venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1 --no-access-log"]
