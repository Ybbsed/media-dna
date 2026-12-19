# Media DNA – API Contracts (v1 / Phase 1+)

Basis-URL im Dev-Modus: `http://127.0.0.1:8000/api` (Vite Proxy `/api` -> `http://127.0.0.1:8000`).
Alle Zeitstempel sind ISO-8601 UTC (`"2026-12-19T14:30:00Z"`).

---

## 1. Health & Collector Status

### `GET /api/health`
```json
{
  "status": "ok",
  "db_connected": true,
  "version": "0.1.0"
}
## Einstellungen (`/api/settings`)

Nur von lokalen Clients erreichbar (Client-IP, `Host`- und `Origin`-Header müssen Loopback sein).

- `GET /api/settings` → `{ setup_required, env_file_exists, groups[] }`. Jede Gruppe enthält Felder mit `key`, `label`, `kind` (`text|secret|path|number|url|token`), `value`, `has_value`, `masked`, `path_exists`, `path_must_exist`, `restart_required`. Werte vom Typ `secret` werden nie ausgeliefert.
- `PUT /api/settings` mit `{ values: {KEY: "wert"}, clear_keys: ["KEY"], mark_setup_complete: false }`. Ein leerer Wert bei Secrets lässt den gespeicherten Wert unverändert; bei anderen Feldern entfernt er den Schlüssel (Standardwert greift). Antwort: `{ saved_keys, restart_required, warnings, settings }`. Ungültige Werte liefern `422` mit `detail` als Text.
