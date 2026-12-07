# syntax=docker/dockerfile:1
# Admin-api (v0.12 P4) — the identity service: user/token CRUD + /internal/validate (the gateway's
# authz oracle). Runs ensure_schema() on startup to converge the identity + meeting tables.
# Build context: identity/services/admin-api (pyproject.toml + uv.lock + src/).
FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
# The pinned base's Debian packages lag trixie-security (OpenSSL, zstd); `apt-get upgrade` takes the
# archive's fixes without moving the base.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*

# uv via PyPI (ghcr.io is unreachable in this build env) — pinned for deterministic resolves.
RUN pip install --no-cache-dir uv==0.13.4

ENV UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/src \
    PATH=/opt/venv/bin:$PATH

WORKDIR /app

COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-project --no-dev --group production

COPY src ./src

# An unprivileged user runs the service: it writes nothing outside /tmp, and reads its mounted keys
# through the group the deploy surfaces give it (compose's key one-shot, the chart's fsGroup).
RUN groupadd --system --gid 10001 vexa \
 && useradd --system --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin vexa
USER 10001:10001

EXPOSE 8001
# python -m admin_api → create_app() + DB-from-DB_* env + ensure_schema() on startup.
CMD ["python", "-m", "admin_api"]
