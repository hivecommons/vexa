"""runbooks/rollback.md confirms user impact and recovery from the gateway. /health is liveness only,
so the runbook also has to name a route that fails when the services behind the gateway do."""
from pathlib import Path

from test_proxy import AUTH, UnavailableAuthorizer, _client

RUNBOOK = Path(__file__).resolve().parents[5] / "runbooks" / "rollback.md"


def test_runbook_checks_a_route_that_fails_when_sign_in_is_down():
    client, _ = _client(authorizer=UnavailableAuthorizer())
    assert client.get("/health").status_code == 200
    assert client.get("/bots/status", headers=AUTH).status_code == 503
    assert "<gateway-url>/bots/status" in RUNBOOK.read_text()


def test_runbook_sends_a_0_13_rollback_to_the_upgrade_guide():
    """`helm rollback` alone restores the 0.12 Secrets over a database that has a new password."""
    link = "../docs/docs/upgrade-from-0-12.mdx#rollback"
    assert link in RUNBOOK.read_text().split("## 1.")[0]
    guide = RUNBOOK.parent / link.split("#")[0]
    assert "\n## Rollback\n" in guide.read_text()
