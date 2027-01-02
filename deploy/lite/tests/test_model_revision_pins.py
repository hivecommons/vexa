"""Baked Hugging Face models are pinned to a commit, never to a moving ``main``."""
from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
OVERLAYS = [ROOT / ".github" / "quorum" / "transcription-cpu.overlay.Dockerfile",
            ROOT / ".github" / "quorum" / "transcription-gpu.overlay.Dockerfile"]
SEGMENTER = ROOT / "core/meetings/modules/mixed-pipeline/src/pyannote-segmenter.ts"
WARM = ROOT / "core/meetings/services/bot/warm-hf-cache.mjs"
SBOM = ROOT / "scripts/sbom.mjs"
TRANSCRIPTION = ROOT / "core/meetings/services/transcription/src/transcription/main.py"
SHA40 = r"[0-9a-f]{40}"


@pytest.mark.parametrize("path", OVERLAYS, ids=lambda p: p.name)
def test_whisper_overlay_pins_revision_and_verifies_weights(path):
    text = path.read_text()
    assert re.search(rf"^ARG MODEL_REVISION={SHA40}$", text, re.M)
    assert re.search(r"^ARG MODEL_BIN_SHA256=[0-9a-f]{64}$", text, re.M)
    assert "revision=os.environ['MODEL_REVISION']" in text
    assert "sha256sum -c -" in text


def test_transcription_service_loads_the_baked_revision():
    text = TRANSCRIPTION.read_text()
    assert 'os.getenv("MODEL_REVISION")' in text
    assert 'model_kwargs["revision"]' in text


def test_pyannote_pin_is_one_commit_everywhere():
    seg = re.search(rf"PYANNOTE_MODEL_REVISION = '({SHA40})'", SEGMENTER.read_text())
    warm = re.search(rf"MODEL_REVISION = '({SHA40})'", WARM.read_text())
    sbom = re.search(rf'version: "({SHA40})"', SBOM.read_text())
    assert seg and warm and sbom
    assert seg.group(1) == warm.group(1) == sbom.group(1)
    assert "{ revision: PYANNOTE_MODEL_REVISION }" in SEGMENTER.read_text()
    assert WARM.read_text().count("revision: MODEL_REVISION") == 2
