# Research: premium features (B4–B7, C1–C3)

22 Dec 2026. Desk research only: model metadata read from the live Pollinations lists (`/audio/models`, `/image/models`, `/video/models`, `/openapi.json`, no key needed) and web sources. **No paid call was made.** Everything marked *unverified* needs the spike listed in the last section. B3 (idea prompt) is being built elsewhere and is not covered.

Prices are Pollinations pollen (1 = $1). Per-short figures assume 25 audio tokens per second of speech (the rate `backend/video/ARCHITECTURE.md` already uses); other providers may count tokens differently, so measure first.

## B4. Length setting

**Where the numbers are hard-coded today**
- Basic script prompt: `SCRIPT_RULES` in `backend/explore/src/providers.ts` ("5 to 8 beats. 60 to 110 spoken words ... about 30 to 40 seconds").
- Pro script prompt: the `LENGTH OVERRIDE` string in `packages/pipeline/src/pipeline.ts` ("3 or 4 beats, 35 to 50 spoken words"), `PRO_MAX_SECONDS = 20`, `PRO_CHECK_MAX_SECONDS = 22` (`packages/core/src/publishing.ts`).
- Length check: `checks.ts` defaults to 20–60 s; the pipeline passes `{ minS: 10, maxS: 22 }` for Pro. A 15 s Basic short would fail the default check.
- Basic scene count (5–8 beats) and `ProScriptSchema` (3–8 beats) in `packages/core`.

