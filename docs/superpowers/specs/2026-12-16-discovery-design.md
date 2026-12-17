> Built on 17 Dec 2026. The current behaviour is in [ARCHITECTURE.md](../../../backend/explore/ARCHITECTURE.md).

# Discovery from YouTube and Google Trends: design

Status: waiting for approval. Research: [discovery-research.md](../../discovery-research.md).

## Intent
Replace invented topics with real ones. Each finalised topic shows why it suits the channel, with evidence the creator can open.

**Goals:** real topics for the run's channel; reasons and evidence on the Discover step; automatic selection.
**Non-goals:** real video generation, Instagram, Reddit, performance feedback, 0-100 scores.
**Never:** filling gaps with made-up topics or numbers.

## Approaches
A. YouTube evidence plus LLM. B. LLM brainstorm only (no evidence). C. Paid trend data (cost). Chosen: **A**, with YouTube as core and the Google Trends feed as an optional hook (user, 16 Dec 2026).

No LLM key is set today, so grouping sits behind one interface:
- **Now, no key:** group videos by shared title words; name the topic after its strongest video. No original angle or hook.
- **With `ANTHROPIC_API_KEY`:** the LLM groups them and writes title, hook and fit. It may only cite video ids it was given; uncited topics are dropped.

## Update, 17 Dec 2026
- Google's Gemini API will be used to study sample videos from their public YouTube links and extract a story pattern (user's decision). No scraping and no transcript libraries.
- Open: whether Gemini also does topic grouping and script writing, instead of Claude.
- Flow: profile, search terms, videos, names found in titles, second search, topics (Trends "timely" tag, judged by the model), study 3 samples, script.
- The second search keeps names even when they are memes (user's decision).
- Shorts per run comes from the profile setting, limited to 10 (already built). Fewer qualifying topics still means fewer shorts.
- The sections below predate this and will be revised before approval.

## Behaviour
- `DISCOVERY=youtube` turns this on, separate from `PROVIDERS`. Videos stay sample placeholders, and the run says "real topics, sample video".
- **Profile:** new field "Channels to watch" (up to 10 handles or links).
- **Search:** up to 5 `search.list` calls per run from the profile keywords: last 14 days, region IN, profile language, videos of 180 seconds or less. Results cached 12 hours.
- **Channel's usual:** median views of each channel's last 30 uploads. A video at 2 times or more is "above usual".
- **Confidence:** High = 3+ channels and 2+ videos above usual. Medium = 2+ channels and 1+ above usual. Low = "single hit".
- **Order:** High, Medium, Low; ties by views per day. Fewer qualifying topics than requested means fewer shorts.
- **Filters:** banned words; topics already scheduled or published here; titles close to the channel's own uploads.
- **Google Trends:** read the [India feed](https://trends.google.com/trending/rss?geo=IN). A term matching a topic adds a "timely" note only. If the feed fails, the run continues and says so.
- **Errors:** no results, spent quota or an expired YouTube link ends the run with a plain message. No sample fallback.

## What the user sees (Discover step)
One panel per topic: title, confidence, "why this suits you" (match to profile, demand, competition, timely note), and evidence rows with video title, channel, views, age and a YouTube link. Numbers are YouTube's own.

## Constraints
- 100 searches a day per project.
- Stored titles and statistics from other channels are deleted after 30 days, including inside saved runs.
- Ranking derived from YouTube data needs [YouTube's analytics approval](https://developers.google.com/youtube/terms/derived-metrics-policy) before other people use this. Acceptable for your own testing is an assumption, not confirmed.
- Every query stays scoped by user id.

## Testing
Unit tests with recorded API and RSS responses (grouping, thresholds, filters, failures). Then one live run on your channel; you judge whether the topics are good.

## Left to the builder
File layout, cache table shape, word-matching details.
