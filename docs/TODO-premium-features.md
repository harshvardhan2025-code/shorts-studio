# TODO: premium features and trial experience

Started 23 Dec 2026. Goal: a very good **trial from the Home screen with no YouTube or Instagram link**, with every setting optional and defaulted, and better videos behind it. Backend first (it serves Home and channel runs alike), Home UI separately.

Companion docs: [research-premium-features.md](research-premium-features.md) (model and price research), [pro-video-pipeline.md](pro-video-pipeline.md) (how Pro works today), [discovery-pipeline-home.md](discovery-pipeline-home.md) (how Home discovery works). Longer-term postponements stay in [DEFERRED.md](DEFERRED.md); the main priority list is [TODO.md](TODO.md).

**Status as of 23 Dec 2026**, read from the working tree (76 files changed, **none of it committed**). "Built" means the code is there; I did not run tests for this list. Re-check a line before relying on it.

Legend: `[x]` built (uncommitted) · `[~]` partly built · `[ ]` not started · **spike** = needs a paid test first · **UI** = Home or Settings screen work.

Every item that changes Explore or video generation also updates `backend/explore/ARCHITECTURE.md` or `backend/video/ARCHITECTURE.md`, the "Shorts Studio pipeline explorer" artifact (bump its "as of" date), and `DEFERRED.md` if something is postponed (CLAUDE.md rules).

---

## 0. Before anything else

- [ ] **Commit the working tree in reviewable pieces.** 76 files are uncommitted across settings, parallel generation, clarity read, premium voices, My voice and docs. Split by feature (settings and estimate; parallel generation; script polish; voices; My voice) so each can be reviewed and reverted alone.
- [ ] **Run `pnpm test` and `pnpm typecheck`** on the whole tree and record the result here.

---

## 1. Backend foundation (A)

| | Item | Status | What is left |
|---|---|---|---|
| A1 | `ShortSettings` type, defaults, `resolveSettings` (`packages/core/src/settings.ts`) | `[x]` | Fields today: `n`, `pro`, `niche`, `language`, `premiumVoice`, `tone`, `audience`. Fields still to add are listed under B3, B4, B5. |
| A2 | Settings accepted by `/api/runs`, `/api/test-runs`, remake routes | `[x]` | Re-check remake routes send settings (see "settings not stored with a short" below). |
| A3 | `estimateRun` / `estimateFor` (`packages/core/src/estimate.ts`) | `[x]` | Must read the new settings (length, voice tier, character references) as they land; today it reads only `n` and `pro`. |
| A4 | Last-used settings per user; channel defaults | `[~]` | `/api/test-runs/settings` and `saveLastSettings` exist. Confirm channel defaults are stored in the profile and used by channel runs. |
| A5 | **Store the settings with each short** | `[ ]` | A remake of a test short falls back to defaults because the short row has no settings column (noted in DEFERRED). Add the column and migration; remake reads it. |

---

## 2. Independent backend improvements (B)

| | Item | Status | What is left |
|---|---|---|---|
| B1 | Parallel voice and clips within a short (`mapLimit`, `VOICE/CLIP/IMAGE_CONCURRENCY`) | `[x]` | Start each clip as soon as its **own** voice is ready (now: all voices, then all clips). In DEFERRED. |
| B2 | Script clarity read and one rewrite; spoken-language rules | `[x]` | Tune the prompt on 5-10 real topics; check cost stays near $0.01. |
| B3 | **Idea prompt in discovery** (free text steer, e.g. "festival stories") | `[x]` built 23 Dec 2026 with the Discovery screen (idea up to 5 lines, Auto/Ask me) | Add `idea` to `ShortSettings`; pass it into the Explore `terms` and `group` prompts and into the script prompt. Update `PROMPTS` in `brain.ts` and the Explore ARCHITECTURE. |
| B4 | **Length setting** | `[ ]` | Add `lengthS` to `ShortSettings` (15 / 30 / 45 / 60; default 30). One `lengthPlan(targetS, pro)` returning check window, word range, beat range; replace the four separate constants (`SCRIPT_RULES` words, Pro `LENGTH OVERRIDE`, `PRO_*_SECONDS`, `durationLimits`, beat min/max in `script.ts`). Pro stays capped by cost; show its price. |
| B5 | **Music by mood** | `[ ]` | Add `mood` to the script schema and a `music` on/off to settings. Tier 0 (free): 5-6 synth presets by mood in `sound.ts` (key, tempo, timbre). Tier 1: generated tracks (`elevenlabs/music-v2.5`, one per mood, reused) **after the licence answer**. |
| B5a | Ask Pollinations / ElevenLabs in writing whether generated music may be used in monetised YouTube Shorts from our account | `[ ]` | Blocks tier 1. See research doc. |
| B6 | Voice A/B | `[x]` | Done by ear in `experiments/voice-catalog.mjs` and `voice-eleven.mjs`; decision: ElevenLabs `eleven-v4` presets (see project memory). Left: write the result and the Hindi checks into `research-premium-features.md`; measure ElevenLabs token counting against our 25 tokens/s estimate. |
| B7 | Voice config per setting (`premiumVoice` tier, voice per character) | `[~]` | Premium voice catalog and character voices exist. Left: confirm cost per token in `PRICES`, fall back cleanly when no paid key, remove guessed ages and tags or check them by ear (DEFERRED), child and old-voice options. |

