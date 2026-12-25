# Runbook: transcript signals is not waking agents

Use this when transcript signals is switched on (`_global/POLICIES.md` says
`transcript_signals: on` and names a `model_signals`) and agents are not woken by what is said in
meetings or rooms, or a signals replica is not Ready. What signals does and how to switch it on is in
`docs/docs/transcript-signals.mdx`.

Signals serves two probes on `SIGNALS_PORT` (default 8310):

- `GET /ready` answers 503 with `"reason": "redis_unavailable"` while redis does not answer within
  3 seconds. Helm points the readiness probe here, so a redis outage holds a rollout and takes the
  replica out of service without restarting it.
- `GET /health` is liveness only: it answers 200 whenever the process is up, so a 200 here does not
  mean wakes are reaching anyone. Read its counters instead.

## 1. Read `/health`

```bash
# Kubernetes
kubectl -n vexa exec deploy/vexa-vexa-signals -- \
  python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8310/health').read().decode())"
# Docker compose (profile `signals`)
docker compose -f deploy/compose/docker-compose.yml exec signals \
  python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8310/health').read().decode())"
```

Every counter is per replica and resets when the process restarts. Read two samples a few minutes
apart and compare.

| field | what it counts | look at it when |
|---|---|---|
| `status` | always `ok` while the process serves | never on its own |
| `instance` | this replica's lease name (`SIGNALS_INSTANCE`, or host plus a random suffix) | matching logs to a replica |
| `sources` | the meetings and rooms this replica holds the lease for | it is empty during live meetings |
| `lines_scored` | lines the signal model scored | it stays flat during live meetings |
| `lines_unscored` | lines buffered without a score, counted by reason: `no_model` (no usable model key), `model_refused` (the model rejected the call or its answer was unusable), `wakes_cap`, `cost_cap` | `no_model` or `model_refused` rises |
| `model_retries` | batches not scored because the signal model did not answer, or answered 429 or 5xx; each is retried after a backoff | it keeps rising |
| `wakes_sent` | wakes flows-api took off signals' hands, including the ones counted in `wakes_dropped` | never on its own |
| `wakes_dropped` | wakes that woke nobody: flows-api unset, refused with HTTP 400, or no flow reacts | it rises with `wakes_sent` |
| `wake_retries` | sends that will be tried again: flows-api did not answer, or answered other than 2xx or 400 | it keeps rising |

## 2. Diagnose

### The pod is not Ready, or `sources` stays empty

`/ready` is failing: signals cannot reach redis, so it reads no feed and holds no lease. Check
`REDIS_URL` and that redis itself is up. Liveness stays green on purpose; do not restart the pod to
fix it.

### `lines_scored` stays flat while meetings are live

Either the policy is off, signals has no model key, the model refuses the call, or the model does not
answer (then `model_retries` rises; see below). `lines_unscored` tells the middle two apart:
`no_model` is a missing key, `model_refused` is a model that rejected the call (look for
`model call refused` in the logs; the reason follows it — `HTTP 404` is a wrong model or
endpoint, `endpoint refused` a base URL the guard would not allow, and anything else names
what was unusable about the answer). In the logs (`kubectl -n vexa logs
deploy/vexa-vexa-signals`, or `make -C deploy/compose logs`) look for `signal model has no key`.
Check `_global/POLICIES.md` names `transcript_signals: on` and a `model_signals`, and that the key was
put in the credential broker (`python -m credential_broker.signals_key put <name>` in that
container). A model base URL on an internal host must be listed in `VEXA_SIGNALS_MODEL_ALLOW`.

### `model_retries` keeps rising

The signal model is unreachable or overloaded, so `lines_scored` stays flat even with the policy on
and a key in the broker. In the logs look for `signal model unavailable`; the reason after it is the
connection error or the HTTP status. Check the provider's status and that the `model_signals` base
URL is reachable from the pod. Lines wait unscored and are scored once the model answers again.

### `wakes_dropped` rises

Find which of three causes it is in the logs:

- `VEXA_FLOWS_API_URL is unset (no-flows profile)`: this deployment has no flows-api. On helm,
  set `flows.enabled` or `signals.flowsApiUrl`.
- `refused by flows-api (HTTP 400`: flows-api rejects the wake body. This is a contract mismatch
  between the signals and flows-api images; check both run the same release tag.
- `no flow reacts to`: the company retired its `_global` `meeting_signal` flow. This is a company
  decision, not a fault; restore the flow only if the company wants wakes back.

### `wake_retries` keeps rising

flows-api is not answering, or answers 5xx. Signals reaches it through the gateway's service door
(`/to-flows`), so check the gateway and flows-api health. The pending wake is kept and sent again,
but one that waits long may reach the agent after the moment has passed.

### The pod does not start

Signals refuses to boot on a bad configuration and the last log line names it:

- `SIGNALS_USD_PER_MTOK must be a finite number above 0`: fix or unset `SIGNALS_USD_PER_MTOK`
  (unset uses the default price).
- A `VEXA_SIGNALS_MODEL_ALLOW` entry it cannot parse: the message names the entry.
- A missing required setting from the config preflight: the message names every missing key at once.

## 3. Verify

- `/ready` answers 200 on every replica, and `kubectl -n vexa get deploy vexa-vexa-signals` shows it
  Ready.
- During a live meeting with a brief, `lines_scored` rises, and `wakes_sent` rises faster than
  `wakes_dropped` once something the brief asks about is said.

## 4. After the incident

If a release caused it, follow `runbooks/rollback.md`. Copy `runbooks/postmortem-template.md` into
the incident record and fill it in.
