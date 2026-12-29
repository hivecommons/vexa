"""runbooks/webhooks-not-delivered.md quotes the retry schedule, the Redis keys and the dead-letter
reasons. A change to any of them sends the operator to a list that is empty or a wait that is wrong."""
from __future__ import annotations

import re
from pathlib import Path

from meeting_api.webhooks import retry, system

RUNBOOK = Path(__file__).resolve().parents[5] / "runbooks" / "webhooks-not-delivered.md"
TEXT = RUNBOOK.read_text()


def test_runbook_names_the_redis_keys():
    for key in (retry.RETRY_QUEUE_KEY, retry.PROCESSING_KEY, retry.DEAD_LETTER_KEY,
                system.SYSTEM_RETRY_QUEUE_KEY, system.SYSTEM_PROCESSING_KEY,
                system.SYSTEM_DEAD_LETTER_KEY):
        assert f"`{key}`" in TEXT or key in TEXT, key


def test_runbook_states_the_retry_schedule_and_limits():
    assert retry.BACKOFF_SCHEDULE == [60, 300, 1800, 7200]
    assert "1 minute, 5 minutes, 30 minutes and 2 hours" in TEXT
    assert sum(retry.BACKOFF_SCHEDULE) == 9360  # 2 h 36 min
    assert "2 hours 36 minutes" in TEXT
    assert retry.MAX_AGE_SECONDS == 86400 and "24 hours" in TEXT
    assert retry.DEAD_LETTER_MAX == 1000 and "1000" in TEXT
    assert retry.DEFAULT_LEASE_SECONDS == 60 and "60 seconds" in TEXT


def test_runbook_lists_every_dead_letter_reason():
    source = Path(retry.__file__).read_text()
    reasons = set(re.findall(r'reason="([a-z_]+)"', source))
    assert reasons == {"max_age_exceeded", "rejected", "schedule_exhausted"}
    for reason in reasons:
        assert f"`{reason}`" in TEXT, reason


def test_runbook_names_the_logged_event_and_drain_interval():
    assert '"webhook_dead_lettered"' in Path(retry.__file__).read_text()
    assert "`webhook_dead_lettered`" in TEXT
    main = (Path(retry.__file__).parents[1] / "__main__.py").read_text()
    assert 'os.getenv("WEBHOOK_DRAIN_INTERVAL", "5")' in main
    assert "webhook retry-drain tick failed" in main and "webhook retry-drain tick failed" in TEXT
