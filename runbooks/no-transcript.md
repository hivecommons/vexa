# Runbook: a bot is in the meeting and no transcript arrives

Use this when a meeting is `active`, the bot is in the call, and no transcript segments appear, or
they stop partway. For a bot that never joined, read `runbooks/bots-not-starting.md` or
`docs/docs/troubleshooting.mdx` ("Bot won't join the meeting"). Each case below is explained in more
detail in `docs/docs/troubleshooting.mdx` ("Bot joins but there's no transcript" and "Transcript
covers only part of the meeting").

## 1. Was the bot asked to transcribe?

```bash
curl -H "X-API-Key: <user-api-key>" <gateway-url>/meetings/<id>
```

`data.transcribe_enabled: false` means the bot was spawned capture-only. No STT request is ever made
and nothing is logged as an error. If that was not intended, stop the meeting and send
`POST /bots` again with `{"transcribe_enabled": true}`. If every bot comes up capture-only,
`TRANSCRIBE_ENABLED` is set to a false value in the deployment; an empty value means `true`, but a
trailing comment on that line does not (keep comments on their own line).

## 2. Is the transcription backend set and working?

`POST /bots` refuses with 503 before creating a meeting when no backend is configured, or when the
configured one was last probed as rejected (wrong URL or token). So a bot that did start normally
means the backend was configured at spawn time. It does not mean it is up now: an unreachable
backend is not refused at spawn, because the bot retries.

- Check `TRANSCRIPTION_SERVICE_URL` and `TRANSCRIPTION_SERVICE_TOKEN` on meeting-api.
- Re-probe the backend now instead of waiting for the cached verdict: `GET /health?force=1` on
  meeting-api.
- A backend set in Settings is a different endpoint from the environment one. The environment
  backend's health does not decide it.

## 3. Read the bot's log

The bot writes a `[COVERAGE]` line every minute and when it leaves:

```text
captured=…s submitted=…s transcribed=…s (…% of captured) no_speech=…s short=…s dropped=…s
```

| What the log shows | What it means | What to do |
|---|---|---|
| `captured` stays 0 | the bot hears no audio | the problem is in the meeting, not in STT: check the bot was admitted and is not alone in the call |
| `captured` rises, `submitted` stays 0 | audio is held back by the bot | look for `[AUDIO-DROPPED]` and its reason |
| `submitted` rises, `transcribed` stays flat | the backend is not answering or answers nothing | read the `[TranscriptionClient]` lines below |
| `[TranscriptionClient] [STT-TIMEOUT] request … exceeded …ms on attempt n/4` | a request outlived its own timeout, which is sized to its audio: 3 s per second of audio plus upload time, at least 30 s and at most `BOT_STT_TIMEOUT_SEC` (default 90 s); a remote STT can take 15 to 30 s for a few seconds of audio | if the logged limit equals `BOT_STT_TIMEOUT_SEC`, raise it; otherwise move to a faster backend |
| `[TranscriptionClient] [STT-OVERLOAD]` or `[SttGate] [BREAKER-OPEN]` | the backend answered 429, 503 or a 5xx; the bot pauses and resends in order | fix the backend's capacity. Nothing is lost unless a speaker's held audio passes 300 s, which logs `[AUDIO-DROPPED]` with the missing time range |
| `[SpeakerStreams] [FILTERED] Hallucination` | the STT answered near-silence and the line was filtered | nothing: this is not missing speech |
| `no_speech` or `short` high, the rest healthy | silence, or turns under a second that are not sent (`BOT_SPEAKER_MIN_FINAL_AUDIO_SEC`) | nothing |

Segments arrive as drafts (`completed: false`) and then confirmed (`completed: true`). A short delay
between the two is normal.

## 4. Segments exist but the live feed is empty

The transcript relay in the control plane reports its own health:

```bash
curl -H "X-API-Key: <user-api-key>" <gateway-url>/agent/meeting/relay-health
```

`native_resolve: {"ok": false, "kind": "unauthorized"}` means `VEXA_BOT_API_KEY` is stale and the
relay cannot resolve meetings. Other kinds are `payment_required`, `rate_limited`, `bad_request`
and `unavailable`, mapped from the HTTP status. The control-plane log carries
`RELAY FAULT [native_resolve]` for the first two occurrences and then every 30th. Replace the key,
then confirm the next read shows `ok: true` (the log says `RELAY RECOVERED`).
`ingest.last_segment_at` and `ingest.segments` show whether segments are reaching the relay at all.

## 5. Verify

Start one test bot in a meeting where someone speaks. `transcribed` rises in `[COVERAGE]`, confirmed
segments appear on `GET /transcripts/<platform>/<native-meeting-id>`, and `relay-health` reads
`ok: true` for both stages.

## 6. After the incident

If a release caused it, follow `runbooks/rollback.md`. Copy `runbooks/postmortem-template.md` into
the incident record and fill it in.
