import asyncio
import json

from meeting_signals.health import serve


def test_health_answers_json():
    async def go():
        server = await serve(0, lambda: {"status": "ok", "sources": []})
        port = server.sockets[0].getsockname()[1]
        r, w = await asyncio.open_connection("127.0.0.1", port)
        w.write(b"GET /health HTTP/1.1\r\nHost: x\r\n\r\n")
        raw = await r.read()
        server.close()
        return raw

    raw = asyncio.run(go())
    head, _, body = raw.partition(b"\r\n\r\n")
    assert head.startswith(b"HTTP/1.1 200") and json.loads(body)["status"] == "ok"


def _get(path, ready):
    async def go():
        server = await serve(0, lambda: {"status": "ok"}, ready)
        port = server.sockets[0].getsockname()[1]
        r, w = await asyncio.open_connection("127.0.0.1", port)
        w.write(f"GET {path} HTTP/1.1\r\nHost: x\r\n\r\n".encode())
        raw = await r.read()
        server.close()
        return raw

    head, _, body = asyncio.run(go()).partition(b"\r\n\r\n")
    return head, json.loads(body)


def test_ready_is_ok_while_redis_answers():
    async def ping():
        return True

    head, body = _get("/ready", ping)
    assert head.startswith(b"HTTP/1.1 200") and body["status"] == "ok"


def test_ready_is_503_while_redis_does_not_answer_and_health_stays_green():
    async def down():
        raise ConnectionError("redis is down")

    head, body = _get("/ready", down)
    assert head.startswith(b"HTTP/1.1 503") and body["reason"] == "redis_unavailable"
    head, body = _get("/health", down)
    assert head.startswith(b"HTTP/1.1 200")


def test_ready_is_503_when_redis_hangs(monkeypatch):
    from meeting_signals import health

    monkeypatch.setattr(health, "READY_TIMEOUT_S", 0.05)

    async def hang():
        await asyncio.sleep(5)

    head, _ = _get("/ready", hang)
    assert head.startswith(b"HTTP/1.1 503")
