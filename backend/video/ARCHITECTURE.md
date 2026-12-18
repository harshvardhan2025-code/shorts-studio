# Video generation: architecture

Video generation turns a finished script into a postable 9:16 short. There are two modes:

| Mode | How the picture is made | Status |
|---|---|---|
| **Basic** | One generated image per scene with a slow zoom, separate voice, word-by-word captions, synced by ffmpeg | **Built** (this file) |
| **Pro** | AI video clips per scene (video models), same voice, captions and sync | **To research** (see the end) |

Both are paid from the user's credits: every model call is recorded with its price and taken from the balance (1 credit = $1). See [Credits](#credits-and-usage).

**Update this file in the same change as any change to video generation**, and add a line to the change log at the end.

## Where it lives

| File | Job |
|---|---|
| `src/config.ts` | Models, voices, picture style, caption font. Every value has an env override |
| `src/pollinations.ts` | Pollinations client: voice, word timings, images; retries busy replies |
| `src/captions.ts` | Lines up Whisper's word times with the script's words; writes the ASS caption file |
| `src/ffmpeg.ts` | Runs ffmpeg / ffprobe |
| `src/basic.ts` | `withBasic`: plugs voice, pictures and assembly into the pipeline |
| `packages/pipeline/src/pipeline.ts` | Splits the script into scenes, voices each, makes a picture per scene, renders, checks |
| `packages/core/src/pricing.ts` | Price per model and unit; the usage record each paid call returns |
| `packages/db/src/credits.ts` | Usage events, credit ledger, balance, Usage page queries |
| `apps/web/lib/video.ts` | Turns Basic on for a run; rough cost per short for the balance check |
| `apps/web/app/usage/page.tsx` | The Usage page |
| `experiments/basic-sample.mjs` | The standalone spike this was built from |
| `docs/samples/basic-short/` | **Reference output of every step** (script, voice, images, timings, captions, final video) |
| `docs/pollinations.md` | Pollinations requests, models, errors |

`backend/` holds feature logic. Next.js API routes in `apps/web/app/api` stay a thin HTTP layer over it.

## When Basic runs

On when all of these hold; otherwise shorts stay placeholder videos at no cost:

- `POLLINATIONS_API_KEY` is set in `apps/web/.env.local` (secret key, `sk_...`; our key spends Quest credit only)
- `MEDIA` is not `sample`
- ffmpeg (with libass) is installed, or `FFMPEG_PATH` / `FFPROBE_PATH` point to it
- Explore is on (real scripts from Gemini). Basic on invented placeholder scripts would pay for nonsense

If Pollinations fails after retries, the short fails with a plain message. Nothing silently falls back to a placeholder.

## Models (Quest credit only, cheapest)

| Job | Default | Env override | Price |
|---|---|---|---|
| English voice | `zyphra/zonos3-mini`, voice `alloy` | `VOICE_MODEL_EN`, `VOICE_EN` | $0.000005 / audio token |
| Hindi voice | `microsoft/mai-voice-2.1`, voice `hi-IN-Arjun` | `VOICE_MODEL_HI`, `VOICE_HI` | $0.0000165 / audio token |
| Word timings | `openai/whisper-large-v3` | `TIMINGS_MODEL` | $0.0000453 / audio second |
| Pictures | `black-forest-labs/flux.1-schnell` | `IMAGE_MODEL` | $0.002 / image |
| Picture style | "warm storybook illustration, soft cinematic light, …, no text" | `IMAGE_STYLE` | |
| Caption font | Nirmala UI (Windows), Noto Sans Devanagari (Linux) | `CAPTION_FONT` | |

Hindi is not on the cheaper `mai-voice-2.1-flash`: Whisper can't read its audio (it heard "ah, ah, ah"), so captions would lose their timings. Pollinations doesn't report voice cost; we count about 25 audio tokens per second of speech.

## Steps of a Basic short

Example: the reference sample in `docs/samples/basic-short/` (3 scenes, Hindi, 12.3s, $0.0117).

### 1. Script (Explore, unchanged)
Gemini writes hook + 5–8 beats; each beat has `visual.prompt`, an English picture description.

### 2. Scenes
Scene 1 = hook + beat 1 (one picture), then one scene per beat (`scenesOf` in the pipeline).

| Scene | Spoken | Picture |
|---|---|---|
| 1 | जंगल का राजा शेर, गहरी नींद में सो रहा था। | Lion sleeping under a banyan tree |
| 2 | तभी एक नन्हा चूहा, उसकी पीठ पर दौड़ने लगा। | Mouse running across the sleeping lion's back |

### 3. Voice, one clip per scene
Voice model picked by the script's language. ffmpeg then cuts silence at the start, shortens any pause over 0.3s to 0.2s, and adds 0.15s at the end (the gap before the next scene). The trimmed clip's measured length is how long that scene's picture stays on screen: **this is what keeps picture and voice in sync**.

Example: scene 1 came back 4.18s, trimmed to 3.94s.

### 4. Word timings
Whisper gives each word's start and end inside the scene clip. If it heard the same number of words as the script, captions use the script's words at Whisper's times (Whisper sometimes misspells: चुहे for चूहे). Otherwise the script's words are spread over the speech by length (`captionTiming: estimated`).

### 5. Pictures, one per scene
Prompt = beat's `visual.prompt` + the style. Same seed for every picture of a short so they share a look. Requested at 1080×1920; `flux.1-schnell` returns 576×1024 and the renderer enlarges it. A redo that keeps a picture description reuses the picture instead of paying again.

