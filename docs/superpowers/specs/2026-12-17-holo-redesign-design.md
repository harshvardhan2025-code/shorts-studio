# Shorts Studio: Holo redesign and full user flow

Sources: the "Shorts app UX journey" canvas and "Shorts app: full user flow, explained" doc (screen numbers match).

## Decided with the owner (17 Dec 2026)

| Topic | Decision |
|---|---|
| Cancel / reschedule | No wider YouTube permission. A scheduled short waits in our own queue and is uploaded 10 minutes before its time. Cancel and reschedule only touch our database. The app must be running at that time. |
| Sign-in | Google only. Emailed code later. |
| Notifications | In the app. Email and push "coming soon". |
| Analytics | Views now. Watch time "coming soon". |
| Checks | Five columns (length, format, audio, captions, file) plus the existing content-policy and repeat checks. |
| One channel, two platforms | Unchanged: each platform is its own account and profile (deferred). |
| Service down during a run | No 30-minute retry (deferred). Finished shorts are kept. |
| Instagram, Pro video | "Coming soon". |
| Database | Aiven for the app; tests stay on local Docker. |

## Approaches considered for cancel / reschedule

1. Wider `youtube` scope and `videos.update`: YouTube keeps publishing when the app is off, but every channel reconnects and Google's review is stricter.
2. **Own queue, upload 10 minutes early (chosen):** no new permission, matches the design's "locked within 10 minutes" rule; the app must be running at upload time.

## Calls made while building (change any of them)

- A queued short that missed its time by up to 24 hours is posted at once; older ones are marked failed and need a new time.
- Sign-in uses the already registered OAuth redirect URI, so nothing changes in Google Cloud.
- The first Google sign-in adopts the data of the earlier `local@dev` user.
- Dark mode follows the operating system.
- Kept although not in the design: PDF channel report, disconnect/remove channel.

## Where things live

`packages/core` rules (time slots, lock window, checks); `packages/db` tables and queries; `packages/pipeline` run and remake; `apps/web/lib` session, publishing queue, notifications; `apps/web/app` screens.
