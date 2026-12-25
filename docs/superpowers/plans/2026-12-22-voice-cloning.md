# Voice cloning ("My voice") Implementation Plan

> **Status 23 Dec 2026: built, and the design changed.** Not followed task by task: it now also takes an uploaded file, keeps one voice per language (a voice does not cross languages), uses a switch plus a "where to use it" note, and replaces the narrator per scene, with no per-run upload object. What was built is in `backend/video/ARCHITECTURE.md`, "My voice". Kept for its measured facts.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user records a short sample of their own voice once in Settings, and every short they make afterwards (runs, test runs, remakes) is narrated in that voice instead of the preset voice.

**Architecture:** The sample is recorded in the browser, checked and normalised on the server (ffmpeg + Whisper), and stored in Postgres per user. When a run starts and the user has "My voice" switched on, `basicWrapper` hands `basicVoice` a lazy `VoiceReference`: on the first scene it uploads the sample to Pollinations media storage (random unlisted URL), every scene sends that URL as `reference_audio` to `zyphra/zonos3-mini`, and when the run or remake ends the upload is deleted. Everything after the speech call (silence trimming, Whisper word timings, captions, usage) is unchanged.

**Tech Stack:** TypeScript, Next.js route handlers, Drizzle + Postgres (Aiven), ffmpeg, Pollinations (`/v1/audio/speech`, `media.pollinations.ai/upload`), browser `MediaRecorder`, vitest.

**Spec:** none written. This plan is the design. It follows the research and live test of 22 Dec 2026 (see "Facts verified live" below) and these rules from [CLAUDE.md](../../../CLAUDE.md): every DB query scoped by user id, update `backend/video/ARCHITECTURE.md`, update the "Shorts Studio pipeline explorer" artifact, update `docs/DEFERRED.md`, no card inside a card, check UI at 1280 px and 820 px.

## Facts verified live (22 Dec 2026)

- `zyphra/zonos3-mini` is `paid_only: false` (Quest credit). `POST /v1/audio/speech` accepts `reference_audio`: a public HTTP(S) URL. Formats WAV, MP3, FLAC, Ogg, AAC, M4A, WebM. Max 20 MiB, first 60 s used, 5-10 s of clear speech recommended, one reference only.
- Upload: `POST https://media.pollinations.ai/upload` (raw body + `Content-Type`, `Authorization: Bearer`) returns `{ id, url }`. Unlisted, expires after 30 days, `DELETE https://media.pollinations.ai/media/{id}` with the same key removes it (returned `{"deleted":true}`, fetch afterwards 404). Uploads on `gen.pollinations.ai/upload` return 404: it is the media host.
- Both an English and a Hindi sentence came back from one reference, and Whisper (`openai/whisper-large-v3`) read both back word for word with word timings.
- Cost from the usage log: 75 audio tokens for ~5 s English ($0.000375), 152 for ~7 s Hindi ($0.00076), i.e. 15 to 22 tokens per second at $0.000005. `PRICES['zyphra/zonos3-mini'].audio_tokens` is already 0.000005 in `packages/core/src/pricing.ts`.
- Latency: 13 to 28 s per sentence. Scenes are voiced one after another in `packages/pipeline/src/pipeline.ts` (the `for (const scene of scenesOf(script!))` loop), so a 5 to 6 scene short takes roughly 1.5 to 3 minutes longer. Not fixed in this plan (see DEFERRED task).
- Not verified: a reference recorded in one language used for narration in the other. Task 8 checks this by hand.

## Decisions made in this plan (change them before implementing if you disagree)

