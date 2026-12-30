"""The llm-shim's master key has no default on compose (offline: no stack, no docker).

Callers of the shim must send ``LLM_SHIM_MASTER_KEY``. Compose passes it through with no default, the
shim's entrypoint refuses an empty or well-known one, and ``mint-dev-env.sh`` mints one per install.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import textwrap
from pathlib import Path

import pytest

from workspace_store_wiring_test import ROOT, _env, _service

MINT = ROOT / "deploy" / "compose" / "mint-dev-env.sh"
KEY = "LLM_SHIM_MASTER_KEY"


def _value(env_file: Path) -> str:
    (value,) = re.findall(rf"^{KEY}=(.*)$", env_file.read_text(), flags=re.M)
    return value


def _start(tmp_path: Path, key: str) -> subprocess.CompletedProcess:
    """Run the shim's entrypoint with a stand-in ``litellm`` that prints its arguments."""
    fake = tmp_path / "litellm"
    fake.write_text('#!/bin/sh\necho "started $*"\n')
    fake.chmod(0o755)
    block = _service("llm-shim")
    (script,) = re.findall(r"^      - \|\n(.*?)^      - llm-shim$", block, flags=re.M | re.S)
    (command,) = re.findall(r"^    command: (\[.*\])$", block, flags=re.M)
    argv = ["/bin/sh", "-c", textwrap.dedent(script).replace("$$", "$"), "llm-shim", *json.loads(command)]
    env = {"PATH": f"{tmp_path}:{os.environ['PATH']}", "LITELLM_MASTER_KEY": key}
    return subprocess.run(argv, env=env, capture_output=True, text=True)


def test_compose_passes_the_key_through_with_no_default():
    assert _env(_service("llm-shim"), "LITELLM_MASTER_KEY") == "${LLM_SHIM_MASTER_KEY:-}"
    assert _value(ROOT / "deploy" / "compose" / ".env.example") == ""


@pytest.mark.parametrize("key", ["", "sk-1234", "changeme", "password"])
def test_the_shim_refuses_an_empty_or_well_known_key(tmp_path, key):
    result = _start(tmp_path, key)
    assert result.returncode == 1
    assert KEY in result.stderr and "started" not in result.stdout


def test_the_shim_starts_with_a_real_key_and_keeps_its_arguments(tmp_path):
    result = _start(tmp_path, "0123456789abcdef" * 4)
    assert result.returncode == 0
    assert result.stdout.strip() == "started --config /app/config.yaml --port 4000"


def test_mint_dev_env_mints_the_key_and_keeps_it(tmp_path):
    env_file = tmp_path / ".env"
    out = subprocess.run(["bash", str(MINT), str(env_file)], check=True, capture_output=True, text=True).stdout
    minted = _value(env_file)
    assert re.fullmatch(r"[0-9a-f]{64}", minted) and minted not in out

    subprocess.run(["bash", str(MINT), str(env_file)], check=True, capture_output=True)
    assert _value(env_file) == minted, "a minted key is kept on the next run"
