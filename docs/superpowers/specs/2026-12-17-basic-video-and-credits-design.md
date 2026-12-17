# Basic video, usage credits and usage analytics: design

Status: approved and built, 17 Dec 2026 (see `backend/video/ARCHITECTURE.md`). Hindi voice settled on `microsoft/mai-voice-2.1`. Research: `docs/video-generation-research.md`.

## Why

Shorts today end as placeholder videos (gradient + text, silent). The next step is a real, postable short at the lowest cost: Hindi voice, one picture per scene, captions, synced. Cost must be visible and paid from a credit balance, so we learn real costs before setting prices. A higher-quality "Pro" mode with video models comes later.

## Goals

- **Basic short:** script → voice per scene → word timings → one 9:16 image per scene → ffmpeg assembly with slow zoom and word-by-word Hindi captions → 1080×1920 mp4.
- **Usage-based credits:** 1 credit = $1. Every model call records what it cost and that amount is deducted from the user's balance. No fixed price per short.
- **Usage analytics page:** balance, spend over time, spend per model with its unit price, per run and per short.

## Non-goals (now)

- Pro (video models). Background music. Stock footage. Same-character reference images.
- Payments and buying credits (a "add test credits" button instead). Margin pricing (a multiplier exists, default 1×).
- Checking our cost numbers against Pollinations' own usage history.

## Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| Visuals | Images + slow zoom (Basic) | Cheapest, fast, exact timing | **Now** |
| | AI video clips (Pro) | Best look, 10–50× cost, slow | Later |
| | Stock footage | Free, but can't show the story's moment | Not now |
| Providers | Pollinations cheap models | ~$0.05 per short, one key for voice and images | **Chosen by you** |
| | Pollinations better models (ElevenLabs, Nano Banana) | ~$0.30–0.40 per short | Swap later by changing model names |

## Decided: models

For now we spend **Pollinations Quest credit only** (the free part of the balance) and use the **cheapest** model that can pay from it. Many models, including every Gemini and ElevenLabs voice and `whisper-large-v3-turbo`, are "paid balance only" and are not used. Checked 17 Dec 2026 against `gen.pollinations.ai/audio/models` and `/image/models` (`paid_only: false`); samples are in `data/voice-samples/` (git-ignored).

| Step | Model | Voice | Price (1 pollen = $1) | Notes |
|---|---|---|---|---|
| Voice, English | `zyphra/zonos3-mini` | `alloy` (its only voice) | $0.000005 / audio token | Cheapest voice model on Quest credit. Sample: 6.9s, normal pauses |
| Voice, Hindi | `microsoft/mai-voice-2.1-flash` | `hi-IN-Arjun` (male); also Dhruv, Grant, Kavya, Priya, Harper | $0.00001125 / audio token | Cheapest with native Hindi voices. Its sample had a 6s silence, so pauses over 0.3s are shortened by ffmpeg |
| Word timings | `openai/whisper-large-v3` | | $0.0000453 / audio second | Turbo is paid-only |
| Images | `black-forest-labs/flux.1-schnell` | | $0.002 / image | Cheapest image model. Returns 576×1024 for 9:16, enlarged to 1080×1920 |
| Script, policy, Explore | Gemini direct (existing, with fallbacks) | | Free tier today | Not via Pollinations |
| Assembly | ffmpeg, local | | $0 | |

The voice model is chosen by the profile's language. Model names live in one config (env overrides), so moving to better models later is a config change. Setup, working curl requests and known errors for each model: [docs/pollinations.md](../../pollinations.md).

**Open:** Whisper couldn't read Hindi audio from `mai-voice-2.1-flash` (returned nothing usable), but read `mai-voice-2.1` audio word for word. If Hindi stays on flash, Hindi captions fall back to timings spread by word length.

Next steps up when we allow paid balance: `microsoft/mai-voice-2.1` (Hindi, fewer odd pauses), `google/gemini-3.8-flash-tts` (delivery can be described), `whisper-large-v3-turbo`, `z-image-turbo` (sharper images, $0.004).

Verified on this machine: our ffmpeg build has libass + HarfBuzz, and Hindi captions in Nirmala UI render correctly including joined letters, with the current word highlighted.

Model names live in one config (env overrides), so the better models are a config change.

## How a Basic short is made

Example topic: "Sheru the lion is saved by a tiny mouse".

