# Explore: architecture

Explore finds what to make and writes the script: **profile → search terms → videos → names → search again → topics → structure pattern → script**. With no niche chosen it starts from **the most viewed Shorts in India this week** instead (step 1b).

**Update this file in the same change as any change to Explore**, and add a line to the change log at the end.

## Where it lives

| File | Job |
|---|---|
| `src/explore.ts` | Runs the steps in order; limits in `LIMITS` |
| `src/youtube.ts` | Search (with or without a keyword: `popular()`), video and channel numbers; 12-hour search cache |
| `src/trends.ts` | Google Trends "Trending now" feed for India |
| `src/brain.ts` | What each model call returns, and how it is sent. **The prompt text is not here:** every prompt lives in `packages/prompts` (see its `README.md`, which lists each one in full) |
| `src/gemini.ts` | Gemini Interactions API client |
| `src/rank.ts` | Numbers, confidence, filters, order. No model involved |
| `src/providers.ts` | Plugs Explore into the generation pipeline; the script, clarity and policy calls (their prompt text is in `packages/prompts`) |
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
Your keywords first, then the model's suggestions, at most **3**. With no terms at all, the niche text. The model is told the run's formats (below), so a tech niche searches launches, features and comparisons, with current product names, not comedy.

> Model call `terms` → `{"terms": ["janwar ki kahani", "जंगल की कहानी", "hindi animal story"]}`

### 1b. No niche: start from what is viral
A test run with no niche chosen (`profile.open`) does not guess search terms from nothing. It first takes the most viewed Shorts in India, any topic, over **three windows: 1 day, 1 week and 1 month** (`POPULAR_WINDOWS`). Each is one `search` with no `q` (`order=viewCount`, `videoDuration=short`, 100 quota units, cached 12 hours); a video found in several windows is kept once. A day shows what is rising now, a month what keeps working. Windows of a minute or an hour were rejected: a video that new has too few views for the numbers to mean anything. YouTube's own `chart=mostPopular` was tried and rejected: of its 4 pages only 17 videos were under 3 minutes, and they were movie trailers and songs, none of the viral Shorts.

