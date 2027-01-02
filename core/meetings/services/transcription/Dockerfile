# syntax=docker/dockerfile:1
# Transcription worker (GPU) — faster-whisper / CTranslate2 on CUDA. CTranslate2 ships its own
# CUDA support (no PyTorch); the cuda-cudnn runtime base provides the libs. Build context is the
# carve root (compose `context: ../..`) to match the other core services.
#
# The base is one ARG so moving to a newer CUDA 12 base is a one-line default change: every
# default build (quorum-images.yml, deploy/transcription) keeps this pin until it is flipped,
# and the candidate build against a newer pinned base lives in
# .github/workflows/quorum-transcription-cuda12.yml with its verification and rollback in
# runbooks/transcription-cuda12-cutover.md. scripts/pinned-images.mjs reads the ARG default,
# so the CVE scan and the licence audit follow whatever this line names.
ARG CUDA_BASE=nvidia/cuda:12.3.2-cudnn9-runtime-ubuntu22.04@sha256:fa44193567d1908f7ca1f3abf8623ce9c63bc8cba7bcfdb32702eb04d326f7a8
FROM ${CUDA_BASE}

ENV DEBIAN_FRONTEND=noninteractive \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_PYTHON=3.12 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/src \
    PATH=/opt/venv/bin:$PATH \
    DEVICE=cuda

# `apt-get upgrade` takes the Ubuntu security updates published since the pinned CUDA base.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && apt-get install -y --no-install-recommends \
        python3 python3-pip curl libsndfile1 ffmpeg \
    && rm -rf /var/lib/apt/lists/*
# Python downloads the release consistently across slim and CUDA bases; verify before installation.
ARG UV_VERSION=0.13.4
RUN set -eu; \
    case "$(dpkg --print-architecture)" in \
      amd64) triple=x86_64-unknown-linux-gnu; sum=2b428396f12572d4429cf210ca234dd599a33b3af0958a4d5ed569d63e3f344f;; \
      arm64) triple=aarch64-unknown-linux-gnu; sum=1ae72b4718729e2ccc4f1ae2c6d1e531ca8467800e0546e9130b3886023a60ab;; \
      *) echo "no pinned uv for $(dpkg --print-architecture)" >&2; exit 1;; \
    esac; \
    python3 -c "import sys, urllib.request; urllib.request.urlretrieve(sys.argv[1], '/tmp/uv.tar.gz')" \
      "https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-${triple}.tar.gz"; \
    echo "${sum}  /tmp/uv.tar.gz" | sha256sum -c -; \
    python3 -c "import sys, urllib.request; urllib.request.urlretrieve(sys.argv[1], '/tmp/uv-LICENSE-MIT')" \
      "https://raw.githubusercontent.com/astral-sh/uv/${UV_VERSION}/LICENSE-MIT"; \
    echo "860e3d7a86b84e6a7012c7a635fc64df475cebc6cce34dfeb73a5982ec58176c  /tmp/uv-LICENSE-MIT" | sha256sum -c -; \
    tar -xzf /tmp/uv.tar.gz -C /tmp; \
    install -m 0755 "/tmp/uv-${triple}/uv" /usr/local/bin/uv; \
    install -D -m 0644 /tmp/uv-LICENSE-MIT /usr/local/share/licenses/uv/LICENSE-MIT; \
    rm -rf /tmp/uv.tar.gz /tmp/uv-LICENSE-MIT "/tmp/uv-${triple}"; \
    uv --version
# The cuda base ships system python 3.10, but faster-whisper's onnxruntime needs cp311+.
# uv fetches a managed CPython 3.12 (UV_PYTHON) and builds /opt/venv on it.
# Nothing uses the managed CPython's pip (uv builds the venv), and the libraries it vendors carry
# advisories, so it goes.
RUN uv python install 3.12 \
    && rm -rf /root/.local/share/uv/python/*/lib/python3.12/site-packages/pip \
              /root/.local/share/uv/python/*/lib/python3.12/site-packages/pip-*.dist-info

WORKDIR /app

COPY core/meetings/services/transcription/pyproject.toml core/meetings/services/transcription/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-project --no-dev

COPY core/meetings/services/transcription/src ./src
RUN mkdir -p /app/models

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

EXPOSE 8000
CMD ["python", "-m", "transcription"]
