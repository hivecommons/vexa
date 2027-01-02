- **The baked diarization model is now checksum-verified file-by-file, and the baked whisper pin
  is scoped to the model it was pinned for (hivecommons/hive#29520, follow-up to the pinned
  revisions).** The bot and Lite bakes of `onnx-community/pyannote-segmentation-3.0` verify every
  file in the cached snapshot — the `.onnx` weights and the `config.json` /
  `preprocessor_config.json` metadata beside them — against a recorded per-file SHA-256 table,
  and the Lite build lets the warm-cache script's fatal exits fail the build (a checksum
  mismatch no longer ships as a successful "skipped" bake). The transcription images thread
  `MODEL_BAKED_SIZE` alongside `MODEL_REVISION`, so an operator overriding `MODEL_SIZE` on a
  published image gets that model fetched at its own default revision instead of a crash-looping
  404 against the baked model's commit; `THIRD_PARTY_LICENSES.md` records the pinned commit the
  SBOM emits, held identical by `gate:image-licenses`.
