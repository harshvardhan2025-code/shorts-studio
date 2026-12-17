# Basic video, usage credits and Usage page: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real Basic shorts (Hindi/English voice per scene, one image per scene, word-by-word captions, synced) paid from a usage-based credit balance, with a Usage page showing spend per model.

**Architecture:** Video generation lives in `backend/video/` (alias `@shorts/video`, like `backend/explore/`) with its own `ARCHITECTURE.md` covering Basic (built) and Pro (to research). It plugs into the existing pipeline through `withBasic(base, deps)`, the same way Explore plugs in through `withExplore`. Every paid call returns `usage` items; the pipeline keeps them per short; the runs route writes them to `usage_events` and debits `credit_ledger`.

**Tech Stack:** TypeScript, Next.js 15, Drizzle + Postgres, vitest, ffmpeg (libass), Pollinations REST, Gemini Interactions API.

**Spec:** `docs/superpowers/specs/2026-12-17-basic-video-and-credits-design.md`. Reference output: `docs/samples/basic-short/`. Proven assembly code: `experiments/basic-sample.mjs`.

## Global Constraints

- 1 credit = $1. Amounts stored as integer micro-dollars (`bigint`, mode number). Shown with up to 4 decimals.
- Quest-credit models only: English voice `zyphra/zonos3-mini` / `alloy`; Hindi voice `microsoft/mai-voice-2.1` / `hi-IN-Arjun` (flash is unreadable by Whisper, see spec "Open"); images `black-forest-labs/flux.1-schnell`; timings `openai/whisper-large-v3`. Env overrides: `VOICE_MODEL_EN`, `VOICE_MODEL_HI`, `VOICE_EN`, `VOICE_HI`, `IMAGE_MODEL`, `TIMINGS_MODEL`, `IMAGE_STYLE`, `CAPTION_FONT`.
- Auth header `Authorization: Bearer ${POLLINATIONS_API_KEY}`. Key never logged.
- Basic is on when `POLLINATIONS_API_KEY` is set, `MEDIA !== 'sample'`, ffmpeg is available, and Explore is on (real scripts). Otherwise shorts stay placeholder videos, at no cost.
- Gemini charged at list price $0.75 / $3.75 per 1M input / output tokens (intro rate through 31 Dec 2026; thought tokens billed as output). Fallback models use the same price until known.
- `CREDIT_MULTIPLIER` env, default 1. Sample (fake) calls never create usage events.
- Every DB query scoped by user id. Usage page checked at 1280px and 820px, no card in card.

## Review Focus

- Whisper hears a different word count than the script: captions must use script words with spread timings, never crash.
- Pollinations busy (429/5xx): retried 3 times with waits, then the short fails with a plain message.
- Balance runs out mid-run: the short in progress finishes; the next one doesn't start; the run says why.
- Checkpoints call usage recording many times: each usage item is charged exactly once (id-based, idempotent).
- A run with no Pollinations key or no ffmpeg: unchanged placeholder behaviour, zero usage events.

---

### Task 1: Pricing and usage items (`packages/core/src/pricing.ts`)

**Produces:** `UsageItem { id; step: UsageStep; provider; model; units; unit: 'audio_tokens'|'images'|'audio_seconds'|'input_tokens'|'output_tokens'; unitPriceUsd; costUsd }`, `UsageStep = 'discover'|'script'|'policy'|'voice'|'timings'|'image'|'render'`, `PRICES: Record<model, Partial<Record<unit, number>>>`, `usageItem(step, provider, model, unit, units): UsageItem` (id = `crypto.randomUUID()`), `toMicros(usd): number`.
Test: `usageItem('image','pollinations','black-forest-labs/flux.1-schnell','images',3).costUsd === 0.006`; unknown model → cost 0.

### Task 2: Provider types and Meter collect usage (`packages/providers`)

- Results may carry `usage?: UsageItem[]`. `TTS.speak` result gains `durationS?: number`.
- New `ImageGen { generate(prompt, o: { seed: number; width: number; height: number }): Promise<{ file: Uint8Array; usd: number; usage?: UsageItem[] }> }`; `Providers.images?: ImageGen`.
- `Renderer.render` input gains `scenes?: SceneMedia[]` where `SceneMedia { audio: Uint8Array; durationS: number; words: WordTiming[]; image: Uint8Array }`.
- `Meter.usage: UsageItem[]`; `call` appends `res.usage`.
Test: Meter appends usage from results and sums usd as before.

### Task 3: Pipeline: voice per scene, images, usage, balance stop (`packages/pipeline`)

- `scenesOf(script): { text: string; prompt: string }[]`: scene 1 = hook + beat 1, then one per beat; prompt = `visual.prompt ?? visual.query`.
- Voicing: one `tts.speak` per scene. Scene offsets = cumulative `durationS ?? lastWord.endS + 0.15`; all words shifted into one list for checks.
- Visuals: when `p.images` exists, one image per scene, same seed per short (`seed = hash(short.id)`); clip ids `img-${i}`. Otherwise the existing beat path.
- Render gets `scenes` when images exist.
- `Short.usage: UsageItem[]` (from its Meter), `RunResult.discoverUsage: UsageItem[]`.
- `RunOptions.beforeShort?: () => Promise<string | undefined>`: a returned reason stops the run before that short; `RunResult.stopped = reason`.
Tests: per-scene TTS count = beats; images used when provided (visual_coverage passes); beforeShort reason stops after first short; usage items from a provider land on `short.usage`.

