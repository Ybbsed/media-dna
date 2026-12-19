from __future__ import annotations

import asyncio
from pathlib import Path
from pydantic import BaseModel
from fastapi import APIRouter, HTTPException, Query, Request

from app.collectors.discord_import import get_discord_stats, import_discord_package
from app.config import get_settings
from app.db.database import db_session

router = APIRouter(prefix="/api/discord", tags=["discord"])


class DiscordImportRequest(BaseModel):
    zip_path: str | None = None


@router.get("/stats")
def discord_stats(
    year: int | None = Query(default=None, ge=2015, le=2100),
    scope: str = Query(default="all"),
) -> dict:
    if scope not in {"all", "servers", "dms"}:
        raise HTTPException(status_code=400, detail="scope muss 'all', 'servers' oder 'dms' sein.")
    with db_session() as conn:
        return get_discord_stats(conn, year=year, scope=scope)


@router.post("/import")
def discord_import_path(payload: DiscordImportRequest | None = None) -> dict:
    settings = get_settings()
    raw_path = (payload.zip_path.strip() if payload and payload.zip_path else "")
    target = Path(raw_path) if raw_path else (settings.data_dir / "discord-package.zip")
    try:
        return import_discord_package(target)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Discord-Import fehlgeschlagen: {exc}") from exc


@router.post("/import-upload")
async def discord_import_upload(request: Request) -> dict:
    settings = get_settings()
    dest = settings.data_dir / "discord-package.zip"
    written = 0
    try:
        with open(dest, "wb") as fp:
            async for chunk in request.stream():
                if chunk:
                    await asyncio.to_thread(fp.write, chunk)
                    written += len(chunk)
        if written == 0:
            raise HTTPException(status_code=400, detail="Leere Datei hochgeladen.")
        return await asyncio.to_thread(import_discord_package, dest)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Discord-Upload/Import fehlgeschlagen: {exc}") from exc