1. **Script** (Gemini, unchanged step): hook + 5–8 beats in Hindi. Each beat's `visual.prompt` is an English image description. The visual kind for Basic is `image`.
2. **Scenes**: scene 1 = hook + beat 1 text over beat 1's image; scenes 2.. = one beat each.
3. **Voice per scene**: one TTS call per scene, with the voice model picked by the profile's language. Pauses over 0.3s are shortened. Each scene's audio length decides how long its image stays on screen, so sync is exact. A 0.15s pause between scenes.
4. **Word timings**: Whisper on each scene's audio returns word start/end times. If Whisper's word count matches the script's, use its times for the script's words; otherwise spread the script's words across Whisper's speech span by character length. (We show the script's spelling, never Whisper's.)
5. **Images**: one call per scene, 1080×1920 requested, the same seed for the whole short, and a style suffix from the profile (e.g. "cinematic wildlife photo, natural light, vertical, no text"). If an image comes back at another size, ffmpeg scales and crops to fill.
6. **Assembly** (new `basicRenderer`, replaces the sample renderer when Basic is on):
   - each image upscaled first (avoids zoom jitter), then a slow zoom in or pan, alternating by scene, for exactly that scene's audio length;
   - scenes joined, scene audio joined;
   - captions as an ASS file: up to about 4 words / 32 characters at a time, the spoken word highlighted, bottom third, white with black outline. Font: `CAPTION_FONT` env, default Nirmala UI on Windows, Noto Sans Devanagari on Linux;
   - output: H.264 + AAC, 1080×1920, 30 fps, plus a thumbnail.
7. **Checks** (existing): length, hook timing, pace, on-screen text, visual coverage, policy, audio. A failed check redoes the step as today.

Estimated cost of one 40s short with 7 scenes (assuming about 25 audio tokens per second; the first live run will show the real number): Hindi voice ~$0.011, timings ~$0.002, images 7 × $0.002 = $0.014, Gemini $0 → **about $0.03**. English voice is cheaper (~$0.005). Retries add to it.

## When Basic is on

Like Explore: on when `POLLINATIONS_API_KEY` is set and `MEDIA` is not `sample`. With no key or `MEDIA=sample`, shorts use the placeholder video as today, at no cost. If Pollinations fails after retries, the short fails with a plain message; nothing silently falls back to placeholders.

## Credits

- **Units:** stored as integer micro-dollars (1 credit = $1 = 1,000,000), because single calls cost fractions of a cent. Shown with up to 4 decimals.
- **Tables (new):**
  - `usage_events`: one row per paid call. user, account, run, short (optional), step (script, voice, timings, image, render, policy, discover), provider, model, units, unit name (tokens, images, seconds), unit price, cost, multiplier, credits charged, ok/failed, time.
  - `credit_ledger`: user, change (+ top-up, − usage), reason, link to the usage event, time. Balance = sum of the ledger.
- **Price table** in code (`packages/core/src/pricing.ts`): model → unit prices. Cost = units the provider reports (or we measure) × unit price. Each event keeps the price it was charged at, so history stays right when prices change.
- **Gemini free tier:** charged at Gemini's paid list price, so analytics show what a real user would cost us. *(My call; say if you'd rather charge $0 while it's free.)*
- **Before a run:** shows "about $0.03 per short × 3 = $0.09, balance $4.91". Blocks the run if the balance is below the estimate. During a run, before each new short, stops if the balance is below one short's estimate; a short already started finishes.
- **Failed calls and failed shorts** are charged, because the provider charged us; analytics mark them as failed.
- **Multiplier** `CREDIT_MULTIPLIER` env, default 1.
- **Test credits:** a button on the analytics page adds $5 to the balance (prototype only).

## Analytics page

New page "Usage" in the top navigation, per user across all their channels. Checked at 1280px and 820px, no card inside a card.

- **Top:** balance, "Add test credits", spent today / 7 days / 30 days.
- **Chart:** spend per day, stacked by step (script, voice, timings, images, other).
- **By model table:** provider, model, unit price, calls, units, cost, share of spend, failed calls.
- **By run table:** run, channel, date, shorts made, cost; opens to cost per short and per step.
- **Filters:** channel, date range.

## Code changes (for the plan)

- `packages/providers`: `pollinations.ts` (TTS, transcription, image clients; retries on busy; reports units), `basic-renderer.ts`, new `ImageGen` provider in `types.ts`, usage reporting on every provider result.
- `packages/core`: `pricing.ts`; script visual kind `image`.
- `packages/pipeline`: voice per scene, timings step, images step, usage events out of the Meter.
- `packages/db`: `usage_events`, `credit_ledger`, repos, migration, tests.
- `backend/explore`: Gemini client reports token usage; `ARCHITECTURE.md` updated.
- `apps/web`: switch Basic on, balance check before run, Usage page and API, pipeline cost label from usage events.
- Docs: `DEFERRED.md` (payments, Pro, music, Pollinations usage check, reference images), `TODO.md`.

## Testing

- Unit: Pollinations clients against a fake fetch; timing alignment; ASS caption builder; pricing maths; balance and ledger repos on `shorts_test`.
- Renderer: a short made from tiny generated images and tones, checked for duration and streams with ffprobe.
- Live: `experiments/basic-live.ts` makes one real short (about $0.03) and prints the cost breakdown; you watch the video.

## Left to the builder

Exact ASS styling values, zoom speed, Pollinations retry waits, chart library choice (follow the dataviz guidance), table pagination.
