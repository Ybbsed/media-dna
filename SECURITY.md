# Security Policy

## Trust Model

Media DNA is a single-user local desktop dashboard bound to `127.0.0.1` (default port `8000`).

* **Localhost-only:** Startup refuses non-loopback `APP_HOST` bindings unless `MEDIA_DNA_ALLOW_NONLOCAL=1` is set explicitly.
* **Host & Origin protection:** `TrustedHostMiddleware` (`127.0.0.1`, `localhost`, `::1`) prevents DNS rebinding, and `/api/*` endpoints enforce local client IP plus Origin/Referer checks on mutating requests.
* **Browser extension ingest:** `/api/ingest/youtube` and `/api/ingest/twitch` require a configured `LOCAL_INGEST_TOKEN` via `X-Local-Token`.
* **External APIs:** Optional collectors and AI features communicate with third-party APIs (Steam, TMDB, Spotify, ListenBrainz, Google Gemini) using keys stored locally in `.env` / SQLite.

## Reporting a Vulnerability

Please report security issues privately via **GitHub Security Advisories** at [github.com/Ybbsed/media-dna](https://github.com/Ybbsed/media-dna).