"""runbooks/bots-not-starting.md tells an operator which log event names each cause, and that a Pod
stuck `Pending` reads as `running` to the runtime. A renamed event, or a `K8sBackend` that stops
mapping `Pending` to `running`, sends the operator looking for something that is not there."""
from __future__ import annotations

import json
import re
from pathlib import Path

from runtime_kernel import Runtime, k8s_backend
from runtime_kernel.k8s_backend import K8sBackend
from runtime_kernel.models import RuntimeState, WorkloadSpec
from runtime_kernel.profiles import Profile, Runnable

CORE = Path(__file__).resolve().parents[2]
RUNBOOK = CORE.parent / "runbooks" / "bots-not-starting.md"
SOURCES = (CORE / "runtime" / "src", CORE / "meetings" / "services" / "meeting-api" / "src")


def test_runbook_quotes_log_events_the_services_still_write():
    events = re.findall(r"^- `([a-z_]+)` in the", RUNBOOK.read_text(), flags=re.M)
    assert events
    source = "".join(p.read_text() for root in SOURCES for p in root.rglob("*.py"))
    for event in events:
        assert f'"{event}"' in source, f"the runbook quotes {event!r}, which nothing writes"


def test_a_pending_pod_reads_as_running(monkeypatch):
    def kubectl(*args, check=True, stdin=None):
        class Result:
            returncode, stderr = 0, ""
            stdout = json.dumps({"status": {"phase": "Pending"}})

        return Result()

    monkeypatch.setattr(k8s_backend, "_kubectl", kubectl)
    runtime = Runtime(backend=K8sBackend(),
                      profiles={"bot": Profile(name="bot", runnable=Runnable(image="bot:tag"))})
    runtime.create(WorkloadSpec(workloadId="m1", profile="bot", env={}))
    assert runtime.get("m1").state == RuntimeState.running
    assert "the runtime reports it `running`" in RUNBOOK.read_text()
