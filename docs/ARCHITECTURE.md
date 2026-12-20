# Media DNA - Architecture & Conventions

## 1. Goal
Local Windows cross-media analytics dashboard (**Steam**, **ynoTV**, **Spotify**, **ListenBrainz**, **YouTube**, **Twitch**, **Regal**, and **Discord** data packages), paired with an AI taste profile ("Media DNA"), recommendations (Discovery), release radar, period reviews, and a database-backed AI chat.

## 2. Tech Stack
- **Backend:** Python 3.11+, FastAPI, SQLite (WAL mode, `sqlite3` + encapsulated repository), Pydantic v2 / `pydantic-settings`, `httpx` (including external APIs and the Gemini REST API), `APScheduler`.
- **Frontend:** Vite, React 18+, TypeScript (strict), Tailwind CSS, Apache ECharts (`echarts`), bilingual (EN/DE, defaulting to EN) with switchable skins.
- **Browser Extension:** Chromium/Brave Manifest V3 (`extension/background.js`, `content.js`, `twitch.js`, `popup.*`, `options.*`) for YouTube and Twitch watch time plus live-now status.
- **Delivery:** `frontend/dist` is served directly by FastAPI in production; in dev mode Vite (`localhost:5173`) proxies to `http://127.0.0.1:8000`.

## 3. Data Sources & Collectors
All periodic collectors inherit from `BaseCollector` (`backend/app/collectors/base.py`) and emit normalized `NormalizedMediaItem` and `NormalizedEvent` records:
- **Steam (`steam.py`):** Library, play time, achievements, and IGDB enrichment.
- **ynoTV (`ynotv_db.py`, `ynotv_ipc.py`):** Read-only import of the local SQLite DB (`YNOTV_DB_PATH`, `?mode=ro`) plus a background worker for the `mpv` named pipe (`YNOTV_PIPE_PREFIX`) with live status and TMDB enrichment.
- **Music (`spotify.py`, `listenbrainz.py`):** Spotify OAuth + auto-scrobble worker and ListenBrainz backfill/live worker with cross-source deduplication (+/-5 min).
- **YouTube & Twitch (`api/ingest.py`, `youtube_import.py`, `youtube_enrich.py`):** Live ingest via the browser extension (`X-Local-Token`), Google Takeout import, and optional YouTube Data API enrichment.
- **Regal (`regal.py`):** Fetches e-book, audiobook, and manga progress (including KOReader) from `/api/state` on a local/LAN [Regal](https://github.com/Ybbsed/regal) instance.
- **Discord (`api/discord.py`, `discord_import.py`):** Imports local Discord data packages (`.zip`) into dedicated tables (`discord_channels`, `discord_messages`, `discord_activity_events`, `discord_meta`).

## 4. Core Architecture Rules
1. **Contract First:** API payloads follow the Pydantic models in `backend/app/schemas/models.py` and the FastAPI OpenAPI schema (`/docs`).
2. **Deduplication:**
   - `media_items` are unique on `(source, external_id)`.
   - `consumption_events` are unique on `event_hash` (SHA-256).
3. **Windows Specifics:**
   - The ynoTV SQLite DB is read **exclusively** in read-only mode (`?mode=ro`).
   - The ynoTV `mpv` named pipe runs in a separate worker thread with reconnect backoff.
4. **AI Features (Gemini REST API):**
   - **Media DNA & Discovery (`dna_engine.py`, `discovery_engine.py`):** Structured-output prompts grounded in local history and feedback lists (`already_consumed`, `dismissed_or_seen`, `saved`), followed by metadata/cover enrichment via Steam, TMDB, Deezer, and YouTube.
   - **AI Chat (`chat_engine.py`):** Function calling against `_run_readonly_sql` in SQLite read-only mode (`?mode=ro`) with `sqlite3.set_authorizer` allowing reads only and blocking `collector_state` (OAuth tokens).

## 5. Security Model
- **Localhost-only:** Startup rejects non-loopback `APP_HOST` bindings (`127.0.0.1`, `localhost`, `::1`) unless `MEDIA_DNA_ALLOW_NONLOCAL=1` is explicitly set.
- **DNS Rebinding & CSRF:** `TrustedHostMiddleware` + `LocalApiGuardMiddleware` validate `Host`, client IP, and `Origin`/`Referer` on mutating `/api/*` requests.
- **Extension Ingest:** `/api/ingest/youtube` and `/api/ingest/twitch` require a valid `X-Local-Token` header (`LOCAL_INGEST_TOKEN`).
- **Import & URL Bounds:** Discord imports are restricted to `.zip` files inside `data/` (512 MB upload cap); `REGAL_URL` allows only localhost or private LAN IPs (no redirects).

## 6. Frontend UI & Design Guidelines
- **Aesthetic:** Calm, functional editorial dark mode (default theme) with switchable skins.
- **Default Palette:** Canvas `#111113`, surfaces `#1A1A1D`, hover `#232328`, hairline `#2C2C33`, text `#F3F3F5` / `#A1A1AA` / `#71717A`, accent `#A4133C` (crimson).
- **Typography:** Clean sans-serif + monospace (`tabular-nums`) for KPIs, durations, and percentages.
- **Views:** `Overview`, `Media DNA`, `Discovery`, `Chat`, `Review`, `Discord`, `Release Radar`, `Settings` + live-now indicator and sync drawer in the header.
