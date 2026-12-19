from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import secrets
import threading
import time
import httpx
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

from app.collectors.base import make_event_hash
from app.collectors.youtube_import import import_youtube_takeout
from app.config import get_settings
from app.db.database import db_session
from app.db.repository import insert_event, set_collector_state, upsert_media_item
from app.schemas.models import (
    LiveNowInfo,
    NormalizedEvent,
    NormalizedMediaItem,
    TakeoutImportResponse,
    YouTubeIngestPayload,
    YouTubeIngestResponse,
)

logger = logging.getLogger("media_dna.ingest")
router = APIRouter(prefix="/api/ingest", tags=["ingest"])

PLACEHOLDER_TITLES = {"", "youtube", "youtube video", "youtube short"}
PLACEHOLDER_CHANNELS = {"", "unknown channel", "unknown"}

_yt_live_lock = threading.Lock()
_yt_live_state: dict | None = None

_twitch_live_lock = threading.Lock()
_twitch_live_state: dict | None = None


class TwitchIngestPayload(BaseModel):
    stream_key: str
    channel: str
    title: str = ""
    category: str = ""
    cover_url: str = ""
    url: str = ""
    is_vod: bool = False
    state: str = "playing"
    watched_seconds: int = 0
    position_seconds: int = 0
    duration_seconds: int = 0


def _verify_ingest_token(x_local_token: str | None) -> None:
    settings = get_settings()
    if settings.local_ingest_token and settings.local_ingest_token != "changeme-local-token":
        if not secrets.compare_digest((x_local_token or "").encode(), settings.local_ingest_token.encode()):
            raise HTTPException(status_code=401, detail="Ungueltiger X-Local-Token Header.")


def get_youtube_live_now() -> LiveNowInfo | None:
    with _yt_live_lock:
        if not _yt_live_state:
            return None
        if (time.monotonic() - _yt_live_state["ts"]) > 45.0:
            return None
        return LiveNowInfo(
            source="youtube",
            media_type=_yt_live_state["media_type"],
            title=_yt_live_state["title"],
            state="playing",
            position_seconds=_yt_live_state["position_seconds"],
            duration_seconds=_yt_live_state["duration_seconds"],
        )


def get_twitch_live_now() -> LiveNowInfo | None:
    with _twitch_live_lock:
        if not _twitch_live_state:
            return None
        if (time.monotonic() - _twitch_live_state["ts"]) > 45.0:
            return None
        return LiveNowInfo(
            source="twitch",
            media_type="twitch",
            title=_twitch_live_state["title"],
            state="playing",
            position_seconds=_twitch_live_state["position_seconds"],
            duration_seconds=_twitch_live_state["duration_seconds"],
        )


def _is_placeholder_title(val: str | None) -> bool:
    return (val or "").strip().lower() in PLACEHOLDER_TITLES


def _is_placeholder_channel(val: str | None) -> bool:
    return (val or "").strip().lower() in PLACEHOLDER_CHANNELS


def _fetch_oembed_meta(video_id: str) -> tuple[str | None, str | None]:
    try:
        with httpx.Client(timeout=4.0) as client:
            resp = client.get(
                "https://www.youtube.com/oembed",
                params={"url": f"https://www.youtube.com/watch?v={video_id}", "format": "json"},
            )
            if resp.status_code == 200:
                data = resp.json()
                t = str(data.get("title") or "").strip() or None
                c = str(data.get("author_name") or "").strip() or None
                return t, c
    except Exception as exc:
        logger.debug("YouTube oEmbed fehlgeschlagen fuer %s: %s", video_id, exc)
    return None, None


