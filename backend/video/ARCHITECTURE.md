# Video generation: architecture

Video generation turns a finished script into a postable 9:16 short. There are two modes:

| Mode | How the picture is made | Status |
|---|---|---|
| **Basic** | One generated image per scene with a slow zoom, separate voice, word-by-word captions, synced by ffmpeg | **Built** (this file) |
| **Pro** | One generated **video clip** per scene (Seedance 1.0 Pro Fast), same voice, captions and sync. **At most 20 seconds long** | **Built** (step 5). Chosen per short with the "How many are Pro?" slider in the run dialog; the last shorts of a run are Pro, Basic ones are made first. **Paid accounts only** (`users.plan = 'paid'`): a free account sees nothing about Pro |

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

- `POLLINATIONS_API_KEY` is set in `apps/web/.env.local` (secret key, `sk_...`). **Video clips are paid-only models and use their own key, `POLLINATIONS_API_KEY_2`, which must be allowed to spend the paid balance (falls back to the main key if unset)** (a Quest-only key gets `402` on every clip and the short fails). Pictures, voice and timings work on Quest
- `MEDIA` is not `sample`
- ffmpeg (with libass) is installed, or `FFMPEG_PATH` / `FFPROBE_PATH` point to it
- Explore is on (real scripts from Gemini). Basic on invented placeholder scripts would pay for nonsense

If Pollinations fails after retries, the short fails with a plain message. Nothing silently falls back to a placeholder.

## Models (Quest credit only, cheapest)

| Job | Default | Env override | Price |
|---|---|---|---|
| English voice | `microsoft/mai-voice-2.1`, voice `en-US-Jasper` | `VOICE_MODEL_EN`, `VOICE_EN` | $0.0000165 / audio token |
| Hindi voice | `microsoft/mai-voice-2.1`, voice `hi-IN-Arjun` | `VOICE_MODEL_HI`, `VOICE_HI` | $0.0000165 / audio token |
| Word timings | `openai/whisper-large-v3` | `TIMINGS_MODEL` | $0.0000453 / audio second |
| Video clips (default) | `bytedance/seedance-1-pro-fast`, 9:16, 720p, 2–10 s, silent (`audio=false`) | `VIDEO_MODEL`, `VIDEO_STYLE`, `VIDEO_MIN_S`, `VIDEO_MAX_S`; `SCENE_VIDEO=off` goes back to pictures | $0.021 / second, **paid balance only** |
| Pictures (only with `SCENE_VIDEO=off`) | `black-forest-labs/flux.1-schnell` | `IMAGE_MODEL` | $0.002 / image |
| Picture style | "warm storybook illustration, soft cinematic light, …, no text" | `IMAGE_STYLE` | |
| Sound effects and music | made by ffmpeg, no model | `SFX=off`, `MUSIC=off` | free |
| Caption font | Nirmala UI (Windows), Noto Sans Devanagari (Linux) | `CAPTION_FONT` | |

English moved from `zyphra/zonos3-mini` (alloy, its only voice, $0.000005 / token) to `mai-voice-2.1` on 18 Dec 2026: steadier narration over long passages, Whisper reads it word for word, about $0.017 for a 40 s short instead of $0.005. Other voices tried that day, all Whisper-clean: `openai/tts-1-hd` fable, nova, onyx ($0.0000363, about $0.036 per short), `openai/tts-1` fable ($0.000015), `mai-voice-2.1` en-US-Olivia and en-IN-Priya. Change with `VOICE_EN`.

Hindi is not on the cheaper `mai-voice-2.1-flash`: Whisper can't read its audio (it heard "ah, ah, ah"), so captions would lose their timings. Pollinations doesn't report voice cost; we count about 25 audio tokens per second of speech.

## Steps of a Basic short

Example: the reference sample in `docs/samples/basic-short/` (3 scenes, Hindi, 12.3s, $0.0117).

### 1. Script (Explore, unchanged)
The script model writes hook + 5–8 beats and the picture plan. `characters`: everyone who appears (at most 4), each with one fixed English `look`. Each beat has `visual.prompt` (the place, the action and the light, not who looks like what), `characters` (who is in the picture), `shot` (framing wide, medium or close; camera push_in, pull_out, pan_left or pan_right; `focus` x and y from 0 to 1) and, on one beat, `impact: true`. All of these are optional: an older script without them renders as before.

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

