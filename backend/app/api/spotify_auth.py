from __future__ import annotations

import asyncio
import html
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import HTMLResponse, RedirectResponse

from app.collectors.spotify import (
    SpotifyCollector,
    create_authorize_url,
    exchange_code_for_tokens,
    get_spotify_connection_status,
    verify_oauth_state,
)

router = APIRouter(prefix="/api/auth/spotify", tags=["spotify-auth"])


def _result_html(title: str, body: str, ok: bool) -> str:
    accent = "#10B981" if ok else "#A4133C"
    title = html.escape(title)
    body = html.escape(body)
    return f"""<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>{title} – Media DNA</title>
  <style>
    body {{ margin:0; min-height:100vh; display:grid; place-items:center; background:#111113; color:#F4F4F6; font-family:system-ui,-apple-system,sans-serif; }}
    .card {{ max-width:460px; padding:28px 32px; background:#1A1A1D; border:1px solid #2A2A30; border-left:3px solid {accent}; border-radius:6px; }}
    h1 {{ margin:0 0 10px; font-size:18px; font-weight:600; }}
    p {{ margin:0 0 20px; font-size:13px; line-height:1.6; color:#B5B5C0; }}
    a {{ display:inline-block; padding:8px 14px; background:#A4133C; color:#fff; text-decoration:none; border-radius:4px; font-size:13px; font-weight:500; }}
  </style>
</head>
<body>
  <div class="card">
    <h1>{title}</h1>
    <p>{body}</p>
    <a href="http://127.0.0.1:8000/">Zurück zu Media DNA</a>
  </div>
</body>
</html>"""


@router.get("/status")
def spotify_status() -> dict:
    return get_spotify_connection_status()


@router.get("/login")
def spotify_login() -> RedirectResponse:
    try:
        url = create_authorize_url()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return RedirectResponse(url=url, status_code=302)


@router.get("/callback", response_class=HTMLResponse)
async def spotify_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
) -> HTMLResponse:
    if error:
        return HTMLResponse(
            _result_html("Spotify-Verbindung abgebrochen", f"Spotify meldete: {error}", ok=False),
            status_code=400,
        )
    if not code or not verify_oauth_state(state):
        return HTMLResponse(
            _result_html("Ungültiger Login-Status", "Der OAuth-State ist abgelaufen oder ungültig. Bitte starte /api/auth/spotify/login neu.", ok=False),
            status_code=400,
        )

    try:
        await asyncio.to_thread(exchange_code_for_tokens, code)
        sync_res = await SpotifyCollector().run_sync()
        msg = (
            f"Spotify ist jetzt live verbunden. Beim ersten Abruf wurden "
            f"{sync_res.items_upserted} Tracks und {sync_res.events_inserted} Plays importiert. "
            "Dein aktueller Song erscheint ab sofort direkt oben im Dashboard-Header."
        )
        return HTMLResponse(_result_html("Spotify verbunden", msg, ok=True))
    except Exception as exc:
        return HTMLResponse(
            _result_html("Spotify-Verbindung fehlgeschlagen", str(exc), ok=False),
            status_code=500,
        )