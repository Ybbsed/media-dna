from __future__ import annotations

import asyncio
import base64
import logging
import secrets
import threading
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode

import httpx

from app.collectors.base import BaseCollector, make_event_hash
from app.config import get_settings
from app.db.database import db_session
from app.db.repository import (
    get_collector_cursor,
    insert_event,
    set_collector_cursor,
    set_collector_state,
    upsert_media_item,
)
from app.schemas.models import LiveNowInfo, NormalizedEvent, NormalizedMediaItem

logger = logging.getLogger("media_dna.spotify")

SPOTIFY_AUTH_URL = "https://accounts.spotify.com/authorize"
SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token"
SPOTIFY_API_BASE = "https://api.spotify.com/v1"
SPOTIFY_SCOPES = "user-read-currently-playing user-read-recently-played"

_token_lock = threading.Lock()
_pending_states: dict[str, float] = {}
_quota_exceeded_flag = False


class SpotifyQuotaError(RuntimeError):
    """Wird ausgeloest, wenn Spotify 429 mit QUOTA_EXCEEDED meldet (kein Auto-Retry)."""


class SpotifyAuthRequiredError(RuntimeError):
    """Wird ausgeloest, wenn Spotify noch nicht verbunden ist oder neu autorisiert werden muss."""


def _basic_auth_header(client_id: str, client_secret: str) -> str:
    raw = f"{client_id}:{client_secret}".encode("utf-8")
    return "Basic " + base64.b64encode(raw).decode("ascii")