**Findings**
- Observed speech rate in our own rules is about 2.3–2.4 words per second (85 words ≈ 35 s; 42 words ≈ 18 s). Use `words ≈ seconds × 2.4`, range ±15 %, for English and Hindi. Re-measure per voice (B6), because a slower voice needs fewer words.
- Public data on the best Shorts length is mixed and not from YouTube. Sources agree on 15–35 s as a safe default; one dataset says 11–20 s earns the most median views, another says 50–60 s earns more for narrative content (2023 data, before the 3-minute limit). Nothing here beats "the shortest length that delivers the idea". [Piktochart](https://piktochart.com/blog/how-long-youtube-shorts/), [Quso](https://quso.ai/research/youtube-shorts-length), [VidIQ](https://vidiq.com/blog/post/youtube-shorts-algorithm/). Keep **30 s as the default** and offer 15 / 30 / 45 / 60.
- Pro length is a **cost cap, not a model limit**: `seedance-1-pro-fast` clips run 2–10 s. Cost is linear: 20 s ≈ $0.42, 30 s ≈ $0.63, 60 s ≈ $1.26 at $0.021/s, plus voice. So Pro length options should show their price.

**Design**
- One function `lengthPlan(targetS, pro)` in `packages/core` returns `{ minS, maxS, words: [lo, hi], beats: [lo, hi], scenes }`. The script prompt, the schema's beat bounds, the check limits and the cost estimate (A3) all read it. Today they are four separate constants.
- Beats scale with length: about one scene per 4–6 s (15 s → 3, 30 s → 5–6, 60 s → 8–10). Basic currently caps at 8, so 60 s needs the cap raised.
- Check window: target ±25 %, since the voice decides the real length.

## B5. Music by mood

**Today:** `sound.ts` synthesises one fixed C–Am–F–G pad for every short, free, no licence.

**Options**
| Option | Cost | Licence | Verdict |
|---|---|---|---|
| **0. Vary the synth** (key, tempo, chord set, pad/pluck timbre per mood, 5–6 presets) | free | none | Do first. Fixes "common everywhere" with no licence risk. Quality ceiling is low. |
| **1. Generated tracks** (`elevenlabs/music-v2.5`, $0.0025/s, paid balance) | ≈ $0.15 for one 60 s track; **generate once per mood and reuse**, so about $1 for a 6-mood library | Unclear. ElevenLabs' music terms are tiered by plan and the commercial table couldn't be read; third-party sources say free-plan output isn't commercial. We would be using it through Pollinations' account, so the plan tier is not ours to know. [ElevenLabs music terms](https://elevenlabs.io/eleven-music-model-specific-terms) | Ask Pollinations/ElevenLabs in writing before shipping. Best sound for the money. |
| **2. Free libraries** (Pixabay, YouTube Audio Library) | free | Pixabay allows commercial use but not redistributing tracks as standalone files; some Pixabay tracks are registered with Content ID, so claims can still occur. Audio Library and Creator Music tracks are cleared for use on YouTube, with no statement on use inside a third-party app. [Pixabay FAQ](https://pixabay.com/service/faq/), [YouTube Creator Music](https://support.google.com/youtube/answer/11611019) | Workable for a personal prototype, risky for a product. Needs a lawyer's read. |
| **3. Music built into video clips** (Seedance 2.x etc. generate sound) | included in clip price | Same question as 1 | Not for Basic; mixes with the voice badly. |

**Recommendation:** ship option 0 now with a `mood` field on the script (`calm`, `playful`, `tense`, `epic`, `warm`, `funny`) and toggle off in settings; add option 1 once the licence answer is in, using the same `mood` key and the same ducking in `buildMix`. Add `mood` to the script schema now so it is data we already have.

## B6. Voice A/B experiment

**Candidates on Pollinations (all from the live list)**
| Model | Paid-only | Price / audio token | Hindi | Notes |
|---|---|---|---|---|
| `microsoft/mai-voice-2.1` (current) | no | $0.0000165 | yes, 5 voices | Whisper reads it word for word |
| `openai/tts-1-hd` | no | $0.0000363 | untested | English voices fable/nova/onyx tried 18 Dec |
| `zyphra/zonos3-mini` | no | $0.000005 | yes (plan verified) | one preset voice (alloy) **and the only clone path** |
| `elevenlabs/eleven-v4-turbo` | **yes** | $0.00004 | "90+ languages" | 35 preset voices, delivery cues in text, **`/v1/audio/speech/with-timestamps` returns word alignment** |
| `elevenlabs/eleven-v4` | **yes** | $0.00008 | same | higher quality, 2× turbo |
| `elevenlabs/eleven-v3` / `multilingual-v2` / `flash-v2.5` | yes | not checked | | older/faster siblings |
| `google/gemini-3.8-flash-tts` | yes | $0.000009 audio tokens + text tokens | 30 voices; `instructions` field for tone | cheapest paid; style control |
| `qwen/qwen-audio-3.0-tts-flash` | yes | $0.000015 | | `instructions` for tone/dialect |
| `fish-audio/s2.1-pro` | yes | $0.0000158 | multi-language | emotion description |
| `x-ai/grok-tts` | yes | $0.000015 | | inline delivery cues |

At 25 tokens/s a 40 s short costs: mai $0.017, eleven-v4-turbo $0.04, eleven-v4 $0.08, gemini-3.8-flash-tts about $0.01 plus text. ElevenLabs token counting is *unverified*; Qwen's docs bill by character, so ElevenLabs may too.

**What the experiment must measure** (script in `experiments/voice-ab.mjs`, same pattern as `basic-sample.mjs`)
1. Same 4 passages: 2 English, 2 Hindi (one Devanagari, one Hinglish mixed script), each 25–40 words, taken from real generated scripts.
2. For every model × 2 voices: the audio file, real cost from the usage log, wall-clock time, and a Whisper round trip (word error rate against the script, so we know captions will align). Hindi failed this for `mai-voice-2.1-flash`, so it is a hard gate.
3. Blind listening sheet (candidate letters shuffled): naturalness, pacing, Hindi pronunciation, emotional range, 1–5. Web sources don't rank these models on Hindi or Hinglish, so only a listening test decides. [Smallest.ai notes the same](https://smallest.ai/blog/hindi-tts-apis-6-vendors-compared-for-indian-language-quality).
4. Speaking rate in words per second per voice (feeds B4).
5. For ElevenLabs only: compare `with-timestamps` alignment to Whisper. If it is exact, captions no longer need Whisper for those voices (saves $0.002 per short and removes the Hindi misspelling problem the architecture notes).

**Budget:** 4 passages × about 8 candidates × ~$0.03 ≈ **under $1.50** on the paid balance.
**Output:** a ranked table in this file, the chosen default per language, and 30 s preview samples for the Home voice picker.

## B7. Voice config per setting

Today `config.ts` has two hard-wired voices (`VOICE_MODEL_EN/HI`, `VOICE_EN/HI`) and one token rate. Needs:
- A registry `VOICES: { id, label, model, voice, lang, tokensPerSecond, usdPerToken, paidOnly, previewUrl, supportsTimestamps }`. The settings carry only the `id`.
- Pricing: `PRICES` in `packages/core/src/pricing.ts` already keys by model; add each chosen model there, and take `tokensPerSecond` from the registry (the cloned-voice plan already needs 22 for zonos).
- `paidOnly` voices are hidden or greyed when only the Quest key exists. Reuse the `proAvailable()` idea (a second key).
- Voices that return timestamps use them; others go through Whisper. Make this a flag on the registry entry, not a branch in the pipeline.
- Unknown id in an old saved setting falls back to the language default, never errors.

## C1. Voice cloning

- Only **`zyphra/zonos3-mini`** accepts `reference_audio` on Pollinations (public URL, ≤ 20 MiB, first 60 s used, one reference). It is Quest-credit eligible and cheap ($0.000005/token). The 22 Dec plan already verified English and Hindi round trips and 13–28 s latency per scene.
- ElevenLabs voices accept "custom ElevenLabs voice IDs" on `/v1/audio/speech`, `/with-timestamps` and `/v1/audio/voice-changer`, but **nothing in Pollinations' API creates one**, and a voice id belongs to the ElevenLabs account that made it. Using our own ElevenLabs account would mean a second provider, key and bill. *Unverified* whether Pollinations' ElevenLabs account could use such an id. Treat as out of scope unless the spike says otherwise.
- `eleven-multilingual-sts-v2` ($0.002/audio-second) converts a recording into another voice. It needs a target voice id, so same limit.
- Quality risk: cloned zonos voice versus the mai/ElevenLabs default. Include a zonos-with-reference column in the B6 listening test (use two real recordings), and cross-language (English reference → Hindi narration), which the plan marks as unverified.
- Consent and storage: unchanged from the plan (record in app, read a fixed sentence, Whisper-check it, delete the upload after the run).
- **Order change:** build after B6, because if the winning default is ElevenLabs the "My voice" path stays on zonos and is a visibly different tier. Make `VoiceRef` a registry concept (B7) so the clone is just a voice entry with `referenceUrl`.

## C2. Character consistency

**New finding: the cheap route exists.** DEFERRED says "Cheap model has no reference input; needs a paid model". The live list shows Quest-eligible (`paid_only: false`) image models that take reference pictures:
| Model | Price / image | References |
|---|---|---|
| `black-forest-labs/flux.2-klein-4b` | $0.005 | yes (edit/generate with reference pictures) |
| `microsoft/mai-image-2.7-flash` | token-priced ($0.0000075 per output token); cost per image not measured | up to 5 |
| `microsoft/mai-image-2.7` / `2.6` | token-priced, not measured | up to 5 |
| `black-forest-labs/flux.1-kontext-pro` | $0.03 | edit one picture in plain language |
| `black-forest-labs/flux.2-flex` | about $0.04 | reference edit |

**Basic path (pictures):** once per short, generate each character's sheet (one image per character, plain background, the existing fixed `look` text). Then each scene's picture is made with that character's sheet as `image` reference, plus the scene prompt. Cost: +1 image per character (max 4), then the same one image per scene, at about $0.005 (klein) instead of $0.002; the token-priced models need measuring. Roughly +$0.03–0.05 per short with klein. This replaces word-for-word look repetition, which only reduces drift.

**Pro path (clips), two routes**
| Route | Cost for 20 s | Notes |
|---|---|---|
| **A. Keep `seedance-1-pro-fast`, give it a start frame** (it supports `start_frame`): scene picture from the reference-image route above → animate | clips $0.42 + pictures about $0.05 | Cheapest and consistent: every clip starts from an on-model picture. Limit: drift during the 5–10 s of motion, no end frame. |
| **B. `seedance-2.0-fast`** with `reference_images` (up to 9) | 5 s max per clip, 480p, $0.07/s → $1.40 | Highest consistency per vendor claims (reference image anchors identity). **Only 480p and 4–5 s clips**, a quality step down from today's 720p. [Scenario guide](https://help.scenario.com/articles/7140699840-seedance-2-0-the-complete-guide) |
| C. `seedance-2.0-mini` | up to 10 s, 720p, $0.09/s → $1.80 | Same reference support, best resolution of the cheap 2.x options. |

Recommendation: spike A first. It adds almost nothing to cost. Escalate to C only if drift between frames is still visible.
Also *unverified*: how well these references hold for animals/cartoons. Vendor docs say stylised characters are safer than realistic human faces, which suits this app, but there are no independent tests.
Pricing impact for A3: Basic estimate +$0.05; Pro unchanged (A) or ×3–4 (B/C).

## C3. Speaking characters

What "speaking" means must be chosen first, because it decides the route.

| Route | How | Cost | Risks |
|---|---|---|---|
| **a. Native audio** (Seedance 2.x, Kling 3, Muse Video 2 generate speech from the prompt) | Put dialogue in the clip prompt | clip price only (e.g. $0.07–0.09/s) | The voice is the model's, so no consistent voice per character and no cloned voice. Vendor lip-sync language lists are EN, ZH, JA, KO, ES, FR, DE, PT: **no Hindi listed**. |
| **b. Audio-driven generation** (`reference_audios` on Seedance 2.x / Wan 3 / HappyWan) | Pass our own TTS line as the reference audio and prompt "sync dialogue to audio1" | same as a. | Seedance docs allow 3 audio references; works as lip-sync in vendor guides. Hindi *unverified*. Keeps our voice. |
| **c. Dub existing clip** (`prunaai/p-video-2-pro-lipsync`, `/video/lip-sync`) | Generate silent clip as now, then lip-sync our TTS onto it | $0.025/s extra → $0.50 per 20 s on top of the clip | Needs a visible face. Animals and cartoon faces are the risk. Output follows the shorter input. |
| **d. Talking character** (`heygen/heygen-avatar-6-turbo`, $0.05/s) | One illustrated character image + audio → talking video | $1.00 per 20 s if all dialogue | One reference image per clip; designed for photo/illustrated characters. Whole scene is the character talking, no action. |

Script change needed whatever the route: each beat gets `speaker` (`narrator` or a character name) and optional `line`; each character gets a voice id (B7); narrator beats keep today's flow. Captions already handle word timings per scene.

Recommendation: spike **c and b** on the lion and the mouse, in English and Hindi, 2 scenes each. If faces on animals fail, d (talking-head shots) is the fallback. Do not enable a before the voice question is settled. Needs C2 first, since a lip-sync model works best on a clean, on-model face.

## Spikes, in order, with budget

| # | Spike | Needs | Budget |
|---|---|---|---|
| S1 | Voice A/B (B6) | paid key | under $1.50 |
| S2 | Reference-image pictures, Basic (C2 Basic path): 3 scripts × 4 scenes, compare flux.2-klein-4b, mai-image-2.7-flash, kontext-pro against today's | Quest key only | under $0.50 |
| S3 | Start-frame clips (C2 route A): 2 scripts × 2 scenes at 5 s | paid key | about $0.50 |
| S4 | Lip-sync and audio-driven on animals (C3 b and c), English and Hindi | paid key | about $2.00 |
| S5 | Music: ask Pollinations about ElevenLabs music licence; generate one track per mood only after the answer | none, then about $1 | ≈ $1 later |
| S6 | Token counting for ElevenLabs and `with-timestamps` accuracy (inside S1) | paid key | included |

Total about **$5** of paid balance across S1–S4. Nothing above has been run.

## Sources
- Pollinations live model lists and OpenAPI: `https://gen.pollinations.ai/audio/models`, `/image/models`, `/video/models`, `/openapi.json` (read 22 Dec 2026)
- [YouTube Creator Music options](https://support.google.com/youtube/answer/11611019), [Pixabay FAQ](https://pixabay.com/service/faq/), [ElevenLabs Eleven Music terms](https://elevenlabs.io/eleven-music-model-specific-terms)
- [Scenario: Seedance 2.0 guide](https://help.scenario.com/articles/7140699840-seedance-2-0-the-complete-guide), [DataCamp: Seedance 2.0](https://www.datacamp.com/blog/seedance-2-0), [Luma: Seedance 2.0 basics](https://lumalabs.ai/learning-center/articles/seedance-2.0-basics)
- [Smallest.ai: Hindi TTS vendors](https://smallest.ai/blog/hindi-tts-apis-6-vendors-compared-for-indian-language-quality) (vendor blog, treat as indicative)
- Shorts length: [Piktochart](https://piktochart.com/blog/how-long-youtube-shorts/), [Quso](https://quso.ai/research/youtube-shorts-length), [VidIQ](https://vidiq.com/blog/post/youtube-shorts-algorithm/)