@router.post("/youtube", response_model=YouTubeIngestResponse)
def ingest_youtube_event(
    payload: YouTubeIngestPayload,
    x_local_token: str | None = Header(default=None),
) -> YouTubeIngestResponse:
    global _yt_live_state
    _verify_ingest_token(x_local_token)

    title = ""
    channel = ""
    need_oembed = True

    with db_session() as conn:
        existing_item = conn.execute(
            "SELECT id, title, creator FROM media_items WHERE source = 'youtube' AND external_id = ?",
            (payload.video_id,),
        ).fetchone()

        if existing_item:
            ex_title = str(existing_item["title"] or "").strip()
            ex_channel = str(existing_item["creator"] or "").strip()
            if not _is_placeholder_title(ex_title) and not _is_placeholder_channel(ex_channel):
                title = ex_title
                channel = ex_channel
                need_oembed = False

    if need_oembed:
        oe_title, oe_channel = _fetch_oembed_meta(payload.video_id)
        title = oe_title or (payload.title or "").strip()
        channel = oe_channel or (payload.channel or "").strip()

    if _is_placeholder_title(title):
        title = "YouTube Short" if payload.is_short else "YouTube Video"
    if _is_placeholder_channel(channel):
        channel = "Unknown Channel"

    media_type = "youtube_short" if payload.is_short else "youtube"
    url = (
        f"https://www.youtube.com/shorts/{payload.video_id}"
        if payload.is_short
        else f"https://www.youtube.com/watch?v={payload.video_id}"
    )

    item = NormalizedMediaItem(
        media_type=media_type,
        source="youtube",
        external_id=payload.video_id,
        title=title,
        creator=channel,
        genres=[],
        tags=[],
        metadata={
            "url": url,
            "duration_seconds": payload.duration_seconds,
            "is_short": payload.is_short,
        },
        cover_url=f"https://i.ytimg.com/vi/{payload.video_id}/hqdefault.jpg",
        include_in_dna=not payload.is_short,
    )

    session_hash = make_event_hash("youtube", "ext", payload.video_id, payload.started_at)

    with db_session() as conn:
        item_id = upsert_media_item(conn, item)
        existing_ev = conn.execute(
            "SELECT id, duration_seconds FROM consumption_events WHERE event_hash = ?",
            (session_hash,),
        ).fetchone()

        if existing_ev:
            session_seconds = max(int(existing_ev["duration_seconds"] or 0), int(payload.watched_seconds))
            total_other_seconds = int(
                conn.execute(
                    "SELECT COALESCE(SUM(duration_seconds), 0) FROM consumption_events WHERE media_item_id = ? AND id != ? AND COALESCE(json_extract(raw_meta_json, '$.duration_known'), 1) != 0",
                    (item_id, existing_ev["id"]),
                ).fetchone()[0]
                or 0
            )
            effective_watched = total_other_seconds + session_seconds
            progress = (
                round(min(100.0, (effective_watched / payload.duration_seconds) * 100.0), 1)
                if payload.duration_seconds > 0
                else None
            )
            is_completed = 1 if (progress is not None and progress >= 85.0) else 0
            conn.execute(
                """
                UPDATE consumption_events
                SET ended_at = ?, duration_seconds = ?, progress_percent = ?, is_completed = ?
                WHERE id = ?
                """,
                (payload.ended_at, session_seconds, progress, is_completed, existing_ev["id"]),
            )
            inserted = False
        else:
            total_prev_seconds = int(
                conn.execute(
                    "SELECT COALESCE(SUM(duration_seconds), 0) FROM consumption_events WHERE media_item_id = ? AND COALESCE(json_extract(raw_meta_json, '$.duration_known'), 1) != 0",
                    (item_id,),
                ).fetchone()[0]
                or 0
            )
            effective_watched = total_prev_seconds + int(payload.watched_seconds)
            progress = (
                round(min(100.0, (effective_watched / payload.duration_seconds) * 100.0), 1)
                if payload.duration_seconds > 0
                else None
            )
            is_completed = bool(progress is not None and progress >= 85.0)
            ev = NormalizedEvent(
                source="youtube",
                external_id=payload.video_id,
                started_at=payload.started_at,
                ended_at=payload.ended_at,
                duration_seconds=payload.watched_seconds,
                progress_percent=progress,
                is_completed=is_completed,
                event_hash=session_hash,
                raw_meta={"kind": "browser_extension", "is_short": payload.is_short},
            )
            inserted = insert_event(conn, item_id, ev)

        set_collector_state(conn, "youtube_extension", status="ok", last_error=None, mark_success=True)

    with _yt_live_lock:
        if payload.duration_seconds > 0 and payload.watched_seconds >= payload.duration_seconds:
            _yt_live_state = None
        else:
            _yt_live_state = {
                "title": f"{channel} \u2013 {title}" if channel and channel != "Unknown Channel" else title,
                "media_type": media_type,
                "position_seconds": int(payload.watched_seconds),
                "duration_seconds": int(payload.duration_seconds),
                "ts": time.monotonic(),
            }

    return YouTubeIngestResponse(status="accepted", media_item_id=item_id, event_inserted=inserted)


