# Discovery from the Home screen: how it works today

Read on 23 Dec 2026 from the **working tree** (it has uncommitted changes: `ShortSettings`, tone and audience passed to Explore, the clarity read). Behaviour is read from code, nothing was run. This is the trial path: a signed-in user with **no channel** presses "Start a test run" on Home. The same Explore engine serves channel runs; differences are in section 9.

The detailed rules and prompts are in `backend/explore/ARCHITECTURE.md` (the source of truth for Explore). This file follows one click end to end and shows where the Home choices go.

Contents: [1 Overview](#1-overview) · [2 Home to API](#2-home-screen-to-run) · [3 Gates](#3-gates-before-anything-is-paid-for) · [4 Explore](#4-explore-step-by-step) · [5 Ranking](#5-ranking-no-model-involved) · [6 Select and hand off](#6-select-and-hand-off) · [7 What the user sees](#7-what-the-user-sees-while-it-runs) · [8 Cost and quota](#8-cost-and-quota) · [9 Test vs channel](#9-test-run-vs-channel-run) · [10 Observations](#10-observations-and-risks) · [11 File map](#11-file-map)

---

## 1. Overview

"Discovery" is the first stage of every run. It turns **what is popular right now on YouTube Shorts in India** into a short list of **new topics**, then the pipeline writes a script for each chosen topic.

```mermaid
flowchart LR
  H["Home<br/>Start a test run<br/>niche, language, count"] --> G["Gates<br/>one run at a time, daily cap,<br/>balance"]
  G --> E["Explore<br/>find popular Shorts,<br/>group them into new topics"]
  E --> R["Rank (code only)<br/>confidence, timely, views per sub"]
  R --> S["Select n topics<br/>skip recent and banned"]
  S --> P["Pipeline per topic<br/>script, voice, visuals, render"]
```

Two modes, decided by one field, the **niche**:

| Niche on Home | Mode | Starting point |
|---|---|---|
| Food, Tech, Comedy, Money or Fitness | **Niche mode** | The model suggests 3 search terms for that niche |
| "Any niche" (empty) | **No-niche mode** (`open`) | The most viewed Shorts in India over 1 day, 1 week and 1 month |

---

## 2. Home screen to run

```mermaid
flowchart TD
  HP["Home page (apps/web/app/page.tsx)<br/>'Try a test run' card<br/>shown when testSetup() exists"] --> BTN["RunSetup dialog (test mode)"]
  BTN --> CH["Choices:<br/>shorts 1-10, trends niche (optional),<br/>language en/hi, how many Pro,<br/>+ ShortSettings fields (tone, audience, length...)"]
  CH --> PRE["Estimate shown before start<br/>credits, minutes, balance"]
  PRE --> POST["POST /api/test-runs"]
  POST --> B["beginTestRun -> begin() (lib/runner.ts)"]
  B --> W["exploreTestWrapper(niche, language, tone, audience, done)<br/>(lib/explore.ts)"]
  W --> SR["startRun() -> runPipeline()<br/>stage label: Discover"]
  SR --> URL["Browser goes to /test/{runId}<br/>and polls for progress"]
```

What Home passes into discovery:

| Home choice | Becomes | Used by |
|---|---|---|
| Trends niche | `profile.niche` (empty means `open` mode) | search terms, grouping prompt |
| Language | `profile.language` (`en` or `hi`) | YouTube `relevanceLanguage`, term language, topic language |
| Tone, audience (from `ShortSettings`) | `profile.tone`, `profile.audience` | grouping and later the script |
| (nothing) | `keywords: []`, `bannedTopics: []`, `ownChannelId: ''` | a trial has no profile, no ban list, no own channel to exclude |
| Past test shorts' titles | `done` | topics already made are not offered again |

---

## 3. Gates before anything is paid for

Order in `begin()`:

```mermaid
flowchart TD
  A["Start"] --> B{"Test run already<br/>active for this user?"}
  B -->|yes| X1["409 'A test run is already in progress'"]
  B -->|no| C["purgeOldResearch:<br/>delete stored research older than 30 days"]
  C --> D{"testExploreOn()?<br/>text model key AND YOUTUBE_API_KEY<br/>AND DISCOVERY != off"}
  D -->|no| SAMPLE["No Explore: the run makes<br/>invented placeholder topics, free"]
  D -->|yes| E{"Premium voice chosen but<br/>no paid key?"}
  E -->|yes| X2["400"]
  E -->|no| F{"Spent today >= MAX_USD_PER_DAY ($15)?"}
  F -->|yes| X3["429"]
  F -->|no| G{"Balance >= estimate?"}
  G -->|no| X4["402 + 'Run could not start' notification"]
  G -->|yes| GO["startRun"]
```

A trial user with no text-model key or no YouTube key silently gets the **sample** run (fake topics). Discovery being real or fake is therefore an environment fact, not a user choice.

---

## 4. Explore, step by step

`explore()` in `backend/explore/src/explore.ts`. Every step logs a short word that the UI maps to the "Discover" stage.

```mermaid
flowchart TD
  S0["profile + done titles"] --> OPEN{"niche empty?<br/>(open mode)"}
  OPEN -->|yes| POP["1b popular: for 1, 7, 30 days<br/>search with no keyword, order=viewCount,<br/>videoDuration=short, region IN"]
  POP --> ENOUGH{">= 10 Shorts found?"}
  ENOUGH -->|no| NOTE["note: fell back to niche text"]
  OPEN -->|no| TERMS
  ENOUGH -->|yes| TERMS
  NOTE --> TERMS
  TERMS["1 terms: model suggests 3 search terms<br/>(open mode: sees popular titles and adds<br/>OTHER kinds of content)"] --> AI["open mode only: add the fixed term<br/>'AI cartoon story Hindi/English'"]
  AI --> SRCH["2 search each term:<br/>last 14 days, Shorts, most viewed, 50 results<br/>then video + channel numbers"]
  SRCH --> NAMES["3 names: model lists characters or meme names<br/>repeated in titles; keep names on >= 2 channels,<br/>search the top 2"]
  NAMES --> TR["4 trends: Google Trends 'Trending now' India<br/>(skipped with a note if it fails)"]
  TR --> CAND["candidates: 120 most viewed + 30 fastest risers<br/>(ignore videos under 5,000 views if >= 10 others)"]
  CAND --> GRP["5 group: model groups videos by story idea or format<br/>and writes ONE NEW topic per group"]
  GRP --> RANK["rankTopics (code)"]
  RANK --> STUDY["6 study: story pattern from 3 sample videos<br/>(needs a video-watching model)"]
  STUDY --> OUT["topics + report"]
```

### What each step really does

| # | Step | Detail |
|---|---|---|
| 1b | Popular (open mode only) | Three searches without a keyword: day, week, month. A video found in several windows is kept once. If one window fails the run continues and says so. Fewer than 10 Shorts in total: fall back to the niche text. |
| 1 | Terms | Profile keywords first (a trial has none), then the model's suggestions, at most 3. Open mode uses the `termsOpen` prompt: "OTHER kinds of short content ... devotional, animal stories, comedy, food, a near festival", in Hindi, Hinglish and English as people search. |
| 1 | AI term | Open mode only: one fixed search for AI-made cartoon stories, because that is the closest format to what we produce. |
| 2 | Videos | Per term: search (14 days, `regionCode=IN`, `relevanceLanguage`), then `videos` and `channels` for numbers. Videos over 180 s and the user's own channel's are dropped. Each video gets `ai: true` if its title, channel, description or tags say it is AI-made (`src/ai.ts`; YouTube's own flag is not readable). |
| 3 | Names | The model lists names repeating in titles; code keeps names on 2 or more channels and searches the top 2. |
| 4 | Trends | Google Trends RSS for India. A failure is a note, not an error. |
| 5 | Group | The model sees up to 150 videos (id, title, channel, `ai` flag only; **never view counts**), the trends and `alreadyMade`. Open mode uses `groupOpen`: group by format and subject, skip film clips, trailers, news, sport and ads, write one new topic per group for a 25-45 s narrated illustrated short, about half from AI-made groups, half from human-made. |
| 6 | Study | Needs a model that can watch YouTube links. The default Pollinations text models cannot, so this step is **skipped** in the normal setup and the run says so. |

If nothing is found: "No recent videos found" or "No suitable topic found" and the run fails with that message.

---

## 5. Ranking (no model involved)

`rankTopics` in `rank.ts` attaches real numbers to the model's groups. The model never supplies a number.

```mermaid
flowchart TD
  G["model groups<br/>title, angle, hook, kind, fit, videoIds"] --> EV["attach evidence:<br/>real video id, title, channel,<br/>views, subs, age, ai flag"]
  EV --> DROP{"Drop if:<br/>no real video, banned word,<br/>already made, OR title is >= 60% words<br/>of one source title (copy)"}
  DROP --> CONF["confidence by channel count:<br/>3+ High, 2 Medium, 1 Low"]
  CONF --> FIT["hide 'low' fit unless nothing else is left"]
  FIT --> ORD["order: confidence, then timely (real Trends term),<br/>then best views per subscriber<br/>(small channels count as 1,000 subs),<br/>then views per day"]
  ORD --> MIX{"open mode?"}
  MIX -->|yes| ALT["alternate AI-made and human-made topics<br/>so the first 2, 3, 4 picked are about half and half"]
  MIX -->|no| DONE["ordered list"]
  ALT --> DONE
```

Why confidence is by number of **channels**: three different channels making the same idea is stronger evidence than one viral video.

---

## 6. Select and hand off

Back in `runPipeline`:

```mermaid
flowchart TD
  T["Explore topics (ordered)"] --> M["map to pipeline Topic<br/>(score keeps Explore's order)"]
  M --> SEL["selectTopics(n, banned, recent fingerprints)"]
  SEL --> Q{"requireAll and fewer than n?"}
  Q -->|yes| STOP["Run stops before making anything:<br/>'Fewer than n topics passed'<br/>(nothing charged beyond discovery)"]
  Q -->|no| LOOP["for each topic in order:<br/>beforeShort credit check, then produceShort<br/>(Basic first, Pro last)"]
```

Each topic carries: title, angle, hook, and `fingerprint` (sorted unique words of the title, used to avoid repeats). The script is then written once per topic from title, angle, hook, the tone and audience, the story pattern (if any), and the script rules. After a short is saved its topic title is stored (`done`), so the next trial run skips it.

---

## 7. What the user sees while it runs

```mermaid
sequenceDiagram
  participant U as Browser
  participant API as Next.js API
  participant RUN as runPipeline (in server memory)
  participant YT as YouTube / Trends / text model
  U->>API: POST /api/test-runs
  API->>RUN: startRun (fire and forget)
  API-->>U: 202 { id }
  U->>U: go to /test/{id}
  loop every ~1.5 s
    U->>API: poll run view
    API-->>U: stage, topics so far, shorts so far
  end
  RUN->>YT: searches, model calls
  RUN-->>RUN: log('popular'/'terms'/'search'/'names'/'trends'/'group'/'study')
  Note over RUN: every log updates the stage to 'Discover'
  RUN-->>RUN: log('select') then per-short stages 'Generate', 'Checks'
```

- Stage label: `enrich`, `discover`, `select`, `popular`, `terms`, `search`, `names`, `trends`, `group`, `study` all show as **Discover** (`stageOf` in `lib/store.ts`). The user sees one stage, not the nine inside it.
- The Discover step in the run screen shows "Looking for topics" while empty, then a list of topics with confidence, channel count and views, each marked "picked" or not. The data comes from `result.research` (terms, names, topics with evidence, pattern, notes).
- The research result is stored with the run but **deleted after 30 days**, because YouTube data about other channels may not be kept longer.
- A typical discovery plus script phase is part of the "about 4 minutes" noted for a run; busy text models make it longer.

---

## 8. Cost and quota

### Money

| Part | Calls | Notes |
|---|---|---|
| Discovery text calls | terms, names, group (+ study if available) | on Pollinations text models, a few tenths of a cent total; charged as `discover` usage; estimate `EXPLORE_ESTIMATE_USD` default $0.01 |
| YouTube API | free, but quota-limited | not charged in credits |
| Google Trends | free | no key |

Discovery is a rounding error next to the video steps (Pro is about $0.45 a short).

### YouTube quota (the real limit)

The YouTube Data API allows **100 searches a day per project**, shared by every user and every run; results are cached 12 hours in memory.

| Mode | Searches per run |
|---|---|
| Niche mode | up to 5 (3 terms + 2 names) |
| No-niche mode | up to 9 (3 popular windows + 3 model terms + 1 AI term + 2 names) |

So about 11 no-niche trial runs a day across **all** users before the quota is gone. The cache helps only for identical queries within 12 hours, which is common for the 3 popular windows (they take no keyword) and not for model-chosen terms.

---

## 9. Test run vs channel run

| | Home test run | Channel run |
|---|---|---|
| YouTube access | public `YOUTUBE_API_KEY` | the channel's OAuth token (`getYoutubeAccessToken`) |
| Profile | none: niche from dropdown, no keywords, no bans | saved profile: niche, audience, tone, keywords, banned topics |
| Own channel's videos excluded | no (`ownChannelId: ''`) | yes |
| Mode | open when no niche | niche mode (profile always has a niche) |
| "Already made" list | the user's test shorts | titles scheduled or published on that channel |
| Gate | `testExploreOn()` (text model + YouTube key) | `exploreOn()` (text model + Google OAuth config) |
| Shorts afterwards | watch and download only; move to a channel's Ready tray when one is linked | schedule and publish |

---

## 10. Observations and risks

From reading the code; none was run.

1. **Shared quota.** 100 searches a day across all users. At 9 searches per no-niche run, about 11 runs exhaust it, and every later trial run fails or goes to the sample path. With real trial traffic this is the first limit to hit. A fallback (cached popular list refreshed a few times a day, shared by all users) would make the three popular windows free for everyone.
2. **The three popular windows are identical for every user.** They take no keyword and no user data, so they could be fetched once every few hours and stored. Today the in-memory cache is lost on restart and not shared between servers.
3. **No-niche runs are the best trial experience and also the most expensive in quota.** A trial where the user picks "Any niche" costs 9 searches; picking a niche costs 5.
4. **Only five niches on Home.** Food, Tech, Comedy, Money, Fitness are a fixed list in the dialog. Free text would need the profile-style term suggestion, which already exists, but would also remove the guardrail of a known-good set. The planned "idea prompt" (B3) fits here: the user's sentence goes into the `terms` and `group` prompts.
5. **Story pattern is off by default** (text models cannot watch videos), so scripts are written without the studied structure. Not a bug; a quality gap.
6. **The model never sees view counts** (by design), so "what works" is decided by code ranking only; the model decides grouping and ideas. A weak grouping prompt cannot be rescued by ranking.
7. **Copy guard is word-overlap only** (60 % of title words). A retelling with different words passes.
8. **Sample fallback is silent.** If the YouTube key or the text model key is missing, a trial user gets fake topics with no message. A visible "demo mode" label would prevent confusion.
9. **Topic freshness.** Search covers the last 14 days and the "month" popular window; it "finds what already did well, not what is about to" (known limit).
10. **One stage label.** The user sees "Discover" for the whole 1-3 minutes with no sub-progress, though the code logs nine steps.
11. **Language is only English or Hindi.** `relevanceLanguage` and the search terms follow it; other Indian languages are not offered on Home.

---

## 11. File map

| Concern | File | Function |
|---|---|---|
| Home page and trial card | `apps/web/app/page.tsx` | `Home` |
| Dialog, choices, estimate | `apps/web/app/_components/RunSetup.tsx` | `RunSetup` |
| Dialog data for a trial | `apps/web/lib/test-runs.ts` | `testSetup` |
| API entry | `apps/web/app/api/test-runs/route.ts` | `POST` |
| Gates, balance, wiring | `apps/web/lib/runner.ts` | `begin`, `beginTestRun` |
| Turn Explore on for a trial | `apps/web/lib/explore.ts` | `testExploreOn`, `exploreTestWrapper` |
| Run record, stage names | `apps/web/lib/store.ts` | `startRun`, `stageOf` |
| Run screen and Discover step | `apps/web/app/accounts/[id]/runs/[runId]/RunScreen.tsx`, `apps/web/app/test/[runId]/page.tsx` | |
| The Explore steps | `backend/explore/src/explore.ts` | `explore`, `LIMITS`, `POPULAR_WINDOWS` |
| All Explore prompts | `backend/explore/src/brain.ts` | `PROMPTS` |
| YouTube search and cache | `backend/explore/src/youtube.ts` | `youtubeSource`, `popular` |
| Google Trends | `backend/explore/src/trends.ts` | `fetchTrends` |
| AI-made detection | `backend/explore/src/ai.ts` | |
| Ranking and filters | `backend/explore/src/rank.ts` | `rankTopics`, `copiesATitle` |
| Hand-off to the pipeline | `backend/explore/src/providers.ts` | `withExplore` (`research.discover`) |
| Topic choice | `packages/pipeline/src/pipeline.ts`, `packages/core/src/topics.ts` | `runPipeline`, `selectTopics`, `fingerprint` |
| Source of truth for rules | `backend/explore/ARCHITECTURE.md` | |