def _normalize_spotify_ts(raw_iso: str) -> tuple[str, int] | None:
    try:
        s = raw_iso.strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s).astimezone(timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%SZ"), int(dt.timestamp())
    except Exception:
        return None


def _is_quota_exceeded(resp: httpx.Response) -> bool:
    if resp.status_code != 429:
        return False
    try:
        body = resp.json()
        if isinstance(body, dict):
            if str(body.get("reason") or "").upper() == "QUOTA_EXCEEDED":
                return True
            err = body.get("error")
            if isinstance(err, dict) and str(err.get("reason") or "").upper() == "QUOTA_EXCEEDED":
                return True
    except Exception:
        pass
    return "QUOTA_EXCEEDED" in resp.text.upper()


def _explain_http_error(resp: httpx.Response, context: str) -> str:
    if resp.status_code == 401:
        return f"Spotify Token abgelaufen oder ungueltig ({context}). Bitte ueber 'Neu verbinden' erneut einloggen."
    if resp.status_code == 403:
        return (
            f"Spotify 403 Forbidden ({context}). Moegliche Ursachen: App-Besitzer hat kein aktives Spotify Premium, "
            "Account steht nicht in der Allowlist (User Management) oder erforderlicher Scope fehlt."
        )
    if resp.status_code == 429:
        if _is_quota_exceeded(resp):
            return "Spotify QUOTA_EXCEEDED (429): Tages-/Kontingentlimit erreicht – automatische Abrufe wurden gestoppt."
        retry_after = resp.headers.get("Retry-After", "unbekannt")
        return f"Spotify Rate-Limit (429, Retry-After: {retry_after}s)."
    return f"Spotify API Fehler ({resp.status_code} bei {context}): {resp.text[:250]}"


def create_authorize_url() -> str:
    settings = get_settings()
    if not settings.spotify_client_id.strip() or not settings.spotify_client_secret.strip():
        raise ValueError("SPOTIFY_CLIENT_ID und SPOTIFY_CLIENT_SECRET muessen in .env gesetzt sein.")

    state = secrets.token_urlsafe(24)
    now = time.time()
    with _token_lock:
        expired = [k for k, ts in _pending_states.items() if now - ts > 900]
        for k in expired:
            _pending_states.pop(k, None)
        _pending_states[state] = now

    params = {
        "client_id": settings.spotify_client_id.strip(),
        "response_type": "code",
        "redirect_uri": settings.spotify_redirect_uri.strip(),
        "scope": SPOTIFY_SCOPES,
        "state": state,
        "show_dialog": "false",
    }
    return f"{SPOTIFY_AUTH_URL}?{urlencode(params)}"


def verify_oauth_state(state: str | None) -> bool:
    if not state:
        return False
    with _token_lock:
        ts = _pending_states.pop(state, None)
    return ts is not None and (time.time() - ts) <= 900


def exchange_code_for_tokens(code: str) -> dict[str, Any]:
    global _quota_exceeded_flag
    settings = get_settings()
    cid = settings.spotify_client_id.strip()
    csec = settings.spotify_client_secret.strip()
    if not cid or not csec:
        raise ValueError("SPOTIFY_CLIENT_ID und SPOTIFY_CLIENT_SECRET fehlen in .env.")

    with httpx.Client(timeout=15.0) as client:
        resp = client.post(
            SPOTIFY_TOKEN_URL,
            headers={
                "Authorization": _basic_auth_header(cid, csec),
                "Content-Type": "application/x-www-form-urlencoded",
            },
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": settings.spotify_redirect_uri.strip(),
            },
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Spotify Token-Austausch fehlgeschlagen ({resp.status_code}): {resp.text[:300]}")
        data = resp.json()

    now = int(time.time())
    expires_in = int(data.get("expires_in") or 3600)
    with _token_lock:
        _quota_exceeded_flag = False
        with db_session() as conn:
            cursor = get_collector_cursor(conn, "spotify")
            cursor["access_token"] = data["access_token"]
            if data.get("refresh_token"):
                cursor["refresh_token"] = data["refresh_token"]
            cursor["expires_at"] = now + expires_in - 60
            cursor["scope"] = data.get("scope", SPOTIFY_SCOPES)
            cursor["quota_exceeded"] = False
            set_collector_cursor(conn, "spotify", cursor)

    return {"connected": True, "scope": data.get("scope", SPOTIFY_SCOPES)}


def get_spotify_connection_status() -> dict[str, Any]:
    settings = get_settings()
    configured = bool(settings.spotify_client_id.strip() and settings.spotify_client_secret.strip())
    with db_session() as conn:
        cursor = get_collector_cursor(conn, "spotify")
    connected = bool(cursor.get("refresh_token"))
    return {
        "configured": configured,
        "connected": connected,
        "quota_exceeded": bool(_quota_exceeded_flag or cursor.get("quota_exceeded")),
        "scope": cursor.get("scope"),
        "last_played_after_ms": cursor.get("last_played_after_ms"),
    }


def _mark_quota_exceeded() -> None:
    global _quota_exceeded_flag
    _quota_exceeded_flag = True
    try:
        with db_session() as conn:
            cursor = get_collector_cursor(conn, "spotify")
            cursor["quota_exceeded"] = True
            set_collector_cursor(conn, "spotify", cursor)
    except Exception:
        pass


def get_valid_access_token_sync(force_refresh: bool = False) -> str:
    settings = get_settings()
    cid = settings.spotify_client_id.strip()
    csec = settings.spotify_client_secret.strip()
    if not cid or not csec:
        raise SpotifyAuthRequiredError("SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET fehlen in .env.")

    with _token_lock:
        with db_session() as conn:
            cursor = get_collector_cursor(conn, "spotify")

        refresh_token = cursor.get("refresh_token")
        if not refresh_token:
            raise SpotifyAuthRequiredError(
                "Spotify ist noch nicht verbunden. Nutze im Sync-Menue 'Verbinden'."
            )

        now = int(time.time())
        access_token = cursor.get("access_token")
        expires_at = int(cursor.get("expires_at") or 0)

        if not force_refresh and access_token and now < expires_at:
            return str(access_token)

        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                SPOTIFY_TOKEN_URL,
                headers={
                    "Authorization": _basic_auth_header(cid, csec),
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                data={
                    "grant_type": "refresh_token",
                    "refresh_token": refresh_token,
                },
            )
            if resp.status_code != 200:
                raise SpotifyAuthRequiredError(
                    f"Spotify Token-Refresh fehlgeschlagen ({resp.status_code}). Bitte ueber 'Neu verbinden' neu autorisieren."
                )
            data = resp.json()

        new_access = data["access_token"]
        expires_in = int(data.get("expires_in") or 3600)
        cursor["access_token"] = new_access
        if data.get("refresh_token"):
            cursor["refresh_token"] = data["refresh_token"]
        cursor["expires_at"] = now + expires_in - 60
        with db_session() as conn:
            set_collector_cursor(conn, "spotify", cursor)

        return str(new_access)


def _spotify_get_sync(client: httpx.Client, path: str, params: dict[str, Any] | None = None) -> httpx.Response:
    global _quota_exceeded_flag
    if _quota_exceeded_flag:
        raise SpotifyQuotaError("Spotify QUOTA_EXCEEDED aktiv – automatische Abrufe pausiert.")

    token = get_valid_access_token_sync(force_refresh=False)
    url = f"{SPOTIFY_API_BASE}{path}"

    for attempt in range(3):
        resp = client.get(url, params=params, headers={"Authorization": f"Bearer {token}"})
        if resp.status_code == 401 and attempt == 0:
            token = get_valid_access_token_sync(force_refresh=True)
            continue
        if resp.status_code == 429:
            if _is_quota_exceeded(resp):
                _mark_quota_exceeded()
                raise SpotifyQuotaError(_explain_http_error(resp, path))
            retry_after = int(resp.headers.get("Retry-After") or "3")
            if attempt < 2 and retry_after <= 15:
                time.sleep(retry_after)
                continue
            raise RuntimeError(_explain_http_error(resp, path))
        return resp

    raise RuntimeError(f"Spotify Anfrage an {path} nach mehreren Versuchen fehlgeschlagen.")


class SpotifyCollector(BaseCollector):
    name = "spotify"

    def _fetch_sync(self) -> tuple[list[NormalizedMediaItem], list[NormalizedEvent]]:
        with db_session() as conn:
            cursor = get_collector_cursor(conn, self.name)

        if cursor.get("quota_exceeded"):
            global _quota_exceeded_flag
            _quota_exceeded_flag = False
            cursor["quota_exceeded"] = False
            with db_session() as conn:
                set_collector_cursor(conn, self.name, cursor)

        # Immer die letzten 50 Plays holen (gleicher 1 API-Call, vermeidet Spotify 'after'-Grenzfehler;
        # Duplikate werden ueber event_hash sauber abgefangen).
        with httpx.Client(timeout=15.0) as client:
            resp = _spotify_get_sync(client, "/me/player/recently-played", params={"limit": 50})
            if resp.status_code != 200:
                raise RuntimeError(_explain_http_error(resp, "recently-played"))
            payload = resp.json()

        raw_items = payload.get("items") or []
        if not raw_items:
            return [], []

        items_by_ext: dict[str, NormalizedMediaItem] = {}
        events: list[NormalizedEvent] = []
        newest_ms = int(cursor.get("last_played_after_ms") or 0)

        for entry in raw_items:
            track = entry.get("track") or {}
            track_id = str(track.get("id") or "").strip()
            track_name = str(track.get("name") or "").strip()
            played_at_raw = str(entry.get("played_at") or "").strip()
            if not track_id or not track_name or not played_at_raw:
                continue

            ts_parsed = _normalize_spotify_ts(played_at_raw)
            if not ts_parsed:
                continue
            played_iso, played_unix = ts_parsed
            played_ms = played_unix * 1000
            if played_ms > newest_ms:
                newest_ms = played_ms

            artists_list = [str(a.get("name") or "").strip() for a in (track.get("artists") or []) if a.get("name")]
            artist_str = ", ".join(artists_list) or "Unknown Artist"

            album = track.get("album") or {}
            images = album.get("images") or []
            cover_url = None
            if len(images) >= 2:
                cover_url = images[1].get("url")
            elif images:
                cover_url = images[0].get("url")

            dur_ms = int(track.get("duration_ms") or 0)
            dur_sec = int(round(dur_ms / 1000.0)) if 15_000 <= dur_ms <= 3_600_000 else 210

            ext_id = f"spotify:{track_id}"

            if ext_id not in items_by_ext:
                items_by_ext[ext_id] = NormalizedMediaItem(
                    media_type="music",
                    source="spotify",
                    external_id=ext_id,
                    title=track_name,
                    creator=artist_str,
                    release_date=(album.get("release_date") or None),
                    genres=[],
                    tags=[],
                    metadata={
                        "album": album.get("name"),
                        "spotify_track_id": track_id,
                        "spotify_uri": track.get("uri") or f"spotify:track:{track_id}",
                        "duration_seconds": dur_sec,
                    },
                    cover_url=cover_url,
                    include_in_dna=False,
                )

            events.append(
                NormalizedEvent(
                    source="spotify",
                    external_id=ext_id,
                    started_at=played_iso,
                    duration_seconds=dur_sec,
                    progress_percent=100.0,
                    is_completed=True,
                    event_hash=make_event_hash("spotify", played_unix, ext_id),
                    raw_meta={"kind": "spotify_recently_played"},
                )
            )

        if newest_ms > int(cursor.get("last_played_after_ms") or 0):
            with db_session() as conn:
                fresh_cursor = get_collector_cursor(conn, self.name)
                fresh_cursor["last_played_after_ms"] = newest_ms
                set_collector_cursor(conn, self.name, fresh_cursor)

        return list(items_by_ext.values()), events

    def sync_blocking(self) -> tuple[int, int]:
        """Synchroner Aufruf fuer den Live-Worker-Thread nach Songwechsel."""
        items, events = self._fetch_sync()
        upserted = 0
        inserted = 0
        with db_session() as conn:
            id_map: dict[str, int] = {}
            for it in items:
                id_map[it.external_id] = upsert_media_item(conn, it)
                upserted += 1
            for ev in events:
                mid = id_map.get(ev.external_id)
                if mid is not None and insert_event(conn, mid, ev):
                    inserted += 1
            set_collector_state(conn, self.name, status="ok", last_error=None, mark_success=True)
        return upserted, inserted

    async def fetch(self) -> tuple[list[NormalizedMediaItem], list[NormalizedEvent]]:
        return await asyncio.to_thread(self._fetch_sync)


def _qualifies_for_scrobble(max_progress_ms: int, duration_ms: int) -> bool:
    """Last.fm/Spotify-Regel: mind. 30 Sekunden gehoert (oder >=50% bei sehr kurzen Tracks)."""
    if duration_ms > 0:
        threshold = max(10_000, min(30_000, int(duration_ms * 0.5)))
    else:
        threshold = 30_000
    return max_progress_ms >= threshold


class SpotifyLiveWorker:
    """Pollt currently-playing und triggert bei qualifiziertem Songwechsel sofort recently-played."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._live_now: LiveNowInfo | None = None

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, name="spotify-live-worker", daemon=True)
        self._thread.start()
        logger.info("Spotify Live-Now- & Auto-Scrobble-Worker gestartet.")

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

    def get_live_now(self) -> LiveNowInfo | None:
        with self._lock:
            return self._live_now

    def _set_live_now(self, info: LiveNowInfo | None) -> None:
        with self._lock:
            self._live_now = info

    def _trigger_auto_sync(self, reason_title: str) -> None:
        # 4s warten, damit Spotify den beendeten Track sicher in recently-played eingetragen hat
        if self._stop_event.wait(4.0):
            return
        try:
            _, inserted = SpotifyCollector().sync_blocking()
            if inserted > 0:
                logger.info("Spotify Auto-Scrobble nach '%s': +%d Play(s) geloggt.", reason_title, inserted)
        except Exception as exc:
            logger.warning("Spotify Auto-Scrobble Fehler: %s: %s", type(exc).__name__, exc)

    def _run_loop(self) -> None:
        idle_cycles = 0
        tracked_id: str | None = None
        tracked_title = ""
        tracked_dur_ms = 0
        tracked_max_pos_ms = 0

        tracked_started_m = 0.0
        with httpx.Client(timeout=10.0) as client:
            while not self._stop_event.is_set():
                wait_sec = 12.0
                now_m = time.monotonic()
                try:
                    status = get_spotify_connection_status()
                    if not status["configured"] or not status["connected"] or status["quota_exceeded"]:
                        self._set_live_now(None)
                        self._stop_event.wait(30.0)
                        continue

                    resp = _spotify_get_sync(client, "/me/player/currently-playing")
                    if resp.status_code == 204 or not resp.content:
                        self._set_live_now(None)
                        if tracked_id and _qualifies_for_scrobble(tracked_max_pos_ms, tracked_dur_ms):
                            prev_title = tracked_title
                            tracked_id = None
                            tracked_max_pos_ms = 0
                            tracked_started_m = 0.0
                            self._trigger_auto_sync(prev_title)
                        else:
                            tracked_id = None
                            tracked_max_pos_ms = 0
                            tracked_started_m = 0.0
                        idle_cycles += 1
                        wait_sec = 45.0 if idle_cycles >= 3 else 20.0
                    elif resp.status_code == 200:
                        data = resp.json()
                        item = data.get("item")
                        if isinstance(item, dict) and item.get("name"):
                            idle_cycles = 0
                            cur_id = str(item.get("id") or item.get("name") or "")
                            artists = [str(a.get("name") or "") for a in (item.get("artists") or []) if a.get("name")]
                            artist_str = ", ".join(artists)
                            track_name = str(item.get("name") or "")
                            title = f"{artist_str} – {track_name}" if artist_str else track_name
                            pos_ms = max(0, int(data.get("progress_ms") or 0))
                            dur_ms = max(0, int(item.get("duration_ms") or 0))
                            is_playing = bool(data.get("is_playing"))

                            self._set_live_now(
                                LiveNowInfo(
                                    source="spotify",
                                    media_type="music",
                                    title=title,
                                    state="playing" if is_playing else "paused",
                                    position_seconds=int(round(pos_ms / 1000.0)),
                                    duration_seconds=int(round(dur_ms / 1000.0)),
                                )
                            )

                            # Fall 1: Songwechsel -> nur syncen, wenn der vorherige Song >= 30s lief
                            if tracked_id is not None and cur_id != tracked_id:
                                elapsed_ms = int((now_m - tracked_started_m) * 1000) if tracked_started_m > 0 else 0
                                if _qualifies_for_scrobble(max(tracked_max_pos_ms, elapsed_ms), tracked_dur_ms):
                                    self._trigger_auto_sync(tracked_title)
                                tracked_id = cur_id
                                tracked_title = title
                                tracked_dur_ms = dur_ms
                                tracked_max_pos_ms = pos_ms
                                tracked_started_m = now_m
                            # Fall 2: Repeat-One (gleicher Song sprang von >=30s wieder an den Anfang)
                            elif (
                                tracked_id == cur_id
                                and _qualifies_for_scrobble(tracked_max_pos_ms, tracked_dur_ms)
                                and pos_ms < 20_000
                                and (tracked_max_pos_ms - pos_ms) >= 15_000
                            ):
                                self._trigger_auto_sync(tracked_title)
                                tracked_max_pos_ms = pos_ms
                            else:
                                tracked_id = cur_id
                                tracked_title = title
                                if tracked_started_m == 0.0:
                                    tracked_started_m = now_m
                                tracked_dur_ms = dur_ms
                                if pos_ms > tracked_max_pos_ms:
                                    tracked_max_pos_ms = pos_ms

                            wait_sec = 10.0 if is_playing else 25.0
                        else:
                            self._set_live_now(None)
                            idle_cycles += 1
                            wait_sec = 30.0
                    else:
                        logger.warning("%s", _explain_http_error(resp, "currently-playing"))
                        self._set_live_now(None)
                        wait_sec = 60.0
                except SpotifyQuotaError as exc:
                    logger.warning("%s", exc)
                    self._set_live_now(None)
                    wait_sec = 300.0
                except SpotifyAuthRequiredError:
                    self._set_live_now(None)
                    wait_sec = 60.0
                except Exception as exc:
                    logger.warning("Spotify Live-Worker Fehler: %s: %s", type(exc).__name__, exc)
                    wait_sec = 30.0

                self._stop_event.wait(wait_sec)


spotify_live_worker = SpotifyLiveWorker()