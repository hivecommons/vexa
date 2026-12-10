"""runbooks/signals.md tells an operator what each /health field means and which log line names each
cause. A field added to /health, or a log line reworded, without the runbook following leaves the
operator reading a table that no longer matches the service."""
import re
from pathlib import Path

import fakeredis.aioredis

from meeting_signals.keys import KeySource
from meeting_signals.runner import Runner
from meeting_signals.wake import FlowsEmitter

RUNBOOK = Path(__file__).resolve().parents[3] / "runbooks" / "signals.md"
SRC = Path(__file__).resolve().parents[1] / "src" / "meeting_signals"


def _table_fields(text: str) -> set:
    return set(re.findall(r"^\| `([a-z_]+)` \|", text, flags=re.M))


def test_runbook_documents_every_health_field():
    runner = Runner(fakeredis.aioredis.FakeRedis(), [], KeySource(env={}), FlowsEmitter("", ""),
                    me="r1", usd_per_mtok=2.0)
    assert _table_fields(RUNBOOK.read_text()) == set(runner.health())


def test_runbook_quotes_log_lines_the_service_still_writes():
    text = RUNBOOK.read_text()
    source = "".join(p.read_text() for p in SRC.glob("*.py"))
    quoted = re.findall(r"^- `([^`]+)`:", text, flags=re.M) + re.findall(r"look for `([^`]+)`", text)
    assert quoted
    for line in quoted:
        assert line in source, f"runbooks/signals.md quotes {line!r}, which no signals source writes"
