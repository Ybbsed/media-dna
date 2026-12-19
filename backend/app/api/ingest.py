from __future__ import annotations

from fastapi import APIRouter, Header, HTTPException

from app.collectors.base import make_event_hash
from app.collectors.youtube_import import import_youtube_takeout
from app.config import get_settings
from app.db.database import db_session
from app.db.repository import insert_event, set_collector_state, upsert_media_item
from app.schemas.models import (
    NormalizedEvent,
    NormalizedMediaItem,
    TakeoutImportResponse,
    YouTubeIngestPayload,
    YouTubeIngestResponse,
)

router = APIRouter(prefix="/api/ingest", tags=["ingest"])


@router.post("/youtube", response_model=YouTubeIngestResponse)
def ingest_youtube_event(
    payload: YouTubeIngestPayload,
    x_local_token: str | None = Header(default=None),
) -> YouTubeIngestResponse:
    settings = get_settings()
    if settings.local_ingest_token and settings.local_ingest_token != "changeme-local-token":
        if x_local_token != settings.local_ingest_token:
            raise HTTPException(status_code=401, detail="Ungueltiger X-Local-Token Header.")

    progress: float | None = None
    is_completed = False
    if payload.duration_seconds > 0:
        progress = round(min(100.0, (payload.watched_seconds / payload.duration_seconds) * 100.0), 1)
        is_completed = progress >= 85.0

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
        title=payload.title,
        creator=payload.channel,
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

    ev = NormalizedEvent(
        source="youtube",
        external_id=payload.video_id,
        started_at=payload.started_at,
        ended_at=payload.ended_at,
        duration_seconds=payload.watched_seconds,
        progress_percent=progress,
        is_completed=is_completed,
        event_hash=make_event_hash("youtube", "ext", payload.video_id, payload.started_at, payload.watched_seconds),
        raw_meta={"kind": "browser_extension", "is_short": payload.is_short},
    )

    with db_session() as conn:
        item_id = upsert_media_item(conn, item)
        inserted = insert_event(conn, item_id, ev)
        set_collector_state(conn, "youtube_extension", status="ok", last_error=None, mark_success=True)

    return YouTubeIngestResponse(status="accepted", media_item_id=item_id, event_inserted=inserted)


@router.post("/youtube/takeout", response_model=TakeoutImportResponse)
def trigger_takeout_import() -> TakeoutImportResponse:
    try:
        return import_youtube_takeout()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc