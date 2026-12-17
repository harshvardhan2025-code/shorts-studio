# Video generation: competitor research

Researched 17 Dec 2026. Prices come mostly from third-party comparison blogs and change often; check the vendor's own page before relying on a number.

## What we have today

The pipeline already has the steps, with fake providers behind them (`packages/pipeline/src/pipeline.ts`):

1. **Script** (real, Gemini): hook + beats. Each beat has `text`, `onScreen` and `visual: { kind: 'stock' | 'ai', query, prompt? }`.
2. **Voice** (fake): `TTS.speak(text, voiceId, 'en' | 'hi')` returns audio and word timings.
3. **Visuals** (fake): one clip per beat, from `StockVideo.search` or `VideoGen.generate(prompt, { seconds: 4, aspect: '9:16' })`.
4. **Render** (sample ffmpeg): `Renderer.render({ script, voice, words, clips })` returns mp4, thumbnail, duration.
5. **Checks**: length, hook timing, pace, on-screen text, visual coverage, policy, audio.

So "video generation" means filling in three providers: voice, visuals, renderer.

## How competitors make the video

All faceless Shorts tools use the same pipeline as ours: script → voiceover → one visual per sentence → captions → assemble a 9:16 video. They differ mainly in where the visuals come from.

| Tool | Visuals | Voice | Notes |
|---|---|---|---|
| Revid.ai | Stock or AI B-roll, chosen per sentence | 50+ AI voices | $39–$199/month, credit based; no export on free plan |
| AutoShorts.ai | Now mostly clips from your own long footage | AI voice | Moved toward repurposing |
| Vadoo, InVideo AI, Pictory, Fliki | Stock library + AI images/clips | AI voice | Template-driven |
| Kling/Veo-based story channels | AI clips of a recurring character | AI voice or model's own audio | Character sheet made first, then reused in every shot |

Three ways to get the visuals, cheapest first:

| Approach | What it looks like | Cost for a 45s short (about 10 shots) | Fit for our channel |
|---|---|---|---|
| **A. Stock footage** (Pexels, Pixabay) | Real wildlife footage, cut to the voice | Free | Good for real-animal facts. Cannot show a story's specific moment or a named character. Pexels: 200 requests/hour; its terms forbid "standalone" redistribution, so our edit, voice and captions matter |
| **B. AI images + slow zoom/pan** ("Ken Burns") | One generated picture per sentence, gently moving | About $0.05–$0.40 | Cheap way to show exactly the story moment. Looks less alive than video |
| **C. AI video clips** (Veo, Kling, Hailuo, Wan) | Generated 4–8s moving shots | About $2–$20 depending on model and resolution | Closest to "rich cinematic animal" channels. Slowest and most expensive; about 1 in 3 clips is unusable and must be redone |

Most tools mix them: stock where it exists, AI where the story needs a specific scene.

### AI video models (paid API, per second of output)

| Model | Price | Notes |
|---|---|---|
| Veo 3.1 Lite (Gemini API) | $0.05 (720p), $0.08 (1080p), audio included | Same API key we already use, but **no free tier** for Veo. One source says Lite may be retiring |
| Veo 3.1 Fast | $0.10–$0.12 | |
| Veo 3.1 | $0.40 | Best quality; 4, 6 or 8 second clips (8 only with a reference image) |
| Kling 3.0 | about $0.08–$0.09 | Best at keeping a character the same between shots |
| Hailuo (MiniMax) | about $0.08 (768p) | |
| Wan (Alibaba) | $0.04 (480p) – $0.17 (1080p) | Cheapest of the main ones |
| Runway Gen-4.5 | about $0.12 | |

Example: 10 shots × 4s × $0.05 (Veo Lite 720p) = $2 per short, more with retries.

**Keeping a character the same** (e.g. a lion called Sheru): make a reference image of the character once, then pass it into every shot. No model guarantees it between separate generations.

### Voice (Hindi matters)

