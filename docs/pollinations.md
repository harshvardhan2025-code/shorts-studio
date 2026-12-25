# Pollinations (text, voice, images, word timings)

Topics, scripts and the policy check (text), and Basic shorts' voice, images and caption timings, all come from [Pollinations](https://enter.pollinations.ai). Gemini is only used when `LLM_PROVIDER=gemini` is set. Design: [2026-12-17-basic-video-and-credits-design.md](superpowers/specs/2026-12-17-basic-video-and-credits-design.md).

All requests below were run against the live API on 17 Dec 2026 and returned HTTP 200.

## Setup

1. Make a key at https://enter.pollinations.ai/keys. Use the **secret** key (starts with `sk_`).
2. Put it in `apps/web/.env.local` (git-ignored), never in code or chat:
   ```
   POLLINATIONS_API_KEY=sk_...
   ```
3. Every request sends it as **`Authorization: Bearer sk_...`**. The word `Bearer` and a space are required.

To use the curls below in Git Bash, load the key first:

```bash
export $(grep -E "^POLLINATIONS_API_KEY=" apps/web/.env.local | tr -d '\r')
```

In Postman, put `Bearer sk_...` in the Authorization header, and use **Send and Download** for voice and image requests, because they return a file, not JSON. Avoid Windows Command Prompt for Hindi text: it can garble it.

## Quest credit only

The balance has two parts: **Quest** (free credit) and **paid**. Our key may spend only Quest credit, so we only use models with `paid_only: false`. A paid-only model returns `402 QUEST_POLLEN_ONLY`. 1 pollen = $1.

The cheapest Quest models, and the ones we use:

| Job | Model | Voice | Price |
|---|---|---|---|
| Text: topics, scripts, policy check | `openai/gpt-6-luna` | | $0.075 in / $0.375 out per 1M tokens |
| Text, backup 1 | `openai/gpt-5.4-nano` | | $0.15 in / $0.9375 out per 1M tokens |
| Text, backup 2 | `z-ai/glm-5.3-flash` | | $0.1125 in / $0.375 out per 1M tokens |
| English voice | `microsoft/mai-voice-2.1` | `en-US-Jasper`; also Olivia, Ethan, Grant, Harper, Iris, Sage (en-US), Priya, Dhruv (en-IN), Emily, Harry (en-GB), Isla (en-AU) | $0.0000165 / audio token |
| Hindi voice | `microsoft/mai-voice-2.1` | `hi-IN-Arjun`; also Dhruv, Grant (male), Kavya, Priya, Harper (female) | $0.0000165 / audio token |
| Images | `black-forest-labs/flux.1-schnell` | | $0.002 / image |
| Word timings | `openai/whisper-large-v3` | | $0.0000453 / audio second |

The text models try in that order: the next one is used when a model is busy, rate-limited or returns invalid JSON. `TEXT_MODEL` and `TEXT_FALLBACK_MODELS` change them. They cannot watch videos, so the story-pattern step is skipped (see `backend/explore/ARCHITECTURE.md`). Hindi uses `mai-voice-2.1` and not the cheaper `-flash` (see the known issue below).

The full model lists with prices need no key: `https://gen.pollinations.ai/text/models`, `/audio/models` and `/image/models`.

**Known issue (17 Dec 2026):** Whisper could not read the Hindi audio from `mai-voice-2.1-flash`. It returned only `।` with `language=hi`, and "ah, ah, ah" without it. The same Hindi sentence spoken by `microsoft/mai-voice-2.1` (not flash, also Quest, $0.0000165 / audio token) came back word for word with timings. English timings from `zonos3-mini` work.

## Video clips (paid balance only)

`bytedance/seedance-1-pro-fast` is `paid_only: true`: the key must be allowed to spend the paid balance, or every call returns `402`. $0.021 per second, 2–10 s, 720p, 9:16, text or start-frame to video. Models and prices: `GET /image/models` (entries with `category: video`).

```bash
curl "https://gen.pollinations.ai/video/A%20lion%20sleeping%20under%20a%20banyan%20tree?model=bytedance/seedance-1-pro-fast&duration=2&aspectRatio=9:16&audio=false" \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY" -o clip.mp4
```

Returns the MP4 (a minute or two). `audio=false` leaves out the sound track; the voice is ours. Not yet run against the live API with a paid key: the request is from the OpenAPI spec (21 Dec 2026).

## Voices per character (22 Dec 2026)

Catalogs and matching: `backend/video/src/voices.ts`; the experiments that made them: `experiments/voice-catalog.mjs` (clones), `voice-eleven.mjs`, `build-voice-catalogs.mjs`.

