# Explore: architecture

Explore finds what to make and writes the script: **profile → search terms → videos → names → search again → topics → story pattern → script**. With no niche chosen it starts from **the most viewed Shorts in India this week** instead (step 1b).

**Update this file in the same change as any change to Explore**, and add a line to the change log at the end.

## Where it lives

| File | Job |
|---|---|
| `src/explore.ts` | Runs the steps in order; limits in `LIMITS` |
| `src/youtube.ts` | Search (with or without a keyword: `popular()`), video and channel numbers; 12-hour search cache |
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

### 1b. No niche: start from what is viral
A test run with no niche chosen (`profile.open`) does not guess search terms from nothing. It first takes the most viewed Shorts in India, any topic, over **three windows: 1 day, 1 week and 1 month** (`POPULAR_WINDOWS`). Each is one `search` with no `q` (`order=viewCount`, `videoDuration=short`, 100 quota units, cached 12 hours); a video found in several windows is kept once. A day shows what is rising now, a month what keeps working. Windows of a minute or an hour were rejected: a video that new has too few views for the numbers to mean anything. YouTube's own `chart=mostPopular` was tried and rejected: of its 4 pages only 17 videos were under 3 minutes, and they were movie trailers and songs, none of the viral Shorts.

The model then sees the titles found (`termsOpen` prompt) and adds 3 search terms for *other* kinds of content popular in India (devotional music, children's stories, comedy, a near festival), so formats the top 50 missed are searched too. Steps 2 onward run as usual on everything found. Step 5 uses the `groupOpen` prompt: group by **format and subject**, skip film clips, trailers, news, sport and ads, and write one **new** topic per group in the same format, not a retelling of one video. `kind` may be `music` (songs, tunes, bhajans). Basic cannot make a tune, so a music topic is written as a devotional story or verse told with its meaning (see `docs/DEFERRED.md`).

**AI-made videos.** We make AI-voiced, illustrated shorts, so videos made the same way are the closest format to learn from. One fixed search is always added (`AI_TERM`: "AI cartoon story Hindi" / "AI cartoon story"), and every video gets `ai: true` when its title, channel, description or tags say it is AI-made (`src/ai.ts`). YouTube's own synthetic-media flag cannot be used: the API returns it only to the video's owner (missing on all 50 videos checked). So `ai` is a guess from what the creator wrote: it misses channels that do not say so. The model is told which videos are AI-made and to write about half of its topics from AI-made groups and half from human-made ones. Code marks a topic `aiMade` when half or more of its evidence is AI-made, then **alternates AI-made and real topics, AI first** (`mixAi`), each side keeping its own rank order. The pipeline takes topics in that order, so 2 shorts are 1 AI-made and 1 real, 3 shorts are 2 and 1, 4 are 2 and 2. If one side runs out, the rest come from the other. The card gets an "AI-made trend" tag, and "Rising today" when a source is 1.5 days old or less.

**Candidates.** The model sees at most 150 videos: the 120 most viewed, then the 30 fastest risers (views per day) that missed the cut, so today's video is not crowded out by a bigger one from last month.

If one window fails, the run carries on with the others and says which. Fewer than 10 Shorts in all, or no source for popular Shorts, falls back to the niche text and says so in the run notes.

> Top of the week: "Radha Krishna kitchen comedy", "Story of a Ram devotee" → the model adds "सुबह के भक्ति भजन shorts" and "Hindi moral stories for kids" → topics such as music "दो सुरों के बीच का वादा", from Radha Krishna tune Shorts.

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

A niche run uses at most **5 of the 100 searches** a day. A no-niche run uses at most **9**: 3 windows, 3 model terms, 1 AI term and 2 names, about 11 runs a day.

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
| Copies | A topic whose title is 60% or more made of words from one of its source video titles is dropped (`copiesATitle`) |
| Fit | Topics rated "low" fit are hidden unless nothing else is left |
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
- 21 Dec 2026: **no-niche mode reads a day, a week and a month, and prefers AI-made trends.** `VideoSource.popular(days)` is called for 1, 7 and 30 days and merged; a fixed AI search term is added; `Video.ai` is a guess from title, channel, description and tags (`src/ai.ts`); `groupOpen` tells the model which videos are AI-made; topics get `aiMade` and are alternated AI-made, real, AI-made, real... so about half of the shorts made are AI-made trends and half real ones (`mixAi`); the last 30 of the 150 candidate slots go to the fastest risers. Topic cards get "AI-made trend" and "Rising today". Search cost for a no-niche run: 9 of the 100 daily searches. Verified live: 422 videos found, 4 of 23 evidence videos AI-marked, first topic an AI-made trend.
- 21 Dec 2026: **no-niche mode.** A test run with no niche starts from the most viewed Shorts of the week in India (`VideoSource.popular`, a search with no keyword), the model adds terms for other popular kinds of content, and topics are new ideas in the viral format (`groupOpen` prompt, new topic kind `music`). Before, "whatever is trending today" was given to the model as a niche, which searched invented terms and returned off-format topics that copied a source title. Also: topics too close to a source title are dropped and low-fit topics are hidden when others exist (`rank.ts`). Tried and rejected: `videos?chart=mostPopular` (trailers and songs). Verified live: the run found Radha Krishna tune and comedy Shorts and wrote original topics from them.
- 21 Dec 2026: **test runs (no channel).** `youtubeSource` accepts `apiKey` (`YOUTUBE_API_KEY`, public data) instead of a channel token, and `apps/web/lib/explore.ts` has `exploreTestWrapper`: a run with no saved profile, with the niche chosen in the dialog (or "whatever is trending today"), the language chosen, `ownChannelId` empty and Google Trends as the trend source. Instagram trends are not read yet. Topics already used by the user's test shorts are skipped (`done`).
- 18 Dec 2026: `SCRIPT_RULES` and the script schema ask for `characters`, per-beat `characters` and `shot`, and one `impact` beat, so the video step can repeat each character's look in every picture prompt and move the camera as planned (see `backend/video/ARCHITECTURE.md`).
- 17 Dec 2026: first build. Verified: unit tests, and a live YouTube and Trends run with a stand-in model.
- 17 Dec 2026: first live run with Gemini. Added retry for busy replies and splitting of squashed hashtags.
- 17 Dec 2026: added fallback models for when the main model is rate limited or busy.
- 17 Dec 2026: a model that times out now hands over to the next one instead of failing the run. Gemini calls report token usage, charged as credits (input and output tokens at list price); see `backend/video/ARCHITECTURE.md` > Credits.
- 17 Dec 2026: topics and scripts moved to Pollinations text models by default, because the free Gemini quota (20 requests a day per model) was too small. The story-pattern step is skipped with these models.
