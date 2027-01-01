- **CPU transcription image: base moves from `python:3.10-slim` to `python:3.12-slim` (hivecommons/hive#28758).** Python 3.10 is
  end of life and its image is no longer rebuilt. The service already ran on Python 3.12 inside that image, so its
  interpreter does not change.
