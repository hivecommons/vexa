# ---- hivecommons overlay (appended to core/meetings/services/transcription/Dockerfile) ----
# The GPU twin of transcription-cpu.overlay.Dockerfile: bake the realtime model into /app/models
# (the download_root the service uses) so a pod starts without a Hugging Face download or a PVC,
# and pin the realtime serving settings the deploy expects (base.en, float16 on the A10). The
# base Dockerfile already sets DEVICE=cuda; this overlay only adds what the deploy overrides.
# amd64 only: the CUDA base image has no arm64 build we need, and plan.sh skips the arm64 leg
# for this image (platforms in images.json).
ARG MODEL_SIZE=base.en
ENV MODEL_SIZE=${MODEL_SIZE} \
    DEVICE=cuda \
    COMPUTE_TYPE=float16 \
    HF_HUB_DISABLE_TELEMETRY=1
RUN python -c "import os; from faster_whisper.utils import download_model; print(download_model(os.environ['MODEL_SIZE'], cache_dir='/app/models'))"