### 5. Video clip, one per scene (Pro shorts)
The same prompt as below (framing, each character's look word for word, the beat's scene) plus a style line, sent to Seedance 1.0 Pro Fast as text to video, with no starting image. Clip length = the scene's voice length rounded up, kept between `VIDEO_MIN_S` and `VIDEO_MAX_S` (default 2 and 10, the model's range): a 6.3 s scene asks for 7 s ($0.147). A Pro short is at most 20 s (3 or 4 scenes, about 5 s each), so about **$0.4–0.5** in clips. **To test cheaply set `VIDEO_MAX_S=2`**: every clip is 2 s (about $0.04 each, about $0.17 a short; the clip is then slowed at most 1.3× and frozen on its last frame to fill the scene). The clip is silent; the voice is ours. A redo that keeps a scene's prompt and length reuses its clip. Pollinations takes a minute or two per clip and the call waits up to 10 minutes. The beat's camera plan is not applied (the model moves the camera); the `impact` sound and whooshes still land on the scene cuts.

#### Pictures (Basic shorts, and every short with `SCENE_VIDEO=off`)
Prompt = framing, then **each character in the picture with their fixed look copied word for word** (`Mimi: a small brown mouse with big round ears and a red scarf. Raja: a huge golden lion …`), then the beat's `visual.prompt`, then the style (`picturePromptOf` in the pipeline). The picture model cannot remember a character, so identical wording is what keeps one looking the same, and only the characters named in a beat are included so the model does not blend them. A beat that lists nobody gets any character whose name appears in its text; a script with one character always shows it. Same seed for every picture of a short so they share a look. Requested at 1080×1920; `flux.1-schnell` returns 576×1024 and the renderer enlarges it. A redo that keeps a picture description reuses the picture instead of paying again.

### 6. Assembly (ffmpeg)
Per scene with a **video clip**: scaled and cropped to 1080×1920 (lanczos; the clip is 720p), cut if longer than the voice, or slowed down by at most 1.3× and then its last frame held if shorter, with that scene's voice as the sound. Per scene with a **picture**: picture upscaled ×2, then the shot plan's camera move (`src/motion.ts`): eased (smoothstep) not constant speed, aimed at the planned focus point and kept inside the picture; with no plan, push in then pull out on alternate scenes. Held for exactly the clip's length, with that clip's audio. Scenes joined through one concat input. **The hook** is also shown as big yellow text near the top for the first 2.4 s (or the first scene, if shorter), so the first frame already says what the short is about. **Sound** (`src/sound.ts`, all synthesised by ffmpeg, free): a whoosh just before each cut, a hit at the start of the `impact` scene, and a quiet chord bed that is compressed whenever the voice speaks, then the whole mix normalised to -14 LUFS. Measured on a test render: the bed sits about 15 dB under speech in the gaps; peak ffmpeg memory for a 6-scene short stayed at about 345 MB. Captions burned in from an ASS file: up to 4 words, spoken word in yellow, white text with a black outline in the lower third. Output H.264 + AAC, 1080×1920, 30 fps, plus a thumbnail at 1s.

### 7. Checks (unchanged)
Length 20–60s, first word by 1.5s, pace, caption lines, visual coverage (one picture per beat), policy, repeats, **audio** (within 3 LUFS of -14, measured with ffmpeg; the final mix is normalised to -14), **format** (9:16) and **file** (not empty). The Checks screen shows length, format, audio, captions and file as columns, and names anything else that blocked a short. A failed check redoes the step once; a second failure keeps the video and marks the short Needs attention.

### 8. Remake

For a short that needs attention or could not be made (`apps/web/lib/remake.ts`, `remakeShort` in the pipeline). The same topic is made again with what the checks found plus the user's notes added to the script prompt. "Slower voice" slows the voice to 0.9x; "Change the pictures" changes the picture seed; "Louder voice" needs nothing extra because every render is normalised. It costs the same as a new short, is charged to the same run, and writes new files, so the old video stays until the new one exists. Topic discovery is never repeated: a short that could not be made has its topic saved, so "Try again" (a button on the failed short in the run page, and on the short page) remakes just that short. This also works for test shorts, which have no channel (`POST /api/test-runs/shorts/:id/remake`; the short belongs to the user, not a channel).

## Credits and usage

