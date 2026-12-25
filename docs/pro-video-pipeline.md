# Pro video generation: how it works today

Read on 22 Dec 2026 from the **working tree** (it includes uncommitted work: `ShortSettings`, parallel voice and clips with `mapLimit`, the clarity check and rewrite). Where the committed `main` differs, it is the sequential version described in `backend/video/ARCHITECTURE.md`. Nothing here was run; behaviour is read from code. Items marked **to verify** are conclusions from reading, not from a test.

Scope: only a **Pro short**, meaning a short whose scenes are AI video clips (Seedance), up to about 20 s. Basic (one picture per scene) shares most steps and is mentioned only where it differs. Topic discovery is summarised in one box; its details are in `backend/explore/ARCHITECTURE.md`.

Contents: [1 Overview](#1-overview) · [2 Run level](#2-from-click-to-run) · [3 One short](#3-one-pro-short-state-machine) · [4 Script](#4-step-1-script) · [5 Voice](#5-step-2-voice-per-scene) · [6 Clips](#6-step-3-video-clip-per-scene) · [7 Render](#7-step-4-render-ffmpeg) · [8 Checks and redo](#8-step-5-checks-and-the-redo-loop) · [9 Money](#9-money-estimates-caps-and-charging) · [10 Timeline](#10-timeline-of-one-pro-short) · [11 Remake](#11-remake) · [12 Observations](#12-observations-and-risks) · [13 File map](#13-file-map)

---

## 1. Overview

A Pro short is made in five steps after a topic exists. Each step's output feeds the next one:

```mermaid
flowchart LR
  T["Topic<br/>(title, angle, hook)"] --> S["1 Script<br/>hook + 3-4 beats<br/>characters, shots"]
  S --> V["2 Voice<br/>one audio clip per scene<br/>trimmed, timed"]
  V --> C["3 Video clips<br/>one Seedance clip per scene<br/>length = voice length"]
  C --> R["4 Render (ffmpeg)<br/>fit clips, captions,<br/>sound, loudness"]
  R --> K["5 Checks<br/>10 rules + policy"]
  K -->|pass| OK["Ready<br/>saved mp4"]
  K -->|fail, attempt 1| V
  K -->|fail, attempt 2| NA["Needs attention<br/>mp4 kept"]
```

Why this order: **the voice comes before the clips** because a clip's length is the scene's spoken length. Picture and sound stay in sync because the clip is cut to fit the voice, not the other way round.

What is paid, per step:

| Step | Provider call | Model (default) | Billed by |
|---|---|---|---|
| Script | text model (Gemini or Pollinations text) | `gemini-*` or `openai/gpt-6-luna` | tokens |
| Script clarity read | same text model | same | tokens |
| Voice | Pollinations `/v1/audio/speech` | `microsoft/mai-voice-2.1` | audio tokens (estimated at 25/s) |
| Word timings | Pollinations `/v1/audio/transcriptions` | `openai/whisper-large-v3` | audio seconds |
| Clips | Pollinations `/video/{prompt}` | `bytedance/seedance-1-pro-fast` | video seconds |
| Policy check | text model | same | tokens |
| Render | ffmpeg on our server | none | free |

---

## 2. From click to run

A Pro short is never made alone from the UI: it is part of a **run** (`n` shorts, `pro` of them Pro).

```mermaid
flowchart TD
  UI["Run dialog / Home test run<br/>n shorts, how many Pro"] --> API["POST /api/runs or /api/test-runs"]
  API --> BEGIN["begin() in apps/web/lib/runner.ts"]
  BEGIN --> G1{"Run already active<br/>for this channel / user?"}
  G1 -->|yes| E409["409"]
  G1 -->|no| G2{"Daily spend cap<br/>reached?"}
  G2 -->|yes| E429["429"]
  G2 -->|no| EST["estimateFor(settings)<br/>= explore + Basic x (n-pro) + Pro x pro"]
  EST --> G3{"Balance covers<br/>the estimate?"}
  G3 -->|no| E402["402 Not enough credits<br/>+ notification"]
  G3 -->|yes| SR["startRun() in store.ts<br/>(fire and forget, UI polls)"]
  SR --> PROV["Providers = base fakes<br/>+ Explore wrapper (real scripts)<br/>+ Basic wrapper (voice, clips, renderer)<br/>+ limitRenders (1 render at a time)"]
  PROV --> RP["runPipeline()"]
```

Conditions for Pro to exist at all (`apps/web/lib/video.ts`): `SCENE_VIDEO` is not `off`, a Pollinations key is set (`POLLINATIONS_API_KEY_2` for the paid balance, falling back to the main key, which gets `402` on clips), `MEDIA` is not `sample`, ffmpeg is installed, and Explore is on. Otherwise shorts are free placeholders.

### Inside `runPipeline()` (packages/pipeline/src/pipeline.ts)

```mermaid
flowchart TD
  A["enrich: expand profile to keywords"] --> B["discover: YouTube + trends -> topics<br/>(Explore, once per run)"]
  B --> C["select n topics<br/>(ban list, recent fingerprints)"]
  C --> D{"requireAll and fewer<br/>topics than n?"}
  D -->|yes| STOP1["Run stops: no_topics"]
  D -->|no| LOOP
  subgraph LOOP["for each selected topic, one after another"]
    E["pro = index >= n - pro<br/>(Basic first, Pro last)"] --> F["beforeShort(pro):<br/>charge so far, check balance<br/>covers one more short"]
    F -->|too low| STOP2["Run stops: credits"]
    F -->|ok| G["produceShort(topic, pro)"]
  end
```

Shorts of a run are made **strictly in sequence**. Parallelism exists only inside one short (voices side by side, clips side by side).

---

## 3. One Pro short: state machine

`produceShort()` drives a `ShortState` (`packages/core/src/state.ts`). Every transition is logged, which the run page shows as live progress.

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> scripting
  scripting --> voicing: script ready
  voicing --> visuals: all scenes voiced
  visuals --> rendering: all clips ready
  rendering --> checking: mp4 built
  checking --> ready: no failing check
  checking --> voicing: length, hook or audio check fails
  checking --> visuals: visual_coverage fails
  checking --> scripting: any other check fails
  checking --> needs_attention: failing check on attempt 2
  scripting --> failed: retries used up
  voicing --> failed: retries used up
  visuals --> failed: retries used up
  rendering --> failed: retries used up
  ready --> scheduled
  scheduled --> published
  failed --> [*]
  needs_attention --> [*]
```

Notes
- `MAX_ATTEMPTS = 2` counts **checks**, not calls: attempt 1 fails a check → one redo → attempt 2 fails → `needs_attention`. The video from the last attempt is still stored so the user can watch it.
- Inside every step each provider call is retried up to `tries` times (default 3, immediately, no backoff) by `retry()`, and each Pollinations request additionally retries 429/5xx after 3 s, 10 s, 30 s (`makePollinations`). A step that still fails ends the short as `failed`.
- `BudgetError` is never retried.

---

## 4. Step 1: Script

```mermaid
flowchart TD
  P["Prompt = topic title + angle + hook idea<br/>+ PRO LENGTH OVERRIDE:<br/>'at most 20 s, hook + exactly 3 or 4 beats, 35-50 spoken words'<br/>+ remake notes, if any"] --> L1["LLM call 1: task 'script'<br/>system: language, tone, audience<br/>+ SCRIPT_RULES + story pattern (Explore)"]
  L1 --> Z{"Matches ProScriptSchema?<br/>(3-8 beats)"}
  Z -->|no| R1["retry up to 3 times"]
  Z -->|yes| CL["LLM call 2: task 'clarity'<br/>'is this easy to follow when heard once?'"]
  CL --> Q{"clear?"}
  Q -->|yes| OUT
  Q -->|no, problems listed| RW["LLM call 3: rewrite once<br/>with the first draft and the problems"]
  RW -->|fails| OUT["First draft stands"]
  RW -->|ok| OUT["Script ready<br/>shown to user immediately"]
```

What the script contains (`packages/core/src/script.ts`):

| Field | Used for |
|---|---|
| `hook` (max 12 words) | spoken first, also shown as big yellow text for the first 2.4 s |
| `beats[]` (3-4 for Pro) | one scene per beat |
| `beat.text` | what is spoken in that scene |
| `beat.visual.prompt` | the place, action and light for the clip prompt |
| `beat.characters`, `characters[]` | names and one fixed English `look` each, repeated in clip prompts |
| `beat.shot` (framing, camera, focus) | **framing is used in the clip prompt text**; camera and focus are **not used for clips** (only for Basic pictures) |
| `beat.impact` | one beat gets a sound hit at its start |
| `title`, `description`, `caption`, `hashtags`, `cta`, `language` | publishing |

**Scenes** (`scenesOf`): scene 1 = hook + beat 1 spoken together, then one scene per remaining beat. So a script with 4 beats makes 4 scenes.

**Clip prompt** (`picturePromptOf`), per scene, in this order:
1. Framing sentence from `shot.framing` ("wide establishing shot, the whole scene visible", ...).
2. Each character in that beat: `Name: look` word for word.
3. `visual.prompt` (or `visual.query` if no prompt).
Then `basicSceneClips` appends the video style: "cinematic, smooth natural motion, soft light, rich colours, vertical 9:16, no text, no subtitles".

Example for a lion and mouse story, scene 2:
> `medium shot, characters seen from the waist up or at full body. Mimi: a small brown mouse with big round ears and a red scarf. Raja: a huge golden lion with a dark mane. A tiny mouse runs across the sleeping lion's back in dappled forest light. cinematic, smooth natural motion, ...`

Which characters count as "in the beat" (`charactersIn`): the beat's own list, else any character whose name appears in the beat text or prompt, and a script with exactly one character always shows it.

---

## 5. Step 2: Voice per scene

Scenes are voiced **side by side**, at most `VOICE_CONCURRENCY` (default 3) at a time; results keep script order (`mapLimit`).

```mermaid
flowchart TD
  S["scene text"] --> M["Meter.call: budget check<br/>reserve ESTIMATE.tts = $0.10"]
  M --> SP["Pollinations speech<br/>mai-voice-2.1, en-US-Jasper or hi-IN-Arjun<br/>-> raw.mp3"]
  SP --> FF["ffmpeg: silenceremove at start,<br/>pauses over 0.3 s cut to 0.2 s,<br/>+0.15 s pad at end,<br/>optional atempo (voice speed),<br/>-> clip.wav 44.1 kHz mono"]
  FF --> D["ffprobe: durationS"]
  D --> W["Whisper large-v3: word timings<br/>for this clip"]
  W --> AL{"heard word count ==<br/>script word count?"}
  AL -->|yes| WH["captions use script words<br/>at Whisper times"]
  AL -->|no| ES["captions spread script words<br/>over the speech by length (estimated)"]
  WH --> U["usage: voice (audio tokens, 25/s estimate)<br/>+ timings (audio seconds)"]
  ES --> U
  U --> OUT["{audio, words, durationS}"]
```

Result per scene: a WAV, its word times **inside that clip**, and `durationS`. After all scenes are done the pipeline shifts each scene's word times by the total length of earlier scenes to get times in the final video, and concatenates the WAVs.

**`durationS` of each scene decides everything downstream**: clip length, how long the scene is on screen, caption timing, and the total video length that the length check measures.

Example from the reference sample: scene 1 raw 4.18 s, trimmed 3.94 s.

---

## 6. Step 3: Video clip per scene

Runs after all voices, side by side, at most `CLIP_CONCURRENCY` (default 4). Each clip takes about 40-90 s at Pollinations and the call waits up to 10 minutes.

```mermaid
flowchart TD
  SC["scene i: prompt + voice durationS"] --> KEY["cache key = clip prompt + ceil(durationS)"]
  KEY --> HIT{"in this short's<br/>in-memory cache?"}
  HIT -->|yes| REUSE["reuse bytes, no charge"]
  HIT -->|no| BUD["Meter.call: budget check<br/>reserve ESTIMATE.sceneClip = $0.40"]
  BUD --> LEN["seconds = ceil(durationS)<br/>clamped to VIDEO_MIN_S 2 .. VIDEO_MAX_S 10"]
  LEN --> API["GET /video/{prompt}<br/>model seedance-1-pro-fast<br/>duration=seconds, aspectRatio=9:16<br/>audio=false (silent)"]
  API --> OK{"200 and video/*?"}
  OK -->|no, 429/5xx| WAIT["wait 3 s, 10 s, 30 s, retry"]
  WAIT --> API
  OK -->|yes| BYTES["mp4 bytes (720p)"]
  BYTES --> USE["usage: video, seconds x $0.021"]
  USE --> CACHE["store in cache"]
```

Facts
- **No start frame, no reference image.** Each clip is text to video, so nothing links one clip's character to the next except the repeated `look` text. This is why characters change between scenes.
- Seedance picks its own camera movement; the script's `camera` and `focus` are ignored.
- `ceil(durationS)` means the clip is up to 1 s longer than the scene (average about 0.5 s paid for and cut off). A scene longer than 10 s gets a 10 s clip that is slowed (max 1.3x) and then frozen on its last frame.
- Cost per scene: `seconds x $0.021`. A 4-scene short with 5 s clips: 20 s = **$0.42**.
- The cache lives only inside one `produceShort` call. A manual remake starts a new one, so it re-pays for every clip.

---

## 7. Step 4: Render (ffmpeg)

Only one render runs at a time on the server (`limitRenders`, `MAX_RENDERS=1`) because a render peaks near 330-500 MB and the small host has 1 GB. Other steps are not limited.

```mermaid
flowchart TD
  IN["per scene: clip.mp4, voice WAV, durationS, word times<br/>+ script (hook), impact flags"] --> LOOP
  subgraph LOOP["each scene -> sceneN.mkv"]
    A["ffprobe clip length"] --> B{"clip shorter<br/>than voice?"}
    B -->|yes| SL["slow by min(1.3, voice/clip)"]
    B -->|no| NS["no slowing"]
    SL --> FIT
    NS --> FIT["scale to cover 1080x1920 (lanczos), crop,<br/>30 fps, hold last frame if still short,<br/>cut to ceil(durationS x 30) frames"]
    FIT --> MUX["use ONLY the scene's voice as audio<br/>(clip has no sound anyway)"]
  end
  LOOP --> ASS["Build captions.ass:<br/>hook text (yellow, top, first 2.4 s)<br/>4 words at a time, spoken word yellow"]
  LOOP --> CUES["Sound cues:<br/>whoosh 0.1 s before each cut<br/>hit at start of impact scene"]
  CUES --> MIX["Audio mix: voice + whooshes + hit<br/>+ synthesised chord bed ducked under voice<br/>(sidechain compress)"]
  ASS --> FINAL
  MIX --> FINAL["Final pass: concat scenes (one input),<br/>burn captions, loudnorm -14 LUFS,<br/>H.264 + AAC, veryfast, 2 threads"]
  FINAL --> OUT["final.mp4 + thumb.jpg at 1 s<br/>durationS, firstWordAtS, loudness, 1080x1920"]
```

Details that matter
- Scene length on screen = `durationS` from the voice, to the frame.
- The clip's own audio is never used; the final audio is built from our voice, whoosh and hit effects, and the music bed (all synthesised by ffmpeg, free).
- Music: one fixed C-Am-F-G pad for every short (`sound.ts`). `MUSIC=off` and `SFX=off` disable.
- Captions are always in the lower third, even over the subject.
- The thumbnail is produced but not stored or uploaded today.

---

## 8. Step 5: Checks and the redo loop

After the render, one policy LLM call, then `runChecks`:

| Check | Pass rule | Level if it fails | Redo goes to |
|---|---|---|---|
| `length` | **Pro: 10-22 s** (Basic 20-60) | fail | voicing |
| `hook_timing` | first word by 1.5 s and hook at most 12 words | fail | voicing |
| `audio` | within 3 LUFS of -14 | fail | voicing |
| `visual_coverage` | one distinct clip per beat | fail | visuals |
| `caption_lines` | on-screen text at most 2 lines of 32 characters | fail | scripting |
| `title`, `instagram_caption`, `repetition`, `policy`, `format` (9:16), `file` (non-empty) | as named | fail | scripting |
| `pace` | 130-190 words per minute | **warn only** | none |
| `cta` | has one | warn only | none |

```mermaid
flowchart TD
  CK["checks run (attempt n)"] --> F{"any fail?"}
  F -->|no| READY["state ready<br/>store mp4"]
  F -->|yes| N{"attempt < 2?"}
  N -->|no| NA["state needs_attention<br/>store mp4 anyway"]
  N -->|yes| W{"first failing check"}
  W -->|"length / hook_timing / audio"| RV["redo from voicing:<br/>re-voice all scenes,<br/>then clips (cache may hit), render, check"]
  W -->|visual_coverage| RC["redo from visuals:<br/>clips again, render, check"]
  W -->|"anything else"| RS["redo from scripting:<br/>new script, voice, ALL new clips"]
```

Length is the check most likely to fail for Pro. The script is asked for 35-50 words (about 18 s), the voice sets the real length, and the window is 10-22 s. A long script that runs over 22 s fails `length` and goes back to **voicing**, which re-speaks the same text and usually fails again for the same reason. The recommended fix for that case in the docs is a remake with "Shorter", which rewrites the script.

---

## 9. Money: estimates, caps and charging

### What a typical 4-scene, 20 s Pro short costs

| Item | Units | Price | Cost |
|---|---|---|---|
| Script + clarity + policy (text) | about 3 calls | token prices | about $0.01 |
| Voice, 4 scenes | about 20 s x 25 tokens | $0.0000165 | about $0.008 |
| Word timings, 4 scenes | about 20 audio seconds | $0.0000453 | about $0.001 |
| **Video clips** | **4 x 5 s = 20 s** | **$0.021** | **$0.42** |
| Render | ffmpeg | free | 0 |
| **Total** | | | **about $0.45** |

Clips are about 93 % of a Pro short; a Basic short is about $0.03.

### Where money is checked

```mermaid
flowchart TD
  A["Before the run<br/>estimateFor: explore + Basic x n + Pro x pro<br/>Pro estimate = 0.05 + 4 x 5 s x $0.021 = $0.47"] -->|balance lower| X1["402, nothing started"]
  A --> B["Before each short<br/>charge what is spent, balance must cover<br/>one more short of this type"]
  B -->|lower| X2["Run stops early,<br/>finished shorts kept"]
  B --> C["During a short: Meter per short<br/>cap = MAX_USD_PER_SHORT (Pro default $2)<br/>before every call: spent + reserved + estimate <= cap"]
  C -->|over| X3["BudgetError: short fails"]
  C --> D["After each call: real cost from the<br/>usage record (model, units, unit price)"]
  D --> E["Run checkpoints write usage_events<br/>and debit credit_ledger once per call id"]
```

- 1 credit = $1; `CREDIT_MULTIPLIER` (default 1) adds a margin.
- A short that fails or needs attention is still charged: the provider charged us.
- Daily cap per channel (or per user for test runs): `MAX_USD_PER_DAY` default $15.
- The estimate for the clips is $0.40 per call (`ESTIMATE.sceneClip`), used **only** for the cap check, not for charging.

---

## 10. Timeline of one Pro short

Approximate wall-clock, 4 scenes, default concurrency, no redo:

```mermaid
gantt
  title One Pro short (seconds from start, approximate)
  dateFormat X
  axisFormat %s
  section Script
  script + clarity            :a1, 0, 15
  section Voice (3 at a time)
  scenes 1-3 voice + trim + whisper :a2, after a1, 15
  scene 4 voice               :a3, after a2, 12
  section Clips (4 at a time)
  4 clips in parallel         :a4, after a3, 75
  section Render
  wait for render slot + ffmpeg :a5, after a4, 40
  section Check
  policy + checks + store     :a6, after a5, 8
```

Numbers are estimates from the architecture notes (clips 40-90 s each, about 5 minutes per Pro short in the run dialog). The structure shows what is serial: script → voices → clips → render → check. Parallelism only helps within a stage: voices (3) and clips (4). Two things still wait on each other even though they could not need to:

- Scene 4's voice starts only after one of the first three finishes (limit 3), and **no clip starts until all voices are done**, because the pipeline waits for the whole voice stage.
- The render waits for the single global render slot.

---

## 11. Remake

For a short that needs attention or failed (`apps/web/lib/remake.ts`, `remakeShort`).

```mermaid
flowchart TD
  U["User: 'Try again' or chips + notes<br/>Slower voice / Change the pictures / Shorter ..."] --> R["remake route"]
  R --> E["estimate: Pro price again if the short was Pro<br/>(topic.pro in the stored row)"]
  E --> B{"balance ok?"}
  B -->|no| X["402"]
  B -->|yes| P["remakeShort(): produceShort from scripting<br/>pro = was Pro, notes added to the script prompt,<br/>seedSalt if 'Change the pictures'"]
  P --> OUT{"video produced?"}
  OUT -->|yes| REPL["new files written, then old video replaced"]
  OUT -->|no| KEEP["old video and script kept"]
```

- The topic is saved, so discovery never repeats.
- Whole short is re-made: new script, new voices, **new clips, all paid again** (the clip cache is per call).
- "Change the pictures" changes the picture seed, which affects only Basic pictures; Pro clips do not use the seed, so for Pro that chip changes nothing unless the script changes.
- The remake is charged to the same run.

---

## 12. Observations and risks

These come from reading the code. Order is by how likely each is to hurt.

1. **A Pro redo after a failed check can trip the per-short cap (to verify).** The cap is $2. Each in-flight clip reserves $0.40 in the budget check (`Meter.reserved`), and four clips run at once. In attempt 1 the check is `0.05 + 1.2 + 0.4 = 1.65 <= 2`, fine. After attempt 1 about $0.45-0.50 is already spent, so in attempt 2, when the **4th** clip has no cache hit (any redo from `scripting`, or a re-voice that changes a length by a second), the check is `0.5 + 1.2 + 0.4 = 2.1 > 2`, which throws `BudgetError`, which is never retried, and the short ends `failed` with the cap message. A 3-beat short does not hit it (`1.7`). Fix options: estimate per clip from the real price (`seconds x price`, about $0.1) or raise the reservation only for what is in flight. A unit test with a fake clip provider would confirm.
2. **No visual continuity between scenes.** Text to video with no reference images; only repeated `look` text. Known limit in the architecture doc.
3. **Clips are never checked by eye.** A wrong or odd clip is paid for and used. `visual_coverage` only checks that a clip exists.
4. **Clips start only after all voices finish.** Starting scene 1's clip as soon as scene 1 is voiced would hide most of the voice time.
5. **`ceil(durationS)` wastes about half a second per clip** (about $0.01 per scene, $0.04 a short), and any scene over 10 s gets a frozen tail.
6. **Camera plan not applied to clips.** `shot.camera` and `focus` are generated by the script model and then dropped for Pro, which pays tokens for fields it does not use.
7. **The `length` redo loops back to voicing**, which re-pays for voices and, if lengths change, clips, and usually fails the same way (too many words). Redoing from scripting with "shorter" would be the working fix.
8. **Cap and retry interplay.** `retry()` retries a failed clip call up to 3 times, and each attempt may be a full paid generation if Pollinations bills a call that later errors. The Usage page marks failed calls; real double billing was not observed and is **to verify**.
9. **Single render slot** (`MAX_RENDERS=1`) serialises all users' final steps; Pro clips arrive fast and then queue.
10. **Music is identical on every short.** Sound design is a fixed synth bed.
11. **State is in server memory** while a run is active; a restart loses the run in progress (finished shorts are saved).
12. **Thumbnails** are rendered and thrown away.

Each item above maps to a candidate in the premium-feature plan: 2 and 3 to C2, 4 to B1 follow-up, 5 and 6 to B4, 10 to B5, 1 to a bug fix before any new Pro cost increase (C2 makes the cap more likely to trip).

---

## 13. File map

| Step | File | Function |
|---|---|---|
| Run start, caps, balance | `apps/web/lib/runner.ts` | `begin` |
| Run record, progress, checkpoints | `apps/web/lib/store.ts` | `startRun` |
| Pro availability, estimates, concurrency env | `apps/web/lib/video.ts` | `proAvailable`, `proEstimateUsd`, `estimateFor`, `concurrency` |
| Estimate maths | `packages/core/src/estimate.ts` | `estimateRun` |
| Run loop, short loop, redo | `packages/pipeline/src/pipeline.ts` | `runPipeline`, `produceShort`, `scenesOf`, `picturePromptOf`, `mapLimit`, `clarityProblems` |
| Script schema, Pro beats 3-8 | `packages/core/src/script.ts` | `ScriptSchema`, `ProScriptSchema` |
| Script prompt rules | `backend/explore/src/providers.ts` | `SCRIPT_RULES`, `SCRIPT_SCHEMA` |
| Voice, clips, render, wrapper | `backend/video/src/basic.ts` | `basicVoice`, `basicSceneClips`, `basicRenderer`, `withBasic` |
| Models, style, sound switches | `backend/video/src/config.ts` | `basicConfig` |
| HTTP to Pollinations, retries | `backend/video/src/pollinations.ts` | `makePollinations` |
| Captions | `backend/video/src/captions.ts` | `alignWords`, `buildAss` |
| Sound | `backend/video/src/sound.ts` | `cuesFor`, `buildMix`, `musicBed` |
| ffmpeg helpers | `backend/video/src/ffmpeg.ts` | `ffmpeg`, `durationOf`, `loudnessOf` |
| Render limit | `apps/web/lib/render-limit.ts` | `limitRenders` |
| Checks, redo mapping | `packages/core/src/checks.ts` | `runChecks`, `redoStepFor` |
| State machine | `packages/core/src/state.ts` | `nextState`, `MAX_ATTEMPTS` |
| Pro length constants | `packages/core/src/publishing.ts` | `PRO_MAX_SECONDS`, `PRO_CHECK_MAX_SECONDS` |
| Budget, estimates per call | `packages/core/src/budget.ts`, `packages/providers/src/meter.ts` | `assertBudget`, `Meter`, `ESTIMATE` |
| Prices, usage records | `packages/core/src/pricing.ts` | `PRICES`, `usageItem` |
| Remake | `apps/web/lib/remake.ts`, `pipeline.ts` | `remakeShort` |
