# Deployment

Two supported topologies. Pick one — **B is what you asked for**, A is the zero-maintenance option.

| | A. Single project | B. Split (API + UI) |
| --- | --- | --- |
| UI host | Vercel | **Vercel** |
| API host | Vercel (same project) | **Render (Docker web service)** |
| Database | Neon Postgres | Neon Postgres |
| Env vars | 1 required | 2 required + 1 CORS |
| Cold starts | none | Render free spins down after 15 min (~30–50 s wake) |
| Setup time | ~10 min | ~20 min |

Everything below assumes **Neon** for Postgres (any Postgres with a pooled URL works: Supabase, Render Postgres, RDS).

---

## 0. Database (both topologies)

1. <https://neon.tech> → new project → region **Singapore** (`ap-southeast-1`).
2. Copy the **pooled** connection string:
   ```
   postgresql://USER:PASSWORD@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
3. Apply the schema once from your machine:
   ```bash
   DATABASE_URL="postgresql://…-pooler…?sslmode=require" npx drizzle-kit push
   ```
   (Or run the **Push database schema** GitHub Action with a `DATABASE_URL` repo secret.)

Tables created: `playlists`, `playlist_tracks`, `favorites`, `history`, `comments`.

---

# B. Split deployment — API on Render, UI on Vercel

```
Browser ──► Vercel (Next.js UI, pages only) ──► Render API (all /api/*) ──► Neon Postgres
                                                        ├─► JioSaavn catalog API
                                                        └─► lrclib.net lyrics
Browser ──► aac.saavncdn.com (audio streams directly; neither host proxies audio)
```

The repo is configured for this already:

- `NEXT_PUBLIC_API_BASE_URL` (Vercel) makes every client `fetch` target the Render API (`src/lib/client.ts`, `src/lib/use-api.ts`, search).
- `src/middleware.ts` adds CORS + preflight `OPTIONS` to `/api/*`, gated by `ALLOWED_ORIGINS` (Render).
- `Dockerfile` + `.dockerignore` + `render.yaml` build and run the service on Render.

## B1. Deploy the API on Render

1. Render dashboard → **New +** → **Blueprint** (or **Web Service** → *Build and deploy from a Git repository*).
2. Connect `LEOTG70/musicapi`. `render.yaml` is detected: Docker runtime, region Singapore, healthcheck `/api/health`, `PGPOOL_MAX=10`.
3. Set the environment variables:

   | Key | Value | Required |
   | --- | --- | --- |
   | `DATABASE_URL` | Neon **pooled** string | ✅ |
   | `ALLOWED_ORIGINS` | `https://<your-app>.vercel.app` (comma-separate preview domains if needed) | ✅ |
   | `PGPOOL_MAX` | `10` | auto from `render.yaml` |
   | `JIOSAAVN_API_BASE` | `https://jiosaavn-api-privatecvc2.vercel.app` | optional |
   | `PORT` | injected by Render — do not set | — |

4. Deploy. First build takes ~3–5 min (Docker + `npm ci` + `next build`).
5. Verify:
   ```bash
   curl https://musicapi-api.onrender.com/api/health
   # {"ok":true,"app":"MusicAPI","version":"3.6.0-next","database":"up", …}

   curl "https://musicapi-api.onrender.com/api/catalog/search?q=arijit" | head -c 200
   ```
   Note the exact service URL — you need it in B2.

> `render.yaml` uses `runtime: docker`. If you create the service manually instead, choose **Docker** as the
> environment (Render finds `./Dockerfile`), healthcheck `/api/health`, and leave the start command empty
> (the image runs `npm run start` on `$PORT`).

## B2. Deploy the UI on Vercel

1. <https://vercel.com/new> → import `LEOTG70/musicapi`. Keep the detected Next.js settings.
2. Environment variables (**Production, Preview and Development**):

   | Key | Value | Required |
   | --- | --- | --- |
   | `NEXT_PUBLIC_API_BASE_URL` | `https://musicapi-api.onrender.com` (no trailing slash) | ✅ |
   | `DATABASE_URL` | same Neon pooled string | recommended¹ |
   | `JIOSAAVN_API_BASE` | optional override | optional |

   ¹ Not used by the UI pages, but set it so the Vercel-hosted fallback API routes stay functional, and so the
   production build never complains if a route is invoked on that deployment.

3. Deploy. `NEXT_PUBLIC_*` values are compiled into the bundle, so **redeploy after changing it**.
4. Open the Vercel URL. DevTools → Network: requests should go to `musicapi-api.onrender.com/api/...` and return
   `Access-Control-Allow-Origin: https://<your-app>.vercel.app`.

## B3. Common pitfalls

| Symptom | Cause | Fix |
| --- | --- | --- |
| UI loads, endless skeletons | `NEXT_PUBLIC_API_BASE_URL` missing/typo, or build ran before it was set | Set it, then **Redeploy** (bundle is built at deploy time) |
| `CORS policy: No 'Access-Control-Allow-Origin'` | Vercel domain not in `ALLOWED_ORIGINS` | Add the exact origin (scheme + host, no path), redeploy API |
| `502` after 15 min idle | Render free tier spun the service down | First request wakes it (~30–50 s); upgrade to Starter or ping `/api/health` every 10 min |
| `database: "down"` in `/api/health` | Using the direct (non-pooled) Neon host or missing `sslmode=require` | Use the `-pooler` host string |
| Playlists 500 after schema edits | Schema not pushed | `DATABASE_URL=… npx drizzle-kit push` |
| Audio won't play but API is fine | Browser blocked mixed content / CDN ad-blocker | Serve the UI over HTTPS; test in a clean browser profile |

---

# A. Single deployment — everything on Vercel

1. Neon project + `npx drizzle-kit push` (step 0).
2. Vercel → import the repo → env vars: `DATABASE_URL` (required), `JIOSAAVN_API_BASE` (optional), `PGPOOL_MAX=5` (optional).
3. Deploy → check `/api/health` → open `/library` once to seed three starter playlists.

Leave `NEXT_PUBLIC_API_BASE_URL` **unset** so the client calls its own origin. `vercel.json` keeps the API timeout at
30 s, applies security headers and sets `no-store` where needed.

---

## Full variable reference

| Variable | Where | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | Render **and** Vercel (and your laptop for `drizzle-kit`) | ✅ | — | Pooled Postgres URL with `sslmode=require` |
| `NEXT_PUBLIC_API_BASE_URL` | Vercel only | ✅ for split | empty (same origin) | Public, compiled into the browser bundle; no trailing slash |
| `ALLOWED_ORIGINS` | Render only | ✅ for split | `*` | Comma-separated UI origins allowed to call the API |
| `PGPOOL_MAX` | either | — | `5` | `10` on Render, `5` on Vercel; max 20 |
| `JIOSAAVN_API_BASE` | either | — | `https://jiosaavn-api-privatecvc2.vercel.app` | Swap if that instance dies |
| `PORT` | Render | — | `3000` locally | Render injects it; never set manually |
| `NODE_ENV` | Render | — | `production` | Set by the Dockerfile |

No API keys, tokens or OAuth secrets are needed anywhere. Everything personal (playlists, likes, history, comments)
lives in your Postgres; audio always streams browser → JioSaavn CDN.

## CI

`.github/workflows/ci.yml` runs typegen, `tsc`, lint and `next build` on every push/PR to `main`.
`.github/workflows/db-schema.yml` lets you apply the schema from the Actions tab using the `DATABASE_URL` secret.