1. **One voice per user, one switch.** Saved on the user, used by all their channels and test runs. A single on/off toggle in Settings. No per-run checkbox, so `POST /api/runs`, `/api/test-runs` and the remake route do not change. Per-run choice goes to DEFERRED.
2. **Record in the app, no file upload.** The user reads a fixed sentence shown on screen. This makes it hard to clone someone else's voice from existing audio. The server then checks with Whisper that the recording says the sentence.
3. **No silent fallback.** If the cloned voice fails after the client's retries, that short goes to needs attention like any failed voice step. It never quietly switches to a different voice.
4. **Stored in Postgres** (`bytea`, about 100 KB), not on local disk, so it survives a move off this machine and is removed when the account is deleted (`ON DELETE CASCADE`).
5. **Upload once per run or remake, delete at the end.** The 30-day expiry is only the backstop if the process dies.

## Global Constraints

- Every DB query is scoped by user id; there is no auth beyond `currentUserId` from `apps/web/lib/accounts.ts`.
- Cloning uses only `zyphra/zonos3-mini`, only a recording the user made in the app, and only after the consent box is ticked. The consent time is stored.
- The sample bytes and the Pollinations key are never logged and never appear in an API reply other than `GET /api/voice/sample` to the owner.
- Sample limits: 5 to 30 s after normalising, request body at most 2 MiB, stored as mono 24 kHz MP3.
- Voice cost is charged as `audio_tokens` at 22 per second for the cloned voice (existing preset voices keep 25).
- Packages are TypeScript source with `workspace:*` deps; outside libraries come from `catalog:`; no new library is needed.
- Tests: `pnpm --filter @shorts/<pkg> test`, `pnpm typecheck`. DB tests run on Aiven in `<name>_test` databases.
- UI: no bordered card inside a card (use `.sub`), headings with room above rows, check at 1280 px and 820 px wide.
- Hindi text in shell commands: use Git Bash or Node, not Windows Command Prompt.

## Review Focus

