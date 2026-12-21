# Explore: architecture

Explore finds what to make and writes the script: **profile → search terms → videos → names → search again → topics → story pattern → script**.

**Update this file in the same change as any change to Explore**, and add a line to the change log at the end.

## Where it lives

| File | Job |
|---|---|
| `src/explore.ts` | Runs the steps in order; limits in `LIMITS` |
| `src/youtube.ts` | Search, video and channel numbers; 12-hour search cache |
| `src/trends.ts` | Google Trends "Trending now" feed for India |
| `src/brain.ts` | **All prompts** and what each model call returns |
| `src/gemini.ts` | Gemini Interactions API client |
| `src/rank.ts` | Numbers, confidence, filters, order. No model involved |
| `src/providers.ts` | Plugs Explore into the generation pipeline; script and policy prompts |
| `packages/core/src/insight.ts` | Result shapes shared with the UI |
| `apps/web/lib/explore.ts` | Turns Explore on for an account |
| `apps/web/app/_components/ResearchView.tsx` | The Discover step on screen |

`backend/` holds feature logic. Next.js API routes in `apps/web/app/api` stay a thin HTTP layer over it.

## When it runs

On when `POLLINATIONS_API_KEY` or `GEMINI_API_KEY` is set in `apps/web/.env.local`, the account is YouTube and `DISCOVERY` is not `off`.

**Which model writes.** With a Pollinations key (the default now), `src/pollinations.ts` answers: `openai/gpt-6-luna`, then `openai/gpt-5.4-nano`, then `z-ai/glm-5.3-flash` (all free credit; `TEXT_MODEL` and `TEXT_FALLBACK_MODELS` change them). These cannot watch videos, so the **story pattern step is skipped** and the run notes say so. `LLM_PROVIDER=gemini`, or no Pollinations key, uses Gemini as described below.

With Gemini, it is on as before. Otherwise the run is a sample with invented topics. Optional: `GEMINI_MODEL` (default `gemini-3.8-flash`) and `GEMINI_FALLBACK_MODELS`.

### Model fallback

Every model call tries these in order: `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`.

| Reply | What happens |
|---|---|
| 429 "requests per day" | Next model at once; this model is skipped for the rest of the run |
| 404 (model unknown) | Same as above |
| Other 429, or 500/502/503/504 | Retried after 5, 15 and 40 seconds, then next model; tried again on the next call |
| No reply in 3 minutes, or the connection dropped | Next model at once (not retried: that could take minutes) |
| Anything else (400, bad key) | The run fails at once |

Example: 3.8 has used its 20 requests for the day. The terms call gets 429, moves to 3.6 and succeeds; the names, group, study and script calls go straight to 3.6.

`gemini-3.7-flash` is not in the list because it shares the 3.8 quota (checked 17 Dec 2026).

Voice, visuals and rendering are still placeholders.

## Steps

The examples use made-up videos.

### 0. Input
`POST /api/runs {"accountId": "...", "n": 3}`. `n` defaults to the profile's shorts per run (1 to 10).

From the profile: niche, audience, tone, language, keywords, banned topics. Also the account's own channel id (its videos are ignored) and titles already scheduled or published.

> "I make Hindi animal stories for families. No violence."

### 1. Search terms
Your keywords first, then the model's suggestions, at most **3**. With no terms at all, the niche text.

> Model call `terms` → `{"terms": ["janwar ki kahani", "जंगल की कहानी", "hindi animal story"]}`

### 2. Videos
Per term:

```
GET youtube/v3/search?q=<term>&type=video&videoDuration=short&order=viewCount&maxResults=50
                     &publishedAfter=<14 days ago>&regionCode=IN&relevanceLanguage=<hi|en>
GET youtube/v3/videos?part=snippet,statistics,contentDetails&id=<ids>
GET youtube/v3/channels?part=statistics&id=<channel ids>
```

Videos over 180 seconds are dropped. The model sees at most 150, most viewed first, ignoring those under 5,000 views when at least 10 others exist.

> `{"id": "V1", "title": "Sheru ne hathi ko bachaya", "channel": "A", "views": 90000, "subs": 40000, "ageDays": 3, "seconds": 42}`

### 3. Names, then a second search
The model lists names repeated in titles. Code keeps those on **2 or more channels**, takes the top **2**, and searches them as in step 2. Meme names are kept on purpose.

> `{"names": [{"name": "Sheru bhai", "videoIds": ["V1", "V2", "V3"]}]}` → search "Sheru bhai"

A run uses at most **5 of the 100 searches** a day.

### 4. Trends
`GET trends.google.com/trending/rss?geo=IN` → `[{"term": "வண்டலூர்", "headline": "... zoo tiger ..."}]`. No key. If it fails, the run continues with a note.

### 5. Topics
The model gets the profile, videos (id, title, channel), trends and already-made titles. It returns:

```json
{ "title": "Nanhe hathi ka rescue", "angle": "...", "hook": "...", "fit": "high", "fitReason": "...",
  "kind": "story", "timely": null, "videoIds": ["V1", "V2", "V3"] }
```

It never gets or returns view counts. Code then:

| Rule | |
|---|---|
| Evidence | Unknown ids are ignored; a topic with no real video is dropped |
| Filters | Banned words; already scheduled or published titles |
| Timely | Kept only if the term is really in the feed |
| Confidence | 3+ channels High, 2 Medium, 1 Low |
| Order | Confidence, then timely, then best views per subscriber (channels under 1,000 subscribers count as 1,000), then views per day |

Fewer topics than requested means fewer shorts. Nothing is invented to fill the gap.

### 6. Story pattern
Up to **3** videos of the top story topic go to the model as YouTube links. It describes the shared structure only.

> "Opens on a cry for help, problem by second 5, helper arrives midway, ends with a lesson."

If this fails, scripts are written without it and the run says so.

### 7. Script (once per topic)
Topic, angle and hook, plus tone, audience, the pattern and `SCRIPT_RULES` (original story, no violence, at most 12-word hook, 5 to 8 beats, 60 to 110 spoken words). The script also carries the picture plan: `characters` (at most 4, each one fixed English look), per beat `characters` (who is in the picture), `shot` (framing, camera move, focus point) and `impact` on the one biggest beat. They are optional, and a shot value the model gets wrong falls back to a safe default instead of failing the script. Hashtags are split and limited to 8. The reply must match `ScriptSchema`.

> `{"title": "...", "hook": "...", "beats": [{"text": "...", "visual": {"kind": "ai", "query": "...", "prompt": "..."}}], "cta": "...", "hashtags": ["#a", "#b", "#c"], "language": "hi"}`

### 8. Checks
The pipeline's existing checks (length, hook, captions, repetition, policy). A failure is redone once, then marked needs attention.

## Stored data
The run's `result.research` holds terms, names, topics, evidence and pattern. It is **removed after 30 days** (`purgeOldResearch`, run when a new run starts) because YouTube data about other channels may not be kept longer.

## Known limits
- Gemini's free tier is sometimes busy. See Model fallback above. A run takes about 4 minutes, longer when models are busy.
- A fallback model, especially a lite one, may give weaker topics and scripts. The run does not record which model wrote what; switches are only in the server log.
- Only the first 3 keywords are searched; the rest are ignored.
- A keyword can match something unrelated ("janwar" also finds the Hindi film of that name).
- Facts in scripts are **not verified**. Check them before publishing.
- Gemini token cost is not counted against the per-short or daily spend limits.
- YouTube links in Gemini are a preview feature.
- It finds what already did well, not what is about to.
- Ranking derived from YouTube data may need [YouTube's approval](https://developers.google.com/youtube/terms/derived-metrics-policy) before other people use this.
- Uploads always declare "not made for kids". Review this for children's content.

## Testing
`pnpm --filter @shorts/explore test` (no network). `experiments/explore-smoke.ts` runs real YouTube and Trends with a stand-in model.

## Change log
- 21 Dec 2026: **test runs (no channel).** `youtubeSource` accepts `apiKey` (`YOUTUBE_API_KEY`, public data) instead of a channel token, and `apps/web/lib/explore.ts` has `exploreTestWrapper`: a run with no saved profile, with the niche chosen in the dialog (or "whatever is trending today"), the language chosen, `ownChannelId` empty and Google Trends as the trend source. Instagram trends are not read yet. Topics already used by the user's test shorts are skipped (`done`).
- 18 Dec 2026: `SCRIPT_RULES` and the script schema ask for `characters`, per-beat `characters` and `shot`, and one `impact` beat, so the video step can repeat each character's look in every picture prompt and move the camera as planned (see `backend/video/ARCHITECTURE.md`).
- 17 Dec 2026: first build. Verified: unit tests, and a live YouTube and Trends run with a stand-in model.
- 17 Dec 2026: first live run with Gemini. Added retry for busy replies and splitting of squashed hashtags.
- 17 Dec 2026: added fallback models for when the main model is rate limited or busy.
- 17 Dec 2026: a model that times out now hands over to the next one instead of failing the run. Gemini calls report token usage, charged as credits (input and output tokens at list price); see `backend/video/ARCHITECTURE.md` > Credits.
- 17 Dec 2026: topics and scripts moved to Pollinations text models by default, because the free Gemini quota (20 requests a day per model) was too small. The story-pattern step is skipped with these models.
