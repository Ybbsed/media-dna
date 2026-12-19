# Media DNA

Lokales Windows-Tool für Cross-Media-Statistiken (Steam, ynoTV/IPTV/Stremio, Spotify, ListenBrainz, YouTube) mit Dashboard, KI-gestütztem Geschmacksprofil („Media DNA“) und Empfehlungen. Alle Daten bleiben lokal in einer SQLite-Datenbank.

> Status: persönliches Projekt, aktuell auf Windows ausgelegt (ynoTV-Anbindung nutzt eine Named Pipe, `pywin32`).

## Bestandteile

| Ordner | Inhalt |
| --- | --- |
| `backend/` | FastAPI-Backend, Collectors, SQLite-Repository, Scheduler |
| `frontend/` | React + TypeScript + Vite Dashboard (wird nach dem Build vom Backend ausgeliefert) |
| `extension/` | Chromium-Erweiterung (Manifest V3), die YouTube-Watchtime lokal ans Backend sendet |
| `docs/` | Architektur und API-Verträge |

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
- Die Einstellungs-API (`/api/settings`) antwortet nur auf Anfragen vom eigenen Rechner.

### Spotify

1. In der [Spotify Developer Console](https://developer.spotify.com/dashboard) eine App anlegen.
2. Als Redirect-URI `http://127.0.0.1:8000/api/auth/spotify/callback` eintragen.
3. Client ID und Client Secret unter Einstellungen → Spotify speichern.
4. Oben im Dashboard „Sync“ öffnen und bei Spotify „Verbinden“ wählen.

Hinweis: Je nach Spotify-Richtlinien kann die API `403` liefern, wenn die App im Entwicklermodus läuft und dein Account nicht in der User-Verwaltung der App eingetragen ist.

### YouTube-Erweiterung (Brave, Chrome, Chromium)

1. `brave://extensions` (Chrome: `chrome://extensions`) öffnen und den Entwicklermodus aktivieren.
2. „Entpackte Erweiterung laden“ und den Ordner `extension/` wählen.
3. In den Optionen der Erweiterung (öffnen sich nach der Installation automatisch) den Token einfügen, den Media DNA unter Einstellungen → Allgemein & Pfade anzeigt.

Die Erweiterung ist auf `http://127.0.0.1:8000` festgelegt. Bei einem anderen Port müssen `host_permissions` in `extension/manifest.json` und `API_URL` in `extension/background.js` angepasst werden.

## Entwicklung

```powershell
.\.venv\Scripts\pip install -r backend\requirements-dev.txt
.\.venv\Scripts\python -m pytest backend\tests
cd frontend; npm run dev
```

## Datenschutz

- Datenbank, Backups und Logs liegen unter `data/` und sind per `.gitignore` ausgeschlossen. Die Datenbank enthält auch OAuth-Tokens (z. B. Spotify) und darf nicht geteilt werden.
- Das Backend lauscht standardmäßig nur auf `127.0.0.1`.
