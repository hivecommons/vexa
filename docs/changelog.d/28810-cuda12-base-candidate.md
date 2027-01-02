- **GPU transcription: a CUDA 12.9.2 base candidate, default off.** The CUDA base of the GPU
  transcription image is now one build argument (`CUDA_BASE` in the transcription Dockerfile)
  whose default keeps the current pinned 12.3.2 base, so nothing changes for a deployment. A
  new candidate build (`quorum-transcription-cuda12.yml`) publishes the same image from
  `nvidia/cuda:12.9.2-cudnn-runtime-ubuntu22.04` under the `cuda12-candidate` tag — a tag
  nothing deploys — and `runbooks/transcription-cuda12-cutover.md` carries the GPU-host
  verification (a transcription test and the R535 driver floor on every host) plus the
  cutover and its rollback.
