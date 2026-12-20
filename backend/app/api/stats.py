from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.api.ingest import get_twitch_live_now, get_youtube_live_now
from app.api.settings import _require_local
from app.collectors.listenbrainz import ListenBrainzCollector, listenbrainz_live_worker
from app.collectors.spotify import SpotifyCollector, spotify_live_worker
from app.collectors.steam import SteamCollector
from app.collectors.regal import RegalCollector
from app.collectors.ynotv_db import YnoTVCollector
from app.collectors.ynotv_ipc import ynotv_ipc_worker
from app.collectors.youtube_enrich import YouTubeEnrichCollector
from app.db.database import check_db_health, db_session
from app.db.repository import ALL_MEDIA_TYPES, get_overview_stats, list_collectors
from app.schemas.models import (
    CollectorsListResponse,
    HealthResponse,
    OverviewResponse,
    SyncResponse,
)
from app.services.backup import (
    export_all_csv,
    export_all_json,
    get_backup_status,
    run_sqlite_backup,
)

router = APIRouter(prefix="/api", tags=["stats"])


class ItemUpdateRequest(BaseModel):
    include_in_dna: bool | None = None
    target_minutes: float | None = Field(default=None, ge=0, le=500_000)
    range_days: int = 0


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

    if collector_name == "regal":
        try:
            return await RegalCollector().run_sync()
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Regal-Sync fehlgeschlagen: {exc}") from exc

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
        res = get_overview_stats(
            conn,
            days=days,
            live_now=live_now,
            media_type=media_type,
            search=q,
            limit=limit,
        )
        if res.recent_items:
            ids = [it.id for it in res.recent_items]
            placeholders = ",".join("?" for _ in ids)
            dna_map = {
                int(r["id"]): bool(r["include_in_dna"])
                for r in conn.execute(
                    f"SELECT id, include_in_dna FROM media_items WHERE id IN ({placeholders})",
                    ids,
                ).fetchall()
            }
            for it in res.recent_items:
                it.include_in_dna = dna_map.get(it.id, True)
        return res


@router.patch("/items/{item_id}", dependencies=[Depends(_require_local)])
def update_media_item(item_id: int, body: ItemUpdateRequest) -> dict:
    with db_session() as conn:
        row = conn.execute(
            "SELECT id, media_type, include_in_dna, metadata_json FROM media_items WHERE id = ?",
            (item_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Eintrag nicht gefunden.")

        include_in_dna = bool(row["include_in_dna"])
        if body.include_in_dna is not None:
            include_in_dna = bool(body.include_in_dna)
            conn.execute(
                "UPDATE media_items SET include_in_dna = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?",
                (1 if include_in_dna else 0, item_id),
            )

        updated_events = 0
        if body.target_minutes is not None:
            target_seconds = int(round(body.target_minutes * 60))
            events = []
            if body.range_days and body.range_days > 0:
                cutoff = (datetime.now(timezone.utc) - timedelta(days=body.range_days)).isoformat()
                events = conn.execute(
                    """
                    SELECT id, duration_seconds
                    FROM consumption_events
                    WHERE media_item_id = ? AND COALESCE(ended_at, started_at) >= ?
                    ORDER BY COALESCE(ended_at, started_at) ASC, id ASC
                    """,
                    (item_id, cutoff),
                ).fetchall()
            if not events:
                events = conn.execute(
                    """
                    SELECT id, duration_seconds
                    FROM consumption_events
                    WHERE media_item_id = ?
                    ORDER BY COALESCE(ended_at, started_at) ASC, id ASC
                    """,
                    (item_id,),
                ).fetchall()

            if events:
                if len(events) == 1:
                    new_durations = [target_seconds]
                else:
                    cur_durs = [max(0, int(e["duration_seconds"] or 0)) for e in events]
                    cur_sum = sum(cur_durs)
                    if target_seconds == 0:
                        new_durations = [0] * len(events)
                    elif cur_sum == 0:
                        new_durations = [0] * (len(events) - 1) + [target_seconds]
                    else:
                        new_durations = [int(round(d * target_seconds / cur_sum)) for d in cur_durs]
                        diff = target_seconds - sum(new_durations)
                        new_durations[-1] = max(0, new_durations[-1] + diff)

                for ev, new_sec in zip(events, new_durations):
                    conn.execute(
                        "UPDATE consumption_events SET duration_seconds = ? WHERE id = ?",
                        (new_sec, ev["id"]),
                    )
                updated_events = len(events)

                # Fortschritt neu berechnen, falls Medienart eine feste Laenge hat (nicht bei Twitch)
                if row["media_type"] != "twitch":
                    try:
                        meta = json.loads(row["metadata_json"] or "{}")
                        item_dur = int(meta.get("duration_seconds") or 0)
                    except (ValueError, TypeError):
                        item_dur = 0
                    if item_dur > 0:
                        total_sec = int(
                            conn.execute(
                                "SELECT COALESCE(SUM(duration_seconds), 0) FROM consumption_events WHERE media_item_id = ?",
                                (item_id,),
                            ).fetchone()[0]
                            or 0
                        )
                        prog = round(min(100.0, (total_sec / item_dur) * 100.0), 1)
                        comp = 1 if prog >= 85.0 else 0
                        conn.execute(
                            "UPDATE consumption_events SET progress_percent = ?, is_completed = ? WHERE id = ?",
                            (prog, comp, events[-1]["id"]),
                        )

        total_seconds = int(
            conn.execute(
                "SELECT COALESCE(SUM(duration_seconds), 0) FROM consumption_events WHERE media_item_id = ?",
                (item_id,),
            ).fetchone()[0]
            or 0
        )
        return {
            "status": "updated",
            "id": item_id,
            "include_in_dna": include_in_dna,
            "updated_events": updated_events,
            "total_seconds": total_seconds,
        }


@router.delete("/items/{item_id}", dependencies=[Depends(_require_local)])
def delete_media_item(item_id: int) -> dict:
    with db_session() as conn:
        exists = conn.execute("SELECT id FROM media_items WHERE id = ?", (item_id,)).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail="Eintrag nicht gefunden.")
        ev_del = conn.execute("DELETE FROM consumption_events WHERE media_item_id = ?", (item_id,)).rowcount
        conn.execute("DELETE FROM media_items WHERE id = ?", (item_id,))
    return {"status": "deleted", "id": item_id, "deleted_events": ev_del}


@router.get("/backup/status", dependencies=[Depends(_require_local)])
def backup_status() -> dict:
    return get_backup_status()


@router.post("/backup/run", dependencies=[Depends(_require_local)])
def backup_run() -> dict:
    try:
        return run_sqlite_backup(force=True)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Backup fehlgeschlagen: {exc}") from exc


@router.get("/export/json", dependencies=[Depends(_require_local)])
def export_json() -> Response:
    stamp = datetime.now().strftime("%Y-%m-%d")
    content = export_all_json()
    return Response(
        content=content,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="media_dna_export_{stamp}.json"'},
    )


@router.get("/export/csv", dependencies=[Depends(_require_local)])
def export_csv() -> Response:
    stamp = datetime.now().strftime("%Y-%m-%d")
    content = export_all_csv()
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="media_dna_export_{stamp}.csv"'},
    )