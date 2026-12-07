"""The flows emitter's outcomes, and the counters /health reads from it: a wake flows-api took but
that woke nobody is counted as dropped, and a send that will be retried is counted as a retry."""
import asyncio

import httpx

from meeting_signals.keys import KeySource
from meeting_signals.runner import Runner
from meeting_signals.wake import DELIVERED, RETRY, FlowsEmitter


def emitter(response):
    return FlowsEmitter("http://flows", "s", transport=httpx.MockTransport(lambda req: response))


def emit(e):
    return asyncio.run(e.emit("meeting.signal", "17", {"buffer": []}))


def test_an_admitted_wake_is_neither_dropped_nor_retried():
    e = emitter(httpx.Response(202, json={"reactions_created": 1}))
    assert emit(e) == DELIVERED
    assert (e.dropped, e.retried) == (0, 0)


def test_wakes_that_wake_nobody_are_counted_as_dropped():
    refused = emitter(httpx.Response(400, json={"detail": {"refused": "invalid_signal"}}))
    no_flow = emitter(httpx.Response(202, json={"refused": ["no_flow_reacts"]}))
    unset = FlowsEmitter("", "s")
    for e in (refused, no_flow, unset):
        assert emit(e) == DELIVERED and emit(e) == DELIVERED
        assert (e.dropped, e.retried) == (2, 0)


def test_sends_that_will_be_resent_are_counted_as_retries():
    def down(req):
        raise httpx.ConnectError("refused", request=req)
    unreachable = FlowsEmitter("http://flows", "s", transport=httpx.MockTransport(down))
    unavailable = emitter(httpx.Response(503))
    for e in (unreachable, unavailable):
        assert emit(e) == RETRY
        assert (e.dropped, e.retried) == (0, 1)


def test_health_reports_dropped_wakes_and_retries():
    e = emitter(httpx.Response(400, json={}))
    emit(e)
    health = Runner(None, [], KeySource(env={}), e, me="A", usd_per_mtok=2.0).health()
    assert health["wakes_dropped"] == 1 and health["wake_retries"] == 0
    assert "wakes_sent" in health and "lines_scored" in health
