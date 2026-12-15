# Shorts Studio

AI pipeline that generates YouTube Shorts per connected channel (profile -> topics -> script -> assets -> checks -> publish). pnpm monorepo, TypeScript.

## Layout
- `apps/web` - Next.js UI + API routes (dev on port 3100)
- `apps/cli` - CLI runner for the generation pipeline (`pnpm gen`)
- `packages/core` - shared types/schemas; `pipeline` - generation steps; `providers` - LLM/media/TTS providers (`PROVIDERS=fake` for offline); `accounts` - connected accounts/tokens; `db` - Drizzle schema + migrations; `report` - PDF channel report
- `docs/` - SOW/LLD, `TODO.md` (prioritised next steps), `DEFERRED.md` (postponed work), `database.md`, `youtube-integration.md`, `samples/`, `superpowers/` (specs and plans)
- `data/` - local dev artifacts (videos, logs, dev key). Git-ignored.

## Commands
`pnpm test` | `pnpm typecheck` | `pnpm dev` | `pnpm db:up` (Postgres via docker, port 5433) | `pnpm db:generate` | `pnpm db:migrate`

## Rules
- Never commit secrets: `.env*`, `client_secret_*.json`, `data/`. Copy `.env.example` to `.env`.
- Every DB query is scoped by user id (`currentUserId` in `apps/web/lib/accounts.ts`); there is no real auth yet.
- Postponed work is tracked in `docs/DEFERRED.md`; update it when deferring something.
- Hosting decision: Postgres on Fly.io/Railway, not Supabase.
- UI layout: never put a bordered card inside a card (use `.sub` for a soft panel, `.tblwrap` for a table inside a card); give headings room above rows; check pages at 1280px and 820px wide before calling UI done.
