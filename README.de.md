# Media DNA

> [English Version (README.md)](README.md)

Lokales Windows-Dashboard für Cross-Media-Statistiken (**Steam**, **ynoTV/IPTV**, **Spotify**, **ListenBrainz**, **YouTube**, **Twitch**, **Regal** und **Discord**-Datenpakete) mit KI-gestütztem Geschmacksprofil („Media DNA“), Empfehlungen, Release-Radar und Daten-Chat.

Alle gesammelten Daten werden lokal in einer SQLite-Datenbank gespeichert; optionale Collectors und KI-Funktionen (Media DNA, Discovery, Chat) greifen bei Konfiguration auf externe APIs (u. a. Steam, TMDB, Spotify, ListenBrainz, IGDB, YouTube und Google Gemini) zu.

> Status: persönliches Projekt, aktuell auf Windows ausgelegt (die ynoTV-Anbindung nutzt eine Windows Named Pipe via `pywin32`).

## Bestandteile

| Ordner | Inhalt |
| --- | --- |
| `backend/` | FastAPI-Backend, Collectors, SQLite-Repository, Scheduler & KI-Services |
| `frontend/` | React + TypeScript + Vite Dashboard (wird nach dem Build vom Backend ausgeliefert) |
| `extension/` | Chromium-Erweiterung (Manifest V3), die YouTube- & Twitch-Watchtime lokal ans Backend sendet |
| `docs/` | Architektur und Konventionen |

## Installation

Voraussetzungen: Python 3.11+, Node.js 18+, Windows.

```powershell
# Backend
python -m venv .venv
.\.venv\Scripts\pip install -r backend\requirements.txt

# Frontend
cd frontend
npm install
npm run build
cd ..

# Starten
.\.venv\Scripts\python run.py
```

Das Dashboard läuft danach unter <http://127.0.0.1:8000/>. Für die Frontend-Entwicklung: `npm run dev` im Ordner `frontend/` (Proxy auf das Backend).

## Erster Start und Einstellungen

Beim ersten Start öffnet Media DNA einen Einrichtungsassistenten im Browser. Er fragt Pfade und Zugangsdaten Schritt für Schritt ab und schreibt sie in die lokale `.env`. Jede Datenquelle ist optional und lässt sich jederzeit unter **Einstellungen** nachtragen oder ändern.

- Geheime Werte (API-Keys, Secrets) werden nach dem Speichern nie wieder angezeigt, sondern nur maskiert.
- Host, Port, Datenbank-Pfad und mpv-Pipe greifen erst nach einem Neustart.
- Wer lieber von Hand arbeitet: `.env.example` nach `.env` kopieren und ausfüllen.
- Das Backend akzeptiert standardmäßig nur lokale Anfragen (`127.0.0.1` / `localhost` / `::1`) inkl. Host- und Origin-Prüfung.

### Spotify

1. In der [Spotify Developer Console](https://developer.spotify.com/dashboard) eine App anlegen.
2. Als Redirect-URI `http://127.0.0.1:8000/api/auth/spotify/callback` eintragen.
3. Client ID und Client Secret unter Einstellungen → Spotify speichern.
4. Oben im Dashboard „Sync“ öffnen und bei Spotify „Verbinden“ wählen.

Hinweis: Je nach Spotify-Richtlinien kann die API `403` liefern, wenn die App im Entwicklermodus läuft und dein Account nicht in der User-Verwaltung der App eingetragen ist.

### Browser-Erweiterung für YouTube & Twitch (Brave, Chrome, Chromium)

1. `brave://extensions` (Chrome: `chrome://extensions`) öffnen und den Entwicklermodus aktivieren.
2. „Entpackte Erweiterung laden“ und den Ordner `extension/` wählen.
3. In den Optionen der Erweiterung (öffnen sich nach der Installation automatisch) exakt denselben `LOCAL_INGEST_TOKEN` eintragen, der unter Einstellungen → Allgemein & Pfade gespeichert ist.

Die Erweiterung ist auf `http://127.0.0.1:8000` festgelegt. Bei einem anderen Port müssen `host_permissions` in `extension/manifest.json` und `API_URL` in `extension/background.js` angepasst werden.

## Entwicklung

```powershell
.\.venv\Scripts\pip install -r backend\requirements-dev.txt
.\.venv\Scripts\python -m pytest backend\tests
cd frontend; npm run dev
```

## Datenschutz & Sicherheit

- Datenbank, Backups und Logs liegen unter `data/` und sind per `.gitignore` ausgeschlossen. Die Datenbank enthält auch OAuth-Tokens (z. B. Spotify) und darf nicht geteilt werden.
- Optionale KI-Features (**Media DNA**, **Discovery**, **Chat**) senden aggregierte Medien-Metadaten bzw. Abfrageergebnisse an die **Google Gemini API**, sobald ein `GEMINI_API_KEY` eingetragen ist. Der SQL-Chat-Authorizer blockiert dabei strikt den Zugriff auf `collector_state` (OAuth-Tokens).
- Das Backend lauscht standardmäßig nur auf `127.0.0.1` und schützt alle API-Routen gegen DNS-Rebinding und Cross-Origin-Zugriffe. Details stehen in [SECURITY.md](SECURITY.md).

## Integrationen & Credits

- **[ynoTV](https://github.com/tbeezy/ynotv)** – Open-Source IPTV- & VOD-Player (Read-Only-SQLite- & `mpv`-Named-Pipe-Anbindung)
- **[Regal](https://github.com/Ybbsed/regal)** – Selbst gehosteter Server für E-Books, Hörbücher & Mangas (inkl. KOReader-Sync)
- **[ListenBrainz](https://listenbrainz.org/)** & **[MusicBrainz](https://musicbrainz.org/)** – Musik-Scrobbling, Tags & Cover Art Archive
- **[TMDB](https://www.themoviedb.org/)** – Film- und Serien-Metadaten *(This product uses the TMDB API but is not endorsed or certified by TMDB.)*
- Weitere angebundene APIs: [Steam Web API](https://steamcommunity.com/dev), [Spotify Web API](https://developer.spotify.com/), [IGDB](https://www.igdb.com/), [Deezer API](https://developers.deezer.com/), [YouTube Data API](https://developers.google.com/youtube/v3) & [Google Gemini API](https://ai.google.dev/)

## Lizenz

Veröffentlicht unter der [MIT License](LICENSE).
