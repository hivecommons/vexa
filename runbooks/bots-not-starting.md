# Runbook: meeting bots do not start

Use this when `POST /bots` fails, or succeeds and the meeting then stays at `requested` with no bot.
For a bot that started and could not get into the meeting, read
`docs/docs/troubleshooting.mdx` ("Bot won't join the meeting") instead.

## 1. Read what `POST /bots` answered

| answer | what happened | go to |
|---|---|---|
| 201, meeting stays `requested` | the runtime accepted the workload, or did not answer in time, and no bot has reported in | the Pod is `Pending` |
| 409 | an active meeting already exists for this native meeting id, the stored authenticated session is busy with another meeting, or the meeting was stopped and cannot be continued | stop the existing meeting (below) before sending again; a stopped meeting takes a fresh `POST /bots` without `continue_meeting` |
| 429 | the user is at `max_concurrent_bots`, counting every meeting still at `requested`, `joining`, `awaiting_admission` or `active` | stop a stuck meeting (below), or raise the cap |
| 502 | the workload could not be started; the meeting is marked `failed` with the reason | a spawn was refused |
| 503 | the service refused the spawn before creating anything: transcription is unconfigured or its backend is unhealthy, the authenticated-session storage is misconfigured, or the service authority is unavailable | read the `detail`; for transcription and authenticated-session refusals it says what to fix. `service_authority_unavailable` names no setting: check that the service authority (`VEXA_SERVICE_AUTHORITY_CONFIG`) is reachable and answering |

## 2. Diagnose

```bash
# Kubernetes
kubectl -n vexa get pods -l runtime.managed=true
kubectl -n vexa logs deploy/vexa-vexa-runtime
kubectl -n vexa logs deploy/vexa-vexa-meeting-api
kubectl -n vexa exec deploy/vexa-vexa-runtime -- \
  python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8090/health').read().decode())"
# Docker compose
make -C deploy/compose logs
```

The runtime's `/health` answers 503 when it cannot read its workload store. A 200 does not mean a
bot can start: it creates nothing. `capabilities.bot_spawn` says whether a bot image is configured.

### The Pod is `Pending` or cannot pull its image

Kubernetes accepted the Pod, so the runtime reports it `running` and no error is logged. Nothing
times this out: the meeting stays `requested` and keeps counting against the user's cap. Read the
cause in the Pod's events:

```bash
kubectl -n vexa describe pod <bot-pod>
```

`FailedScheduling` means no node has room or matches the Pod's placement rules. `ErrImagePull` or
`ImagePullBackOff` means the bot image tag is wrong or the node cannot pull it. Fix the cause, then
stop each stuck meeting so its Pod is removed and its slot is freed, and send the bot again:

```bash
curl -X DELETE -H "X-API-Key: <user-api-key>" <gateway-url>/bots/<platform>/<native-meeting-id>
```

The meeting turns `failed` when the runtime reports the Pod destroyed. If that report is lost, a
sweep does it after the lobby budget (`VEXA_LOBBY_BUDGET_S`) plus a minute.

### A spawn was refused

- `workload_spawn_failed` in the runtime log: the backend refused to create the workload, and
  `fields.error` carries its message. On Kubernetes it is the `kubectl` error, for example an
  exceeded `ResourceQuota` or a missing RBAC permission. On compose see
  `docs/docs/troubleshooting.mdx` ("Containers don't spawn").
- `bot_spawn_failed` in the meeting-api log: the same failure seen from the caller;
  `fields.reason` carries the status and reason the runtime returned.
- `bot_spawn_outcome_unknown` in the meeting-api log: the runtime did not answer. `POST /bots` still
  succeeds, and the bot may or may not come up. Check the runtime Pod, then look for the bot Pod.

## 3. Verify

Start one test bot. Its Pod reaches `Running`, the meeting leaves `requested`, and a transcript
segment arrives.

## 4. After the incident

If a release caused it, follow `runbooks/rollback.md`. Copy `runbooks/postmortem-template.md` into
the incident record and fill it in.
