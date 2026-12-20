from __future__ import annotations

import sqlite3

import pytest

from app import config as app_config


@pytest.fixture()
def db(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "t.db"))
    monkeypatch.setattr(app_config, "BASE_DIR", tmp_path)
    monkeypatch.setitem(app_config.Settings.model_config, "env_file", str(tmp_path / "none.env"))
    app_config.get_settings.cache_clear()
    from app.db.database import db_session, init_db

    init_db()
    yield db_session
    app_config.get_settings.cache_clear()


def test_relative_backup_dir_is_resolved_against_project_not_cwd(tmp_path, monkeypatch):
    monkeypatch.setattr(app_config, "BASE_DIR", tmp_path)
    monkeypatch.setenv("BACKUP_DIR", "data/backups")
    app_config.get_settings.cache_clear()
    monkeypatch.chdir(tmp_path.parent)  # Arbeitsverzeichnis != Projektordner
    assert app_config.get_settings().resolved_backup_dir == tmp_path / "data" / "backups"
    app_config.get_settings.cache_clear()


def test_chat_sql_cannot_read_oauth_tokens(db):
    from app.services.chat_engine import _run_readonly_sql

    with db() as conn:
        conn.execute("INSERT INTO collector_state (collector_name, cursor_json) VALUES ('spotify', '{\"refresh_token\": \"geheim\"}')")
        conn.execute("INSERT INTO media_items (media_type, source, external_id, title) VALUES ('game','steam','1','Portal')")

    ok = _run_readonly_sql("SELECT title FROM media_items")
    assert ok.get("rows") == [{"title": "Portal"}]

    for q in ("SELECT cursor_json FROM collector_state",
              "SELECT * FROM (SELECT * FROM collector_state)",
              "WITH x AS (SELECT cursor_json FROM collector_state) SELECT * FROM x"):
        res = _run_readonly_sql(q)
        assert "rows" not in res and "geheim" not in str(res), q


def test_takeout_assumed_duration_does_not_count_as_watched(db, monkeypatch):
    import app.api.ingest as ing
    from app.schemas.models import YouTubeIngestPayload

    monkeypatch.setattr(ing, "_fetch_oembed_meta", lambda _vid: (None, None))

    def send(watched, started):
        p = YouTubeIngestPayload(video_id="abcdefghijk", title="V", channel="K", watched_seconds=watched,
                                 duration_seconds=300, started_at=started, ended_at=started)
        ing.ingest_youtube_event(p, x_local_token="changeme-local-token")

    send(15, "2026-12-01T10:00:00Z")
    with db() as conn:
        iid = conn.execute("SELECT id FROM media_items").fetchone()[0]
        conn.execute(
            "INSERT INTO consumption_events (media_item_id, source, started_at, duration_seconds, event_hash, raw_meta_json)"
            " VALUES (?, 'youtube', '2026-11-01T10:00:00Z', 300, 'tk', '{\"kind\": \"google_takeout\", \"duration_known\": false}')",
            (iid,),
        )
    send(15, "2026-12-19T15:00:00Z")
    with db() as conn:
        row = conn.execute("SELECT progress_percent, is_completed FROM consumption_events WHERE started_at = '2026-12-19T15:00:00Z'").fetchone()
    assert row["progress_percent"] == 10.0 and row["is_completed"] == 0  # (15 + 15) / 300


def test_search_treats_percent_and_underscore_literally(db):
    from app.db.repository import get_overview_stats

    with db() as conn:
        for i, title in enumerate(["100% Orange Juice", "Portal 2", "snake_case"]):
            conn.execute("INSERT INTO media_items (media_type, source, external_id, title) VALUES ('game','steam',?,?)", (str(i), title))
            conn.execute("INSERT INTO consumption_events (media_item_id, source, started_at, duration_seconds, event_hash) VALUES (?, 'steam', '2999-01-01T00:00:00Z', 60, ?)", (i + 1, f"h{i}"))
        for q, expected in (("%", {"100% Orange Juice"}), ("_", {"snake_case"}), ("portal", {"Portal 2"})):
            titles = {i.title for i in get_overview_stats(conn, days=0, search=q).recent_items}
            assert titles == expected, q


def test_normalized_event_has_no_live_fields():
    from app.schemas.models import NormalizedEvent

    assert "also_playing" not in NormalizedEvent.model_fields
