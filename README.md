# Media DNA

> [Deutsche Version (README.de.md)](README.de.md)

Local Windows dashboard for cross-media analytics (**Steam**, **ynoTV/IPTV**, **Spotify**, **ListenBrainz**, **YouTube**, **Twitch**, **Regal**, and **Discord** data packages) with AI-powered taste profiling ("Media DNA"), recommendations, release radar, reviews, and a database-backed AI chat.

All collected data is stored locally in SQLite; optional collectors and AI features (Media DNA, Discovery, Chat) call external APIs when configured (including Steam, TMDB, Spotify, ListenBrainz, IGDB, YouTube, and Google Gemini).

> Status: personal project, currently tailored for Windows (the ynoTV integration uses a Windows named pipe via `pywin32`).

## Components

| Folder | Contents |
| --- | --- |
| `backend/` | FastAPI backend, collectors, SQLite repository, scheduler, and AI services |
| `frontend/` | React + TypeScript + Vite dashboard (served by the backend after building) |
| `extension/` | Chromium extension (Manifest V3) sending YouTube & Twitch watch time locally to the backend |
| `docs/` | Architecture and conventions |

## Installation

Prerequisites: Python 3.11+, Node.js 18+, Windows.

```powershell
# Backend
python -m venv .venv
.\.venv\Scripts\pip install -r backend\requirements.txt

# Frontend
cd frontend
npm install
npm run build
cd ..

# Run
.\.venv\Scripts\python run.py
```

The dashboard is available at <http://127.0.0.1:8000/>. For frontend development: `npm run dev` in `frontend/` (proxying to the backend).

## First Run and Settings

On first launch, Media DNA opens a setup wizard in your browser, writes paths and credentials to the local `.env`, and lets you configure every source. Each integration is optional and can be updated anytime under **Settings**.

- Secrets and API keys are never returned after saving — only masked values are shown.
- Host, port, database path, and the mpv pipe take effect after a restart.
- Manual setup: copy `.env.example` to `.env` and fill in your values.
- The backend accepts local requests by default (`127.0.0.1` / `localhost` / `::1`) with host and origin checks.

### Spotify

1. Create an app in the [Spotify Developer Console](https://developer.spotify.com/dashboard).
2. Add `http://127.0.0.1:8000/api/auth/spotify/callback` as the redirect URI.
3. Save Client ID and Client Secret under Settings -> Spotify.
4. Open **Sync** in the dashboard header and click **Connect** next to Spotify.

Note: Depending on Spotify policies, the API can return `403` in development mode if your account is not listed in the app's user management allowlist.

### Browser Extension for YouTube & Twitch (Brave, Chrome, Chromium)

1. Open `brave://extensions` (Chrome: `chrome://extensions`) and enable Developer mode.
2. Click **Load unpacked** and select `extension/`.
3. In the extension options (opened automatically after install), enter the exact same `LOCAL_INGEST_TOKEN` configured under Settings -> General & Paths.

The extension targets `http://127.0.0.1:8000`. If you change the port, update `host_permissions` in `extension/manifest.json` and `API_URL` in `extension/background.js`.

## Development

```powershell
.\.venv\Scripts\pip install -r backend\requirements-dev.txt
.\.venv\Scripts\python -m pytest backend\tests
cd frontend; npm run dev
```

## Privacy & Security

- Databases, backups, and logs live under `data/` and are ignored by `.gitignore`. The database also contains OAuth tokens (e.g., Spotify) and must not be shared.
- Optional AI features (**Media DNA**, **Discovery**, **Chat**) send aggregated media metadata or query results to the **Google Gemini API** once a `GEMINI_API_KEY` is configured. The SQL chat authorizer blocks access to `collector_state` (OAuth tokens).
- The backend binds to `127.0.0.1` by default and guards API routes against DNS rebinding and cross-origin requests. See [SECURITY.md](SECURITY.md) for details.

## Integrations & Credits

- **[ynoTV](https://github.com/tbeezy/ynotv)** - Open-source IPTV & VOD player (read-only SQLite and `mpv` named-pipe integration)
- **[Regal](https://github.com/Ybbsed/regal)** - Self-hosted server for e-books, audiobooks, and manga (including KOReader sync)
- **[ListenBrainz](https://listenbrainz.org/)** & **[MusicBrainz](https://musicbrainz.org/)** - Music scrobbling, tags, and Cover Art Archive
- **[TMDB](https://www.themoviedb.org/)** - Movie and TV metadata *(This product uses the TMDB API but is not endorsed or certified by TMDB.)*
- Other connected APIs: [Steam Web API](https://steamcommunity.com/dev), [Spotify Web API](https://developer.spotify.com/), [IGDB](https://www.igdb.com/), [Deezer API](https://developers.deezer.com/), [YouTube Data API](https://developers.google.com/youtube/v3), and [Google Gemini API](https://ai.google.dev/)

## License

Licensed under the [MIT License](LICENSE).
