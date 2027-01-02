# Runbook: move the GPU transcription image off the 12.3.2 CUDA base

The GPU transcription image builds on `nvidia/cuda:12.3.2-cudnn9-runtime-ubuntu22.04`, a tag
NVIDIA no longer rebuilds. Its pinned build carries 20 HIGH findings in Ubuntu's OpenSSL, GnuPG,
`apt` and glibc; they sit under expiring scan exceptions because the transcription Dockerfile's
`apt-get upgrade` keeps the image built from it clean
([security/known-advisories.md](../security/known-advisories.md), the `nvidia/cuda` section).
The exceptions run out 2027-01-25; moving the base is the fix that retires them. The candidate
is `nvidia/cuda:12.9.2-cudnn-runtime-ubuntu22.04` — CUDA 12.9.79 runtime and cuBLAS, cuDNN
9.10.2, the same cuDNN major the image already runs.

## The flag

The base is one build argument, `CUDA_BASE`, at the top of
[`core/meetings/services/transcription/Dockerfile`](../core/meetings/services/transcription/Dockerfile).
Its default is the 12.3.2 pin, so every default build — `quorum-images.yml`, the
`deploy/transcription` compose unit — keeps the current base until the default is flipped.
[`quorum-transcription-cuda12.yml`](../.github/workflows/quorum-transcription-cuda12.yml) builds
the same composed Dockerfile with `CUDA_BASE` set to the 12.9.2 pin and publishes
`ghcr.io/hivecommons/vexa-transcription-gpu:cuda12-candidate`. Nothing deploys that tag.

## 1. The image builds and its CUDA libraries resolve

Done by the candidate workflow on every pull request that touches the transcription Dockerfile:
it builds the image from the 12.9.2 pin, imports ctranslate2, and loads — inside the image — the
libraries the CUDA path asks the base for (`libcublas.so.12`, `libcublasLt.so.12`,
`libnccl.so.2`, and the `libcudnn.so.9` the base ships). It also Trivy-scans the candidate base
and the built image non-enforcing; the run's log is the findings evidence the cutover decision
reads. A red build or an unloadable library is a failed verification — nothing below runs.

## 2. Driver check, every host that runs the GPU image

The 12.3.2 base bundles `cuda-compat-12-3` and its `NVIDIA_REQUIRE_CUDA` constraint accepts
driver R470+; the 12.9.2 base accepts R535+. That floor is the one thing the move tightens. On
every host that runs (or would run) `vexa-transcription-gpu`:

```bash
nvidia-smi --query-gpu=driver_version,gpu_name --format=csv
```

Record one row per host. A host below R535 blocks the move until its driver is upgraded — or
keeps running the 12.3.2-based image, which keeps building until the pin is retired:

| Host | GPU | driver | ≥ R535 | notes |
|---|---|---|---|---|
|  |  |  |  |  |

The nvidia container toolkit enforces the constraint at `docker run --gpus` / the compose
`capabilities: [gpu]` reservation, so a too-old driver fails the container at start
("requirement unsatisfied"), not mid-transcription.

## 3. Transcription test on a GPU host

Run the candidate **beside** the current worker, never in place of it — the running service is
untouched, and stopping the candidate container is the entire rollback.

