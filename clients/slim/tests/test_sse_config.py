"""SSE framing and config resolution — pure functions, no HTTP and no live stack."""
from __future__ import annotations

import os

import pytest

from vexa_slim import config
from vexa_slim.sse import read_sse_events


class _FakeResponse:
    """Stands in for an httpx streaming response: only `aiter_lines` is used by the parser."""

    def __init__(self, lines: list[str]) -> None:
        self._lines = lines

    async def aiter_lines(self):
        for line in self._lines:
            yield line


async def _collect(lines: list[str]) -> list[dict]:
    return [evt async for evt in read_sse_events(_FakeResponse(lines))]


# ── SSE framing ─────────────────────────────────────────────────────────────────────────────────
async def test_sse_yields_one_event_per_blank_line_terminated_frame():
    events = await _collect(['data: {"a":1}', "", 'data: {"b":2}', ""])
    assert events == [{"a": 1}, {"b": 2}]


async def test_sse_joins_multi_line_data_into_one_payload():
    events = await _collect(['data: {"type":', 'data: "card"}', ""])
    assert events == [{"type": "card"}]


async def test_sse_ignores_id_event_and_comment_lines():
    events = await _collect(["id: 7", "event: card", ": keepalive", 'data: {"ok":true}', ""])
    assert events == [{"ok": True}]


async def test_sse_skips_blank_lines_with_no_pending_data():
    assert await _collect(["", "", ""]) == []


async def test_sse_drops_an_unterminated_trailing_frame():
    # no closing blank line: the stream ended mid-frame, so nothing is yielded
    assert await _collect(['data: {"a":1}', "", 'data: {"b":2}']) == [{"a": 1}]


async def test_sse_accepts_data_without_a_space_after_the_colon():
    assert await _collect(['data:{"a":1}', ""]) == [{"a": 1}]


async def test_sse_raises_on_malformed_json():
    with pytest.raises(ValueError):
        await _collect(["data: not-json", ""])


# ── config ──────────────────────────────────────────────────────────────────────────────────────
def test_gateway_url_defaults_when_unset(monkeypatch):
    monkeypatch.delenv("GATEWAY_URL", raising=False)
    assert config.gateway_url() == config.DEFAULT_GATEWAY


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("ws://gw:1", "http://gw:1"),
        ("wss://gw.example", "https://gw.example"),
        ("https://gw.example///", "https://gw.example"),
    ],
)
def test_gateway_url_normalises_scheme_and_trailing_slash(monkeypatch, raw, expected):
    monkeypatch.setenv("GATEWAY_URL", raw)
    assert config.gateway_url() == expected


def test_api_key_prefers_user_key_over_bot_key(monkeypatch):
    monkeypatch.setenv("VEXA_API_KEY", "user")
    monkeypatch.setenv("VEXA_BOT_API_KEY", "bot")
    assert config.api_key() == "user"


def test_api_key_falls_back_to_bot_key_then_empty(monkeypatch):
    monkeypatch.delenv("VEXA_API_KEY", raising=False)
    monkeypatch.setenv("VEXA_BOT_API_KEY", "bot")
    assert config.api_key() == "bot"
    monkeypatch.delenv("VEXA_BOT_API_KEY")
    assert config.api_key() == ""


def test_load_env_seeds_unset_keys_only(monkeypatch, tmp_path):
    env_file = tmp_path / ".env.local"
    env_file.write_text(
        "# comment\n\nGATEWAY_URL = http://seeded:1\nVEXA_API_KEY=from-file\nno-equals-line\n"
    )
    monkeypatch.setattr(config, "ENV_FILE", env_file)
    monkeypatch.delenv("GATEWAY_URL", raising=False)
    monkeypatch.setenv("VEXA_API_KEY", "already-set")
    config.load_env()
    assert os.environ["GATEWAY_URL"] == "http://seeded:1"
    assert os.environ["VEXA_API_KEY"] == "already-set"
    monkeypatch.delenv("GATEWAY_URL", raising=False)


def test_load_env_is_a_noop_without_the_file(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "ENV_FILE", tmp_path / "missing")
    config.load_env()
