"""gate:health — admin-api exposes a conforming liveness /health.

A pure liveness probe (process-up): no DB dependency, so it returns 200 without a live
Postgres. Readiness (DB reachable) is the separate /ready probe, tested below.
"""
from fastapi.testclient import TestClient

from admin_api.app.main import create_app


def test_health_ok():
    client = TestClient(create_app())
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["service"] == "admin-api"


def test_ready_ok_when_database_answers(monkeypatch):
    from admin_api.app import db as db_mod

    class _Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def execute(self, _stmt):
            return None

    monkeypatch.setattr(db_mod, "session", lambda: _Session())
    r = TestClient(create_app()).get("/ready")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "service": "admin-api"}


def test_ready_503_when_database_down(monkeypatch):
    from admin_api.app import db as db_mod

    def _down():
        raise RuntimeError("database unreachable")

    monkeypatch.setattr(db_mod, "session", _down)
    client = TestClient(create_app())
    r = client.get("/ready")
    assert r.status_code == 503
    assert r.json()["reason"] == "database_unavailable"
    assert client.get("/health").status_code == 200
