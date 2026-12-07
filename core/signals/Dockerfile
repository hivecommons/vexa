FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
# The pinned base's Debian packages lag trixie-security (OpenSSL, zstd); `apt-get upgrade` takes the
# archive's fixes without moving the base.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir uv==0.13.4
ENV UV_PROJECT_ENVIRONMENT=/opt/venv PYTHONPATH=/app/src PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY src ./src
# Runs as the stack service uid; the Helm pod asks for it (vexa.nonRootPodSecurityContext) and any
# uid OpenShift assigns works too: nothing here writes outside /tmp.
RUN groupadd --system --gid 10001 vexa \
 && useradd --system --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin vexa
USER 10001:10001
EXPOSE 8310
CMD ["python", "-m", "meeting_signals"]
