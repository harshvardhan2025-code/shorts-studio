# YouTube integration

How YouTube linking works in this app, how we set it up, and how other people will connect their channels.
Status: **prototype, single user, Google OAuth app in Testing mode.** Items marked *(verify)* come from memory of Google's policies and must be re-checked on the official pages (SOW R-01, R-12) before relying on them.

## 1. What the integration does

| Capability | How | Where in code |
|---|---|---|
| Connect a channel | OAuth 2.0 authorization-code flow, offline access | `apps/web/app/api/oauth/youtube/{start,callback}` |
| Read channel info | `channels.list?mine=true` (name, handle, avatar, subscribers, videos, views) | `packages/accounts/src/youtube.ts` |
| Prefill the channel profile | Channel title and description plus the last 10 upload titles; name and language directly, niche/audience/tone via the LLM once an AI key is set | `packages/pipeline/src/profile.ts`, `POST /api/accounts/[id]/autofill` |
| Keep the link alive | Refresh token exchanged for short-lived access tokens; flagged `reconnect_needed` if revoked | `packages/accounts/src/service.ts` |
| Disconnect | Revoke at Google, delete stored account | `DELETE /api/accounts/youtube` |
| Upload (next step) | `videos.insert` with `publishAt` and `containsSyntheticMedia` | not built yet |

Scopes requested: `youtube.upload` and `youtube.readonly`. Nothing else.

## 2. How the connect flow works

1. User clicks **Connect YouTube** -> `GET /api/oauth/youtube/start`.
2. The server creates a random `state`, stores it in an HttpOnly cookie (10 min) and redirects to Google with `access_type=offline` and `prompt=consent` (this guarantees a refresh token).
3. The user approves on Google's screen.
4. Google redirects to `/api/oauth/youtube/callback?code=...&state=...`.
5. The server checks `state` against the cookie (CSRF protection), exchanges the code for tokens, calls `channels.list`, and stores the account.
6. Tokens are encrypted (AES-256-GCM) before they touch disk. The browser only ever receives channel info, never token material.

Failure handling, all shown as a message in the UI: user declined, state mismatch or expired, no refresh token returned, Google account has no YouTube channel, bad or expired code.

Token lifecycle: access tokens last about 1 hour and are refreshed automatically 60 s before expiry. If Google answers `invalid_grant` (user revoked access, or the Testing-mode 7-day limit hit), the account is marked **Reconnect needed** and the UI shows a Reconnect button.

## 3. Developer setup (what we did)

Do this once per environment (local, later staging and production each get their own OAuth client and redirect URI).

1. **Google Cloud project.** Create one at console.cloud.google.com.
2. **Enable the API.** APIs & Services -> Library -> *YouTube Data API v3* -> Enable.
3. **OAuth consent screen / Google Auth Platform.** User type **External**, fill in app name and support email, leave publishing status **Testing**.
4. **Scopes.** Data Access -> Add or remove scopes -> paste:
   - `https://www.googleapis.com/auth/youtube.upload`
   - `https://www.googleapis.com/auth/youtube.readonly`
5. **Test users.** Audience -> Test users -> add each Google account that will connect. Accounts not on the list are blocked.
6. **OAuth client.** Credentials -> Create credentials -> OAuth client ID -> **Web application**. Authorised redirect URI, exactly:
   `http://localhost:3100/api/oauth/youtube/callback` (http, no trailing slash). No JavaScript origins needed.
7. **Local config.** Copy `apps/web/.env.local.example` to `apps/web/.env.local` and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Restart `pnpm dev` (env is read at startup).
8. **Delete the downloaded `client_secret_*.json`** once the values are in `.env.local`. It holds the secret. The file is git-ignored as a safety net.

Config reference:

| Variable | Purpose |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The OAuth client |
| `GOOGLE_REDIRECT_URI` | Must equal the URI registered in Google (default is the localhost one) |
| `TOKEN_ENC_KEY` | 32 bytes, base64. If empty in dev, a key is generated into `data/dev-enc-key` |

Troubleshooting:

| Message from Google or the app | Cause and fix |
|---|---|
| `redirect_uri_mismatch` | Registered URI differs from `GOOGLE_REDIRECT_URI`. Compare character by character. |
| `access_denied` / "app not verified, can't sign in" | Account is not in Test users. |
| "Google hasn't verified this app" | Expected in Testing mode. Advanced -> Go to app (unsafe). |
| "did not return a refresh token" | Remove the app at myaccount.google.com/permissions, connect again. |
| "no YouTube channel" | The Google account has no channel. Create one on youtube.com first. |
| Link stops working after about a week | Testing-mode refresh tokens expire after 7 days *(verify)*. Click Reconnect. |

## 4. How other users will connect

Other creators connect the same way you do: they click **Connect YouTube**, sign in with Google, approve the two permissions, and return to the app. The app never sees their Google password. What changes is whether Google lets them through, and that depends on the app's publishing status.

### Stage A: Testing mode (now)

- Only accounts you add under **Test users** can connect, up to **100** *(verify)*.
- You add each person's Google email by hand in the console. They see the "unverified app" warning and must click Advanced -> Go to app.
- Their link expires every 7 days and they must reconnect *(verify)*.
- Suitable for: you, a few friends, the closed beta (milestone M3, 5 creators).

Onboarding a beta creator: get their Google email -> add as Test user -> send them the app URL -> they connect -> confirm their channel appears.

### Stage B: Production, verified (needed before the public)

Switch the consent screen from Testing to **In production** and pass Google's verification. Required, in general *(verify with R-01)*:

