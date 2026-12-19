# Media DNA – Architektur & Konventionen

## 1. Projektziel
Lokales Windows-Tool für Cross-Media-Statistiken (Steam, ynoTV/IPTV/Stremio, Spotify, YouTube), ein KI-gestütztes Geschmacksprofil ("Media DNA") und eine 2-Stufen-Discovery-Engine ohne halluzinierte Empfehlungen.

## 2. Tech-Stack
- **Backend:** Python 3.11+, FastAPI, SQLite (WAL-Modus, rohes SQL via `sqlite3` + gekapseltes Repository), Pydantic v2, `httpx`, `APScheduler`, `google-genai`.
- **Frontend:** Vite, React 18+, TypeScript (strict), Tailwind CSS, Apache ECharts (`echarts`).
- **Extension:** Chromium/Brave Manifest V3 (Plain JS, ~40 Zeilen).
- **Auslieferung:** `frontend/dist` wird produktiv direkt von FastAPI ausgeliefert; im Dev-Modus läuft Vite mit Proxy auf `http://127.0.0.1:8000`.

## 3. Strikte Architektur-Regeln
1. **Contract First:** Alle API-Payloads folgen exakt `docs/API_CONTRACTS.md` und den Pydantic-Modellen in `backend/app/schemas/`.
2. **Modulare Collectors:** Jede Datenquelle erbt von `BaseCollector` (`backend/app/collectors/base.py`) und liefert normalisierte `MediaItem` + `ConsumptionEvent` Objekte.
3. **Deduplizierung:**
   - `media_items` sind eindeutig über `(source, external_id)`.
   - `consumption_events` sind eindeutig über `event_hash` (SHA-256).
4. **Windows-Spezifika:**
   - ynoTV SQLite (`%LOCALAPPDATA%\com.ynotv.app\app.db`) darf **ausschließlich** im Read-Only-Modus (`?mode=ro`) mit kurzem `timeout` gelesen werden.
   - ynoTV `mpv` Named Pipe (`\\.\pipe\ynotv-mpv`) läuft in einem separaten Worker-Thread mit Reconnect-Backoff.
5. **Keine halluzinierten Empfehlungen:** Discovery erfolgt strikt in 2 Stufen (Stufe 1: echte API-Kandidaten + SQL-Hardfilter gegen bereits konsumierte/abgelehnte Titel; Stufe 2: Gemini-Reranking per Structured Output).

## 4. UI- & Design-Richtlinien (Frontend)
- **Ästhetik:** Ruhiger, funktionaler Editorial-Dark-Mode – **kein** Neon, keine Glow-Effekte, keine verspielten Gradients.
- **Farbpalette:**
  - Hintergrund (Canvas): `#111113`
  - Oberflächen (Cards / Sidebar): `#1A1A1D`
  - Erhöhte Flächen / Hover: `#232328`
  - Rahmen (Hairline): `#2C2C33`
  - Text Primär / Sekundär / Gedimmt: `#F3F3F5` / `#A1A1AA` / `#71717A`
  - Primärer Akzent (sparsam für Fokus, aktive States, Charts): `#A4133C` (gedecktes Crimson)
  - Sekundäre Chart-Palette (gedeckte Töne für Medienarten): Games `#A4133C`, Film/Serie `#3B82F6`, Musik `#10B981`, YouTube `#F59E0B`, Live-TV `#8B5CF6`
- **Typografie:** Klare Sans-Serif (z. B. `Inter` / System-UI) + Monospace (`JetBrains Mono` / `tabular-nums`) für alle KPIs, Zeitangaben und Prozentwerte.
- **Navigation (4 Hauptansichten):** `Overview` (Phase 1 aktiv), `Media DNA` (Phase 4), `Discovery` (Phase 5), `Release Radar` (Phase 5) + dezenter Live-Status-Indikator & Sync-Drawer im Header/Sidebar.