| Provider | Notes |
|---|---|
| ElevenLabs | Best known for natural voices, Hindi supported; free tier ~10 min/month, then paid |
| Sarvam (Bulbul) | Indian company, built for Indian languages; price not found, check their page |
| Google Cloud TTS / Gemini TTS | Hindi voices; priced per character; same Google account |
| Azure Speech | Hindi neural voices |

We need **word timings** for captions. If a TTS does not return them, run speech-to-text on the audio afterwards.

### Renderer

| Option | Cost | Notes |
|---|---|---|
| **ffmpeg (what we have)** | Free | Already makes our sample mp4. Needs captions, zoom/pan and clip cutting added |
| Remotion | Free to run yourself (license needed for companies above a size) | Videos written as React; good animated captions |
| Shotstack | about $0.20/min | Cloud render from a JSON timeline |
| Creatomate, JSON2Video | about $45–$55/month | Templates, built-in captions |

## YouTube rules that affect this

- From 16 July 2026 YouTube spelled out that **mass-produced, near-identical AI videos cannot earn money** (YouTube Partner Program). AI is allowed if each video adds real value. So the shorts must not all look like the same template: vary the story, shots and voice.
- Realistic AI-generated footage must be **disclosed at upload** (the "altered or synthetic content" setting). AI animals that look real count. Our upload step should set this.

## Recommendation

1. **Start with A + B mixed, ffmpeg renderer:** stock wildlife footage where it fits, an AI image with slow zoom for story moments, Hindi TTS, burned-in word captions. Close to zero cost per short; uses code we have.
2. **Then add C for the hook only:** one AI video clip for the first 3 seconds, where motion matters most. About $0.20–$0.50 per short with Veo Lite.
3. **Full AI video per shot** only if the channel's style needs it (a recurring animated character like Sheru), with a reference image per character.

Decision needed from you: which look the channel should have (real footage, illustrated story, or animated character), and which voice provider to try for Hindi.

## Sources

- Tools and pipelines: [Lilach Bullock roundup](https://www.lilachbullock.com/best-ai-youtube-shorts-generators/), [Revid review](https://themoderntechstack.com/ai-tool/revid-ai/), [Revid pricing](https://fluxnote.io/guides/revid-pricing-breakdown-2026), [consistent characters](https://longstories.ai/blog/best-ai-video-generators-for-consistent-characters), [animated series workflow](https://easyviral.ai/blog/how-to-make-ai-animated-series)
- Video model prices: [Scenetra](https://www.scenetra.com/ai-video-api-pricing), [AI Growth Kit](https://aigrowthkit.me/blog/ai-video-api-pricing), [BenchLM Veo](https://benchlm.ai/media-pricing/veo), [Veo 3.1 Lite](https://novoads.ai/en/blog/veo-3-1-lite), [Developers Digest](https://www.developersdigest.tech/models/video-generation/google-gemini-api)
- Cost by approach: [VO3 AI cost math](https://www.vo3ai.com/blog/faceless-youtube-shorts-in-2026-the-honest-cost-per-video-math-2026-12-01), [ReelForge](https://reelforgeai.io/blog/why-we-dropped-stable-video-diffusion-2026), [Kineclip](https://kineclip.com/blog/animated-vs-still-faceless-video-2026/)
- Voice: [ElevenLabs API pricing](https://elevenlabs.io/hi/pricing/api), [Sarvam TTS](https://sarvam.ai/apis/text-to-speech), [Google Cloud TTS pricing](https://cloud.google.com/text-to-speech/pricing)
- Renderers: [Wavespeed Shotstack alternatives](https://wavespeed.ai/blog/ai-workflows/shotstack-alternatives/), [Motionbox](https://motionbox.io/blog/best-json2video-alternatives-in-2026)
- Stock: [Pexels API docs](https://www.pexels.com/api/documentation/?language=javascript), [Pixabay API docs](https://pixabay.com/api/docs/)
- YouTube policy: [TechCrunch](https://techcrunch.com/2026/07/20/youtube-clarifies-policies-around-ai-slop-and-upsetting-videos/), [Tubefilter](https://www.tubefilter.com/2026/07/13/youtube-inauthentic-content-monetization-policy-update/)