- A real domain with a homepage and a **privacy policy** and terms page that match the data we actually use (Google API Services User Data Policy, Limited Use).
- The domain verified in Google Search Console and listed as an authorised domain.
- A **demo video** showing each requested scope being used in the app.
- A written justification for `youtube.upload`.
- Lead time is weeks. Apply early, in parallel with development.

After verification: any Google account can connect, no test-user list, no unverified warning, and refresh tokens no longer expire after 7 days.

### Stage C: YouTube API compliance audit (needed for public auto-posting)

Separate from OAuth verification. *(verify, R-12)*

- Videos uploaded through `videos.insert` by an **unaudited** API project are restricted to **private**. Until the audit passes, scheduled-public posting will not work for any user, so the fallback is "upload private, or download the MP4 and post by hand".
- The default quota is shared by **all** users of the project (about 100 uploads per day in the SOW's numbers). Audit plus a quota-extension request lifts it.
- Apply once there is a working app, the policy pages, and screen recordings.

### Summary

| | Who can connect | Link lifetime | Public scheduled posting |
|---|---|---|---|
| Testing (now) | Listed test users, max 100 | 7 days | No (private only) |
| Verified, unaudited | Anyone | Long-lived | No (private only) |
| Verified and audited | Anyone | Long-lived | Yes, within quota |

### Removing the "we add them first" bottleneck

In Testing mode every new creator must give us their Google email and wait until we add it under **Test users**. Google has no API for adding test users, so this step can never be automated while the app is in Testing. Options, in order of preference *(all details to verify on Google's pages)*:

| Option | What it does | Cost / limit |
|---|---|---|
| **1. Publish and verify** (the real fix) | Audience -> **Publish app**, then submit for verification. Afterwards anyone with a Google account can connect. No email list, no unverified warning. | Needs the Branding page completed first (app name, logo, support email, links, authorised domains), a domain, privacy policy and terms, Search Console domain verification, a demo video per scope, and a written justification for `youtube.upload`. Takes weeks. |
| **2. Publish without verifying** (stopgap) | Publish first, verify later. Removes the allowlist, so nobody waits for us. The unverified-app warning stays. | **100 users cap, counted over the app's whole lifetime.** Removing a user does not free a slot. Use only for a small beta. Testing-mode's 7-day link expiry should not apply once published *(verify)*. |
| **3. Request-access form** (works today) | A page where a creator enters their Google email. We receive the list, add the emails in one batch, and the app tells the creator they are approved. | Still a manual step for us, only faster. Fine for the closed beta (about 5 creators). Not built yet. |
| **4. Internal user type** | Skips verification for people inside one Google Workspace organisation. | Does not apply: our users are outside creators. |

Recommended path:

- **Closed beta (M3):** stay in Testing and use option 3.
- **In parallel, start now:** build the privacy policy, terms and a simple landing page, complete the Branding page, and file the verification application (option 1). Lead time is weeks whatever else we do.
- **Public launch:** option 1 completed. Use option 2 only if verification is late and the beta is small enough to fit under the 100-user lifetime cap.

Pre-verification checklist (needed for options 1 and 2):

1. Domain bought and pointing at a live homepage.
2. Privacy policy and terms pages published, matching actual data use (R-23).
3. Domain added and verified in Google Search Console, then listed under authorised domains in the consent screen.
4. Branding page complete: app name, logo, support email, developer contact, links.
5. Demo video: sign-in, the consent screen with both scopes, then each scope's feature working in the app.
6. Short written justification for why `youtube.upload` and `youtube.readonly` are needed and nothing broader.
7. Record the submit date in the SOW's Accounts and approvals table.

## 5. Gaps before this works for many users

The code today is a single-user prototype. For multiple creators we still need (all logged in [DEFERRED.md](../DEFERRED.md)):

1. **App sign-in.** Today there are no user accounts. Add auth (SOW: Supabase) so each person has their own session. Keep it **separate from the YouTube grant**: signing in with Google must not request `youtube.upload`; the YouTube connection is a second, explicit step (SOW R-25).
2. **Per-user accounts in a database.** Done: accounts, tokens and profiles are stored in Postgres, scoped by user id (see [database.md](database.md)). Still to add: row-level security.
3. **One profile per connected account.** Done: a user can connect several channels, each with its own profile.
4. **Key management.** Move `TOKEN_ENC_KEY` into the host's secret store, with a rotation plan (R-15).
5. **Per-environment OAuth clients and redirect URIs.** Register localhost, staging and production callbacks separately.
6. **Quota accounting.** Count uploads per day across all users against the project limit and queue overflow to the next day.
7. **Privacy policy and data deletion.** Disconnect already revokes at Google and deletes stored tokens. The policy must say so, and offer account deletion (also needed for verification and the India DPDP Act, R-23).

## 6. Channel report (PDF)

`GET /api/accounts/[id]/report` (button **Download channel report (PDF)** on the YouTube card) builds a PDF from live data: channel overview, the latest 50 public videos with stats, format split, top videos, average views by weekday (IST), title habits, repeated keywords and tags, and rule-based recommendations.

- Analysis is pure code (`packages/core/src/analysis.ts`), rendering is `packages/report`. No AI model is involved.
- Patterns (best day, title habits, keywords) only appear from **6 public videos**; below that the report says so instead of guessing. An empty channel gets a short "nothing to analyse yet" report.
- "Best day/hour" needs at least 2 videos behind it, so one lucky post cannot win.
- Views are lifetime totals, so newer videos look weaker. The footnote says this.
- Hindi titles need a system Devanagari font; see DEFERRED.md.
- API cost: about 4 quota units per report (channel, playlist page, videos batch).
