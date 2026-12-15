# Database and data model

Postgres 16 with pgvector, run locally in Docker. Schema is defined with Drizzle in `packages/db/src/schema.ts`; migrations are in `packages/db/migrations`.

## Why the model looks like this

A creator can run a YouTube channel and an Instagram account with **different niches, audiences, languages and tones**. So the creative information belongs to each *connected account*, not to the user. One user, many accounts, one profile per account.

```
users  1 ──< connected_accounts  1 ──1 channel_profiles  1 ──< past_topics
```

| Table | Holds | Notes |
|---|---|---|
| `users` | email, plan, credits balance | Login and billing only. Nothing creative. |
| `connected_accounts` | one row per YouTube channel or Instagram account: platform, external id, handle, title, **encrypted** OAuth tokens, scopes, status, platform stats snapshot | Unique per (user, platform, external id). A user may have any number. |
| `channel_profiles` | name, niche, audience, tone, language, keywords, banned topics, shorts per run, schedule (cadence and slots), niche embedding, which fields were autofilled | **Exactly one per account**, enforced by a unique foreign key in the database itself. |
| `past_topics` | title and fingerprint of topics already made | Unique per (profile, fingerprint). Used to avoid repeats within 30 days. |

### Rules the code and tests guarantee

- Linking an account creates its profile in the same transaction, so an account never exists without one.
- **Relinking** the same channel reuses the row and **keeps everything the user filled in**.
- **Disconnect** wipes the tokens and sets status `disconnected`, but **keeps the profile**. Reconnecting restores it. **Remove** deletes the account and, by cascade, its profile and topic history.
- Every lookup by account id is scoped to the owning user (`getOwnedAccount`). A malformed or foreign id returns "not found".
- **Autofill from the platform only fills empty fields** and never overwrites what the user typed. Fields that came from the platform are tagged (`autofilledFields`) and the tag disappears once the user edits the field.
- Profile input is validated: unknown fields are rejected, language is `en` or `hi`, shorts per run 1 to 10, text length limits.
- Tokens are encrypted (AES-256-GCM) before they reach the database. The browser never receives token fields.

### Planned, not built yet

`runs`, `topics`, `shorts`, `short_assets`, `check_results`, `publications`, `metrics`, `jobs_audit`, `credit_ledger`, `quota_counters` from the SOW arrive with the worker and scheduling. They will reference `channel_profiles.id`. Generating the niche embedding needs an embedding provider.

## Running it

```
pnpm db:up          # start Postgres in Docker (port 5433, so it never clashes with another Postgres on 5432)
pnpm db:migrate     # apply migrations (the web app also does this on first request)
pnpm db:generate    # after editing schema.ts: create a new migration file
pnpm test           # includes packages/db tests against the shorts_test database
```

- Dev connection: `postgres://shorts:shorts_dev_only@localhost:5433/shorts` (override with `DATABASE_URL`).
- Tests use a separate `shorts_test` database (`DATABASE_URL_TEST`) and **fail loudly** if Postgres is not running.
- The dev password is for local Docker only. Never reuse it anywhere else.
- To inspect: `docker exec -it shorts-db psql -U shorts -d shorts`.

## Current limitations

See [DEFERRED.md](DEFERRED.md). The main ones: no sign-in yet (everything belongs to one local user, but every query is already scoped by user id, so adding auth changes one function, `currentUserId` in `apps/web/lib/accounts.ts`), and generated runs/shorts are still held in memory.

## Hosting decision

**Decided (Dec 2026): self-managed Postgres on Fly.io or Railway, next to the worker**, instead of the SOW's Supabase. Fly vs Railway is still open (see below). What this changes compared with the SOW:

| SOW assumed (Supabase) | Now |
|---|---|
| Supabase Auth for sign-in | We need our own sign-in (Auth.js or Better Auth on our `users` table, or Clerk). Open item in DEFERRED.md. |
| Supabase Realtime for live status | Not available. The UI already polls every 1.2 s, which is fine. |
| Managed backups and point-in-time recovery | **We own backups.** Nightly `pg_dump` to object storage plus the platform's volume snapshots, and a restore drill before real users (*verify current Fly/Railway snapshot features*). |
| Row-level security as the main safety net | App-level scoping by user id (already built). RLS becomes optional defence in depth. |
| Pooler for serverless web | Not needed if the web app also runs as a long-lived container next to the database. |
| pgvector included | Use the `pgvector/pgvector:pg16` image (same as local). |

Unchanged: the schema, migrations, Drizzle, `DATABASE_URL`, and the three environments (local, staging, production, each with its own database).