---

## 3. Features that needed a spike first (C)

| | Item | Status | What is left |
|---|---|---|---|
| C1 | **My voice (cloning)** | `[~]` | `/api/voice`, `myVoice` in runs and the script prompt exist. Left (from DEFERRED): cross-language use, wrong-language upload check, per-run choice, "try my voice on a sample". Re-check consent, storage and delete-after-run against the plan `superpowers/plans/2026-12-22-voice-cloning.md`. |
| C2 | **Character consistency** | `[~]` **spike** | `experiments/reference-spike.ts` exists (character image → keyframe edit model → 2 s Seedance clip from that frame). Run it, record the result in the research doc, then decide: Basic route (reference-image pictures with `flux.2-klein-4b`), Pro route (start-frame clips), or escalate to Seedance 2.x references. Update `estimateRun` with the added cost. |
| C3a | Per-character voices and a `speaker` per beat | `[x]` | In `pipeline.ts` (`voiceOf`, `scenesOf`). |
| C3b | **Characters actually speaking (lip-sync)** | `[ ]` **spike** | Needs C2 first. Test on the lion and mouse in English and Hindi: audio-driven Seedance 2.x (`reference_audios`), then dubbing with `prunaai/p-video-2-pro-lipsync` (+$0.025/s), fallback `heygen-avatar-6-turbo`. Vendor lists do not name Hindi, so test it. Budget about $2. |

---

## 4. Pro pipeline fixes (from `pro-video-pipeline.md`)

Do these **before** raising Pro cost with C2 or longer clips.

- [ ] **Per-short budget can trip on a redo** (to verify first). Each clip reserves $0.40 (`ESTIMATE.sceneClip`); four in parallel reserve $1.60, and a redo after about $0.50 is spent hits `0.5 + 1.2 + 0.4 > 2.0` and fails with a never-retried `BudgetError`. Write a unit test with a fake clip provider; then reserve the real per-clip price (seconds × model price) instead of a flat $0.40.
- [ ] **Round clip length better.** `ceil(voice seconds)` pays about half a second extra per clip (about $0.04 a short). Test whether the model accepts fractional seconds or trim the scene to the whole second instead.
- [ ] **The `length` redo goes back to voicing** and usually fails again. Send a too-long script back to scripting with "shorter".
- [ ] **"Change the pictures" does nothing for Pro** (seed is not used by clips). Make it re-roll the clip (new prompt wording or seed if supported), or hide the chip for Pro shorts.
- [ ] **Clip cache across a remake.** Today re-pays for every clip. Keep clips with the short (or object storage) so a remake that keeps a scene reuses it.
- [ ] **Camera plan is generated and dropped for Pro.** Either stop asking for `camera` and `focus` in the Pro script (saves tokens) or put the camera move in the clip prompt.
- [ ] **Look at clips before using them** (cheap vision check or a "wrong clip" redo of one scene). Today a wrong clip is paid for and shipped.
- [ ] **Mixed scenes (cost saver):** clips only for the hook and the key moment, animated stills for the rest. Brings a 20 s Pro short from about $0.45 to about $0.15-0.25. Needs a renderer that takes both per scene (it already accepts either per scene) and an `estimateRun` update. Do together with C2.
- [ ] **Store the thumbnail** (rendered and discarded today); upload as the YouTube thumbnail later.
- [ ] **Pro length options:** 15 / 20 / 30 s with the price shown. Not 60 s (about $1.3+ and above the beat and cost caps).

---

## 5. Discovery fixes (from `discovery-pipeline-home.md`)

