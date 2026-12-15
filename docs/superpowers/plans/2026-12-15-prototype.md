# AI Shorts Creator Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** A local pnpm/TypeScript prototype that goes from a channel profile to checked shorts (fake providers first, then real), then links YouTube/Instagram and schedules posts.

**Architecture:** `packages/core` (pure logic), `packages/providers` (interfaces + fakes + real adapters), `apps/cli` (in-process pipeline runner, JSON file store). pg-boss/Postgres arrives with scheduling (Task 7); until then jobs are plain async functions, so quick to run and test.

**Tech Stack:** Node 22+, TypeScript, pnpm workspaces, Vitest, zod, tsx.

**Spec:** docs/superpowers/specs/2026-12-15-prototype-design.md (source: the SOW docx)

## Global Constraints
- Script: 5 to 8 beats, hook <=12 words, title <=100 chars, caption <=2,200 chars, 3 to 8 hashtags, language `en|hi`.
- Checks: length 20-60 s; pace 130-190 wpm (warn); caption <=2 lines of <=32 chars; no repeated beat text; CTA in last beat (warn); every beat has a clip, none reused.
- `ai_generated = true` if any AI clip or AI voice. Never skip disclosure.
- Every provider has a fake; `PROVIDERS=fake` runs everything offline. `core` does no I/O.
- Redo a failing short once, then `needs_attention`. Paid calls pass `budget.assert` first.
- Short states: queued, scripting, voicing, visuals, rendering, checking, ready, needs_attention, scheduled, publishing, published, failed, discarded.

## Review Focus
- Empty niche / banned topic equals every candidate: selection returns fewer than N, no crash (Task 2).
- Duplicate topics (same fingerprint within 30 days) are dropped (Task 2).
- Hindi text: word counting and caption line splitting use characters, not bytes (Task 2).
- A check failing twice lands in `needs_attention`, never loops (Task 2, 4).
- Budget exceeded stops before the paid call (Task 3).

---

### Task 1: Skeleton
**Files:** `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `packages/{core,providers}/package.json`, `apps/cli/package.json`, `.gitignore`, `.env.example`.
- [ ] pnpm workspace with Vitest + tsx; `pnpm test` runs all packages.
- [ ] Verify: `pnpm test` passes a trivial test.

### Task 2: Core logic (TDD)
**Files:** `packages/core/src/{script,checks,topics,state,budget}.ts` + tests.
**Produces:** `ScriptSchema`; `runChecks(short): CheckResult[]`; `scoreTopic`, `fingerprint(title)`, `selectTopics(topics, {banned, recent, n})`; `nextState(state, event, attempts)`; `assertBudget(spent, est, cap)`.
- [ ] Tests first for each, including every Review Focus item above; implement; all pass.

### Task 3: Providers: interfaces + fakes
**Files:** `packages/providers/src/{types,fakes,index}.ts`.
**Produces:** interfaces LLM, TTS, StockVideo, VideoGen, Trends, Storage per the SOW; `makeProviders('fake'|'real')`; budget wrapper writing audit rows.
- [ ] Test: wrapper throws before calling provider when over cap.

### Task 4: Pipeline + CLI (fake)
**Files:** `apps/cli/src/{pipeline,store,main}.ts`, test.
**Produces:** `runPipeline(profile, providers, opts): Promise<Short[]>` doing enrich -> discover -> select -> script -> voice -> visuals -> render -> check -> redo-once; `pnpm gen --niche "..."`.
- [ ] Test: fake run yields N shorts `ready`; a seeded failing short ends `needs_attention` after exactly 2 attempts.

### Task 5: Real providers (generation)
Claude (LLM), YouTube Data API search (key), Pexels, TTS (ElevenLabs behind adapter), Pollinations hero clip, Remotion render (Devanagari font, R-21). Each adapter has a contract test against its fake's shape and an opt-in live test. Output: 20-short spike with cost report (R-24).

### Task 6: Link accounts + info
YouTube OAuth (`channels.list`), Instagram Login (`/me`), libsodium-encrypted tokens in the store. Needs owner-side Google Cloud + Meta app setup.

### Task 7: Scheduling and publishing
Add Postgres (Docker) + pg-boss; `publications` unique (short_id, platform); YouTube resumable upload with `publishAt` + `containsSyntheticMedia`; Instagram timed container/poll/publish with AI label. Test: forced retry makes zero duplicates.
