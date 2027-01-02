- **Published images now bake and load the Hugging Face model weights at a pinned commit, not a
  mutable ref.** The transcription image bakes fetch `Systran/faster-whisper-small` /
  `base.en` at a recorded commit SHA and verify the downloaded `model.bin` by SHA-256 before it
  enters the image, and the transcription service loads that same baked revision (so a pod
  never re-resolves the upstream default ref or fails offline). In the Lite sidecar, `make up`
  keeps that pin when `WHISPER_MODEL` is the image's baked `small` and clears it for any other
  model, which is fetched on first start at its moving default ref (`WHISPER_REVISION=<commit>`
  pins one). The Zoom/Teams diarization
  model (`onnx-community/pyannote-segmentation-3.0`) is baked, cold-fetched, and recorded in
  the SBOM at one pinned commit, so a rebuild of the same source always contains reviewed
  bytes and the SBOM names the exact weights each image ships.