### Task 4: `backend/video` Basic engine

Files: `config.ts`, `pollinations.ts`, `ffmpeg.ts`, `captions.ts`, `basic.ts`, `index.ts`, `video.test.ts`, `ARCHITECTURE.md`. Alias `@shorts/video` in root `tsconfig.json`, `apps/web/tsconfig.json`, `vitest.config.ts`.
- `makePollinations({ apiKey, fetch?, sleep? })`: `speech(model, voice, text) → Uint8Array`, `transcribe(model, audio, lang) → { words, seconds }`, `image(model, prompt, {seed,width,height}) → Uint8Array`. Retries 429/5xx after 3s, 10s, 30s; other errors throw `Pollinations <what> failed: <status> <message>`.
- `alignWords(scriptText, heard, durationS) → { words: WordTiming[]; how: 'whisper'|'estimated' }` (port of the spike).
- `buildAss(words: WordTiming[], o: { font; width; height }) → string`: groups of ≤4 words, spoken word `{\c&H00FFFF&}`.
- `withBasic(base, { pollinations, config, workDir? })`: tts = speak → trim pauses (ffmpeg `silenceremove` … `apad=pad_dur=0.15`, wav) → measure → transcribe → align; usage voice (audio tokens ≈ 25/s) + timings (seconds). images = Pollinations image; usage 1 image. renderer = `basicRenderer` (spike assembly: zoompan per scene, concat, ass, H.264+AAC 1080×1920 30fps, thumb).
Tests (fake fetch, no network): retry then success; 400 throws; alignWords both branches; buildAss highlights one word per line; renderer test with generated tone + solid image produces an mp4 of the summed scene length (ffprobe), skipped only if ffmpeg missing.

### Task 5: Gemini reports usage (`backend/explore`)

- `Gemini.drainUsage?(): { model; inputTokens; outputTokens }[]`; `makeGemini` records `usage.total_input_tokens`, `total_output_tokens + total_thought_tokens` per successful call.
- `withExplore` turns drained usage into `UsageItem`s (step `discover` for research, `script`, `policy`) on each result.
- ARCHITECTURE.md change log.
Test: fake fetch with usage → drainUsage returns it once; withExplore script result carries 2 usage items (input, output).

### Task 6: Credits in the database (`packages/db`)

- Tables `usage_events` (id uuid pk = UsageItem.id, user_id, connected_account_id null, run_id null, short_key null, short_title null, step, provider, model, units real, unit, unit_price_usd real, cost_micros bigint, multiplier real, credits_micros bigint, ok bool, created_at) and `credit_ledger` (id, user_id, delta_micros bigint, reason 'top_up'|'usage', usage_event_id null unique, created_at). Migration via `pnpm db:generate`.
- `recordUsage(db, userId, ctx: { accountId; runId }, items: (UsageItem & { shortKey?; shortTitle?; ok })[], multiplier)`: insert events on conflict do nothing; ledger debit only for newly inserted; returns micros charged.
- `creditBalance(db, userId) → micros`; `addCredits(db, userId, micros, reason)`.
- `usageReport(db, userId, { accountId?, from, to })` → `{ balance, spent: {today, d7, d30}, byDay: {day, step, micros}[], byModel: {provider, model, unit, unitPriceUsd, calls, units, micros, failed}[], byRun: {runId, accountId, accountTitle, startedAt, shorts, micros}[] }`; `runUsage(db, userId, runId)` → per short per step.
Tests on `shorts_test`: recording twice charges once; balance = top-ups − usage; report groups by model and day; another user's events never appear.

### Task 7: Web wiring

- `apps/web/lib/video.ts`: `basicWrapper(account)` returns `(base) => withBasic(base, …)` or undefined (rules in Global Constraints). `store.ts` composes Explore then Basic; storage = disk when Basic is on.
- Runs route: before start, if Basic is on: estimate per short (`BASIC_ESTIMATE_USD` default 0.03) × n ≤ balance else 402 with "Balance $x, this run needs about $y. Add credits on the Usage page."; `beforeShort` re-checks. On every checkpoint and finish, `recordUsage` for discoverUsage + each short's usage (ok = state not failed).
- `GET /api/usage?accountId&days`, `POST /api/usage/credits` (adds $5), `GET /api/usage/runs/[runId]`.
- Page `/usage` (header link "Usage"): balance + add test credits, spend today/7/30 days, stacked daily bars by step, by-model table, by-run table expanding to per-short per-step. Channel and range filters.
- Pipeline page cost label shows credits used.
- Header shows balance.

### Task 8: Docs and live check

- `backend/video/ARCHITECTURE.md` (Basic steps with sample, Pro: to research), `docs/DEFERRED.md` (payments, Pro, music, reference images, Pollinations usage reconciliation), `docs/TODO.md`, CLAUDE.md layout line, spec status → approved.
- Live: one real Hindi run from the app; watch the video; check Usage page numbers equal the run cost.
- `pnpm test`, `pnpm typecheck`, web typecheck; screenshots at 1280/820.