### 6. Assembly (ffmpeg)
Per scene: picture upscaled ×2, slow zoom (in, out, in…), held for exactly the clip's length, with that clip's audio. Scenes joined; captions burned in from an ASS file: up to 4 words, spoken word in yellow, white text with a black outline in the lower third. Output H.264 + AAC, 1080×1920, 30 fps, plus a thumbnail at 1s.

### 7. Checks (unchanged)
Length 20–60s, first word by 1.5s, pace, caption lines, visual coverage (one picture per beat), policy, repeats, **audio** (within 3 LUFS of -14, measured with ffmpeg; the final mix is normalised to -14), **format** (9:16) and **file** (not empty). The Checks screen shows length, format, audio, captions and file as columns, and names anything else that blocked a short. A failed check redoes the step once; a second failure keeps the video and marks the short Needs attention.

### 8. Remake

For a short that needs attention or could not be made (`apps/web/lib/remake.ts`, `remakeShort` in the pipeline). The same topic is made again with what the checks found plus the user's notes added to the script prompt. "Slower voice" slows the voice to 0.9x; "Change the pictures" changes the picture seed; "Louder voice" needs nothing extra because every render is normalised. It costs the same as a new short, is charged to the same run, and writes new files, so the old video stays until the new one exists.

## Credits and usage

- Each paid call returns a usage record: step, provider, model, units, unit, unit price, cost. Gemini calls (topics, script, policy) report input and output tokens; thinking tokens bill as output. Gemini is charged at list price ($0.75 / $3.75 per 1M tokens) even on the free tier, so the Usage page shows what a real user would cost.
- The pipeline keeps them per short (`short.usage`) and for topic finding (`result.discoverUsage`).
- The runs API writes them to `usage_events` at every save and debits `credit_ledger` once per call (the event id is the usage id). Balance = sum of the ledger, in micro-dollars.
- **Before a run:** blocked (HTTP 402) if the balance is below about 0.01 (Gemini) + 0.03 × shorts (`EXPLORE_ESTIMATE_USD`, `BASIC_ESTIMATE_USD`).
- **During a run:** before each short, the balance is checked again; if it can't cover one more, the run stops there with the reason. A short already started always finishes.
- **Failed shorts** are still charged (the provider charged us); their calls are marked failed on the Usage page.
- `CREDIT_MULTIPLIER` (default 1) charges more credits than cost, for a margin later. Each event keeps cost and credits separately.
- **Test credits:** "Add 5 test credits" on the Usage page. Real payments are deferred.

## Usage page (`/usage`, link in the header with the balance)

Balance and add test credits; credits used today / 7 / 30 days; credits per day stacked by kind (topics & scripts, voice, caption timings, pictures) with a table view; by model (price, calls, units, credits, share, failed); by run, expanding to each short's cost per step. Filters: channel, 7 / 30 / 90 days.

## Known limits

- The character changes between scenes (different lion, sometimes two mice). Fix: reference images (deferred).
- Length follows the voice, so a script can run a little over its target.
- Captions are always in the lower third, even when that covers the subject.
- Pictures are 576×1024 enlarged, a little soft on a phone (`z-image-turbo` is sharper, paid balance).
- Voice cost is estimated (25 tokens/s); Pollinations' own usage history is not yet checked against ours.
- No background music.

## Testing

`backend/video/src/video.test.ts`: Pollinations client (Bearer key, retry, no retry on 4xx, punctuation dropped), caption alignment both ways, ASS file, config, and an ffmpeg test that voices, pictures and assembles a real mp4 and checks its length and streams. Pipeline tests cover scenes, timing offsets, one picture per scene, usage on shorts, and stopping before a short. DB tests cover charging once, multiplier, failed marking, report grouping and per-user scoping.

## Pro (to research)

Same pipeline with one change: **step 5 makes a short AI video clip per scene instead of a picture** (video models such as Veo or Kling), trimmed to the scene's voice length. Voice, timings, captions, assembly and credits stay as they are. Open questions for the research: which models and prices, clip lengths (4/6/8s) versus scene length, keeping a character the same across clips, how many clips need redoing, time per short, and whether only the hook gets video. Background: `docs/video-generation-research.md`.

## Change log

- 18 Dec 2026: ffmpeg was still killed on Railway (1 GB plan) at 440 MiB on the chart. The final assembly now reads the scenes through one concat input instead of one decoder per scene, and caps decoder and filter threads (`-threads`/`-filter_threads` = `FFMPEG_THREADS`, default 2): a decoder starts a thread per host core, so a many-core host used far more memory than a laptop. Peak on a 6-scene short: 330 MB (620 MB with 32 decoder threads under the old layout).
- 18 Dec 2026: only `MAX_RENDERS` (default 1) videos are assembled at once on the server (`apps/web/lib/render-limit.ts`), so two runs cannot push ffmpeg past the plan's memory. Temporary: removed when renders move to a worker (docs/TODO.md).
- 18 Dec 2026: ffmpeg errors now say when the system killed the process (usually out of memory), and the x264 encodes are capped at `FFMPEG_THREADS` (default 2) so a container that sees many host cores does not allocate a frame buffer set per core. The final assembly uses the `veryfast` preset: its peak memory fell from about 1 GB to about 490 MB on a 6-scene short, with a slightly smaller file.
- 17 Dec 2026: Basic built: voice per scene, word timings, one picture per scene, ffmpeg assembly with captions; usage-based credits and the Usage page.
- 17 Dec 2026: loudness normalised and checked, format and file checks, remake with notes, voice speed option, a run stops before making anything if there are too few good topics.
- 18 Dec 2026: the `PROVIDERS` setting is gone. A run counts as real (credits shown, spend counted, daily cap applied) when Explore or Basic video is on, i.e. when `POLLINATIONS_API_KEY` or `GEMINI_API_KEY` is set; otherwise it is a free placeholder sample run.
