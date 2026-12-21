# Deploying to Railway

One service runs the whole app: the Next.js server (pages, API routes and the publishing scheduler). The database stays on Aiven; Railway only runs the app. The build instructions are the root [`Dockerfile`](../Dockerfile), so there is no separate pipeline script. Railway builds and restarts the app on every push to the chosen branch.

## One-time setup

1. **Push the repo to GitHub** (the branch you want to deploy).
2. **Railway > New Project > Deploy from GitHub repo.** Railway finds the `Dockerfile` by itself.
3. **Add a Volume** to the service and mount it at `/data`. Videos are saved there and survive restarts. (Without it, every deploy deletes the videos and any scheduled short loses its file.)
4. **Settings > Networking > Generate Domain.** You get `https://<name>.up.railway.app`.
5. **Set the variables** below (Service > Variables).
6. **Google Cloud Console** (the OAuth client): add `https://<name>.up.railway.app/api/oauth/youtube/callback` as an authorised redirect URI. Add your testers under OAuth consent screen > Test users.
7. Optional: **Settings > Healthcheck path** `/api/health`.

## Variables

| Variable | Value |
|---|---|
| `DATABASE_URL` | The Aiven Service URI |
| `DATABASE_CA_CERT` | The text of the Aiven CA certificate (the whole `-----BEGIN CERTIFICATE-----` block). A file path also works if the file is in the image |
| `TOKEN_ENC_KEY` | 32 bytes, base64. **Use the key your linked channels were encrypted with**, or reconnect every channel. A server refuses to start linking without one |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From the Google OAuth client |
| `GOOGLE_REDIRECT_URI` | `https://<name>.up.railway.app/api/oauth/youtube/callback` |
| `YOUTUBE_API_KEY` | As on your machine |
| `POLLINATIONS_API_KEY` | Text, voice, pictures and timings |
| `POLLINATIONS_API_KEY_2` | Pro video clips only: a key allowed to spend the paid balance. If unset, Pro uses the key above, which fails with 402 unless it can spend paid balance |
| `VIDEO_MAX_S` | Optional. Longest clip in seconds (2 to 10, default 10). `2` makes Pro clips 2 s each, for cheap tests; leave unset for real shorts |
| `MAX_RENDERS` | Optional. How many videos may be assembled at once on this server. Default `1`; one render peaks near 500 MB and a 1 GB plan has room for one. Raise it after upgrading the plan |
| `FFMPEG_THREADS` | Optional. Threads per video encode. Default `2`; more is faster but uses more memory |
| `TEST_CREDITS` | Leave unset. `on` lets every signed-in user add up to 500 free credits at a time |

`DATA_DIR=/data` and `VIDEO_DIR=/data/videos` are already set in the Dockerfile. `PORT` is set by Railway.

## Things to know

- **One replica only.** Run progress is held in memory and videos are on the volume's disk, so a second copy would not see them.
- **A deploy interrupts a run in progress.** The run shows as stopped; what was saved stays. Deploy when nothing is running. A scheduled post is uploaded 10 minutes before its time, so a short restart does not miss it.
- **Migrations** run when the server starts, against Aiven.
- **Google testing mode** still applies: only test users can sign in, links expire every 7 days, and uploads may stay private until the app is audited (see [DEFERRED.md](DEFERRED.md)).

## Speed

Every database query costs one network round trip, and a screen makes a few in a row. **Put the Railway service in the region closest to the Aiven service** (Service > Settings > Deploy > Regions); a service on another continent makes every click 2 to 5 times slower. Set `DB_DEBUG=1` to print each query and see how many a screen makes.
