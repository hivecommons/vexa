"""The room adapter: the fixed rule tier, the agent's own words as context only, and a room woken
end to end over fakeredis."""
import asyncio
import json

import fakeredis
import httpx
import pytest

from meeting_signals import policy as policies

from meeting_signals.chat_feed import ChatBriefReader, ChatFeed, parse, stream
from meeting_signals.keys import KeySource
from meeting_signals.runner import Runner
from meeting_signals.wake import FlowsEmitter
from conftest import keyword_model

S = "pchat-1"
OWNER = "17"
MODEL = {"adapter": "openai-compatible", "route": "m", "base_url": "http://m/v1", "secret_ref": "none"}


def msg(i, text, kind="person", name="Ana", reply_kind=None, agent_name="Vexa"):
    p = {"message_id": f"m-{i}", "session": S, "subject": OWNER, "author": {"kind": kind, "id": name.lower(), "name": name},
         "text": text, "at": 1760000000.0 + i, "agent_name": agent_name}
    if reply_kind:
        p["reply_to"] = {"message_id": "m-0", "author_kind": reply_kind}
    return {"payload": json.dumps(p)}


def mode(fields, prev=None):
    return parse("1-0", fields, json.loads(prev["payload"]) if prev else None).mode


def test_the_fixed_rule_tier():
    assert mode(msg(1, "@vexa can you check this")) == "addressed"
    assert mode(msg(1, "ask Juno about it", agent_name="Juno")) == "addressed"
    assert mode(msg(1, "fine", reply_kind="agent")) == "addressed"
    assert mode(msg(2, "and the dates?"), prev=msg(1, "Here is the plan.", kind="agent", name="Vexa")) == "addressed"
    assert mode(msg(2, "and the dates?"), prev=msg(1, "Here is the plan.")) == "score"
    assert mode(msg(1, "the vexation is real")) == "score"
    assert mode(msg(1, "Here is the plan.", kind="agent", name="Vexa")) == "context"


def agent():
    def handler(req):
        assert req.url.path == f"/internal/chats/{S}/listen" and req.url.params["subject"] == OWNER
        return httpx.Response(200, json={"brief": {"labels": [{"name": "decision", "wake": True}]}, "version": 1,
                                         "chat_session": S, "subject": OWNER,
                                         "policy": {"transcript_signals": "on", "model_signals": MODEL}})
    return httpx.MockTransport(handler)


def test_a_room_is_discovered_and_woken_and_the_agents_words_are_never_buffered():
    async def go():
        r = fakeredis.FakeAsyncRedis(decode_responses=True)
        calls, sent = [], []

        def flows(req):
            sent.append(json.loads(req.content))
            return httpx.Response(202, json={})
        src = ChatFeed(r, ChatBriefReader("http://agent", "s", transport=agent()), consumer="A")
        runner = Runner(r, [src], KeySource(env={}), FlowsEmitter("http://flows", "s", transport=httpx.MockTransport(flows)),
                        me="A", usd_per_mtok=2.0, model_transport=keyword_model(calls))
        await r.xadd(stream(S), msg(1, "morning all"))
        await runner.discover_once()
        await runner.supervise_once()
        task = runner.tasks[f"chat:{S}"]
        for _ in range(100):
            if calls:
                break
            await asyncio.sleep(0.05)
        await r.xadd(stream(S), msg(2, "Here is the plan.", kind="agent", name="Vexa"))
        await r.xadd(stream(S), msg(3, "and when do we start?", name="Bo"))
        for _ in range(100):
            if sent:
                break
            await asyncio.sleep(0.05)
        task.cancel()
        return calls, sent
    calls, sent = asyncio.run(go())
    assert calls == ["morning all"]                      # the agent's line and the addressed one: no model call
    d = sent[0]["data"]
    assert sent[0]["subject"] == OWNER and d["source"] == {"kind": "chat", "id": S} and d["session"] == S
    assert d["reason"] == "addressed" and [b["segment_id"] for b in d["buffer"]] == ["m-1", "m-3"]


def refused(req):
    raise httpx.ConnectError("refused", request=req)


@pytest.mark.parametrize("answer", [
    lambda req: httpx.Response(404),
    lambda req: httpx.Response(200, text="<html>"),
    refused,
], ids=["http-error", "not-json", "unreachable"])
def test_a_room_is_not_listened_to_when_its_brief_cannot_be_read_again(answer):
    async def go():
        clock, ok = [0.0], agent()
        down = [False]

        def handler(req):
            return answer(req) if down[0] else ok.handler(req)
        reader = ChatBriefReader("http://agent", "s", transport=httpx.MockTransport(handler), now=lambda: clock[0])
        first = await reader.get(S, OWNER)
        down[0], clock[0] = True, 31.0
        return first, await reader.get(S, OWNER)
    first, second = asyncio.run(go())
    assert first.policy != policies.OFF
    assert second.policy == policies.OFF                 # the last policy that was on is not carried over
    assert second.brief == first.brief


def test_only_a_room_with_a_new_message_is_reported_again():
    async def go():
        clock = [0.0]
        r = fakeredis.FakeAsyncRedis(decode_responses=True)
        src = ChatFeed(r, ChatBriefReader("", ""), consumer="A", now=lambda: clock[0])
        await r.xadd(stream(S), msg(1, "morning"), id="1000-0")
        seen = [[a.id for a in await src.discover()]]
        clock[0] = 6.0
        seen.append([a.id for a in await src.discover()])
        await r.xadd(stream(S), msg(2, "still here"), id="2000-0")
        clock[0] = 12.0
        seen.append([a.id for a in await src.discover()])
        return seen
    assert asyncio.run(go()) == [[S], [], [S]]


def test_a_room_can_be_opened_twice_and_a_missing_one_is_not_created():
    async def go():
        r = fakeredis.FakeAsyncRedis(decode_responses=True)
        src = ChatFeed(r, ChatBriefReader("", ""), consumer="A")
        missing = await src.open(S, 5000)
        created = await r.exists(stream(S))
        await r.xadd(stream(S), msg(1, "morning"), id="5000-0")
        return missing, created, await src.open(S, 5000), await src.open(S, 5000)
    assert asyncio.run(go()) == (False, 0, True, True)