@router.post("/twitch", response_model=YouTubeIngestResponse)
def ingest_twitch_event(
    payload: TwitchIngestPayload,
    x_local_token: str | None = Header(default=None),
) -> YouTubeIngestResponse:
    global _twitch_live_state
    _verify_ingest_token(x_local_token)

    channel = (payload.channel or "").strip() or "Twitch"
    title = (payload.title or "").strip() or channel
    category = (payload.category or "").strip()
    watched = max(0, int(payload.watched_seconds))
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    started_iso = (now - timedelta(seconds=watched)).isoformat()

    item = NormalizedMediaItem(
        media_type="twitch",
        source="twitch",
        external_id=payload.stream_key,
        title=title,
        creator=channel,
        genres=[category] if category else [],
        tags=[category] if category else [],
        metadata={
            "url": payload.url,
            "category": category,
            "is_vod": payload.is_vod,
            "duration_seconds": payload.duration_seconds,
        },
        cover_url=(payload.cover_url or "").strip() or None,
        include_in_dna=True,
    )

    progress = (
        round(min(100.0, (payload.position_seconds / payload.duration_seconds) * 100.0), 1)
        if payload.is_vod and payload.duration_seconds > 0
        else None
    )
    is_completed = bool(progress is not None and progress >= 85.0)

    with db_session() as conn:
        item_id = upsert_media_item(conn, item)
        inserted = False

        if watched > 0:
            last_ev = conn.execute(
                """
                SELECT id, ended_at, duration_seconds
                FROM consumption_events
                WHERE media_item_id = ? AND source = 'twitch'
                ORDER BY id DESC
                LIMIT 1
                """,
                (item_id,),
            ).fetchone()

            merged = False
            if last_ev and last_ev["ended_at"]:
                try:
                    last_dt = datetime.fromisoformat(str(last_ev["ended_at"]).replace("Z", "+00:00"))
                    if last_dt.tzinfo is None:
                        last_dt = last_dt.replace(tzinfo=timezone.utc)
                    if (now - last_dt).total_seconds() <= 300:
                        new_dur = int(last_ev["duration_seconds"] or 0) + watched
                        conn.execute(
                            """
                            UPDATE consumption_events
                            SET ended_at = ?, duration_seconds = ?, progress_percent = ?, is_completed = ?
                            WHERE id = ?
                            """,
                            (now_iso, new_dur, progress, 1 if is_completed else 0, last_ev["id"]),
                        )
                        merged = True
                except ValueError:
                    pass

            if not merged:
                ev = NormalizedEvent(
                    source="twitch",
                    external_id=payload.stream_key,
                    started_at=started_iso,
                    ended_at=now_iso,
                    duration_seconds=watched,
                    progress_percent=progress,
                    is_completed=is_completed,
                    event_hash=make_event_hash("twitch", "ext", payload.stream_key, now_iso),
                    raw_meta={"kind": "browser_extension", "is_vod": payload.is_vod, "category": category},
                )
                inserted = insert_event(conn, item_id, ev)

        set_collector_state(conn, "twitch_extension", status="ok", last_error=None, mark_success=True)

    with _twitch_live_lock:
        if payload.state != "playing":
            _twitch_live_state = None
        else:
            live_title = f"{channel} \u2013 {category}" if category else f"{channel} \u2013 {title}"
            _twitch_live_state = {
                "title": live_title,
                "position_seconds": int(payload.position_seconds),
                "duration_seconds": int(payload.duration_seconds),
                "ts": time.monotonic(),
            }

    return YouTubeIngestResponse(status="accepted", media_item_id=item_id, event_inserted=inserted)


@router.post("/youtube/takeout", response_model=TakeoutImportResponse)
def trigger_takeout_import() -> TakeoutImportResponse:
    try:
        return import_youtube_takeout()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc