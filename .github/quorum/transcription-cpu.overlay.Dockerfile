
# ---- hivecommons overlay (appended to core/meetings/services/transcription/Dockerfile.cpu) ----
# Upstream publishes no CPU transcription image for v0.12, and the upstream service defaults to
# MODEL_SIZE=large-v3-turbo + DEVICE=cuda. Pin the CPU settings from
# deploy/transcription/docker-compose.cpu.yml and bake the model into /app/models (the
# download_root the service uses) so pods start without a Hugging Face download or a PVC.
ARG MODEL_SIZE=small
ENV MODEL_SIZE=${MODEL_SIZE} \
    DEVICE=cpu \
    COMPUTE_TYPE=int8 \
    HF_HUB_DISABLE_TELEMETRY=1
# The weights are pinned to one Hugging Face commit and verified by SHA-256, and the service loads
# the same commit at runtime (MODEL_REVISION): a moving `main` could otherwise swap the baked bytes.
# Bump the revision and the checksum together with MODEL_SIZE.
ARG MODEL_REVISION=536b0662742c02347bc0e980a01041f333bce120
ARG MODEL_BIN_SHA256=3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671
ENV MODEL_REVISION=${MODEL_REVISION}
RUN p=$(python -c "import os; from faster_whisper.utils import download_model; print(download_model(os.environ['MODEL_SIZE'], cache_dir='/app/models', revision=os.environ['MODEL_REVISION']))") \
    && echo "${MODEL_BIN_SHA256}  $p/model.bin" | sha256sum -c -
