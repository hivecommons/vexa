- **Published images bake, load, and record the Hugging Face model weights at one pinned commit
  per model, with the bytes verified (hivecommons/hive#29520).** The transcription image bakes
  fetch `Systran/faster-whisper-small` / `base.en` at a recorded commit SHA and verify the
  downloaded `model.bin` by SHA-256 before it enters the image, and the service loads that same
  baked revision — scoped to the model it was pinned for (`MODEL_BAKED_SIZE`), so an operator
  overriding `MODEL_SIZE` gets that model fetched at its own default revision instead of a
  crash-looping 404 (in Lite, `make up` keeps the pin for the baked `small`, clears it for any
  other `WHISPER_MODEL`, and `WHISPER_REVISION=<commit>` pins an override). The Zoom/Teams
  diarization model (`onnx-community/pyannote-segmentation-3.0`) is baked and cold-fetched at
  one pinned commit whose every cached file — the `.onnx` weights and the `config.json` /
  `preprocessor_config.json` metadata beside them — is verified against a recorded per-file
  SHA-256 table (a mismatch fails the build instead of shipping as a successful "skipped" bake),
  and the SBOM (reading the pin from the loader) and `THIRD_PARTY_LICENSES.md` record that
  commit, so a rebuild of the same source always contains reviewed bytes.
