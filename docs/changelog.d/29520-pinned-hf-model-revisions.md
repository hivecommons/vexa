- **Published images now pin the model weights they bake (hivecommons/hive#29520).** The
  transcription images download `faster-whisper-small` / `faster-whisper-base.en` at a pinned
  Hugging Face commit and verify the downloaded `model.bin` against a recorded SHA-256, the bot
  and Lite bake the diarization model at a pinned commit whose files are checksum-verified, and
  every runtime load asks for the revision its image baked — so rebuilding the same commit bakes
  identical weights, a bot whose bake was skipped cold-fetches the pinned commit rather than
  whatever the repo's `main` ref holds that day, and the SBOM and THIRD_PARTY_LICENSES.md name
  the exact pyannote commit the bot and Lite images bake. The pin is scoped to the baked model:
  overriding `MODEL_SIZE` with a different model fetches that model's own default revision
  instead of crash-looping on the pin's commit.
