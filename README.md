# MusicAPI — Next.js + PostgreSQL port

A full-stack port of [raihan-rifat07/MusicAPI](https://github.com/raihan-rifat07/MusicAPI) v3.6.0, rebuilt with
Next.js App Router, Tailwind CSS v4, Drizzle ORM and PostgreSQL. The Flask backend, vanilla JS front end and
browser-local storage are replaced by server routes, React components and database-backed persistence.

## What is included

- **Discovery home** — time-of-day greeting, mood chips, Jump back in, Trending now, New releases, Featured
  playlists, Top artists and Charts. Trending rows are hydrated through the song endpoint because the upstream
  modules feed only returns ids.
- **Search** — gooey single bar, live debounce, scope tabs (All / Songs / Albums / Artists / Playlists) with real
  counts, top result card, keyboard shortcut `Ctrl/⌘ + K`.
- **Catalog pages** — album, JioSaavn playlist and artist profiles (bio, top tracks, albums) with cover-derived
  gradients and cover-color page backgrounds.
- **Now Playing** — full-screen room with cover tilt, derived accent gradient, Lyrics / Up Next / Similar / Comments
  tabs, synced lyrics with tap-to-seek (LRCLib), sleep timer, queue management and Infinite Radio recommendations.
- **Library** — PostgreSQL-backed playlists (create, rename, delete, add/remove tracks, reorder API), liked songs,
  listening history and listening stats (plays, time, unique tracks, top tracks and artists).
- **Player** — floating segmented desktop bar, mobile mini player, shuffle, repeat off/all/one, volume, mute,
  seek, autoplay radio at the end of the queue and keyboard shortcuts.
- **Comments** — database-backed per-track comments with likes.

## Architecture

| Layer    | Location                                                                 |
| -------- | ------------------------------------------------------------------------ |
| Catalog  | `src/lib/catalog.ts` — normalises the public JioSaavn API into one `Track` shape |
| Lyrics   | `src/lib/lyrics.ts` — LRCLib lookup, LRC parsing, synced + plain fallbacks |
| Library  | `src/lib/library.ts` — Drizzle queries for playlists, favorites, history, stats, comments |
| API      | `src/app/api/**` — catalog proxy routes and library CRUD routes           |
| UI       | `src/components/**` — player provider, shell, player bar, now playing, views |
| Schema   | `src/db/schema.ts` — `playlists`, `playlist_tracks`, `favorites`, `history`, `comments` |

## API reference

- `GET /api/health`
- `GET /api/catalog/discover?language=hindi,english`
- `GET /api/catalog/search?q=&type=all|songs|albums|artists|playlists`
- `GET /api/catalog/album/:id`, `/api/catalog/artist/:id`, `/api/catalog/playlist/:id`
- `GET /api/catalog/lyrics?artist=&title=&album=&duration=`
- `GET /api/catalog/recommendations/:id`
- `GET|POST /api/library/playlists`, `GET|PATCH|DELETE /api/library/playlists/:id`
- `POST|DELETE|PUT /api/library/playlists/:id/tracks`
- `GET|POST|DELETE /api/library/favorites`
- `GET|POST|DELETE /api/library/history`
- `GET /api/library/stats`
- `GET|POST|PATCH /api/comments`

## Environment variables

Copy `.env.example` to `.env` (already present in the sandbox).

| Variable | Required | Default | Purpose |
| -------- | -------- | ------- | ------- |
| `DATABASE_URL` | **yes** | — | PostgreSQL connection string used by both the app (`src/db/index.ts`) and `drizzle-kit push`. |
| `NEXT_PUBLIC_API_BASE_URL` | split deploy only | empty (same origin) | Public base URL of the API when it is hosted separately (e.g. Render). Compiled into the browser bundle. |
| `ALLOWED_ORIGINS` | split deploy only | `*` | Comma-separated UI origins permitted to call `/api/*` (CORS in `src/middleware.ts`). |
| `PGPOOL_MAX` | no | `5` | Postgres pool size per instance (max 20). |
| `JIOSAAVN_API_BASE` | no | `https://jiosaavn-api-privatecvc2.vercel.app` | Public JioSaavn catalog API instance. |
| `NODE_ENV` | no | set by Next.js | Standard runtime flag. |

No secret keys are needed. The catalog (`*.saavncdn.com`) and lyrics (`lrclib.net`) APIs are public and read-only;
everything personal (playlists, likes, history, comments) lives in your own PostgreSQL database.

For managed databases use the pooled/direct string with SSL, for example:

```bash
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
```

## Local development

```bash
cp .env.example .env      # then edit DATABASE_URL
npm install
npx drizzle-kit push      # creates the 5 tables from src/db/schema.ts
npm run dev               # http://localhost:3000
```

Other useful commands: `npm run build`, `npm start`, `npm run lint`, `npm run typecheck`.

## Deployment

Full playbook with commands, variables, pitfalls and verification: **[DEPLOY.md](./DEPLOY.md)**.

Two supported topologies, both on Neon Postgres:

1. **Single project on Vercel** (simplest). Set `DATABASE_URL`, deploy, check `/api/health`.
2. **Split: API on Render + UI on Vercel.** Deploy the Docker service from `render.yaml` (healthcheck
   `/api/health`, `ALLOWED_ORIGINS` set to your Vercel domain), then import the same repo on Vercel with
   `NEXT_PUBLIC_API_BASE_URL=https://<render-service>.onrender.com`. CORS/preflight for `/api/*` is handled by
   `src/middleware.ts`; the Docker build lives in `Dockerfile`.

```bash
# database, one time
DATABASE_URL="postgresql://…-pooler…?sslmode=require" npx drizzle-kit push
```

CI runs typegen, TypeScript, lint and the production build on every push (`.github/workflows/ci.yml`);
`.github/workflows/db-schema.yml` can push the schema from the Actions tab.

### This platform (managed preview)

No extra configuration is needed — the runtime injects `DATABASE_URL`, and the first request to
`/api/library/playlists` seeds three starter playlists if the database is empty. Healthcheck path: `/api/health`.

### Vercel + managed Postgres (Neon, Supabase, RDS, Railway…)

1. Create a Postgres database and copy its connection string (`?sslmode=require`).
2. Import the repository into Vercel (framework preset: Next.js; build `npm run build`; install `npm install`).
3. Add environment variables for **Production, Preview and Development**:
   - `DATABASE_URL` (required)
   - `JIOSAAVN_API_BASE` (optional)
4. Push the schema once against that database from your machine:
   ```bash
   DATABASE_URL="postgresql://…sslmode=require" npx drizzle-kit push
   ```
5. Deploy, then verify `https://<your-domain>/api/health` returns `{ "ok": true, "database": "up" }`.

Notes: the app needs the Node.js runtime (all API routes are `force-dynamic`); no cron or background worker is
required. Track art/audio are streamed from the JioSaavn CDN by the browser, so no file storage or upload limits apply.

### Docker / any VPS

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "run", "start", "--", "-p", "3000"]
```

Run `npx drizzle-kit push` against the production `DATABASE_URL` before (or as an init job of) the first start, put
the app behind a TLS proxy, and point the platform healthcheck at `/api/health`.

## Honest limits

Streams are JioSaavn AAC up to 320kbps; there is no Hi-Res/FLAC, no Spotify/Apple login and no offline cache in this
port. Lyrics are matched from LRCLib, so unsynced or missing lyrics are shown as such instead of being invented.
