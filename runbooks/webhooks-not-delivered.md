# Runbook: webhooks are not reaching the receiver

Use this when a user says a meeting event (for example `meeting.completed`) never arrived at their
`webhook_url`, or when the log shows `webhook_dead_lettered`.

## 1. How a delivery is decided

meeting-api sends each event once, inline. What happens next depends on the answer:

| answer from the receiver | result |
|---|---|
| 2xx | delivered |
| 5xx, 429, a timeout or a connection error | queued in Redis for retry |
| any other 4xx | not retried; the sync send reports `failed` and nothing is stored |
| the URL fails the SSRF guard (private or internal target) | `blocked` before any request is made; nothing is queued |
| the event is not in the user's `webhook_events` | `suppressed`; nothing is sent |

A queued delivery is retried by a sweep that runs every `WEBHOOK_DRAIN_INTERVAL` seconds (default 5).
The waits between attempts are 1 minute, 5 minutes, 30 minutes and 2 hours, so a receiver that is
down for longer than about 2 hours 36 minutes loses the event to the dead-letter list. An entry
older than 24 hours is dead-lettered without a send.

## 2. Find out where the event stopped

```bash
# Kubernetes
kubectl -n vexa exec deploy/vexa-vexa-redis -- redis-cli -a "$REDIS_PASSWORD" LLEN webhook:retry_queue
kubectl -n vexa exec deploy/vexa-vexa-redis -- redis-cli -a "$REDIS_PASSWORD" LLEN webhook:retry_processing
kubectl -n vexa exec deploy/vexa-vexa-redis -- redis-cli -a "$REDIS_PASSWORD" LRANGE webhook:dead_letter -5 -1
kubectl -n vexa logs deploy/vexa-vexa-meeting-api | grep webhook_dead_lettered
# Docker compose
make -C deploy/compose logs
```

Adjust the Redis deployment name and password to your install. Operator-owned system webhooks use the
same lists under `webhook:system:retry_queue`, `webhook:system:retry_processing` and
`webhook:system:dead_letter`.

- A growing `webhook:retry_queue` means the receiver is failing or the drain is not running. Check the
  receiver first, then the meeting-api log for `webhook retry-drain tick failed`.
- A `webhook:retry_processing` entry that does not clear is reclaimed after 60 seconds, and the event
  may be sent twice. Receivers dedupe on `event_id`.
- Empty queue and empty dead-letter list: the event was suppressed, blocked or rejected on the first
  send. Check the user's `webhook_events` and that the URL is a public address.

## 3. Read the dead-letter record

`webhook_dead_lettered` carries `target_host`, `label`, `attempts`, `last_status_code` and
`last_error`. `reason` says why:

| reason | meaning | fix |
|---|---|---|
| `schedule_exhausted` | every retry got a 5xx, 429 or transport error | repair the receiver, then replay (below) |
| `rejected` | the receiver answered a 4xx other than 429 on a retry | the receiver refused the payload or its signature; check its secret and URL |
| `max_age_exceeded` | the entry sat in the queue for more than 24 hours | find out why the drain was not running |

The list keeps only the most recent 1000 records.

## 4. Replay

The service does not replay dead-letter records. Each record holds the `url` and the full `payload`
envelope; read it with `LRANGE webhook:dead_letter 0 -1` and POST the envelope to the receiver,
signed as the receiver expects, or ask the user to fetch the meeting through the API.

If a release caused the failures, follow `runbooks/rollback.md`. Copy `runbooks/postmortem-template.md`
into the incident record and fill it in.
