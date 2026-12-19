from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.api.ingest import get_twitch_live_now, get_youtube_live_now
from app.collectors.listenbrainz import ListenBrainzCollector, listenbrainz_live_worker
from app.collectors.spotify import SpotifyCollector, spotify_live_worker
from app.collectors.steam import SteamCollector
from app.collectors.ynotv_db import YnoTVCollector
from app.collectors.ynotv_ipc import ynotv_ipc_worker
from app.collectors.youtube_enrich import YouTubeEnrichCollector
from app.db.database import check_db_health, db_session
from app.services.backup import get_backup_status, run_sqlite_backup
from app.db.repository import ALL_MEDIA_TYPES, get_overview_stats, list_collectors
from app.schemas.models import (
    CollectorsListResponse,
    HealthResponse,
    OverviewResponse,
    SyncResponse,
)

router = APIRouter(prefix="/api", tags=["stats"])


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", db_connected=check_db_health(), version="0.5.0")


@router.get("/collectors", response_model=CollectorsListResponse)
def get_collectors() -> CollectorsListResponse:
    with db_session() as conn:
        return CollectorsListResponse(collectors=list_collectors(conn))


@router.post("/collectors/{collector_name}/sync", response_model=SyncResponse)
async def sync_collector(collector_name: str) -> SyncResponse:
    if collector_name == "steam":
        try:
            return await SteamCollector().run_sync()
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Steam-Sync fehlgeschlagen: {exc}") from exc

    if collector_name == "ynotv":
        try:
            return await YnoTVCollector().run_sync()
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"ynoTV-Sync fehlgeschlagen: {exc}") from exc

    if collector_name == "spotify":
        try:
            return await SpotifyCollector().run_sync()
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Spotify-Sync fehlgeschlagen: {exc}") from exc

    if collector_name == "listenbrainz":
        try:
            return await ListenBrainzCollector().run_sync()
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"ListenBrainz-Sync fehlgeschlagen: {exc}") from exc

    if collector_name == "youtube_enrich":
        try:
            return await YouTubeEnrichCollector().run_sync()
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"YouTube-Enrichment fehlgeschlagen: {exc}") from exc

    raise HTTPException(status_code=404, detail=f"Unbekannter Collector: {collector_name}")


@router.get("/stats/overview", response_model=OverviewResponse)
def stats_overview(
    days: int = Query(default=30, description="Erlaubt: 7, 14, 30, 90, 365, 0 (All-Time)"),
    media_type: str | None = Query(default=None, description="Optionaler Medienart-Filter"),
    q: str | None = Query(default=None, description="Optionale Titel-/Creator-Suche"),
    limit: int = Query(default=25, ge=0, le=5000, description="Max. Eintraege in recent_items (0 = alle)"),
) -> OverviewResponse:
    if days not in {0, 7, 14, 30, 90, 365}:
        raise HTTPException(status_code=400, detail="days muss einer von 0, 7, 14, 30, 90, 365 sein.")
    if media_type is not None and media_type not in ALL_MEDIA_TYPES:
        raise HTTPException(status_code=400, detail=f"Unbekannter media_type: {media_type}")
    candidates = [
        ynotv_ipc_worker.get_live_now(),
        get_youtube_live_now(),
        get_twitch_live_now(),
        spotify_live_worker.get_live_now(),
        listenbrainz_live_worker.get_live_now(),
    ]
    active = [c for c in candidates if c is not None and c.state == "playing"]
    if active:
        live_now = active[0].model_copy(
            update={"also_playing": [x.model_dump() for x in active[1:2]]}
        )
    else:
        live_now = None
    with db_session() as conn:
        return get_overview_stats(
            conn,
            days=days,
            live_now=live_now,
            media_type=media_type,
            search=q,
            limit=limit,
        )

@router.get("/backup/status")
def backup_status() -> dict:
    return get_backup_status()


@router.post("/backup/run")
def backup_run() -> dict:
    try:
        return run_sqlite_backup(force=True)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Backup fehlgeschlagen: {exc}") from exc