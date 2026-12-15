# AI Shorts Creator: prototype design

Source of truth: `AI Shorts Creator SOW, LLD and build plan.docx` (the "SOW"). This doc scopes the **prototype** only.

## Intent
Prove the core loop on the owner's own accounts: link YouTube + Instagram, read account info, discover trends, generate checked shorts, schedule/publish. Quality and cost per short are the main thing to learn.

## Goals
- Working local single-user app/CLI for the five slices below, each tested.
- Every vendor behind an adapter with a fake (`PROVIDERS=fake` runs the whole pipeline offline).
- Measured cost and quality per short (SOW R-24).

## Non-goals (see DEFERRED.md)
Multi-user auth, billing, deploy pipeline, admin, metrics, formal approvals.

## Anti-goals
- Hiding AI use: AI disclosure flags are always set.
- Paid provider call without a budget check.
- Duplicate posts (publish jobs are idempotent).

## Approaches considered
1. **Quick route (chosen):** platforms' dev/test modes with owner's own accounts as testers. No review wait. Limits: YouTube Testing-mode refresh token expires in ~7 days; unaudited YouTube projects force uploads private (to verify, R-01/R-12); Instagram works fully for tester accounts.
2. **Long route:** Google verification + YouTube audit + Meta Business Verification/App Review first. Needed only before other creators use it; run in parallel later.
3. **Fake-only prototype:** no real platform calls. Rejected: hides the riskiest integration facts.

## Build order (decided: generation before linking)
1. Skeleton: pnpm + Turborepo, TypeScript, Vitest, `core`, `providers` (+fakes), `db`, `config`.
2. Trends: YouTube search/stats + web search, scoring, dedupe, auto-select top N.
3. Generation: script -> voice -> visuals -> render -> checks -> redo-once; fake first, then real (Claude, TTS, Pexels, Pollinations, Remotion).
4. Link accounts + account info: YouTube OAuth (`channels.list`), Instagram Login (`/me`), encrypted tokens.
5. Scheduling/publishing: `publications`, idempotent pg-boss jobs, YouTube `publishAt` upload, Instagram timed job.

Testing: Vitest for `core`; job tests on Docker Postgres with fakes; manual live check on owner's accounts. Linking depends on owner-side setup (Google Cloud OAuth app, Meta app), done in parallel.

## Choices made by me (change freely)
Local Postgres in Docker; CLI-first before web UI; Remotion for render; ElevenLabs behind TTS adapter (voice undecided); Claude via Anthropic SDK.

## Left to the builder
Scoring weights (R-14), check thresholds (SOW starting values), file layout inside packages.
