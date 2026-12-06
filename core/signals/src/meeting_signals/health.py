"""``GET /health`` and ``GET /ready`` without a web framework: one line of JSON each.

``/health`` is liveness only. ``/ready`` answers 503 while the redis the service reads and leases
from does not answer, so an orchestrator holds a rollout on a replica that could score nothing;
liveness stays green then, so a redis outage never restarts the pod."""
from __future__ import annotations

import asyncio
import json
from typing import Awaitable, Callable, Optional

#: the longest a redis answer is waited for before the replica is called unready
READY_TIMEOUT_S = 3


async def serve(port: int, snapshot: Callable[[], dict],
                ready: Optional[Callable[[], Awaitable[object]]] = None) -> asyncio.base_events.Server:
    async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            request = await asyncio.wait_for(reader.readline(), timeout=5)
            path = request.decode("latin-1").split(" ")[1] if request.count(b" ") >= 2 else ""
            route = path.split("?")[0]
            if route == "/health":
                status, body = "200 OK", json.dumps(snapshot()).encode()
            elif route == "/ready" and ready is not None:
                try:
                    await asyncio.wait_for(ready(), timeout=READY_TIMEOUT_S)
                    status, body = "200 OK", json.dumps({"status": "ok", "service": "signals"}).encode()
                except Exception:  # noqa: BLE001 - any failure means unready, never a crashed probe
                    status = "503 Service Unavailable"
                    body = json.dumps({"status": "unavailable", "reason": "redis_unavailable",
                                       "service": "signals"}).encode()
            else:
                status, body = "404 Not Found", b'{"detail":"not found"}'
            writer.write(f"HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\r\n"
                         "Connection: close\r\n\r\n".encode() + body)
            await writer.drain()
        except (asyncio.TimeoutError, ConnectionError, IndexError):
            pass
        finally:
            writer.close()

    return await asyncio.start_server(handle, "0.0.0.0", port)
