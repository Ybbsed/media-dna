from __future__ import annotations

import logging
import os
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any

from app.config import get_settings

logger = logging.getLogger("media_dna.backup")


def _drive_available(target_dir: Path) -> bool:
    drive = target_dir.drive
    if drive:
        return Path(f"{drive}\\").exists()
    return True


def run_sqlite_backup(force: bool = False) -> dict[str, Any]:
    settings = get_settings()
    src_path = settings.resolved_db_path
    backup_dir = Path(os.path.expandvars(settings.backup_dir))
    keep_count = max(1, int(settings.backup_keep_count))

    if not src_path.exists():
        return {"status": "skipped", "reason": "Datenbank existiert noch nicht.", "path": None}

    if not _drive_available(backup_dir):
        logger.warning("Backup uebersprungen: Laufwerk fuer %s ist nicht verfuegbar.", backup_dir)
        return {"status": "skipped", "reason": f"Ziel-Laufwerk ({backup_dir}) nicht erreichbar.", "path": None}

    backup_dir.mkdir(parents=True, exist_ok=True)
    today_name = f"media_dna_{datetime.now().strftime('%Y-%m-%d')}.db"
    target_path = backup_dir / today_name

    if target_path.exists() and not force:
        return {
            "status": "up_to_date",
            "path": str(target_path),
            "size_mb": round(target_path.stat().st_size / (1024 * 1024), 2),
        }

    tmp_path = backup_dir / f".{today_name}.tmp"
    try:
        src_conn = sqlite3.connect(str(src_path), timeout=15.0)
        dst_conn = sqlite3.connect(str(tmp_path))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()

        os.replace(tmp_path, target_path)
    except Exception:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except Exception:
                pass
        raise

    # Alte Backups rotieren (neueste N behalten)
    existing = sorted(backup_dir.glob("media_dna_*.db"), key=lambda p: p.name, reverse=True)
    removed = 0
    for old_file in existing[keep_count:]:
        try:
            old_file.unlink()
            removed += 1
        except Exception:
            pass

    size_mb = round(target_path.stat().st_size / (1024 * 1024), 2)
    logger.info("SQLite-Backup erstellt: %s (%.2f MB, %d alte geloescht)", target_path, size_mb, removed)
    return {
        "status": "created",
        "path": str(target_path),
        "size_mb": size_mb,
        "pruned": removed,
        "total_backups": min(len(existing), keep_count),
    }


def get_backup_status() -> dict[str, Any]:
    settings = get_settings()
    backup_dir = Path(os.path.expandvars(settings.backup_dir))
    if not _drive_available(backup_dir) or not backup_dir.exists():
        return {"available": _drive_available(backup_dir), "backup_dir": str(backup_dir), "count": 0, "latest": None}

    files = sorted(backup_dir.glob("media_dna_*.db"), key=lambda p: p.name, reverse=True)
    latest = None
    if files:
        f = files[0]
        latest = {
            "filename": f.name,
            "path": str(f),
            "size_mb": round(f.stat().st_size / (1024 * 1024), 2),
        }
    return {"available": True, "backup_dir": str(backup_dir), "count": len(files), "latest": latest}