1. A recording that is silent, shorter than 5 s, or mostly noise: rejected with a message saying what to do (record again, closer to the mic); nothing stored.
2. A recording of the wrong words (someone else's audio, or a different sentence): rejected when fewer than 60% of the prompt's words are heard.
3. The cloned voice call fails or Pollinations is busy mid-run: the short fails into needs attention, the uploaded sample is still deleted, nothing falls back to the preset voice.
4. The user deletes the voice, turns it off, or deletes the account while a run is going: that run keeps using the bytes it already loaded and finishes; the uploaded copy is deleted at the end; later runs use the preset voice.
5. The browser has no microphone, the user denies permission, or `MediaRecorder` is missing (old Safari): the card says so in words and offers nothing that cannot work.

---

## File structure

| File | Responsibility |
|---|---|
| `packages/db/src/schema.ts` (modify) | `voiceSamples` table |
| `packages/db/migrations/00NN_*.sql` (generated) | Migration for it |
| `packages/db/src/voice.ts` (create) | `saveVoiceSample`, `getVoiceSample`, `setVoiceEnabled`, `deleteVoiceSample` |
| `packages/db/src/voice.test.ts` (create) | DB tests, own test database |
| `backend/video/src/pollinations.ts` (modify) | `speech` takes `referenceAudio`; new `uploadReference`, `deleteUpload` |
| `backend/video/src/voice-reference.ts` (create) | `makeVoiceReference`: lazy upload, one upload per run, `dispose` |
| `backend/video/src/voice-sample.ts` (create) | `VOICE_PROMPTS`, `prepareSample`: normalise, length check, Whisper check |
| `backend/video/src/config.ts`, `basic.ts`, `index.ts` (modify) | Clone model and token rate; `basicVoice` uses a reference when given; exports |
| `apps/web/lib/video.ts` (modify) | `basicWrapper(exploreOn, tempo, voiceOwner?)` attaches the reference and `dispose` |
| `apps/web/lib/runner.ts`, `remake.ts` (modify) | Pass the user id; call `dispose` when done |
| `apps/web/app/api/voice/route.ts`, `voice/sample/route.ts` (create) | HTTP layer |
| `apps/web/app/settings/VoiceCard.tsx` (create), `settings/page.tsx` (modify) | The "My voice" card |
| `docs/pollinations.md`, `backend/video/ARCHITECTURE.md`, `docs/DEFERRED.md`, `.env.example` (modify) | Documentation |
| Claude artifact "Shorts Studio pipeline explorer" | Voice step and model updated |

---

### Task 1: Store a user's voice sample

**Files:**
- Modify: `packages/db/src/schema.ts` (add `voiceSamples` after `users`)
- Create: `packages/db/src/voice.ts`, `packages/db/src/voice.test.ts`
- Modify: `packages/db/src/index.ts` (export `./voice`)
- Generated: `packages/db/migrations/00NN_*.sql` via `pnpm db:generate`

**Interfaces:**
- Produces:
  - table `voiceSamples`: `userId uuid` primary key referencing `users.id` on delete cascade, `audio bytea` (custom type with `data: Uint8Array`), `mime text`, `seconds real`, `lang 'en' | 'hi'`, `enabled boolean default true`, `consentAt timestamptz`, `createdAt timestamptz`.
  - `interface VoiceSample { audio: Uint8Array; mime: string; seconds: number; lang: 'en' | 'hi'; enabled: boolean; consentAt: Date; createdAt: Date }`
  - `saveVoiceSample(db: Db, userId: string, s: { audio: Uint8Array; mime: string; seconds: number; lang: 'en' | 'hi'; consentAt: Date }): Promise<void>` (replaces any earlier sample, sets `enabled` true)
  - `getVoiceSample(db: Db, userId: string): Promise<VoiceSample | undefined>`
  - `setVoiceEnabled(db: Db, userId: string, enabled: boolean): Promise<boolean>` (false when the user has no sample)
  - `deleteVoiceSample(db: Db, userId: string): Promise<void>`

- [ ] **Step 1: Write the failing tests** in `voice.test.ts`, following the setup of `flow.test.ts` (own database `testUrl('_voice')`, `ensureDatabase`, `runMigrations`, truncate `users` in `beforeEach`). Tests:
  - `it('saves a sample and reads the same bytes back')`: `getVoiceSample` returns `audio` equal to `[1,2,3,250,0]` (includes a 0 and a byte over 127), `seconds` 7.5, `lang` 'hi', `enabled` true.
  - `it('replaces the old sample and turns the voice back on')`: save, `setVoiceEnabled(false)`, save again: one row, `enabled` true, new bytes.
  - `it('keeps samples apart per user')`: user B's `getVoiceSample` is `undefined`; B's `deleteVoiceSample` leaves A's sample.
  - `it('setVoiceEnabled is false when there is no sample')`.
  - `it('is removed when the user is deleted')`: `deleteUser` (already exported) then no row remains (`select count(*) from voice_samples` is 0).
- [ ] **Step 2: Run to verify they fail:** `pnpm --filter @shorts/db test voice` → FAIL, `saveVoiceSample` is not exported.
- [ ] **Step 3: Add the `voiceSamples` table** in `schema.ts` with a `customType<{ data: Uint8Array; driverData: Buffer }>` named `bytea` (`dataType: () => 'bytea'`, `toDriver: Buffer.from`, `fromDriver: (b) => new Uint8Array(b)`). Run `pnpm db:generate` and commit the generated SQL unedited.
- [ ] **Step 4: Implement the four functions in `voice.ts`**: `saveVoiceSample` is an upsert on `userId`; every statement has `where userId = $1`. Export from `index.ts`.
- [ ] **Step 5: Run `pnpm --filter @shorts/db test voice` and `pnpm --filter @shorts/db typecheck`** → PASS.
- [ ] **Step 6: Commit**

```bash
git add packages/db
git commit -m "feat(db): store a user's voice sample (bytea, consent time, on/off)"
```

---

### Task 2: Pollinations client: reference voice, upload, delete

**Files:**
- Modify: `backend/video/src/pollinations.ts`
- Test: `backend/video/src/video.test.ts` (add to the `Pollinations client` describe)

**Interfaces:**
- Consumes: the existing `send(what, url, init, timeoutMs)` helper.
- Produces (changes to the `Pollinations` interface; update the test `pol` fake in `video.test.ts` to match):
  - `speech(model: string, voice: string, text: string, o?: { referenceAudio?: string }): Promise<Uint8Array>`: when `referenceAudio` is set the JSON body is `{ model, voice, input, reference_audio }`; without it the body is exactly what it is today.
  - `uploadReference(audio: Uint8Array, mime: string): Promise<{ id: string; url: string }>`: `POST {mediaBase}/upload`, raw body, headers `Authorization` and `Content-Type: mime`.
  - `deleteUpload(id: string): Promise<void>`: `DELETE {mediaBase}/media/{id}`. Never throws: a failed delete is swallowed (the file expires on its own).
  - `makePollinations` option `mediaBaseUrl?: string`, default `https://media.pollinations.ai`.

- [ ] **Step 1: Write failing tests** (fake `fetch`, as the existing tests do):
  - `speech sends reference_audio only when given`: body equals `{ model:'zyphra/zonos3-mini', voice:'alloy', input:'hi', reference_audio:'https://media.pollinations.ai/x' }`; the existing test already pins the body without it.
  - `uploadReference posts the raw bytes to the media host and returns id and url`: URL is `https://media.pollinations.ai/upload`, method POST, `Content-Type` is `audio/mpeg`, reply `{id:'abc',url:'https://media.pollinations.ai/abc'}` comes back, the key is sent as Bearer.
  - `deleteUpload calls DELETE on /media/{id} and does not throw on a 500`.
  - `uploadReference retries a busy reply like the other calls` (503 then 200).
- [ ] **Step 2: Run** `pnpm --filter @shorts/video test pollinations` → FAIL.
- [ ] **Step 3: Implement** in `pollinations.ts`. `send` currently treats a JSON reply as an error for non-`timings` requests, so give it a `what` of `'upload'` that is expected to be JSON (extend the `isJson === (what === 'timings')` rule to `what === 'timings' || what === 'upload'`). `deleteUpload` uses `f` directly with a short timeout inside try/catch.
- [ ] **Step 4: Run tests and `pnpm --filter @shorts/video typecheck`** → PASS.
- [ ] **Step 5: Commit** `feat(video): Pollinations reference voice, upload and delete`.

---

### Task 3: One upload per run: `makeVoiceReference`

**Files:**
- Create: `backend/video/src/voice-reference.ts`
- Test: `backend/video/src/voice-reference.test.ts`

**Interfaces:**
- Consumes: `Pollinations.uploadReference`, `Pollinations.deleteUpload` (Task 2).
- Produces:
  - `interface VoiceReference { url(): Promise<string>; dispose(): Promise<void> }`
  - `makeVoiceReference(pol: Pollinations, sample: { audio: Uint8Array; mime: string }): VoiceReference`

- [ ] **Step 1: Write failing tests** with a fake `Pollinations` that counts calls:
  - `uploads once however many scenes ask`: three concurrent `url()` calls → one `uploadReference`, all get the same URL.
  - `uploads nothing until the first scene needs it`: constructing it makes no call; `dispose()` without `url()` makes no delete call.
  - `dispose deletes the upload once, and a second dispose does nothing`.
  - `a failed upload is not cached`: first `url()` rejects, the next `url()` tries again.
  - `after dispose, url() uploads again` (a remake that reuses nothing).
- [ ] **Step 2: Run** → FAIL (module missing).
- [ ] **Step 3: Implement** `makeVoiceReference`. Keep the in-flight upload promise so concurrent callers share it; clear it on rejection; `dispose` awaits it, calls `deleteUpload(id)`, clears state.
- [ ] **Step 4: Run tests** → PASS.
- [ ] **Step 5: Commit** `feat(video): one reference upload per run, deleted afterwards`.

---

### Task 4: `basicVoice` narrates in the cloned voice

**Files:**
- Modify: `backend/video/src/config.ts`, `backend/video/src/basic.ts`, `backend/video/src/index.ts`
- Test: `backend/video/src/video.test.ts` (ffmpeg block, next to the existing voice test)

**Interfaces:**
- Consumes: `VoiceReference` (Task 3), `speech(..., { referenceAudio })` (Task 2).
- Produces:
  - `BasicConfig.voice.clone: { model: string; audioTokensPerSecond: number }`, default `{ model: process.env.VOICE_MODEL_CLONE || 'zyphra/zonos3-mini', audioTokensPerSecond: 22 }`.
  - `basicVoice(pol, cfg, tempo = 1, reference?: VoiceReference): TTS`
  - `BasicDeps.voiceReference?: VoiceReference`, passed through `withBasic`.
  - `index.ts` exports `makeVoiceReference`, `type VoiceReference`.

- [ ] **Step 1: Write failing tests** (reuse the file's `tone`/`pol` fakes; make `pol.speech` record its arguments):
  - `with a reference voice it calls the clone model with that URL`: `speech` receives model `zyphra/zonos3-mini`, `{ referenceAudio: 'https://m/ref' }`; `usage[0].model` is `zyphra/zonos3-mini`.
  - `it charges 22 audio tokens a second for the cloned voice`: for a 1.5 s tone, `usage[0].units` is `Math.round(durationS * 22)`; without a reference it stays `Math.round(durationS * 25)` and the model stays `microsoft/mai-voice-2.1` (the existing test must still pass unchanged).
  - `it works the same for Hindi`: `speak('..','default','hi')` with a reference still uses the clone model and still returns timed words.
  - `config: clone defaults and VOICE_MODEL_CLONE override`.
- [ ] **Step 2: Run** `pnpm --filter @shorts/video test` → FAIL.
- [ ] **Step 3: Implement.** In `speak`: `const ref = reference ? await reference.url() : undefined`; model and voice are `cfg.voice.clone.model` and `'alloy'` when `ref`, else today's; pass `{ referenceAudio: ref }`; token rate and usage model follow the same branch. Everything after `speech` stays as is.
- [ ] **Step 4: Run the package tests and typecheck** → PASS (ffmpeg tests run only where ffmpeg exists, as today).
- [ ] **Step 5: Commit** `feat(video): narrate in a cloned voice when a reference is given`.

---

### Task 5: Check and normalise a recording: `prepareSample`

**Files:**
- Create: `backend/video/src/voice-sample.ts`
- Modify: `backend/video/src/index.ts` (export `VOICE_PROMPTS`, `prepareSample`)
- Test: `backend/video/src/voice-sample.test.ts` (ffmpeg-gated like `video.test.ts`)

**Interfaces:**
- Consumes: `ffmpeg`, `durationOf` from `./ffmpeg`; `Pollinations.transcribe` and `BasicConfig.timingsModel`.
- Produces:
  - `VOICE_PROMPTS: Record<'en' | 'hi', string>`: one sentence each, about 25 spoken words (10 to 14 s). Hindi in Devanagari.
  - `prepareSample(pol: Pollinations, cfg: BasicConfig, input: { audio: Uint8Array; lang: 'en' | 'hi' }): Promise<{ audio: Uint8Array; mime: 'audio/mpeg'; seconds: number }>` which throws `Error` with a user-readable message (these messages are shown as-is in the UI) when the recording is rejected.

- [ ] **Step 1: Write failing tests.** Make inputs with ffmpeg lavfi like `video.test.ts` does; the fake `pol.transcribe` returns words you choose.
  - `normalises a webm recording to mono 24 kHz mp3`: input is a 12 s tone encoded as webm/opus; output `mime` is `audio/mpeg`, `seconds` within 0.3 of 12, `ffprobe` reports mono 24000 Hz.
  - `rejects under 5 seconds` with message `That was too short. Read the whole sentence.`
  - `cuts a 40 second recording to 30 seconds` (not rejected).
  - `rejects silence` (lavfi `anullsrc`, 8 s) with `We could not hear you. Check your microphone and record again.`
  - `rejects when fewer than 60% of the prompt's words are heard`: fake transcribe returns 3 unrelated words → `That did not sound like the sentence on screen. Read it as written.`; and returns the prompt's own words → accepted.
  - `the word match ignores case and punctuation, and uses the right language` (Hindi prompt, `lang: 'hi'`, transcribe called with `'hi'`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** One ffmpeg pass: `-t 30 -ac 1 -ar 24000 -af loudnorm` (or `volume`) to mp3; measure with `durationOf`; silence check with `volumedetect` mean level below -50 dB; send the normalised audio to `pol.transcribe(cfg.timingsModel, audio, lang)` (it already sends the bytes as a file; confirm Whisper accepts mp3 under the `audio/wav` label, else relabel the Blob type by sniffing). Word match = share of prompt words (lower-cased, punctuation stripped) found among heard words.
- [ ] **Step 4: Run tests and typecheck** → PASS.
- [ ] **Step 5: Commit** `feat(video): check and normalise a recorded voice sample`.

---

### Task 6: Use the sample when a run or remake starts

**Files:**
- Modify: `apps/web/lib/video.ts`, `apps/web/lib/runner.ts`, `apps/web/lib/remake.ts`
- Test: `apps/web/lib/voice-wrapper.test.ts` (create; pure, no DB: inject the lookup)

**Interfaces:**
- Consumes: `getVoiceSample` (Task 1), `makeVoiceReference` and `withBasic`'s `voiceReference` (Tasks 3, 4).
- Produces:
  - `type MediaWrapper = ((base: Providers) => Providers) & { dispose?: () => Promise<void> }`
  - `basicWrapper(exploreOn: boolean, tempo?: number, voiceOwner?: string, deps?: { sample?: (uid: string) => Promise<{ audio: Uint8Array; mime: string; enabled: boolean } | undefined> }): Promise<MediaWrapper | undefined>`; `deps.sample` defaults to `getVoiceSample(sharedDb(), uid)`. Without `voiceOwner`, or with the sample missing or `enabled: false`, nothing changes and `dispose` is undefined.

- [ ] **Step 1: Write failing tests** (`voice-wrapper.test.ts`, set `POLLINATIONS_API_KEY` in the test and skip when `ffmpeg` is missing, as `basicWrapper` returns undefined then):
  - `no owner or no sample: the voice is the preset one and there is no dispose`.
  - `a disabled sample is ignored`.
  - `an enabled sample gives a wrapper with dispose`.
  - `the three callers that only check availability (setup.ts, test-runs.ts) still work with the old two-argument call` (a type-level check is enough: `basicWrapper(true)` compiles).
- [ ] **Step 2: Run** `pnpm --filter @shorts/web test voice-wrapper` → FAIL.
- [ ] **Step 3: Implement** in `video.ts`: look up the sample only when `voiceOwner` is given; build the reference with `makeVoiceReference(pollinations, sample)` (the main key, not the paid video key); return `Object.assign((base) => withBasic(base, { pollinations, videoPollinations, tempo, voiceReference: ref }), { dispose: () => ref.dispose() })`.
- [ ] **Step 4: Wire the callers.**
  - `runner.ts`: `basicWrapper(!!wrap, undefined, uid)` and call `await media?.dispose?.()` inside `onFinish` after `announce(run)`. Also call it when `begin` returns early after the wrapper was created (the 429 and 402 returns) so no upload exists (none does yet, since upload is lazy, but keep the symmetry).
  - `remake.ts`: `basicWrapper(!!wrap, slower ? 0.9 : undefined, uid)` and `await media?.dispose?.()` in a `finally` around the `remakeShort` call.
  - `setup.ts` and `test-runs.ts` stay as they are (they only ask "is Basic available").
- [ ] **Step 5: Run `pnpm test` and `pnpm typecheck` at the root** → PASS.
- [ ] **Step 6: Commit** `feat(web): runs and remakes use the user's voice when it is on`.

---

### Task 7: HTTP layer and the "My voice" card

**Files:**
- Create: `apps/web/app/api/voice/route.ts`, `apps/web/app/api/voice/sample/route.ts`, `apps/web/app/settings/VoiceCard.tsx`
- Modify: `apps/web/app/settings/page.tsx`
- Test: `apps/web/app/api/voice/voice-route.test.ts` for the request checks; the card is checked by hand (Task 8).

**Interfaces:**
- Consumes: `saveVoiceSample`, `getVoiceSample`, `setVoiceEnabled`, `deleteVoiceSample` (Task 1); `prepareSample`, `VOICE_PROMPTS` (Task 5); `makePollinations` for the Whisper call; `currentUserId`.
- Produces:
  - `GET /api/voice` → `{ prompts: { en: string; hi: string }, voice: null | { enabled: boolean; seconds: number; lang: 'en' | 'hi'; createdAt: string } }`
  - `POST /api/voice`: raw audio body (≤ 2 MiB), headers `x-voice-lang: en|hi`, `x-voice-consent: yes`, `Content-Type` = the recorder's mime → `200 { voice }`, or `400 { error }` with the message from `prepareSample`, `413` when over 2 MiB, `400` without the consent header, `503` when no Pollinations key or no ffmpeg.
  - `PUT /api/voice` `{ enabled: boolean }` → `200`, or `404` when there is no sample.
  - `DELETE /api/voice` → `200`.
  - `GET /api/voice/sample` → the stored audio with `content-type: audio/mpeg`, owner only, `404` otherwise, `cache-control: private, no-store`.

- [ ] **Step 1: Write failing tests** for the route checks that do not need ffmpeg or the network (inject by mocking `@/lib/accounts` and `@shorts/db`, as the existing web tests do): no consent header → 400; body over 2 MiB → 413; bad `x-voice-lang` → 400; `PUT` with a non-boolean → 400.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement the routes** with `export const dynamic = 'force-dynamic'`; read the body with `await req.arrayBuffer()` after checking `content-length`; every DB call takes `await currentUserId()`; log nothing about the audio.
- [ ] **Step 4: Build `VoiceCard.tsx`** (client component, use the existing `api`, `useAction`, `Dialog` helpers from `../_components/ui`). States:
  1. *No voice:* consent checkbox ("This is my own voice, and I agree it is used to narrate my shorts."); language choice (English / हिन्दी) that selects which sentence from `GET /api/voice` is shown; **Record** / **Stop** buttons using `MediaRecorder` with the mime the browser supports (`audio/webm;codecs=opus`, else `audio/mp4`); a player for what was just recorded; **Use this recording** (disabled until consent is ticked and a recording exists) → `POST /api/voice`; the server's error text is shown in a `banner bad`.
  2. *Has a voice:* player for `GET /api/voice/sample`, the length and date, a toggle "Narrate my shorts in my voice" (`PUT`), **Record again**, **Delete my voice** (confirm in a `Dialog`).
  3. *No microphone, permission denied, or no `MediaRecorder`:* a plain sentence saying which, with no record button.
  Use `.sub` for the panel inside the card; give `h2.sec-t` room above rows.
- [ ] **Step 5: Add the card** to `settings/page.tsx` in the `grid g2`, after Notifications. Server-render the initial state from `getVoiceSample(sharedDb(), user.id)` so the card does not flash.
- [ ] **Step 6: Run `pnpm test` and `pnpm typecheck`** → PASS.
- [ ] **Step 7: Commit** `feat(web): My voice card in Settings and /api/voice`.

---

### Task 8: Verify live, then document

**Files:**
- Modify: `docs/pollinations.md`, `backend/video/ARCHITECTURE.md`, `docs/DEFERRED.md`, `.env.example`
- Update: the Claude artifact "Shorts Studio pipeline explorer" (slug `28377814-d6d2-4477-bc2a-c65c58ae78a3`)

- [ ] **Step 1: Run the app** (`pnpm dev`, port 3100) and, in Settings, record the sentence in English, save, and play it back from the card. Expected: saved, length shown, playback is your voice.
- [ ] **Step 2: Make one Basic short** (a test run, 1 short, English) with the voice on. Expected: the finished short is in your voice, captions are timed to it, the run's usage page lists the voice at model `zyphra/zonos3-mini`, and `GET /account/usage` on Pollinations shows no leftover charge beyond the speech and Whisper lines. Check `https://media.pollinations.ai/<id>` returns 404 after the run (the id is in the server log only if you add a temporary log line; otherwise confirm with `GET /media/mine` using the key that the list is empty).
- [ ] **Step 3: Cross-language check (the one fact not yet verified).** Record in English, make a Hindi test short; then record in Hindi and make an English one. Note for each: does it sound like you, and are the captions timed? If a direction fails, make the card pick the recording language that matches the channel's language, or require one recording per language; record the finding in the ARCHITECTURE change log.
- [ ] **Step 4: Turn the voice off** in Settings and make another short: the preset voice (`mai-voice-2.1`) is used again. Delete the voice: the player and toggle disappear.
- [ ] **Step 5: Update the docs.**
  - `docs/pollinations.md`: add "Voice cloning" (the `reference_audio` curl, the `media.pollinations.ai` upload and delete curls, limits, price per audio token and the measured tokens per second); change the English-voice row of the table to say zonos3-mini is used only with a reference.
  - `backend/video/ARCHITECTURE.md`: the voice step (preset or cloned), the per-run upload and delete, the 22 tokens per second, "Known limits" (13 to 28 s per scene call, serial), and a change-log line dated the day it ships.
  - `docs/DEFERRED.md`: rows for per-run "use my voice" choice, voicing scenes in parallel (the serial loop in `pipeline.ts`), one recording per language if Step 3 needed it, and a "try my voice on a sample sentence" button.
  - `.env.example`: `VOICE_MODEL_CLONE` (default `zyphra/zonos3-mini`), commented.
- [ ] **Step 6: Update the artifact** with `edit_version` (read it first with `read_artifact`): the voice step shows "preset voice, or your own cloned voice", the model `zyphra/zonos3-mini`, its price, and bump the "as of" date. Do not add a page to `apps/web`.
- [ ] **Step 7: Run the whole suite** (`pnpm test`, `pnpm typecheck`) → PASS.
- [ ] **Step 8: Commit** `docs: voice cloning (Pollinations, video architecture, deferred items)`.

---

## Self-review

- **Coverage:** record and consent (7), verify the words (5), store per user and delete with the account (1), upload once and delete (2, 3), narrate and charge correctly (4), preset when off or missing (6), switch and delete (7), live checks including the unverified cross-language case (8), docs, artifact and DEFERRED per CLAUDE.md (8).
- **Types:** `VoiceReference` (3) is what `BasicDeps.voiceReference` (4) and `makeVoiceReference` (6) use; `VoiceSample`'s fields (1) match what `basicWrapper` reads (6) and what the routes return (7); the `Pollinations` fake in `video.test.ts` is updated in Task 2 so Task 4's tests compile.
- **Review Focus:** 1 and 2 are Task 5 tests, 3 is Task 4 plus the Task 3 `dispose` tests and Task 6 wiring, 4 is the Task 6 wrapper tests and Task 8 Step 4, 5 is Task 7 Step 4 state 3.
- **Not in this plan (YAGNI):** per-run choice, parallel voicing, voice for Pro scene clips beyond what already follows (Pro uses the same `tts`, so it is cloned too), more than one voice per user, uploading a file instead of recording.
