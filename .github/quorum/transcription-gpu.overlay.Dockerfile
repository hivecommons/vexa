# ---- hivecommons overlay (appended to core/meetings/services/transcription/Dockerfile) ----
# The GPU twin of transcription-cpu.overlay.Dockerfile: bake the realtime model into /app/models
# (the download_root the service uses) so a pod starts without a Hugging Face download or a PVC,
# and pin the realtime serving settings the deploy expects (base.en, float16 on the A10). The
# base Dockerfile already sets DEVICE=cuda; this overlay only adds what the deploy overrides.
# amd64 only: the CUDA base image has no arm64 build we need, and plan.sh skips the arm64 leg
# for this image (platforms in images.json).
# Like the CPU twin, the weights are fetched at their pinned commit SHA and verified by
# SHA-256 (byte-pinning every external input, the way uv / the aws CLI / base digests are),
# and MODEL_REVISION is ENV so the runtime load resolves the same snapshot a revision-pinned
# bake wrote (snapshots/<sha>/ carries no refs/<branch>, so an unpinned load would re-resolve
# the mutable default ref and fail offline). Bump MODEL_REVISION and MODEL_BIN_SHA256
# together, deliberately, in lockstep with a model upgrade. MODEL_BAKED_SIZE records which
# model the pin belongs to (the commit resolves only in that model's repo), so the service
# drops the pin for an overridden MODEL_SIZE instead of 404-ing on it — see the CPU twin.
ARG MODEL_SIZE=base.en
ARG MODEL_REVISION=3d3d5dee26484f91867d81cb899cfcf72b96be6c
ARG MODEL_BIN_SHA256=2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef
ENV MODEL_SIZE=${MODEL_SIZE} \
    MODEL_REVISION=${MODEL_REVISION} \
    MODEL_BAKED_SIZE=${MODEL_SIZE} \
    DEVICE=cuda \
    COMPUTE_TYPE=float16 \
    HF_HUB_DISABLE_TELEMETRY=1
RUN set -eu; \
    p="$(python -c "import os; from faster_whisper.utils import download_model; print(download_model(os.environ['MODEL_SIZE'], cache_dir='/app/models', revision=os.environ['MODEL_REVISION']))")"; \
    echo "${MODEL_BIN_SHA256}  ${p}/model.bin" | sha256sum -c -
