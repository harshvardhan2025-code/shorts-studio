# Discovery: research and proposal

Status: proposal, nothing built. Researched 16 Dec 2026.

## Goal

Each run ends with a few finalised topics, and for each one the creator can see why it suits their channel, backed by real data they can open and check.

## Today

`Research.discover` is a fake. `scoreTopic` combines momentum, fit, saturation and freshness, but the numbers are invented by the provider, so nothing can be explained. The hard filters (banned words, already-used topics) work and stay.

## Comparable tools

| Tool | How it suggests topics | Gap for us |
|---|---|---|
| YouTube Studio (Inspiration, now Ask Studio) | AI ideas inside Studio. Inspiration is being phased out from Aug 2026 ([help](https://support.google.com/youtube/answer/15575509)) | Stops at the idea, no video |
| vidIQ Daily Ideas | Channel niche and audience plus trending searches, per third-party reviews ([review](https://lenspov.com/articles/is-vidiq-worth-it)) | Explanation of "why" not confirmed |
| 1of10 | "Outlier score": a video's views against its channel's average ([vendor](https://1of10.com/blog/youtube-stats/)) | Research tool, the creator does the rest |
| ViewStats | Analytics with outlier videos ([comparison](https://outlierkit.com/resources/1of10-vs-viewstats/)) | Same |
| Open-source faceless generators | Google Trends category or an AI pick ([example](https://github.com/Dark2C/Viral-Faceless-Shorts-Generator)) | Little or no reasoning shown |

AutoShorts.ai, Revid and Syllaby were not verified: the search found no product documentation. None of the tools was tried hands-on.

Our opening, as an inference from the above: evidence-backed reasons for *this* channel, connected straight to a finished, scheduled video.

## What YouTube allows

**Quota** ([cost table](https://developers.google.com/youtube/v3/determine_quota_cost), changed 1 June 2026)
- `search.list`: own bucket, 100 calls a day per project.
- `videos.insert`: own bucket, 100 uploads a day.
- `videos.list`, `channels.list`, `playlistItems.list`: 1 unit each from 10,000 a day.
- The older figures in our TODO (100 units per search, 1600 per upload) are out of date.

**Computing our own scores** ([derived metrics policy](https://developers.google.com/youtube/terms/derived-metrics-policy))
- Creating metrics from YouTube data is generally prohibited. Listed exceptions, such as channel scores from averages and ratios, require accepting an amendment through [YouTube's API form](https://support.google.com/youtube/contact/yt_api_form), for an analytics use case.
- A per-video outlier score or a topic momentum score is not named. Treat both as unconfirmed.
- Our own metrics must be labelled apart from YouTube's figures.
- Statistics from channels the user does not own are kept at most 30 days without that approval.

**Uploads:** the [revision history](https://developers.google.com/youtube/v3/revision_history) entry of 2 Nov 2026 says uploads from unverified projects are no longer forced to private. This may remove much of the reason for TODO item 5. Confirm it first.

**Content rules:** "inauthentic content" (templated, mass-produced, or distressing) cannot be monetised, and it is applied to the whole channel ([TechCrunch](https://techcrunch.com/2026/07/20/youtube-clarifies-policies-around-ai-slop-and-upsetting-videos/)). Animal stories with attacks or suffering are a risk, as are near-identical episodes.

## Signal sources

| Source | What it gives | Limits | Use |
|---|---|---|---|
| YouTube Data API | Recent Shorts, views, channel uploads | Quota and policy above | **Core, now** |
| Google Trends "Trending now" [RSS, India](https://trends.google.com/trending/rss?geo=IN) | Search terms spiking today, rough traffic, related news | About 10 items, no history, general topics (not niche or YouTube specific) | Now, as an optional timely hook |
| Google Trends API | Search interest over time | Application-only alpha, Google Search only ([overview](https://byteful.com/blog/google-trends-api)) | Apply, do not depend on it |
| Wikipedia pageviews | Rising interest in a subject, such as an animal | Not researched here; from general knowledge it is free | Later |
| Festival and awareness-day calendar | Dates known in advance | Kept by us | Now |
| Instagram [hashtag search](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-hashtag-search) | Posts under chosen hashtags | Business or Creator account, 30 unique hashtags per 7 days, recent media covers 24 hours only, no trending-Reels endpoint found | When Instagram is taken off hold |
| Reddit | Community discussion | Commercial use needs written approval ([third-party summary](https://prowlo.com/blog/reddit-data-api)); little Hindi animal content expected | Skip |
| YouTube `mostPopular` chart | Charts by category | Trending page removed July 2025; moved to Music, Movies, Gaming charts ([TechCrunch](https://techcrunch.com/2025/07/10/youtube-is-getting-rid-of-its-trending-page-and-trending-now-list)). Pets and Animals coverage unconfirmed | Do not rely on it |

## When a topic counts as trending

- The videos behind it were published in the last 14 days.
- At least one has views well above its own channel's median.
- At least two different channels have posted on it. One hit alone is shown as "single hit", with low confidence.
- "Rising" is claimed only after a second fetch shows views still climbing.
- A Google Trends or calendar match adds a "timely" note. It never makes a topic by itself.

The thresholds are starting values to adjust after the test run.

## Niche

Channels in the Hindi AI animal story format: [Sheru Bhai](https://www.youtube.com/@SheruBhai-l6x/shorts), [Animal King Stories](https://www.youtube.com/@AIchanneltrendingvideo/shorts), [AI Zoo TV](https://www.youtube.com/@AI_ZooTV). Their size was not measured. They are a starting watchlist.

## Approaches

| | How | Good | Bad |
|---|---|---|---|
| **A. YouTube evidence + LLM** (recommended) | Fetch recent Shorts, code does the numbers, an LLM groups them into ideas and writes the reasons | Every reason is checkable; uses the YouTube link we have | Needs an LLM API key; quota and policy limits |
| B. LLM only | Brainstorm from the profile | Quick and cheap | "Why" would be opinion with no evidence |
| C. Paid third-party data | Buy trend or outlier data | Richer signals | Cost, another dependency, terms need checking |

## Proposed flow (A)

1. **Read** the profile, the channel's own uploads and past topics.
2. **Collect** recent Shorts: about 5 searches per run (region IN, Hindi, last 14 days) plus recent uploads of watchlist channels. 100 searches a day allows about 20 runs across all users.
3. **Measure** in code: views per day, views against that channel's median upload, number of recent videos on the same subject.
4. **Group** with the LLM into candidate topics, each citing the video ids it came from. An idea citing nothing is dropped.
5. **Filter:** banned words, already used, too close to an existing video, distressing or unsafe.
6. **Rank and select** the number of shorts requested. Selection stays automatic.

## What the user sees

```
Sheru Bhai saves a lost baby elephant                 Confidence: Medium
Hook: "Jungle mein sabse chhota kaun? Aaj Sheru ko pata chalega."

Why this suits your channel
  Fits      family-friendly rescue story, matches "rich animal stories"
  Demand    4 similar Shorts in 14 days, 2 well above their channel's usual views
  Room      few recent videos with an elephant lead
  Watch out keep the danger mild

Evidence   <video title>  <views on YouTube>  <age>  open
           <video title>  <views on YouTube>  <age>  open
```

(The text above is a layout example, not real data.)

Rules:
- Show YouTube's numbers as they are, and our judgement in words (High, Medium, Low). No 0-100 score until the policy question is settled.
- Confidence follows the amount of evidence. Little evidence is stated, never filled in.
- A single fetch gives views per day, not momentum. Momentum needs a second fetch later.
- Evidence is refreshed or deleted within 30 days.

## Later

After a short is published, record its views at 2 and 7 days and use that to favour what works for this channel. A new channel has no history, so early picks rest on other channels' results.

## Open points

- Made for kids: uploads currently declare `selfDeclaredMadeForKids: false` for every video (`packages/accounts/src/youtube.ts`). Animal stories aimed at children may need `true`. This is a legal declaration (COPPA), so it should be a profile setting.
- An LLM API key is needed. Real providers are on hold.
- First step when approved: a throwaway test that runs real searches for this niche, to see whether the results are good enough to build on.