- Each paid call returns a usage record: step, provider, model, units, unit, unit price, cost. Gemini calls (topics, script, policy) report input and output tokens; thinking tokens bill as output. Gemini is charged at list price ($0.75 / $3.75 per 1M tokens) even on the free tier, so the Usage page shows what a real user would cost.
- The pipeline keeps them per short (`short.usage`) and for topic finding (`result.discoverUsage`).
- The runs API writes them to `usage_events` at every save and debits `credit_ledger` once per call (the event id is the usage id). Balance = sum of the ledger, in micro-dollars.
- **Before a run:** blocked (HTTP 402) if the balance is below about 0.01 (Gemini) + 0.04 × shorts (`EXPLORE_ESTIMATE_USD`, `BASIC_ESTIMATE_USD`).
- **During a run:** before each short, the balance is checked again; if it can't cover one more, the run stops there with the reason. A short already started always finishes.
- **Failed shorts** are still charged (the provider charged us); their calls are marked failed on the Usage page.
- `CREDIT_MULTIPLIER` (default 1) charges more credits than cost, for a margin later. Each event keeps cost and credits separately.
- **Free credit:** 1 credit when the user signs up (once per Google account), enough for a test run before any channel is linked. See `docs/database.md`.
- **Test credits:** "Add 5 test credits" on the Usage page. Real payments are deferred.

## Usage page (`/usage`, link in the header with the balance)

Balance and add test credits; credits used today / 7 / 30 days; credits per day stacked by kind (topics & scripts, voice, caption timings, pictures) with a table view; by model (price, calls, units, credits, share, failed); by run, expanding to each short's cost per step. Filters: channel, 7 / 30 / 90 days.

## Known limits

- The character changes between scenes (different lion, sometimes two mice). Fix: reference images (deferred).
- Length follows the voice, so a script can run a little over its target.
- Captions are always in the lower third, even when that covers the subject.
- Pictures are 576×1024 enlarged, a little soft on a phone (`z-image-turbo` is sharper, paid balance). Clips are 720p enlarged to 1080p: `seedance-2.0-fast` ($0.07/s, 4–5 s, 480p; faster, not sharper) and `seedance-2.0` ($0.18/s, 720p) are the next steps up in quality.
- A scene spoken for longer than `VIDEO_MAX_S` gets a clip of that length, slowed and then frozen on its last frame for the rest. Splitting long scenes into two clips is not built.
- Video clips are not checked by eye: a clip that shows the wrong thing is paid for and used.
- Voice cost is estimated (25 tokens/s); Pollinations' own usage history is not yet checked against ours.
- No background music.

## Testing

`backend/video/src/video.test.ts`: Pollinations client (Bearer key, retry, no retry on 4xx, punctuation dropped), caption alignment both ways, ASS file, config, and an ffmpeg test that voices, pictures and assembles a real mp4 and checks its length and streams. Pipeline tests cover scenes, timing offsets, one picture per scene, usage on shorts, and stopping before a short. DB tests cover charging once, multiplier, failed marking, report grouping and per-user scoping.

## Pro (to research)

Video clips per scene with Seedance 2.0 Fast are now what Basic does by default (see step 5). Pro is whatever goes beyond that. The older plan:

Same pipeline with one change: **step 5 makes a short AI video clip per scene instead of a picture** (video models such as Veo or Kling), trimmed to the scene's voice length. Voice, timings, captions, assembly and credits stay as they are. Open questions for the research: which models and prices, clip lengths (4/6/8s) versus scene length, keeping a character the same across clips, how many clips need redoing, time per short, and whether only the hook gets video. Background: `docs/video-generation-research.md`.

## Change log

