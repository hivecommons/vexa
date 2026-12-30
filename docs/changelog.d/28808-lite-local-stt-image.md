- **Lite's local STT runs Vexa's own transcription service.** `make up LOCAL_STT=1` now starts
  `ghcr.io/hivecommons/vexa-transcription-cpu` (built from `core/meetings/services/transcription`)
  instead of `fedirz/faster-whisper-server:latest-cpu`, which its project stopped publishing in
  2024 and which carried 96 fixed HIGH or CRITICAL findings. The default model is still
  `Systran/faster-whisper-tiny.en`, and `WHISPER_MODEL` and `WHISPER_IMAGE` still override it;
  `WHISPER_MODEL=small` uses the model baked into the image, with no download.
