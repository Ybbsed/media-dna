from __future__ import annotations

import csv
import io
import json
import logging
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import get_settings
from app.db.database import db_session

logger = logging.getLogger("media_dna.backup")


def _drive_available(target_dir: Path) -> bool:
    drive = target_dir.drive
    if drive:
        return Path(f"{drive}\\").exists()
    return True


def run_sqlite_backup(force: bool = False) -> dict[str, Any]:
    settings = get_settings()
    src_path = settings.resolved_db_path
    backup_dir = settings.resolved_backup_dir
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


def _db_stats() -> dict[str, Any]:
    settings = get_settings()
    db_path = settings.resolved_db_path
    size_mb = round(db_path.stat().st_size / (1024 * 1024), 2) if db_path.exists() else 0.0
    media_items = 0
    events = 0
    try:
        with db_session() as conn:
            media_items = int(conn.execute("SELECT COUNT(*) FROM media_items").fetchone()[0] or 0)
            events = int(conn.execute("SELECT COUNT(*) FROM consumption_events").fetchone()[0] or 0)
    except Exception:
        pass
    return {
        "path": str(db_path),
        "size_mb": size_mb,
        "media_items": media_items,
        "events": events,
    }


def get_backup_status() -> dict[str, Any]:
    settings = get_settings()
    backup_dir = settings.resolved_backup_dir
    db_info = _db_stats()

    if not _drive_available(backup_dir) or not backup_dir.exists():
        return {
            "available": _drive_available(backup_dir),
            "backup_dir": str(backup_dir),
            "count": 0,
            "latest": None,
            "db": db_info,
        }

    files = sorted(backup_dir.glob("media_dna_*.db"), key=lambda p: p.stat().st_mtime, reverse=True)
    latest = None
    if files:
        f = files[0]
        st = f.stat()
        mtime = datetime.fromtimestamp(st.st_mtime, tz=timezone.utc)
        age_hours = round(max(0.0, (datetime.now(timezone.utc) - mtime).total_seconds() / 3600.0), 1)
        latest = {
            "filename": f.name,
            "path": str(f),
            "size_mb": round(st.st_size / (1024 * 1024), 2),
            "modified_at": mtime.isoformat(),
            "age_hours": age_hours,
        }
    return {
        "available": True,
        "backup_dir": str(backup_dir),
        "count": len(files),
        "latest": latest,
        "db": db_info,
    }


def export_all_json() -> str:
    with db_session() as conn:
        items = [dict(r) for r in conn.execute("SELECT * FROM media_items ORDER BY id ASC").fetchall()]
        events = [dict(r) for r in conn.execute("SELECT * FROM consumption_events ORDER BY started_at DESC, id DESC").fetchall()]

    for it in items:
        for col in ("genres_json", "tags_json", "metadata_json"):
            try:
                it[col.replace("_json", "")] = json.loads(it.pop(col) or ("{}" if col == "metadata_json" else "[]"))
            except ValueError:
                it[col.replace("_json", "")] = {} if col == "metadata_json" else []
        it["include_in_dna"] = bool(it.get("include_in_dna", 1))

    payload = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "version": "0.5.0",
        "counts": {"media_items": len(items), "consumption_events": len(events)},
        "media_items": items,
        "consumption_events": events,
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def export_all_csv() -> str:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT
                ce.id AS event_id,
                mi.id AS media_item_id,
                mi.media_type,
                mi.source,
                mi.title,
                COALESCE(mi.creator, '') AS creator,
                ce.started_at,
                COALESCE(ce.ended_at, '') AS ended_at,
                COALESCE(ce.duration_seconds, 0) AS duration_seconds,
                ce.progress_percent,
                COALESCE(ce.is_completed, 0) AS is_completed,
                COALESCE(mi.include_in_dna, 1) AS include_in_dna
            FROM consumption_events ce
            JOIN media_items mi ON mi.id = ce.media_item_id
            ORDER BY COALESCE(ce.ended_at, ce.started_at) DESC, ce.id DESC
            """
        ).fetchall()

    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.writer(buf, delimiter=";")
    writer.writerow([
        "event_id",
        "media_item_id",
        "media_type",
        "source",
        "title",
        "creator",
        "started_at",
        "ended_at",
        "duration_seconds",
        "duration_minutes",
        "progress_percent",
        "is_completed",
        "include_in_dna",
    ])
    for r in rows:
        dur_sec = int(r["duration_seconds"] or 0)
        writer.writerow([
            r["event_id"],
            r["media_item_id"],
            r["media_type"],
            r["source"],
            r["title"],
            r["creator"],
            r["started_at"],
            r["ended_at"],
            dur_sec,
            round(dur_sec / 60.0, 2),
            "" if r["progress_percent"] is None else r["progress_percent"],
            int(r["is_completed"] or 0),
            int(r["include_in_dna"] or 0),
        ])
    return buf.getvalue()