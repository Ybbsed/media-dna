from __future__ import annotations

import asyncio
import zipfile
from pathlib import Path
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.api.settings import _require_local
from app.collectors.discord_import import get_discord_stats, import_discord_package
from app.config import get_settings
from app.db.database import db_session

router = APIRouter(prefix="/api/discord", tags=["discord"])

MAX_DISCORD_UPLOAD_BYTES = 512 * 1024 * 1024  # 512 MB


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


@router.post("/import", dependencies=[Depends(_require_local)])
def discord_import_path(payload: DiscordImportRequest | None = None) -> dict:
    settings = get_settings()
    allowed_dir = settings.data_dir.resolve()
    raw_path = payload.zip_path.strip() if payload and payload.zip_path else ""
    if raw_path:
        candidate = Path(raw_path)
        target = candidate.resolve() if candidate.is_absolute() else (allowed_dir / candidate).resolve()
        if not target.is_relative_to(allowed_dir) or target.suffix.lower() != ".zip":
            raise HTTPException(
                status_code=400,
                detail="Nur .zip-Dateien innerhalb des Media-DNA data-Ordners sind erlaubt.",
            )
    else:
        target = allowed_dir / "discord-package.zip"
    try:
        return import_discord_package(target)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Discord-Import fehlgeschlagen: {exc}") from exc


@router.post("/import-upload", dependencies=[Depends(_require_local)])
async def discord_import_upload(request: Request) -> dict:
    settings = get_settings()
    dest = settings.data_dir / "discord-package.zip"
    tmp = settings.data_dir / "discord-package.zip.tmp"
    written = 0
    try:
        with open(tmp, "wb") as fp:
            async for chunk in request.stream():
                if not chunk:
                    continue
                written += len(chunk)
                if written > MAX_DISCORD_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="Datei zu gross (max. 512 MB).")
                await asyncio.to_thread(fp.write, chunk)
        if written == 0:
            raise HTTPException(status_code=400, detail="Leere Datei hochgeladen.")
        if not await asyncio.to_thread(zipfile.is_zipfile, tmp):
            raise HTTPException(status_code=400, detail="Ungueltige ZIP-Datei.")
        tmp.replace(dest)
        return await asyncio.to_thread(import_discord_package, dest)
    except HTTPException:
        tmp.unlink(missing_ok=True)
        raise
    except Exception as exc:
        tmp.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Discord-Upload/Import fehlgeschlagen: {exc}") from exc