- 28 Dec 2026: **Pro is for paid accounts only.** `isPaidUser` (`packages/db/src/auth.ts`) and `proFor` (`apps/web/lib/pro.ts`) decide it. A free account sees nothing about Pro in the run dialog or on the Usage page; a run that still asks for Pro shorts is made as Basic, and remaking an old Pro short makes a Basic one. There are no payments yet, so the plan is set by hand (`docs/database.md`).
- 21 Dec 2026: **sign-up credit and test runs.** The free credit moved from "link a channel" to sign-up (popup 02b). A user with no channel can start a test run (`beginTestRun`, `/api/test-runs`, screen `/test/[runId]`): same pipeline and pricing (Basic or Pro), shorts saved to the user, watch and download only; when the first channel is linked they move to its Ready tray. One test run at a time per user, the daily cap counts their test spend (`spentSinceByUser`). Needs `YOUTUBE_API_KEY` for real topics; without it a test run makes placeholder shorts.
- 21 Dec 2026: **A failed short can be retried without running discovery again,** including a test short. Retry is on the run page ("Try again" next to a short that could not be made) and the short page. **A Pro script may have 3 to 8 beats** (`ProScriptSchema`; Basic still 5 to 8): the Pro prompt asks for 3 or 4 beats, which the old 5 to 8 rule rejected, so every Pro short failed with "Array must contain at least 5 element(s)".
- 21 Dec 2026: **A Pro short is at most 20 s.** Its script prompt ends with a length override (hook and exactly 3 or 4 beats, 35 to 50 spoken words); the length check for a Pro short is 10 to 22 s (`PRO_CHECK_MAX_SECONDS`; the voice sets the real length, so a little over is allowed) instead of 20 to 60. A script that runs over fails the length check, is voiced again once, then needs attention (remake with "Shorter"). Clip cost is capped at about $0.5. The Pro estimate is now 4 clips of about 5 s plus $0.05 (about 0.47 credits, 0.22 with `VIDEO_MAX_S=2`), shown as 0.3 to 0.6 credits; the run dialog shows "up to 20 s" and a time estimate (about 2 minutes per Basic short, 5 per Pro short; clips take 40 to 90 s each).
- 21 Dec 2026: **Pro is on.** `RunOptions.pro` = how many of a run's shorts are Pro (the last ones; Basic are made first, `beforeShort(isPro)` checks the balance for the right price). A Pro short makes a Seedance clip per scene (step 5); a Basic short makes pictures as before. `withBasic` provides both; `SCENE_VIDEO=off` removes Pro. The run dialog slider is on when a Pollinations key is set; the API takes `pro`. Estimates: Basic `BASIC_ESTIMATE_USD` 0.04, Pro `PRO_ESTIMATE_USD` 1 (shown as 0.7 to 1.5 credits); per-short cap 1.2 Basic / 2 Pro, daily cap 15. A short remembers it was Pro (`topic.pro` in its stored row) so a remake uses the same mode. The Basic vs Pro dialog and the Usage page no longer say "coming soon".
- 21 Dec 2026: each scene is now a generated video clip (`bytedance/seedance-1-pro-fast`, 9:16, 720p, 2–10 s, silent, $0.021/s, paid balance) instead of one picture; `SCENE_VIDEO=off` brings pictures back; `VIDEO_MAX_S=2` makes every clip 2 s for cheap tests. New usage step `video`, unit `video_seconds`. A short costs about $1 instead of $0.04, so with video on the default balance estimate is 1 (`BASIC_ESTIMATE_USD`), the per-short cap 2 (`MAX_USD_PER_SHORT`) and the daily cap 15 (`MAX_USD_PER_DAY`).
- 18 Dec 2026: richer shorts. The script carries `characters` (one fixed look each), a `shot` plan per beat and one `impact` beat; picture prompts repeat each character's look word for word; camera moves are eased and aimed; the hook shows as text over the first frame; whooshes, a hit and a ducked music bed are synthesised by ffmpeg; the English voice is `microsoft/mai-voice-2.1` (`en-US-Jasper`). The per-short estimate went from $0.03 to $0.04. Not built, see DEFERRED.md: three candidates with a vision pick, reference-image model, 2.5D cutouts.
- 18 Dec 2026: ffmpeg was still killed on Railway (1 GB plan) at 440 MiB on the chart. The final assembly now reads the scenes through one concat input instead of one decoder per scene, and caps decoder and filter threads (`-threads`/`-filter_threads` = `FFMPEG_THREADS`, default 2): a decoder starts a thread per host core, so a many-core host used far more memory than a laptop. Peak on a 6-scene short: 330 MB (620 MB with 32 decoder threads under the old layout).
- 18 Dec 2026: only `MAX_RENDERS` (default 1) videos are assembled at once on the server (`apps/web/lib/render-limit.ts`), so two runs cannot push ffmpeg past the plan's memory. Temporary: removed when renders move to a worker (docs/TODO.md).
- 18 Dec 2026: ffmpeg errors now say when the system killed the process (usually out of memory), and the x264 encodes are capped at `FFMPEG_THREADS` (default 2) so a container that sees many host cores does not allocate a frame buffer set per core. The final assembly uses the `veryfast` preset: its peak memory fell from about 1 GB to about 490 MB on a 6-scene short, with a slightly smaller file.
- 17 Dec 2026: Basic built: voice per scene, word timings, one picture per scene, ffmpeg assembly with captions; usage-based credits and the Usage page.
- 17 Dec 2026: loudness normalised and checked, format and file checks, remake with notes, voice speed option, a run stops before making anything if there are too few good topics.
- 18 Dec 2026: the `PROVIDERS` setting is gone. A run counts as real (credits shown, spend counted, daily cap applied) when Explore or Basic video is on, i.e. when `POLLINATIONS_API_KEY` or `GEMINI_API_KEY` is set; otherwise it is a free placeholder sample run.
