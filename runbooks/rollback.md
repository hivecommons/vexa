# Runbook: roll back a bad release

Use this when a deploy of a new image tag breaks meeting bots, transcription, or the API
front door, and the fastest safe mitigation is to return to the previous tag.

## Why a rollback is safe to try

The schema is converged by `ensure_schema()` on boot, which is additive and never drops
(`core/identity/services/admin-api/src/admin_api/schema/README.md`). An older image therefore
still finds every table and column it knows. The exception is a data pass recorded in a
`MIGRATION-*.md` next to that README: read the one for the release you are leaving before you
roll back, and do not assume a data pass is reversible.

**Leaving 0.13 for 0.12.x is different.** Do not use the commands in step 2. Follow
[Leaving 0.13 for 0.12.x](#leaving-013-for-012x) at the end of this page. On Kubernetes, `helm rollback`
alone restores the 0.12 Secrets, and if the upgrade rotated the database password the services can then no
longer sign in to the database.

## 1. Confirm the impact

- Gateway: `curl -sf <gateway-url>/health` must return success. A failure here is user-visible, but
  success only says the gateway process is up: it calls nothing behind it.
- API path: `curl -sSf -H "X-API-Key: <user-api-key>" <gateway-url>/bots/status` must return success.
  It goes through the gateway, admin-api, meeting-api and the database. Use a user key with the `bot`
  or `tx` scope; a 401 or 403 means the key is wrong for this check, while a 5xx or a timeout is
  user-visible.
- Note the bad tag and the last known good tag (`YYMMDD-HHMM`, or the `vX.Y.Z` of the release).
  `releases/` holds the frozen records per release.

## 2. Roll back

### Kubernetes (helm)

```bash
helm history vexa -n vexa
helm rollback vexa <last-good-revision> -n vexa --wait --timeout 10m
kubectl -n vexa rollout status deploy/vexa-vexa-gateway
```

`helm rollback` restores the previous chart values too, including `global.imageTag`. If the
bad release changed values you want to keep, instead re-run `helm upgrade` with
`--set global.imageTag=<last-good-tag>` and the same values file.

Meeting bots and agent workers are spawned as Pods at dispatch time from the runtime's
configured image. Pods already running keep the old image; new ones use the restored tag.

### Docker compose

```bash
cd deploy/compose
# set IMAGE_TAG=<last-good-tag> in .env (BROWSER_IMAGE follows ${IMAGE_TAG} by default)
make up
```

`make up` pulls the pinned tag, including the spawn-time bot and agent-worker images.

## 3. Verify

- Both checks from step 1 succeed, and every Deployment reports Ready
  (`kubectl -n vexa get deploy`) or every compose service is `healthy` (`make -C deploy/compose ps`).
- Start one test bot and confirm it joins and a transcript segment arrives.
- Check the logs of `admin-api` for schema or boot refusals (`make -C deploy/compose logs` or
  `kubectl -n vexa logs deploy/vexa-vexa-admin-api`).

## 4. After the incident

- Copy `runbooks/postmortem-template.md` into the incident record and fill it in.
- Do not re-promote the bad tag. Fix forward under a new tag.

## Leaving 0.13 for 0.12.x

For images built from this repository, whose version is 0.13. The published upgrade guide goes from 0.12 to
1.0 and has [its own way back](../docs/docs/upgrade-to-1-0.mdx#rollback).

| What | Reversible? |
|---|---|
| Database schema | Yes, with two limits. 0.12.28 runs on the 0.13 database: it ignores the `agent_session*` and `friction_occurrence` tables and the new `flow_version` columns, and a flow it writes takes the `instance` scope. It does not know scopes, so it runs every active flow as an instance flow: before rolling back, list `SELECT scope, name, version FROM flow_version WHERE scope <> 'instance' AND status = 'active'` and set those rows to `status = 'draft'`. |
| Chats | Partly. 0.12 reads chats only from workspaces, so a chat shows the turns it had before the upgrade; turns taken on 0.13 stay in the session store. After `session_migrate --clean` the old files are gone; after `--clean --retire`, run `session_migrate --restore` before starting 0.12. |
| Data written by 0.13 (sign-in settings, provider bindings, connections) | Stays where it is; 0.12 does not use it. Connections are unavailable on 0.12. |
| Rotated passwords and keys | Keep the new values. 0.12 reads the same keys from `.env` and the Helm Secrets. Do not restore the old published defaults. |
| Routines | Partly. 0.12 runs `routines/<name>.md` files, and the conversion removed them from the workspaces. There is no restore command: copy the files you want back from `/workspaces/.routines/retired/<subject>/` on agent-api into each workspace’s `routines/` folder (each copy carries a time stamp in its name; drop it), or restore them from the workspace archive you took before the upgrade. Set the converted person flows to `draft` as above. |
| Meetings in progress | No. A bot started by one version is refused by the other; roll back between meetings. |

To roll back Compose or Lite: check out the 0.12 tag, keep the current `.env` (with
`IMAGE_TAG` set back to the 0.12 tag), and run `make up` or `make lite`.

To roll back Helm, do not use `helm rollback` alone: it restores the 0.12 Secrets, including the
database password `postgres` and the admin key `CHANGE_ME`, while the database now has a new
password. Read the current values first, then run `helm upgrade` with the 0.12 chart and pass them:

```bash
kubectl -n vexa get secret postgres-credentials -o jsonpath='{.data.POSTGRES_PASSWORD}' | base64 -d
kubectl -n vexa get secret <release>-vexa-secrets -o jsonpath='{.data.ADMIN_API_TOKEN}' | base64 -d
# then, from the 0.12 checkout:
helm upgrade vexa deploy/helm/charts/vexa -n vexa -f values-0.12.yaml \
  --set database.password=<value> --set secrets.adminApiToken=<value>
```

**Roll back the services behind the gateway first.** A 0.12 gateway sends the caller's identity
unsigned, and a 0.13 meeting-api or agent-api refuses that with `401`; a 0.13 gateway in front of
0.12 services works. When every Deployment rolls at once, requests that reach a new 0.12 gateway
pod while a 0.13 meeting-api pod still serves get `401` until the last 0.13 pod is gone (about
20 s in our hosted rehearsal). Hold the gateway on 0.13 until the rest is back:

```bash
kubectl -n vexa rollout pause deploy/<release>-vexa-gateway
helm upgrade vexa deploy/helm/charts/vexa -n vexa -f values-0.12.yaml \
  --set database.password=<value> --set secrets.adminApiToken=<value>    # no --wait
kubectl -n vexa rollout status deploy/<release>-vexa-meeting-api
kubectl -n vexa rollout status deploy/<release>-vexa-admin-api
kubectl -n vexa rollout status deploy/<release>-vexa-agent-api          # if agent-api is enabled
kubectl -n vexa rollout resume deploy/<release>-vexa-gateway
kubectl -n vexa rollout status deploy/<release>-vexa-gateway
```

Under Argo CD, put the gateway in a later sync wave than the services
(`gateway.deploymentAnnotations: {argocd.argoproj.io/sync-wave: "1"}`): Argo waits for each wave to
be healthy before it starts the next.

With the in-chart postgres and redis, a version change restarts both, and for about 30 s
authenticated requests get `503` (`auth_unavailable`) in either direction, whatever the order. Use
an external database and Redis where that window matters.

If the database itself is damaged, restore the dump you took before the upgrade.