The model then sees the titles found (`termsOpen` prompt) and adds 3 search terms for *other* kinds of content popular in India (devotional music, children's stories, comedy, a near festival), so formats the top 50 missed are searched too. Steps 2 onward run as usual on everything found. Step 5 uses the `groupOpen` prompt: group by **format and subject**, skip film clips, trailers, news, sport and ads, and write one **new** topic per group in the same format, not a retelling of one video. `kind` may be `music` (songs, tunes, bhajans). Basic cannot make a tune, so a music topic is written as a devotional story or verse told with its meaning (see `docs/DEFERRED.md`).

**AI-made videos.** We make AI-voiced, illustrated shorts, so videos made the same way are the closest format to learn from. One fixed search is always added (`AI_TERM`: "AI animation Hindi" / "AI animation"; until 23 Dec 2026 it said "cartoon story", which filled the pool with stories), and every video gets `ai: true` when its title, channel, description or tags say it is AI-made (`src/ai.ts`). YouTube's own synthetic-media flag cannot be used: the API returns it only to the video's owner (missing on all 50 videos checked). So `ai` is a guess from what the creator wrote: it misses channels that do not say so. The model is told which videos are AI-made and to write about half of its topics from AI-made groups and half from human-made ones. Code marks a topic `aiMade` when half or more of its evidence is AI-made, then **alternates AI-made and real topics, AI first** (`mixAi`), each side keeping its own rank order. The pipeline takes topics in that order, so 2 shorts are 1 AI-made and 1 real, 3 shorts are 2 and 1, 4 are 2 and 2. If one side runs out, the rest come from the other. The card gets an "AI-made trend" tag, and "Rising today" when a source is 1.5 days old or less.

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

Videos over 180 seconds are dropped, and so are videos whose title is mostly in a script other than Latin or Devanagari (`readableTitle`: search with `regionCode=IN` still returned Japanese and Russian videos). The model sees at most 150, most viewed first, ignoring those under 5,000 views when at least 10 others exist.

> `{"id": "V1", "title": "Sheru ne hathi ko bachaya", "channel": "A", "views": 90000, "subs": 40000, "ageDays": 3, "seconds": 42}`

### 3. Names, then a second search
The model lists names repeated in titles. Code keeps those on **2 or more channels**, takes the top **2**, and searches them as in step 2. In a niche run the model is also given the niche and keeps only names that belong to it: a meme character is kept only for a comedy or entertainment niche, or when the meme is about the niche subject. No-niche mode keeps meme names.

> `{"names": [{"name": "Sheru bhai", "videoIds": ["V1", "V2", "V3"]}]}` → search "Sheru bhai"

A niche run uses at most **5 of the 100 searches** a day. A no-niche run uses at most **9**: 3 windows, 3 model terms, 1 AI term and 2 names, about 11 runs a day.

### 4. Trends
`GET trends.google.com/trending/rss?geo=IN` → `[{"term": "வண்டலூர்", "headline": "... zoo tiger ..."}]`. No key. If it fails, the run continues with a note.

### 4b. Google News
`GET news.google.com/rss/search?q=<term> when:14d&hl=en-IN&gl=IN&ceid=IN:en` (`hl=hi` for Hindi runs), for the idea's first line and each search term: at most 8 headlines each, 30 in all, newest first, ids N1... (`news.ts`). No key, but not an official API: a failure is a note. The topic step gets them as `headlines`; a topic cites the ones it is about (`newsIds`) and keeps them (`headlines` on the topic, "In the news" on the screen). The prompt says the newest headline wins and a "news" topic must be about one from the last 14 days, so a topic is not built on last month's news.

### 5. Topics
**Formats.** Every topic has a `kind`, its format: `news`, `explainer`, `tips`, `review`, `story`, `meme` (comedy) or `music`. Each run allows a set, from the niche text (`formatsFor` in `packages/core/src/formats.ts`, first match wins), unless the profile sets `formats`:

| Niche words | Allowed formats |
|---|---|
| comedy, funny, meme, prank, entertainment | meme, story |
| tech, gadget, phone, AI, app, software... | news, explainer, review, tips |
| money, finance, invest, tax, business... | explainer, tips, news |
| fitness, gym, health, yoga, diet... | tips, explainer |
| food, recipe, cooking... | tips, review, explainer |
| news, sport, cricket, politics... | news, explainer |
| science, history, facts, education... | explainer, story, news |
| travel, places | tips, explainer, story |
| devotional, bhajan, mythology... | story, music, explainer |
| stories, kids, moral, animal, cartoon | story |
| music, songs | music, story |
| anything else | explainer, tips, news, story |
| no niche (open mode) | all of them |

A tone with "funny", "witty" or "comedy" adds `meme`. The model gets the allowed formats with one line of meaning each (`KIND_MEANING`); a popular video in another format can still lead to a topic in an allowed one (a viral charger joke becomes a charger explainer). Code drops a topic in a format that is not allowed, unless nothing else is left.

**Titles name real things.** The prompt asks for specific titles a viewer would click ("iPhone Duo vs Galaxy Z Fold 8: which foldable suits you?"), with real names of products, companies, events and public figures. Until 23 Dec 2026 it forbade reusing any word or name from a video title, which produced vague themes ("Choosing a pocket computer by what matters"). What must stay original is the wording, invented characters, lines and plot.

The model gets the profile, the allowed formats, videos (id, title, channel), trends and already-made titles. It returns:

```json
{ "title": "Nanhe hathi ka rescue", "angle": "...", "hook": "...", "fit": "high", "fitReason": "...",
  "kind": "story", "timely": null, "videoIds": ["V1", "V2", "V3"] }
// a tech run: { "title": "iPhone Duo vs Samsung Galaxy Z Fold 8: which foldable suits you?", "kind": "review", ... }
```

It never gets or returns view counts. Code then:

| Rule | |
|---|---|
| Evidence | Unknown ids are ignored; a topic with no real video is dropped |
| Copies | A topic whose title is 60% or more made of words from one of its source video titles is dropped (`copiesATitle`). Words found in two or more of its source titles (the shared subject, such as "iphone" or "duo") are not counted |
| Format | A topic whose `kind` is not allowed for the run is dropped, unless none would be left |
| Fit | Topics rated "low" fit are hidden unless nothing else is left |
| Filters | Banned words; already scheduled or published titles |
| Timely | Kept only if the term is really in the feed |
| Confidence | 3+ channels High, 2 Medium, 1 Low |
| Order | In a niche or channel run, fit first; then confidence, then timely, then best views per subscriber (channels under 1,000 subscribers count as 1,000), then views per day |

Fewer topics than requested means fewer shorts. Nothing is invented to fill the gap.

### 5b. Nothing trending for the idea: widen, then the research agent
When the searches find no videos at all, the search is widened, in order, stopping at the first that finds something: each term's first 3 words, the niche name alone, then both again over 30 days instead of 14 (step `widen`).

The idea is then **researched** when the run has an idea and either:
- **none**: still no videos, or videos were found but no topic survived ranking; or
- **offIdea**: topics were found, but the model marked none of them `aboutIdea`. Its topics go first, the trend topics after. If the research gives nothing usable, the trend topics are made and the run says so.

`research.ts` is a [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/overview) loop (`@langchain/langgraph`): the model (Pollinations text models through their OpenAI-style endpoint, `ChatOpenAI`, each fallback tried in turn) and a tool node. Tools:
- `google_news(query, days)`: Google News RSS (`news.ts`), dated headlines, no text.
- `web_search(query)`: LangSearch (`web.ts`), article text (1,500 characters kept), past month. Only with `LANGSEARCH_API_KEY`.

```
agent ──tool calls──► tools ──results──► agent ... (at most 4 rounds)
   └── no more calls ──► answer          └── rounds used ──► answer (research.final, tools off)
```

Every source a tool returns gets an id (S1...), once per link; the model must cite them. It is told: Google News first, the newest dated source wins, an undated source never counts as recent. Each search is logged as `tool::<search>::<what it found>`, which the Discovery screen shows as a row.

**Checked in code** (`checkResearch`), not trusted from the prompt:
- a fact must cite a source the tools returned, and **every number in it must appear in a cited source** (title, text, site or date; Indian thousands like 1,87,440 and Hindi digits are read). Failing facts are dropped; a topic with none left is dropped.
- every number in a topic's title, angle and hook must appear in its kept facts or their sources;
- "news" needs a cited source **dated** in the last 14 days, else the topic becomes an explainer;
- `latest` (the newest event found) is kept only when it cites a dated source.

LangSearch usually gives no publish date, and its time filter is not one: undated results of a past-week search were months old (an old "rate cut" came back after the December 2026 hike). So a date is LangSearch's own or one read from the text ("Posted: December 04, 2026", "First Published: Dec 07 2026"); otherwise it stays unknown.

The run carries on in Auto. The user is told, not asked: an amber notice ("Nothing trending for your idea" or "Trending topics did not match your idea") with the latest event found, a `research` notification, and the tag "From your idea" with the checked facts and their sources on each topic. Each idea topic's script gets its checked facts as the only facts it may state (`script.ideaFacts`).

> Live, 23 Dec 2026, Money (Hindi), idea "RBI rate decision and what it means for home loan EMIs", YouTube forced empty: 3 searches, 24 sources, 9 facts kept, 3 topics, 38 s; it found the 50 bps hike to 6% of 4 Dec. Fitness (Hindi), idea "New FSSAI rules on protein powder labels and testing", real YouTube: 138 videos but no topic about the idea, so `offIdea`: 4 searches, 31 sources, 5 facts kept and 1 dropped, 2 idea topics first, 98 s in all.

### 6. Structure pattern
Up to **3** videos of the **top-ranked topic, whatever its format**, go to the model as YouTube links. It describes the shared structure only (first line, beats and their jobs, the turn if any, pacing, ending), in terms of that format. The report keeps the format it was learned from (`patternKind`).

> Story: "Opens on a cry for help, problem by second 5, helper arrives midway, ends with a lesson."
> Tips: "Problem shown in the first second, three steps each on its own close-up, result shown last, no outro."

Only scripts in that same format get it (`patternFor` in `src/providers.ts`, which finds the format by its rule text in the brief), as "Follow this structure, learned from popular Shorts in the same format". Before 23 Dec 2026 the first *story* topic was always studied and every script was told to "follow this storytelling structure", so news, tips and explainer scripts came out as stories. Older runs have no `patternKind` and count as story.

If this fails, scripts are written without it and the run says so.

### 7. Script (once per topic)
Topic, angle, hook and **the format's rule** (`FORMAT_SCRIPT_RULES`, text in `packages/prompts/src/formats.ts`, re-exported by `packages/core`, added by the pipeline; a topic with no format, from an older run, is written as a story), plus tone, audience, the pattern and `SCRIPT_RULES` (write in the given format, original wording, funny only in comedy, no violence, at most 12-word hook that gives a reason to stay, 5 to 8 beats, 60 to 110 spoken words, a specific title, a CTA that is not "like and subscribe"). The script also carries the picture plan: `characters` (at most 4, each one fixed English look), per beat `characters` (who is in the picture), `shot` (framing, camera move, focus point) and `impact` on the one biggest beat. They are optional, and a shot value the model gets wrong falls back to a safe default instead of failing the script. Hashtags are split and limited to 8. The reply must match `ScriptSchema`.

> `{"title": "...", "hook": "...", "beats": [{"text": "...", "visual": {"kind": "ai", "query": "...", "prompt": "..."}}], "cta": "...", "hashtags": ["#a", "#b", "#c"], "language": "hi"}`

#### Written for the ear, then read by a second reader
A short is heard once, at speed, so `SCRIPT_RULES` now ends with `CLARITY_RULES`: one idea named in the hook and paid off in the last beat, spoken sentences of about 12 words at most, everyday words (Hindi as people speak it, with the English words they mix in, never formal Hindi), a relatable starting situation with one concrete example, name or number, at most one new fact per beat, cause leading to effect, a one-line payoff, and no filler opening ("Did you know"). The 60 to 110 word budget is unchanged.

Then the pipeline asks a second reader (`task: 'clarity'`, the fast model, prompt `CLARITY_CHECK`) whether a 12-year-old in the audience would follow every line on first hearing. It returns `{ clear, problems }` (up to 3, each naming the line and how to fix it). If not clear, the script is written once more with the problems and the first draft in the prompt. The rewrite is not read again, so a script costs at most 2 script calls and 1 read. The read is one try and never fails a short (a failed read keeps the script; a failed rewrite keeps the first draft). It is charged as a `script` step. Code: `clarityProblems` in `packages/pipeline/src/pipeline.ts`.

**Three readers, one rewrite (23 Dec 2026).** After the first draft, three things look for problems and their results are joined (at most 6) into the one rewrite above:
1. **Free code lint** (`scriptLint`, `packages/core/src/lint.ts`): a spoken sentence over 16 words, a hook over 12 words, a hook that teases ("secret", "you won't believe", "what happens next", Hindi "राज़", "सीक्रेट"), and a short list of written words nobody says (English "utilize", "furthermore"; Hindi "तत्पश्चात", "अत्यंत", "किंतु"). Worst first, at most 4.
2. **The clarity read** above.
3. **A comprehension test** (two fast-model calls, `checks.summary` and `checks.match` in `packages/prompts`). A reader who sees only the spoken words, not the topic, says in one sentence what the short is about and whether the hook's question or promise was answered (`task: 'summary'`). That summary is then compared with the topic's title and angle (`task: 'match'`). An unanswered hook, or a mismatch with a stated gap, becomes a problem. Both calls fail soft.
**Short lengths: full sentences, and a longer script when the topic does not fit (23 Dec 2026).** With a chosen length the brief gets `lengthOverride`: about one beat per 5 s (`lengthPlan`: 15 s = 3 beats, 30 s = 6, at least 2), 2.0 to 2.3 spoken words a second, and the rule that the hook and every beat are one complete spoken sentence with a verb, one point only, with the last beat stating it (Pro gets the same rule). The lint flags 2 or more beats under 5 words (`fragmentBeats`, `tooFragmented`). When that happens on a chosen length below `MAX_AUTO_LENGTH_S` (30 s; Pro stops at 20), the one rewrite is asked for the next length up (15 s becomes 30 s, `LENGTH_STEP_S`), the script keeps `targetS`, and the length check uses it. The run dialog explains this under the ⓘ next to Length, and the short shows "Lengthened to 30 s". Example: a 15 s run on 23 Dec 2026 ("घर खरीदें या किराए पर") had 6 beats like "खरीद के खर्च।" and "स्टाम्प ड्यूटी, रखरखाव।"; English at 15 s did the same ("Buying adds tax, repairs."), so the model was not the cause. With the new plan both languages wrote 3 full sentences on gpt-6-luna and glm-5.3-flash, ending "इसलिए तुलना में ये खर्च जोड़कर फैसला करें।" / "Compare rent with EMI, tax, and upkeep together."

The clarity read and the comprehension test run side by side. The rewrite is still not checked again: a short costs at most 2 script calls and 3 fast-model reads. Tried on the five shorts made on 22 Dec 2026 (the ones that were hard to follow): the Lantern short got "hook not answered" and a mismatch, the Sparrow and Silicon shorts got a teasing hook and a 17 and a 19 word sentence, and the Logo War short, with a weak payoff, was not caught, because the blind reader forgave it. Treat it as a net for the worst cases, not a guarantee.

### 8. Checks
The pipeline's existing checks (length, hook, captions, repetition, policy). A failure is redone once, then marked needs attention.

## Stored data
The run's `result.research` holds terms, names, topics, evidence and pattern. It is **removed after 30 days** (`purgeOldResearch`, run when a new run starts) because YouTube data about other channels may not be kept longer.

## Known limits
- Gemini's free tier is sometimes busy. See Model fallback above. A run takes about 4 minutes, longer when models are busy.
- A fallback model, especially a lite one, may give weaker topics and scripts. The run does not record which model wrote what; switches are only in the server log.
- Only the first 3 keywords are searched; the rest are ignored.
- A keyword can match something unrelated ("janwar" also finds the Hindi film of that name).
- Facts in scripts are **not verified**. Check them before publishing. An idea topic's facts are checked against their sources (numbers only, see 5b), but the sources themselves are not checked.
- LangSearch's free plan has a daily token limit, and its results usually have no date. Google News RSS is not an official API and can change without notice.
- The research agent's model calls (a few cents at most) are not counted against spend limits, like the other discovery calls.
- The fact check compares numbers only: a fact with the right numbers but a wrong claim ("cut" for "hike") passes. The newest-dated-source rule and the news-needs-a-date rule are what guard against stale news.
- Gemini token cost is not counted against the per-short or daily spend limits.
- YouTube links in Gemini are a preview feature.
- It finds what already did well, not what is about to.
- Ranking derived from YouTube data may need [YouTube's approval](https://developers.google.com/youtube/terms/derived-metrics-policy) before other people use this.
- Uploads always declare "not made for kids". Review this for children's content.

## Testing
`pnpm --filter @shorts/explore test` (no network). `experiments/explore-smoke.ts` runs real YouTube and Trends with a stand-in model.

## Change log

- 23 Dec 2026: **short lengths write full sentences.** `lengthPlan` gives about one beat per 5 s (was 2.5 s, which made 15 s scripts of 6 headings in English and Hindi alike); the length prompt asks for one full spoken sentence per beat and one point stated in the last beat; the lint flags 2 or more beats under 5 words, and then the rewrite gets the next length up, to at most 30 s (Pro 20 s), saved as `script.targetS`. See step 7.
- 23 Dec 2026: **research agent (LangGraph) and Google News.** The idea research of the entry below is replaced by a LangGraph agent with two tools, `google_news` (dated headlines) and `web_search` (LangSearch), at most 4 rounds; code checks every fact against its sources (`checkResearch`: cited sources must exist, every number must appear in one, news needs a source dated in the last 14 days). It also runs when topics were found but none is about the idea (`aboutIdea` from the topic step; idea topics go first, and trend topics about the idea are ordered first too). Google News headlines feed the topic step in every run (step 4b). LangSearch keeps 1,500 characters of text and reads dates from it; the "found in a past-week search" date guess is removed, since the filter is not a publish date. Prompts `research.system`, `research.toolNews`, `research.toolWeb`, `research.final` replace `discovery.ideaQueries` and `discovery.ideaTopics`; `discovery.group` gains `headlines`, `newsIds` and `aboutIdea`; `script.ideaFacts` takes checked facts. The Discovery screen shows each search as a row under "Researching your idea", then "Checking every fact against its source", with the facts and sources on each idea topic. Tests in `idea-research.test.ts`; live runs in step 5b.

- 23 Dec 2026: **nothing trending for the idea: research it on the web.** Search terms must be 2 to 5 words in one language, without "Shorts", "latest", "this week" or a year (`TERMLEN`), after a run whose long terms found nothing. An empty search is widened (short terms, the niche, 30 days). Still nothing, with an idea and `LANGSEARCH_API_KEY`: the idea is researched with LangSearch and topics are written from the articles (step 5b), tagged "From your idea", with their articles as evidence and as the script's only facts. The Discovery screen and run page show an amber "Nothing trending for your idea" notice, and a `research` notification is sent. New prompts `discovery.ideaQueries`, `discovery.ideaTopics`, `script.ideaFacts`; `rankIdeaTopics`, `langSearch`, `Article`. Tests in `idea-research.test.ts`; a live run (Money, Hindi, RBI idea, YouTube forced empty) wrote 4 topics from 20 articles in about 30 s.

- 23 Dec 2026: **prompts tuned so shorts are easy to understand and relate to.** Discovery: the search-term prompt no longer assumes a tech niche (it asks for new / how-to / comparison for factual formats and situation / theme / trend for story and comedy, and says not to drift into comedy); the `angle` of a topic is now one plain sentence saying what the viewer learns, laughs at or feels (no labels like "mini-fable"), so the comprehension test compares against something clear; topics should be tied to the audience's own day; the no-niche prompt no longer says "narrated" or "25 to 45 seconds". Script: the writer now chooses the look of the pictures per topic (`script.style`, 6 to 15 words: a clean realistic photo for a phone, a storybook illustration for a children's story; code adds only vertical 9:16 and no text), the hook rules say never to tease and to answer the hook by the last beat, sentences are at most 12 words, and story and comedy get a build order like the factual formats (story: wants, goes wrong, turn, payoff; comedy: situation, escalation, surprise, punchline last). The safety check now runs on the script before any voice, picture or clip is paid for (see `backend/video/ARCHITECTURE.md`). Checked live on a Tech explainer: realistic photo look, short plain sentences, 20.5 s for a 20 s target.

- 23 Dec 2026: **Stop a run, and continue it later.** A running run has a "Stop run" button (`POST /api/test-runs/:id/control` or `/api/runs/:id/control` with `action: stop`). The pipeline checks `shouldStop` between steps: after topics are found, before each short, and before each step of a short (script, voice, visuals, render, checks); a paid call already started finishes. The short being made is marked "You stopped the run." and is not saved as a short; the run ends with `stoppedKind: 'user'`. "Continue where it stopped" (`action: continue`) restarts the same run id with the settings it started with: discovery is not repeated, finished shorts are kept, a stopped short whose script was written starts at the voice (`resume.scripts`), and the remaining topics are made in order, the last ones Pro as before. Clips, pictures and voices of a stopped short are not kept, so they are made (and paid for) again. A run stopped for credits can be continued the same way. A run stopped before topics were found cannot be continued: "Run again" opens the dialog with its inputs. The run page header is now one line (date, shorts, credits, time left).

- 23 Dec 2026: **Length setting, evidence links, re-run with the same inputs, Generate step in two panels.** `lengthS` in the run settings: 0 = automatic (Basic 20 to 60 s, Pro at most 20 s), or 10 to 30 s in steps of 5 in the run dialog; the pipeline uses it as its target length (`lengthPlan`: beats, word budget, and a length check of 0.6 to 1.6 times the target) for Basic and Pro alike, also on remakes. A 30 s Pro short makes about 30 s of clips (about $0.63) instead of at most 20 s. The Discovery screen's evidence titles link to the YouTube Short. "Run again" / "Try again" after a stopped run open the dialog filled with that run's inputs. The Generate step shows the selected short's steps (with times and ETA) on the left and its script, then its video, on the right, for runs that have a saved step log.

- 23 Dec 2026: **Input step on every run page.** The step bar is Input › Discover › Generate › Checks (› Schedule for channel runs). Input shows, read-only, what the user set when starting the run (idea, niche, language, agent mode, Basic and Pro shorts, tone, audience, voices), marks values that differ from the standard setting, and has "Run again with these inputs", which opens the run dialog filled with them. The run's settings and its step log are saved inside the run row's `result` JSON as `inputs: { settings, steps }` (no migration), so a finished test run also keeps the two-panel Discovery screen. Runs saved before this show only what the profile held (niche, language, tone, audience) and say the rest was not recorded. Not built: the "agent used" chips (search terms, window, videos read) on the Discover step.

- 23 Dec 2026: **less story bias.** The structure pattern is studied from the top-ranked topic, not the first story one, and is given only to scripts in the same format (`patternKind`, `patternFor`); the pattern prompt and the script's heading for it no longer say "storytelling". The no-niche search term `AI_TERM` is "AI animation" instead of "AI cartoon story". Picture style (`IMAGE_STYLE`, "warm storybook illustration") is unchanged.
- 23 Dec 2026: **Ask me (human) mode is locked.** For now the only place a user gives input is the Input step, and every run is Auto. `HUMAN_MODE` (`packages/core/src/flags.ts`) is off unless `NEXT_PUBLIC_HUMAN_MODE=on`: the Auto / Ask me switch is hidden in the run dialog and on the Discovery screen, the runner forces Auto, and `POST /api/test-runs/:id/decision` returns 403. The pause after topics (`afterTopics`), the decision API and the screen's "Your input" card stay in the code and are tested.

- 23 Dec 2026: **ETA on every step.** `packages/core/src/eta.ts` holds the typical seconds of each discovery step and of each step of a short (script, voice, visuals, render, checks; Pro visuals are 200 s because it waits on the clips). The run view returns `discovery.eta` (seconds left per discovery step) and `eta` on each short of a live run. The estimate is corrected by the pace of the steps this run has already finished (clamped to 0.5 to 3 times), and a running step never shows less than 3 s. The numbers are typical values split from the measured totals (Basic about 2 min, Pro about 5 min), not measured per step.

- 23 Dec 2026: **idea input and a pause after topics (Discovery screen).** The run settings gain `idea` (free text, at most 5 lines and 600 characters, tidied by `tidyIdea`) and `agentMode` (`auto` or `ask`). The idea reaches the profile (`ExploreProfile.idea`) and the term and group prompts treat it as a subject to find, never as an instruction (`IDEA_FOR_TERMS`, `IDEA_FOR_TOPICS` in `packages/prompts/src/discovery.ts`). After topics are selected the pipeline calls the new `afterTopics` hook: in Auto it continues with the chosen topics; in Ask me (test runs only; channel runs are always Auto) the run waits for `POST /api/test-runs/:id/decision` (`{mode?, topicIds?}`), so the user can pick which topics to make or move on. Switching to Auto while waiting continues with the default. A run nobody answers stops after 30 minutes with nothing made. The test-run page shows the two-panel Discovery screen (steps on the left, topics on the right) while discovery runs or waits. Not built yet: the LangGraph agent, web and news search, and the other Ask me questions (direction, merging ideas).

- 23 Dec 2026: **understandable scripts: three readers.** Free code lint (long sentences, a hook that teases, written words), the clarity read and a new comprehension test (a blind summary of the spoken words, compared with the topic's point) feed one rewrite. Added after the shorts of 22 Dec 2026 were hard to follow: riddle hooks never answered, abstract morals, 25-word sentences. New tasks `summary` and `match`; fake providers use a plain hook and 8-word sentences so the lint passes.

- 23 Dec 2026: dialogue scripts are written as an exchange: every character speaks at least once, each line answers or reacts to the one before, the last line is the punchline, and a line says what the character wants or feels, not what they are doing. Checked live on a 10 s comedy with 3 characters (see `experiments/dialogue-demo.ts`).

- 23 Dec 2026: **the writer chooses narration, dialogue or both.** The script has `delivery` (narrated, dialogue, mixed) and the prompt tells the model to pick it from the topic: factual formats stay narrated, a story or comedy with characters who talk should be dialogue or mixed, not narrated by default. `beat.speaker` is one short line (12 words or fewer) of one character, who must be in that beat's picture; in dialogue at least half of the beats have a speaker, in mixed 2 or more. Beat 1 (said together with the hook) can have a speaker only in dialogue or mixed. Old scripts without `delivery` behave as before.

- 23 Dec 2026: **all prompts in one package, and reworded.** Every prompt (discovery, script, clarity, safety check, channel profile, picture and clip looks, voice cues) moved to `packages/prompts` (`@shorts/prompts`), one file per area, with a generated `README.md` that lists each prompt in full and where it is used (`pnpm --filter @shorts/prompts docs`; a test fails if the README is stale). `PROMPTS`, `SCRIPT_RULES`, `CLARITY_RULES` and `CLARITY_CHECK` are still exported from here and are the same text. Wording changes: the search-terms prompt asks for three different kinds of search (what is new this week, a how-to or why question, a comparison); a topic must be one idea a 30-second short can finish; the script's hook must give a reason to stay in the first 3 seconds, titles must name the real subject, the CTA is never "like and subscribe", hashtags are one broad and the rest specific; a product, term or name is explained the first time it comes up (rules and clarity check); news, explainer, tips and review scripts have a beat-by-beat shape; the script and clarity prompts name the language ("Hindi ... written in Devanagari", "English") where they used to say "hi" or "en"; the safety check now allows general explanation (how something works, what a launch or law is) and rejects advice about the viewer's own health, money, legal or voting case, promised results and false claims, so Money, Fitness and Tech scripts are not all rejected. Schemas, limits and `lengthPlan` are unchanged.
- 23 Dec 2026: **topic formats and specific titles.** Topics carry a format (`kind`: news, explainer, tips, review, story, meme, music) chosen from the formats the niche allows (`formatsFor`; a tech niche allows news, explainer, review, tips, never comedy). The `terms` and `group` prompts get the allowed formats; `rankTopics` drops a topic in another format. Titles may and should name real products and events; the copy guard ignores subject words shared by several source titles. Videos whose titles are mostly in other scripts are dropped (`readableTitle`). The script prompt gets the format's rule from the pipeline (`FORMAT_SCRIPT_RULES`): news, explainer, tips and review are narrated with no invented cast and no jokes; `SCRIPT_RULES` no longer starts with "write an original story with your own characters". Live Tech run, before → after: 12 topics, 10 story and 2 meme, top topic "When Brand Rivalries Become Punchlines" → 12 topics, 9 review, 2 explainer, 1 news, top topic "iPhone Duo vs Samsung Galaxy Z Fold 8: which foldable suits you?". Still open: confidence is mostly Low (specific topics are backed by fewer channels), the model suggests search terms with last year's product names (it has no news source yet), and reviews dominate.
- 23 Dec 2026: **on-niche topics only.** A Tech trial run returned jokes: the group prompt kept memes for every niche, the names step searched meme characters, and ranking put the topic made by most channels first, which favours memes. Now the group prompt keeps a joke or meme only for a comedy or entertainment niche (or when it is about the niche), and rates `fit` high only for clearly on-niche topics; the names step gets the niche; in a niche or channel run `rank.ts` sorts by `fit` before channel count (no-niche mode still sorts by popularity). The Home niches are sent as short descriptions (`NICHE_BRIEFS` in `apps/web/lib/explore.ts`, for example "Tech (new phones and gadgets, AI tools, apps...)") instead of one word.

- 23 Dec 2026: when the user has their own voice switched on and wrote where to use it, the script prompt says so and asks for `beat.ownVoice` on the beats that match (optional field; see `backend/video/ARCHITECTURE.md`, "My voice").

- 22 Dec 2026: the script prompt asks for `characters[].voice` (gender, age, tone) and an optional `beat.speaker` (a character's own first-person words; hook and beat 1 stay the narrator's). Voices are picked from these in video generation, see `backend/video/ARCHITECTURE.md`.

- 22 Dec 2026: **scripts written for the ear.** `SCRIPT_RULES` gains `CLARITY_RULES` (spoken sentences, everyday words, Hinglish for Hindi, a relatable example, one idea, a clear payoff) and a finished script is read by a second reader (`clarity` task) and rewritten once if it is hard to follow (step 7). Test and channel runs take `tone` and `audience` from the run settings (`ShortSettings`) instead of a fixed "friendly" / "everyone" for test runs; `exploreTestWrapper` passes them to Explore.- 21 Dec 2026: **no-niche mode reads a day, a week and a month, and prefers AI-made trends.** `VideoSource.popular(days)` is called for 1, 7 and 30 days and merged; a fixed AI search term is added; `Video.ai` is a guess from title, channel, description and tags (`src/ai.ts`); `groupOpen` tells the model which videos are AI-made; topics get `aiMade` and are alternated AI-made, real, AI-made, real... so about half of the shorts made are AI-made trends and half real ones (`mixAi`); the last 30 of the 150 candidate slots go to the fastest risers. Topic cards get "AI-made trend" and "Rising today". Search cost for a no-niche run: 9 of the 100 daily searches. Verified live: 422 videos found, 4 of 23 evidence videos AI-marked, first topic an AI-made trend.
- 21 Dec 2026: **no-niche mode.** A test run with no niche starts from the most viewed Shorts of the week in India (`VideoSource.popular`, a search with no keyword), the model adds terms for other popular kinds of content, and topics are new ideas in the viral format (`groupOpen` prompt, new topic kind `music`). Before, "whatever is trending today" was given to the model as a niche, which searched invented terms and returned off-format topics that copied a source title. Also: topics too close to a source title are dropped and low-fit topics are hidden when others exist (`rank.ts`). Tried and rejected: `videos?chart=mostPopular` (trailers and songs). Verified live: the run found Radha Krishna tune and comedy Shorts and wrote original topics from them.
- 21 Dec 2026: **test runs (no channel).** `youtubeSource` accepts `apiKey` (`YOUTUBE_API_KEY`, public data) instead of a channel token, and `apps/web/lib/explore.ts` has `exploreTestWrapper`: a run with no saved profile, with the niche chosen in the dialog (or "whatever is trending today"), the language chosen, `ownChannelId` empty and Google Trends as the trend source. Instagram trends are not read yet. Topics already used by the user's test shorts are skipped (`done`).
- 18 Dec 2026: `SCRIPT_RULES` and the script schema ask for `characters`, per-beat `characters` and `shot`, and one `impact` beat, so the video step can repeat each character's look in every picture prompt and move the camera as planned (see `backend/video/ARCHITECTURE.md`).
- 17 Dec 2026: first build. Verified: unit tests, and a live YouTube and Trends run with a stand-in model.
- 17 Dec 2026: first live run with Gemini. Added retry for busy replies and splitting of squashed hashtags.
- 17 Dec 2026: added fallback models for when the main model is rate limited or busy.
- 17 Dec 2026: a model that times out now hands over to the next one instead of failing the run. Gemini calls report token usage, charged as credits (input and output tokens at list price); see `backend/video/ARCHITECTURE.md` > Credits.
- 17 Dec 2026: topics and scripts moved to Pollinations text models by default, because the free Gemini quota (20 requests a day per model) was too small. The story-pattern step is skipped with these models.
