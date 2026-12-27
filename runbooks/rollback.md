# Runbook: roll back a bad release

Use this when a deploy of a new image tag breaks meeting bots, transcription, or the API
front door, and the fastest safe mitigation is to return to the previous tag.

## Why a rollback is safe to try

The schema is converged by `ensure_schema()` on boot, which is additive and never drops
(`core/identity/services/admin-api/src/admin_api/schema/README.md`). An older image therefore
still finds every table and column it knows. The exception is a data pass recorded in a
`MIGRATION-*.md` next to that README: read the one for the release you are leaving before you
roll back, and do not assume a data pass is reversible.

**Leaving 0.13 for 0.12.x is different.** Do not use the commands in step 2. Follow the
[Rollback section of the 0.12 to 0.13 upgrade guide](../docs/docs/upgrade-from-0-12.mdx#rollback).
On Kubernetes, `helm rollback` alone restores the 0.12 Secrets, and if the upgrade rotated the
database password the services can then no longer sign in to the database. That section also covers
the flows to set to `draft` first, chats, routines, meetings in progress and the order to roll
services in.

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
