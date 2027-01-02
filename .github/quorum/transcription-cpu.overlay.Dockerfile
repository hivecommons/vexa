
# ---- hivecommons overlay (appended to core/meetings/services/transcription/Dockerfile.cpu) ----
# Upstream publishes no CPU transcription image for v0.12, and the upstream service defaults to
# MODEL_SIZE=large-v3-turbo + DEVICE=cuda. Pin the CPU settings from
# deploy/transcription/docker-compose.cpu.yml and bake the model into /app/models (the
# download_root the service uses) so pods start without a Hugging Face download or a PVC.
#
# The weights are the one external input a version name does not pin: MODEL_SIZE resolves to a
# Hugging Face repo fetched at whatever its default revision holds on build day. Pin the exact
# commit (MODEL_REVISION) and verify the downloaded bytes (MODEL_BIN_SHA256, the same discipline
# as the uv / aws-cli / valkey pins), so rebuilding this commit bakes identical weights. The ENV
# carries the pin into the container so the service loads the revision it baked — a bake-only pin
# would look pinned while the runtime silently re-fetches the repo's mutable ref. MODEL_BAKED_SIZE
# records which model the pin belongs to: the commit resolves only in that model's repo, so the
# service drops the pin when an operator overrides MODEL_SIZE with a different model (it would 404
# there) and fetches the override at its own default revision. Bump MODEL_REVISION and
# MODEL_BIN_SHA256 together, in lockstep with MODEL_SIZE.
ARG MODEL_SIZE=small
ARG MODEL_REVISION=536b0662742c02347bc0e980a01041f333bce120
ARG MODEL_BIN_SHA256=3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671
ENV MODEL_SIZE=${MODEL_SIZE} \
    MODEL_REVISION=${MODEL_REVISION} \
    MODEL_BAKED_SIZE=${MODEL_SIZE} \
    DEVICE=cpu \
    COMPUTE_TYPE=int8 \
    HF_HUB_DISABLE_TELEMETRY=1
RUN p="$(python -c 'import os; from faster_whisper.utils import download_model; print(download_model(os.environ["MODEL_SIZE"], cache_dir="/app/models", revision=os.environ["MODEL_REVISION"]))')" \
    && echo "${MODEL_BIN_SHA256}  ${p}/model.bin" | sha256sum -c -