- [ ] **YouTube search quota is shared (100 a day for all users).** A no-niche run uses up to 9. Fetch the three "most viewed Shorts" windows once every few hours into the database and share them across users; this removes 3 of 9 searches per run and makes the Home trial much cheaper in quota. Also queue or degrade gracefully when the quota is gone.
- [ ] **Say when discovery is a sample.** With no YouTube key or text-model key the trial silently makes invented topics. Show "demo mode" on the run.
- [ ] **Show sub-steps of Discover** (finding popular Shorts, choosing topics, studying) instead of one label for 1-3 minutes.
- [ ] **More than five niches on Home**, or a free-text niche (the idea prompt, B3, may cover it).
- [ ] **Story pattern is skipped** with the default text models. Decide: accept, or add a model that can watch videos for the top topic only.
- [ ] Languages beyond English and Hindi.

---

## 6. Home screen and Settings UI (D)

Only after the backend field exists. Everything optional, collapsed, with defaults, so one tap still starts a run.

- [ ] **"Customize (optional)" section in the run dialog** (`RunSetup.tsx`): idea prompt (B3), length (B4), tone, audience, voice tier (premium on/off exists), music (B5), characters speak (C3b, later).
- [ ] **Presets** that set several fields at once, for example Quick tip, Story, Funny.
- [ ] **Live estimate** from `estimateFor` (cost and minutes change with every setting). Basic and Pro price shown per short.
- [ ] **Voice picker with 30 s preview samples** (from the B6 catalog). No generation on click; samples are pre-rendered.
- [ ] **My voice on Home** (recording, consent, try-a-sample), using C1.
- [ ] **Gate paid options on the trial balance** (about 1 credit): show them greyed with the price rather than letting a trial user start a run it cannot finish.
- [ ] **Remember the last settings** in the form (backend exists, A4).
- [ ] **Settings page for channel defaults** (same fields, saved in the profile).
- [ ] Check at 1280 px and 820 px; no bordered card inside a card (`.sub`, `.tblwrap`).

---

## 7. Spikes and external answers

| | What | Needs | Budget | Status |
|---|---|---|---|---|
| S1 | Voice A/B with Whisper round trip | paid key | under $1.50 | `[x]` done by ear; write up |
| S2 | Reference-image pictures, Basic (`flux.2-klein-4b`, `mai-image-2.7-flash`, `flux.1-kontext-pro`) | Quest key | under $0.50 | `[~]` script exists |
| S3 | Start-frame Pro clips from on-model pictures | paid key | about $0.50 | `[~]` script exists |
| S4 | Lip-sync and audio-driven on animals, English and Hindi | paid key | about $2 | `[ ]` |
| S5 | Music licence answer, then one track per mood | none, then about $1 | | `[ ]` |
| S6 | Compare our cost numbers with Pollinations' usage history | key with `account:usage` | | `[ ]` (in DEFERRED) |
| S7 | Measure a real Pro short's cost per step from `usage_events` | a saved Pro run | free | `[ ]` (the $0.45 figure is calculated, not measured) |

---

## 8. Product and pricing decisions (yours)

- [ ] What a Pro short should cost the user, and whether to set `CREDIT_MULTIPLIER` above 1 (Pro is about $0.45 for 20 s; Basic about $0.03).
- [ ] Default length (suggested 30 s) and whether Pro is offered above 20 s.
- [ ] Trial limits: how many shorts and which paid options a free credit may buy.
- [ ] Whether music generated through Pollinations is acceptable for monetised channels (B5a).
- [ ] Which languages to offer on Home next.

---

## Suggested order

1. Commit and test the working tree (section 0).
2. B3 and B4 (settings that change what is made), then A3 reads them.
3. Section 4 budget bug (test first), then C2 spike results, then mixed scenes.
4. B5 tier 0 music; B5a in parallel.
5. Section 5 shared popular-Shorts cache (protects the quota before Home goes live).
6. Section 6 UI, in the order above.
7. C3b lip-sync last.

## 9. Discovery agent (after the Discovery screen)
- [x] Nothing trending for the idea: research it on the web with LangSearch and write topics from the articles (23 Dec 2026).
- [x] Research agent on LangGraph with Google News and web search tools, facts checked against their sources in code; also runs when trends are found but none is about the idea; Google News headlines in every run's topic step (23 Dec 2026).
- [ ] LangGraph agent for discovery with web and news search (the research fallback is a LangGraph agent with Google News and LangSearch; Google News feeds every run; the main steps are not a graph yet, see DEFERRED.md) and YouTube recents. The screen and the pause after topics are built; the agent behind them is not.
- [ ] More Ask me questions: research direction, merging overlapping ideas, find more topics.
- [ ] Edit the idea while the run is going (the canvas shows it editable; the app shows it read-only).
- [ ] 820px layout for the canvas design; a picture style per format.
