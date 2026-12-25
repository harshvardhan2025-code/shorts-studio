# Database and data model

Postgres 16 with pgvector, hosted on Aiven. There is no local database. Schema is defined with Drizzle in `packages/db/src/schema.ts`; migrations are in `packages/db/migrations`.

## Why the model looks like this

A creator can run a YouTube channel and an Instagram account with **different niches, audiences, languages and tones**. So the creative information belongs to each *connected account*, not to the user. One user, many accounts, one profile per account.

```
users  1 ──< connected_accounts  1 ──1 channel_profiles  1 ──< past_topics
```

| Table | Holds | Notes |
|---|---|---|
| `users` | email, plan, credits balance | Login and billing only. Nothing creative. |
| `connected_accounts` | one row per YouTube channel or Instagram account: platform, external id, handle, title, **encrypted** OAuth tokens, scopes, status, platform stats snapshot | Unique per (user, platform, external id). A user may have any number. |
| `channel_profiles` | name, niche, audience, tone, language, keywords, banned topics, shorts per run, default run settings (`default_settings`, any subset of the run settings), schedule (cadence and slots), niche embedding, which fields were autofilled | **Exactly one per account**, enforced by a unique foreign key in the database itself. |
| `user_settings` | the settings the user chose in their last run (`last_settings`) | One row per user, removed with the user. Only fills the next run's form. |
| `voice_samples` | a user's own voice for narration: the audio itself (`bytea`, mono 24 kHz mp3, 5 to 30 s), language, recorded or uploaded, the time they confirmed it is theirs, the on/off switch and the "where to use it" note | One row per user and language, removed with the user. The audio is only returned to its owner. |
| `past_topics` | title and fingerprint of topics already made | Unique per (profile, fingerprint). Used to avoid repeats within 30 days. |

### Rules the code and tests guarantee

- Linking an account creates its profile in the same transaction, so an account never exists without one.
- **Relinking** the same channel reuses the row and **keeps everything the user filled in**.
- **Disconnect** wipes the tokens and sets status `disconnected`, but **keeps the profile**. Reconnecting restores it. **Remove** deletes the account and, by cascade, its profile and topic history.
- Every lookup by account id is scoped to the owning user (`getOwnedAccount`). A malformed or foreign id returns "not found".
- **Autofill from the platform only fills empty fields** and never overwrites what the user typed. Fields that came from the platform are tagged (`autofilledFields`) and the tag disappears once the user edits the field.
- Profile input is validated: unknown fields are rejected, language is `en` or `hi`, shorts per run 1 to 10, text length limits.
- Tokens are encrypted (AES-256-GCM) before they reach the database. The browser never receives token fields.
- **Test runs (no channel yet):** `pipeline_runs` and `generated_shorts` have a nullable `connected_account_id` and a `user_id`; a check constraint requires one of them. A test run and its shorts belong to the user until the first channel is linked, then `adoptTestWork` moves them all to that channel (and clears `user_id`). `ownsVideo` also serves a test short's video to its user. Migration `0006`.
- **Free credit:** 1 credit at sign-up, once per Google account (`free_credit_grants`, platform `youtube`, external id `google:<sub>`, so it cannot collide with a channel id). `free_credit_grants.user_id` is unique, so a user who got the sign-up credit gets none for linking a channel. The record survives deleting the user.

### Planned, not built yet

`runs`, `topics`, `shorts`, `short_assets`, `check_results`, `publications`, `metrics`, `jobs_audit`, `credit_ledger`, `quota_counters` from the SOW arrive with the worker and scheduling. They will reference `channel_profiles.id`. Generating the niche embedding needs an embedding provider.

## Running it

```
pnpm db:migrate     # apply migrations (the web app also does this on first request)
pnpm db:generate    # after editing schema.ts: create a new migration file
pnpm test           # includes packages/db tests, run on Aiven in their own test database
```

- The app connects with `DATABASE_URL` (the Aiven Service URI). It is required; there is no local fallback.
- Tests run on the same Aiven service but in their own databases: `DATABASE_URL`'s database name plus `_test` (and `_test_flow`), created on first run. Set `DATABASE_URL_TEST` to choose another name; it must contain "test", because tests empty their tables. They **fail loudly** if Aiven cannot be reached.
- To inspect: use the Aiven console, or `psql` with the Service URI.

## Current limitations

See [DEFERRED.md](DEFERRED.md). The main ones: no sign-in yet (everything belongs to one local user, but every query is already scoped by user id, so adding auth changes one function, `currentUserId` in `apps/web/lib/accounts.ts`), and generated runs/shorts are still held in memory.

## Hosting decision

**Decided (17 Dec 2026): cloud Postgres on Aiven** (replaces the earlier Fly.io/Railway choice; not Supabase). The database has moved; the web app still runs locally.

Settings, in `apps/web/.env.local`:

- `DATABASE_URL`: the Aiven Service URI.
- `DATABASE_CA_CERT`: path to the project CA certificate downloaded from the Aiven console (`data/aiven-ca.pem`), or the certificate text itself on a host without files (such as Railway). The server is verified against it. `?sslmode=require` alone only encrypts.

`pnpm db:migrate` reads the same file. Tests always use their own `_test` database on the same service.

What we still own:

| Topic | State |
|---|---|
| Sign-in | Our own (Auth.js, Better Auth or Clerk). Open item in DEFERRED.md. |
| Backups | Check what the chosen Aiven plan keeps; our own `pg_dump` and a restore drill are still to do. |
| Row-level security | App-level scoping by user id (already built). RLS is optional defence in depth. |
| Environments | One Aiven database today; staging and production need their own. |