Pull the candidate (the workflow's step summary on main names the digest it published):

```bash
docker pull ghcr.io/hivecommons/vexa-transcription-gpu:cuda12-candidate
```

The pulled image bakes one model: `base.en`, at the pinned revision whose bytes the GPU overlay
verifies, with `COMPUTE_TYPE=float16` — the same serving settings the published GPU image bakes
(`quorum-images.yml`'s `TRANSCRIPTION_GPU_MODEL_SIZE`). Against a current worker running that
image, the comparison below is like-for-like. The pulled candidate cannot serve anything else:
only `base.en` is baked into `/app/models` and `MODEL_REVISION` is baked to `base.en`'s commit,
so pointing `MODEL_SIZE` at another model fails at model load.

If the host's current worker serves a different model (a worker built from the deploy compose
defaults — `large-v3-turbo`, `int8` — is one), do not point the pulled image at it; build the
candidate on the host from a checkout instead, with the same composed Dockerfile the workflow
builds and the worker's model as build arguments. All three model args move together — the
overlay bakes the model at `MODEL_REVISION` and byte-verifies it against `MODEL_BIN_SHA256`:

```bash
cat core/meetings/services/transcription/Dockerfile \
    .github/quorum/transcription-gpu.overlay.Dockerfile > /tmp/transcription-gpu-cuda12.Dockerfile
docker build --build-arg CUDA_BASE=nvidia/cuda:12.9.2-cudnn-runtime-ubuntu22.04@sha256:43bf3575d247027db9fa362721f1fcd9286dc8acefbbb337397523d8b10ed6fd \
    --build-arg MODEL_SIZE=<the host worker's model> \
    --build-arg MODEL_REVISION=<that model's pinned revision> \
    --build-arg MODEL_BIN_SHA256=<that model's model.bin SHA-256> \
    -f /tmp/transcription-gpu-cuda12.Dockerfile -t ghcr.io/hivecommons/vexa-transcription-gpu:cuda12-candidate .
```

Take `MODEL_SIZE` from the running worker's environment (`docker inspect <worker>`); the
revision and the digest come from the model the worker serves — its Hugging Face cache under
`/app/models` names the snapshot commit in the path and holds the `model.bin` to `sha256sum` —
or from the build that produced the worker.

Start one worker from the candidate on a free port, with the GPU attached — the environment
flags spell out the image's baked serving settings, so a pulled candidate runs exactly these:

```bash
docker run --rm --gpus 1 -p 18000:8000 \
  -e MODEL_SIZE=base.en -e COMPUTE_TYPE=float16 \
  ghcr.io/hivecommons/vexa-transcription-gpu:cuda12-candidate
```

Wait for the startup warm-up to finish — `curl -sf http://localhost:18000/health` returns 200
only after it. Then push a known audio clip through the candidate and through the current
worker, and record both numbers:

```bash
curl -sS -o /tmp/candidate.json -w 'total=%{time_total}s\n' \
  -F model=whisper-1 -F file=@clip.wav \
  http://localhost:18000/v1/audio/transcriptions
```

While it transcribes, record GPU memory (`nvidia-smi --query-gpu=memory.used --format=csv`) for
the candidate worker, and note the cold model-load time from its logs.

**Acceptance:** transcription at the current speed and comparable GPU memory. The ctranslate2
wheel and the model are identical — only the CUDA runtime and cuBLAS under them move
(12.3.101 → 12.9.79) and cuDNN (9.0.0 → 9.10.2, which ctranslate2 does not use), so the
dispatched kernels do not change; a material slowdown or memory jump is a finding to record,
not noise to wave through.

## 4. Record the evidence

The driver table (§2) and the latency, memory and load-time numbers (§3), with the candidate
image digest, go on the tracking issue named in
[security/known-advisories.md](../security/known-advisories.md)'s `nvidia/cuda` section. The
cutover decision follows that evidence.

## The flip

1. Change the `ARG CUDA_BASE` default in the transcription Dockerfile to the 12.9.2 pin (the
   digest the workflow's `CUDA12_BASE` names). `scripts/pinned-images.mjs` reads the ARG
   default, so from that commit the CVE scan and the licence audit check the new base; the
   `nvidia/cuda` entry in `image-licenses.json` already covers any tag of that repository.
2. If Trivy then reports findings on the new base (CUDA bases are snapshots; expect some), file
   the exception entries in `.github/trivy-ignore-third-party.yaml` with the 12.3.2 entries'
   reasoning — the Dockerfile upgrades the Ubuntu packages, and the built image scans clean —
   or move to a newer pinned build first.
3. Deployments re-pin to the next image `quorum-images.yml` builds, and the 12.3.2 exception
   entries and the `known-advisories.md` section retire with the pin.

## Rollback

Before the flip there is nothing to roll back: the candidate tag is deployed nowhere, and
stopping the §3 container restores the host exactly (the current worker never stopped).

After the flip: revert the `ARG CUDA_BASE` default — one line — and the next build
`quorum-images.yml` publishes is from the old base again. A deployment that already pinned a
bad image returns to its previous pin as in [rollback.md](rollback.md): pinned tags are
immutable and nothing in the tooling deletes images.
