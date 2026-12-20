from __future__ import annotations

import logging
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from app.config import get_settings

logger = logging.getLogger("media_dna.db")
SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def _configure_connection(conn: sqlite3.Connection) -> None:
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA busy_timeout = 10000;")


def get_connection() -> sqlite3.Connection:
    settings = get_settings()
    conn = sqlite3.connect(
        str(settings.resolved_db_path),
        timeout=15.0,
        check_same_thread=False,
    )
    _configure_connection(conn)
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_readonly_connection(path: Path) -> sqlite3.Connection:
    """Strikt lesender Zugriff (Phase 2 fuer ynoTV app.db)."""
    uri = f"file:{path.as_posix()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True, timeout=5.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _migrate_media_items_if_needed() -> None:
    """Migriert bestehende DBs verlustfrei auf youtube_short + include_in_dna."""
    settings = get_settings()
    if not settings.resolved_db_path.exists():
        return

    conn = sqlite3.connect(
        str(settings.resolved_db_path),
        timeout=15.0,
        isolation_level=None,
    )
    try:
        row = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='media_items'"
        ).fetchone()
        if not row:
            return

        sql = row[0] or ""
        if "'youtube_short'" in sql and "include_in_dna" in sql:
            return

        cols = {r[1] for r in conn.execute("PRAGMA table_info(media_items)").fetchall()}
        dna_expr = "include_in_dna" if "include_in_dna" in cols else "1"

        conn.execute("PRAGMA foreign_keys = OFF;")
        conn.execute("BEGIN TRANSACTION;")
        conn.execute(
            """
            CREATE TABLE media_items_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                media_type TEXT NOT NULL CHECK (
                    media_type IN ('game', 'movie', 'series', 'music', 'youtube', 'youtube_short', 'live_tv', 'twitch', 'audiobook', 'ebook', 'manga')
                ),
                source TEXT NOT NULL,
                external_id TEXT NOT NULL,
                title TEXT NOT NULL,
                creator TEXT,
                release_date TEXT,
                genres_json TEXT NOT NULL DEFAULT '[]',
                tags_json TEXT NOT NULL DEFAULT '[]',
                metadata_json TEXT NOT NULL DEFAULT '{}',
                cover_url TEXT,
                include_in_dna INTEGER NOT NULL DEFAULT 1 CHECK (include_in_dna IN (0, 1)),
                created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
                updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
                UNIQUE (source, external_id)
            );
            """
        )
        conn.execute(
            f"""
            INSERT INTO media_items_new (
                id, media_type, source, external_id, title, creator, release_date,
                genres_json, tags_json, metadata_json, cover_url, include_in_dna,
                created_at, updated_at
            )
            SELECT
                id, media_type, source, external_id, title, creator, release_date,
                genres_json, tags_json, metadata_json, cover_url, {dna_expr},
                created_at, updated_at
            FROM media_items;
            """
        )
        conn.execute("DROP TABLE media_items;")
        conn.execute("ALTER TABLE media_items_new RENAME TO media_items;")
        conn.execute("COMMIT;")
        conn.execute("PRAGMA foreign_keys = ON;")
        logger.info("Datenbank erfolgreich auf youtube_short + include_in_dna migriert.")
    except Exception:
        try:
            conn.execute("ROLLBACK;")
        except Exception:
            pass
        raise
    finally:
        conn.close()


def init_db() -> None:
    _migrate_media_items_if_needed()
    schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
    with db_session() as conn:
        conn.executescript(schema_sql)


def check_db_health() -> bool:
    try:
        with db_session() as conn:
            conn.execute("SELECT 1;")
        return True
    except Exception:
        return False