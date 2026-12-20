# Media DNA – Architektur & Konventionen

## 1. Projektziel
Lokales Windows-Dashboard für Cross-Media-Statistiken (**Steam**, **ynoTV**, **Spotify**, **ListenBrainz**, **YouTube**, **Twitch**, **Regal** und **Discord**-Datenpakete), ergänzt um ein KI-gestütztes Geschmacksprofil („Media DNA“), Empfehlungen (Discovery), Release-Radar, Jahres-/Perioden-Review und einen datenbankgestützten KI-Chat.

## 2. Tech-Stack
- **Backend:** Python 3.11+, FastAPI, SQLite (WAL-Modus, `sqlite3` + gekapseltes Repository), Pydantic v2 / `pydantic-settings`, `httpx` (u. a. für externe APIs und die Gemini REST API), `APScheduler`.
- **Frontend:** Vite, React 18+, TypeScript (strict), Tailwind CSS, Apache ECharts (`echarts`), mehrsprachig (DE/EN) mit umschaltbaren Skins.
- **Browser-Extension:** Chromium/Brave Manifest V3 (`extension/background.js`, `content.js`, `twitch.js`, `popup.*`, `options.*`) für YouTube- und Twitch-Watchtime inkl. Live-Now-Status.
- **Auslieferung:** `frontend/dist` wird produktiv direkt von FastAPI ausgeliefert; im Dev-Modus läuft Vite (`localhost:5173`) mit Proxy auf `http://127.0.0.1:8000`.

## 3. Datenquellen & Collectors
Alle periodischen Datenquellen erben von `BaseCollector` (`backend/app/collectors/base.py`) und liefern normalisierte `NormalizedMediaItem`- und `NormalizedEvent`-Objekte:
- **Steam (`steam.py`):** Bibliothek, Spielzeiten, Achievements & IGDB-Anreicherung.
- **ynoTV (`ynotv_db.py`, `ynotv_ipc.py`):** Read-Only-Import der lokalen SQLite-Datenbank (`YNOTV_DB_PATH`, `?mode=ro`) + separater Worker-Thread für die `mpv` Named Pipe (`YNOTV_PIPE_PREFIX`) mit Live-Status & TMDB-Anreicherung.
- **Musik (`spotify.py`, `listenbrainz.py`):** Spotify OAuth + Auto-Scrobble-Worker sowie ListenBrainz-Backfill/Live-Worker mit Cross-Source-Deduplizierung (±5 Min.).
- **YouTube & Twitch (`api/ingest.py`, `youtube_import.py`, `youtube_enrich.py`):** Live-Ingest über die Browser-Extension (`X-Local-Token`), Google-Takeout-Import und optionales YouTube-Data-API-Enrichment.
- **Regal (`regal.py`):** Abruf von E-Book-, Hörbuch- und Manga-Fortschritten (inkl. KOReader) über `/api/state` einer lokalen/LAN-[Regal](https://github.com/Ybbsed/regal)-Instanz.
- **Discord (`api/discord.py`, `discord_import.py`):** Import lokaler Discord-Datenpakete (`.zip`) in eigene Tabellen (`discord_channels`, `discord_messages`, `discord_activity_events`, `discord_meta`).

## 4. Strikte Architektur-Regeln
1. **Contract First:** Alle API-Payloads richten sich nach den Pydantic-Modellen in `backend/app/schemas/models.py` und dem generierten FastAPI-OpenAPI-Schema (`/docs`).
2. **Deduplizierung:**
   - `media_items` sind eindeutig über `(source, external_id)`.
   - `consumption_events` sind eindeutig über `event_hash` (SHA-256).
3. **Windows-Spezifika:**
   - Die ynoTV-SQLite-DB wird **ausschließlich** im Read-Only-Modus (`?mode=ro`) gelesen.
   - Die ynoTV-`mpv`-Named-Pipe läuft entkoppelt im Hintergrund-Thread mit Reconnect-Backoff.
4. **KI-Features (Gemini REST API):**
   - **Media DNA & Discovery (`dna_engine.py`, `discovery_engine.py`):** Structured-Output-Prompts auf Basis der lokalen Historie und Feedback-Listen (`already_consumed`, `dismissed_or_seen`, `saved`), gefolgt von Metadaten-/Cover-Anreicherung über Steam, TMDB, Deezer und YouTube.
   - **KI-Chat (`chat_engine.py`):** Function-Calling gegen `_run_readonly_sql` im SQLite-Read-Only-Modus (`?mode=ro`) mit `sqlite3.set_authorizer`, der nur Leseaktionen erlaubt und `collector_state` (OAuth-Tokens) strikt sperrt.

## 5. Sicherheitsmodell
- **Localhost-only:** Der Server startet nur mit Loopback-`APP_HOST` (`127.0.0.1`, `localhost`, `::1`), sofern nicht explizit `MEDIA_DNA_ALLOW_NONLOCAL=1` gesetzt ist.
- **DNS-Rebinding & CSRF:** `TrustedHostMiddleware` + `LocalApiGuardMiddleware` prüfen `Host`-Header, Client-IP sowie `Origin`/`Referer` bei mutierenden `/api/*`-Anfragen.
- **Extension-Ingest:** `/api/ingest/youtube` und `/api/ingest/twitch` verlangen zwingend einen gültigen `X-Local-Token`-Header (`LOCAL_INGEST_TOKEN`).
- **Import- & URL-Grenzen:** Discord-Imports sind auf `.zip`-Dateien im `data/`-Ordner bzw. 512 MB Upload-Größe begrenzt; `REGAL_URL` erlaubt nur Localhost oder private LAN-IPs (ohne Redirects).

## 6. UI- & Design-Richtlinien (Frontend)
- **Ästhetik:** Ruhiger, funktionaler Editorial-Dark-Mode (Standard-Theme) mit umschaltbaren Skins.
- **Standard-Farbpalette:** Canvas `#111113`, Oberflächen `#1A1A1D`, Hover `#232328`, Rahmen `#2C2C33`, Text `#F3F3F5` / `#A1A1AA` / `#71717A`, Akzent `#A4133C` (Crimson).
- **Typografie:** Klare Sans-Serif + Monospace (`tabular-nums`) für KPIs, Zeiten und Prozentwerte.
- **Ansichten:** `Overview`, `Media DNA`, `Discovery`, `Chat`, `Review`, `Discord`, `Release Radar`, `Settings` + Live-Now-Indikator & Sync-Drawer im Header.