- **Clone a reference clip:** `POST /v1/audio/speech` with `model: zyphra/zonos3-mini`, `voice: alloy` and `reference_audio: <public URL>`. Upload the clip first: `POST https://media.pollinations.ai/upload` (raw body, `Content-Type`, Bearer key) returns `{ id, url }`; `DELETE https://media.pollinations.ai/media/{id}` removes it. `zonos3-mini` and `mai-voice-2.1` only return mp3 or **24 kHz** `pcm` (no `wav`); Qwen and ElevenLabs return `wav` (ElevenLabs `pcm` is **44.1 kHz**).
- **Described voices (reference clips):** `qwen/qwen-audio-3.0-tts-flash` (paid only) takes `instructions` such as "The voice of a cheerful 9 year old girl". Its voices (`longanhuan_v3.6`, `longpaopao_v3.6`, `loongjohn`, ...) read both English and Hindi.
- **A reference reading the other language** fails: tested 23 Dec 2026 with a recorded-style sample, an English voice reading Hindi came out as gibberish and a Hindi voice reading English was cut off and garbled, while the same language was clean. So the base catalog has a clip per language, and a user's own voice works only in the language it was recorded in.
- **ElevenLabs:** `elevenlabs/eleven-v4` ($0.00008 per audio token) and `eleven-v4-turbo` ($0.00004), paid only (`POLLINATIONS_API_KEY_2`; the other key gets 402). Presets: rachel, domi, bella, elli, charlotte, dorothy, sarah, emily, lily, matilda, adam, antoni, arnold, josh, sam, daniel, charlie, james, fin, callum, liam, george, brian, bill (plus OpenAI-style names). About 13 audio tokens per second of speech; the reply header `x-usage-completion-audio-tokens` has the exact count. Delivery cues in square brackets before the text work and are not read aloud. English and Hindi both read back word for word with Whisper.

## Requests

### Balance

```bash
curl https://gen.pollinations.ai/account/balance \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY"
```

Returns `{"balance":7.48,"accountBalance":{"total":7.48,"tier":5.48,"paid":2}}`. `tier` is the Quest part.

### English voice

```bash
curl https://gen.pollinations.ai/v1/audio/speech \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"zyphra/zonos3-mini","voice":"alloy","input":"The lion was the king of the jungle, but today a tiny mouse saved his life."}' \
  -o english.mp3
```

Returns an mp3 (5.4s for this sentence).

### Hindi voice

```bash
curl https://gen.pollinations.ai/v1/audio/speech \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"microsoft/mai-voice-2.1-flash","voice":"hi-IN-Arjun","input":"जंगल का राजा शेर, लेकिन आज उसकी जान एक छोटे से चूहे ने बचाई।"}' \
  -o hindi.mp3
```

Returns an mp3 (10.5s for this sentence). Other voices keep the `hi-IN-` prefix, for example `hi-IN-Kavya`. For `microsoft/mai-voice-2.1`, change only `model`.

### Image (returns the image file)

```bash
curl "https://gen.pollinations.ai/image/A%20lion%20and%20a%20mouse%20in%20a%20jungle%2C%20storybook%20illustration?model=black-forest-labs/flux.1-schnell&width=1080&height=1920&seed=7" \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY" \
  -o scene.jpg
```

The prompt goes in the URL, URL-encoded. The same `seed` with the same prompt gives the same picture. `flux.1-schnell` returns 576×1024 when asked for 1080×1920; we enlarge it in ffmpeg.

### Image (returns JSON)

```bash
curl https://gen.pollinations.ai/v1/images/generations \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"prompt":"A lion and a mouse in a jungle, storybook illustration","model":"black-forest-labs/flux.1-schnell","size":"1080x1920"}'
```

The image is base64 in `data[0].b64_json`.

### Text (topics, scripts, policy check)

```bash
curl https://gen.pollinations.ai/v1/chat/completions \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"openai/gpt-6-luna","messages":[{"role":"user","content":"Reply with JSON only: {\"ok\": true}"}]}'
```

OpenAI-compatible. The reply text is in `choices[0].message.content` and the cost basis in `usage.prompt_tokens` and `usage.completion_tokens`. The app also sends `response_format` with a JSON schema and writes the schema into the prompt, for models that do not enforce it.

### Word timings (for captions)

```bash
curl https://gen.pollinations.ai/v1/audio/transcriptions \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY" \
  -F model=openai/whisper-large-v3 \
  -F language=hi \
  -F response_format=verbose_json \
  -F "timestamp_granularities[]=word" \
  -F "file=@hindi.mp3"
```

Use `language=en` for English. Returns `words: [{word, start, end}, ...]` in seconds, and `usage.seconds`, which is what we're charged for.

## Errors we've hit

| Reply | Cause | Fix |
|---|---|---|
| `404 NOT_FOUND` "Oh no, there's nothing here." | `POST /image` doesn't exist | Use `GET /image/{prompt}` or `POST /v1/images/generations` |
| `401 UNAUTHORIZED` "A valid API key is required" | Key sent without `Bearer ` | `Authorization: Bearer sk_...` |
| `402 QUEST_POLLEN_ONLY` "This model uses the paid balance only" | Model is paid-only and the key spends Quest credit only | Pick a model with `paid_only: false`, or allow paid balance on the key |

## Cost

Voice, image and timing replies don't include their cost. We work it out from the price table times what we used (audio tokens, images, seconds). Each request's real cost is also listed at `GET /account/usage`, if the key has the `account:usage` permission.
