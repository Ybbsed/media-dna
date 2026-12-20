from __future__ import annotations

import logging
import os
from urllib.parse import urlsplit
from contextlib import asynccontextmanager
from typing import AsyncIterator

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.discord import router as discord_router
from app.api.dna import router as dna_router
from app.api.ingest import router as ingest_router
from app.api.phase5 import router as phase5_router
from app.api.review import router as review_router
from app.api.settings import router as settings_router
from app.api.spotify_auth import router as spotify_auth_router
from app.api.stats import router as stats_router
from app.collectors.listenbrainz import ListenBrainzCollector, listenbrainz_live_worker
from app.collectors.spotify import (
    SpotifyCollector,
    get_spotify_connection_status,
    spotify_live_worker,
)
from app.collectors.steam import SteamCollector
from app.collectors.regal import RegalCollector
from app.collectors.ynotv_db import YnoTVCollector
from app.collectors.ynotv_ipc import ynotv_ipc_worker
from app.collectors.youtube_enrich import YouTubeEnrichCollector
from app.config import get_settings
from app.db.database import db_session, init_db
from app.db.repository import ensure_default_collectors
from app.services.backup import run_sqlite_backup

logger = logging.getLogger("media_dna")
scheduler = AsyncIOScheduler()


async def _scheduled_steam_sync() -> None:
    settings = get_settings()
    if not (settings.steam_api_key and settings.steam_id_64):
        return
    try:
        res = await SteamCollector().run_sync()
        logger.info("Steam Auto-Sync OK: %s Items, %s Events", res.items_upserted, res.events_inserted)
    except Exception as exc:
        logger.warning("Steam Auto-Sync Fehler: %s", exc)


async def _scheduled_regal_sync() -> None:
    if not get_settings().regal_url.strip():
        return
    try:
        res = await RegalCollector().run_sync()
        logger.info("Regal Auto-Sync OK: %s Items, %s Events", res.items_upserted, res.events_inserted)
    except Exception as exc:
        logger.debug("Regal Auto-Sync uebersprungen: %s", exc)


async def _scheduled_ynotv_sync() -> None:
    if not get_settings().resolved_ynotv_db_path.exists():
        return
    try:
        res = await YnoTVCollector().run_sync()
        logger.info("ynoTV Auto-Sync OK: %s Items, %s Events", res.items_upserted, res.events_inserted)
    except Exception as exc:
        logger.warning("ynoTV Auto-Sync Fehler: %s", exc)


async def _scheduled_spotify_sync() -> None:
    st = get_spotify_connection_status()
    if not (st["configured"] and st["connected"]) or st["quota_exceeded"]:
        return
    try:
        res = await SpotifyCollector().run_sync()
        if res.events_inserted > 0:
            logger.info("Spotify Auto-Sync OK: %s Tracks, %s neue Plays", res.items_upserted, res.events_inserted)
    except Exception as exc:
        logger.warning("Spotify Auto-Sync Fehler: %s", exc)


async def _scheduled_listenbrainz_sync() -> None:
    # Wenn Spotify direkt verbunden ist, pausiert der ListenBrainz-Auto-Sync (vermeidet Duplikate)
    st = get_spotify_connection_status()
    if st["connected"]:
        return
    if not get_settings().listenbrainz_username.strip():
        return
    try:
        res = await ListenBrainzCollector().run_sync()
        logger.info("ListenBrainz Auto-Sync OK: %s Items, %s Events", res.items_upserted, res.events_inserted)
    except Exception as exc:
        logger.warning("ListenBrainz Auto-Sync Fehler: %s", exc)


async def _scheduled_backup() -> None:
    try:
        run_sqlite_backup(force=False)
    except Exception as exc:
        logger.warning("Auto-Backup Fehler: %s", exc)


async def _scheduled_youtube_enrich() -> None:
    if not get_settings().youtube_data_api_key.strip():
        return
    try:
        res = await YouTubeEnrichCollector().run_sync()
        if res.items_upserted > 0:
            logger.info("YouTube Auto-Enrich OK: %s Videos, %s Views", res.items_upserted, res.events_inserted)
    except Exception as exc:
        logger.warning("YouTube Auto-Enrich Fehler: %s", exc)


_LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}
_TOKEN_INGEST_PATHS = {"/api/ingest/youtube", "/api/ingest/twitch"}


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if settings.app_host not in _LOCAL_HOSTS and os.getenv("MEDIA_DNA_ALLOW_NONLOCAL") != "1":
        raise RuntimeError(
            f"Unsicherer APP_HOST={settings.app_host!r}. Media DNA ist fuer Localhost gedacht "
            "(fuer bewusste Freigabe MEDIA_DNA_ALLOW_NONLOCAL=1 setzen)."
        )
    init_db()
    with db_session() as conn:
        ensure_default_collectors(conn)

    ynotv_ipc_worker.start()
    spotify_live_worker.start()
    listenbrainz_live_worker.start()
    scheduler.add_job(_scheduled_steam_sync, "interval", minutes=60, id="steam_sync", replace_existing=True)
    scheduler.add_job(_scheduled_ynotv_sync, "interval", minutes=15, id="ynotv_sync", replace_existing=True)
    scheduler.add_job(_scheduled_regal_sync, "interval", minutes=15, id="regal_sync", replace_existing=True)
    scheduler.add_job(_scheduled_spotify_sync, "interval", minutes=10, id="spotify_sync", replace_existing=True)
    scheduler.add_job(_scheduled_listenbrainz_sync, "interval", minutes=15, id="listenbrainz_sync", replace_existing=True)
    scheduler.add_job(_scheduled_youtube_enrich, "interval", hours=6, id="youtube_enrich", replace_existing=True)
    scheduler.add_job(_scheduled_backup, "interval", hours=6, id="sqlite_backup", replace_existing=True)
    try:
        run_sqlite_backup(force=False)
    except Exception as exc:
        logger.warning("Start-Backup Fehler: %s", exc)
    scheduler.start()
    yield
    scheduler.shutdown(wait=False)
    ynotv_ipc_worker.stop()
    spotify_live_worker.stop()
    listenbrainz_live_worker.stop()


app = FastAPI(title="Media DNA", version="0.5.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8000",
        "http://localhost:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class LocalApiGuardMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http" and scope.get("path", "").startswith("/api/"):
            allow_nonlocal = os.getenv("MEDIA_DNA_ALLOW_NONLOCAL") == "1"
            client = scope.get("client")
            client_host = client[0] if client else ""
            if not allow_nonlocal and client_host not in _LOCAL_HOSTS:
                resp = JSONResponse({"detail": "API ist nur lokal erreichbar."}, status_code=403)
                await resp(scope, receive, send)
                return
            method = scope.get("method", "").upper()
            path = scope.get("path", "")
            if method in {"POST", "PUT", "PATCH", "DELETE"} and path not in _TOKEN_INGEST_PATHS:
                headers = {
                    k.decode("latin-1").lower(): v.decode("latin-1")
                    for k, v in scope.get("headers", [])
                }
                src = headers.get("origin") or headers.get("referer")
                if src and urlsplit(src).hostname not in _LOCAL_HOSTS:
                    resp = JSONResponse({"detail": "Cross-Origin-Anfrage blockiert."}, status_code=403)
                    await resp(scope, receive, send)
                    return
        await self.app(scope, receive, send)


app.add_middleware(LocalApiGuardMiddleware)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "::1", "[::1]"])

app.include_router(stats_router)
app.include_router(ingest_router)
app.include_router(dna_router)
app.include_router(review_router)
app.include_router(discord_router)
app.include_router(spotify_auth_router)
app.include_router(settings_router)
app.include_router(phase5_router)

_dist_dir = get_settings().frontend_dist_dir
if _dist_dir.exists() and (_dist_dir / "index.html").exists():
    app.mount("/", StaticFiles(directory=str(_dist_dir), html=True), name="frontend")