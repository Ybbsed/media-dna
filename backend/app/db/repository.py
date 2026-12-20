from __future__ import annotations

import json
import re
import sqlite3
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from app.schemas.models import (
    CollectorStatus,
    DailyActivityPoint,
    HeatmapCell,
    LiveNowInfo,
    MediaTypeBreakdown,
    NormalizedEvent,
    NormalizedMediaItem,
    OverviewKpis,
    OverviewResponse,
    RecentItemStat,
    TagStat,
)

ALL_MEDIA_TYPES = ("game", "youtube", "youtube_short", "series", "movie", "music", "live_tv", "twitch")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_local_dt(iso_str: str) -> datetime | None:
    try:
        s = str(iso_str).strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone()
    except Exception:
        return None


def _pct_delta(current: float, previous: float) -> float | None:
    if previous <= 0:
        return None
    return round(((current - previous) / previous) * 100.0, 1)



def _norm_music_title(raw: str) -> str:
    s = (raw or "").strip().lower()
    cleaned = re.sub(r"\s*[\(\[].*?[\)\]]\s*", " ", s)
    cleaned = re.sub(r"\s+-\s+(?:remaster|radio|single|album|live|edit|version|mix|full\s+length|feat\.?).*$", "", cleaned)
    cleaned = re.sub(r"[^a-z0-9????]+", " ", cleaned).strip()
    return cleaned or re.sub(r"[^a-z0-9????]+", " ", s).strip()


def get_media_item(conn: sqlite3.Connection, source: str, external_id: str) -> dict[str, Any] | None:
    row = conn.execute(
        "SELECT * FROM media_items WHERE source = ? AND external_id = ?",
        (source, external_id),
    ).fetchone()
    return dict(row) if row else None


def upsert_media_item(conn: sqlite3.Connection, item: NormalizedMediaItem) -> int:
    existing = get_media_item(conn, item.source, item.external_id)
    now = utc_now_iso()

    if existing:
        old_genres = json.loads(existing["genres_json"] or "[]")
        old_tags = json.loads(existing["tags_json"] or "[]")
        old_meta = json.loads(existing["metadata_json"] or "{}")

        merged_genres = item.genres if item.genres else old_genres
        merged_tags = item.tags if item.tags else old_tags
        merged_meta = {**old_meta, **item.metadata}

        conn.execute(
            """
            UPDATE media_items
            SET media_type = ?,
                title = ?,
                creator = COALESCE(?, creator),
                release_date = COALESCE(?, release_date),
                genres_json = ?,
                tags_json = ?,
                metadata_json = ?,
                cover_url = COALESCE(?, cover_url),
                include_in_dna = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (
                item.media_type,
                item.title,
                item.creator,
                item.release_date,
                json.dumps(merged_genres, ensure_ascii=False),
                json.dumps(merged_tags, ensure_ascii=False),
                json.dumps(merged_meta, ensure_ascii=False),
                item.cover_url,
                1 if item.include_in_dna else 0,
                now,
                existing["id"],
            ),
        )
        return int(existing["id"])

    cur = conn.execute(
        """
        INSERT INTO media_items (
            media_type, source, external_id, title, creator, release_date,
            genres_json, tags_json, metadata_json, cover_url, include_in_dna,
            created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            item.media_type,
            item.source,
            item.external_id,
            item.title,
            item.creator,
            item.release_date,
            json.dumps(item.genres, ensure_ascii=False),
            json.dumps(item.tags, ensure_ascii=False),
            json.dumps(item.metadata, ensure_ascii=False),
            item.cover_url,
            1 if item.include_in_dna else 0,
            now,
            now,
        ),
    )
    return int(cur.lastrowid)


def insert_event(conn: sqlite3.Connection, media_item_id: int, ev: NormalizedEvent) -> bool:
    existing = conn.execute(
        "SELECT id, duration_seconds, progress_percent, is_completed, started_at FROM consumption_events WHERE event_hash = ?",
        (ev.event_hash,),
    ).fetchone()

    if existing:
        old_dur = int(existing["duration_seconds"] or 0)
        old_prog = existing["progress_percent"]
        old_comp = int(existing["is_completed"] or 0)

        new_dur = max(old_dur, ev.duration_seconds)
        if old_prog is None:
            new_prog = ev.progress_percent
        elif ev.progress_percent is None:
            new_prog = old_prog
        else:
            new_prog = max(float(old_prog), float(ev.progress_percent))
        new_comp = max(old_comp, 1 if ev.is_completed else 0)
        new_started = ev.started_at if ev.raw_meta.get("bulk_import") else max(str(existing["started_at"]), ev.started_at)

        if (
            new_dur != old_dur
            or new_prog != old_prog
            or new_comp != old_comp
            or new_started != str(existing["started_at"])
        ):
            conn.execute(
                """
                UPDATE consumption_events
                SET started_at = ?,
                    ended_at = COALESCE(?, ended_at),
                    duration_seconds = ?,
                    progress_percent = ?,
                    is_completed = ?,
                    raw_meta_json = ?
                WHERE id = ?
                """,
                (
                    new_started,
                    ev.ended_at,
                    new_dur,
                    new_prog,
                    new_comp,
                    json.dumps(ev.raw_meta, ensure_ascii=False),
                    existing["id"],
                ),
            )
        return False

    # Cross-Source Musik-Deduplizierung (Spotify vs. ListenBrainz innerhalb +-5 Min)
    if ev.source in ("spotify", "listenbrainz"):
        row_item = conn.execute(
            "SELECT media_type, title FROM media_items WHERE id = ?",
            (media_item_id,),
        ).fetchone()
        if row_item and row_item["media_type"] == "music":
            other_src = "spotify" if ev.source == "listenbrainz" else "listenbrainz"
            norm_title = _norm_music_title(str(row_item["title"] or ""))
            if norm_title:
                candidates = conn.execute(
                    """
                    SELECT e.id, m.title
                    FROM consumption_events e
                    JOIN media_items m ON m.id = e.media_item_id
                    WHERE e.source = ?
                      AND m.media_type = 'music'
                      AND ABS(strftime('%s', e.started_at) - strftime('%s', ?)) <= 300
                    """,
                    (other_src, ev.started_at),
                ).fetchall()
                matched_ids = [
                    int(c["id"])
                    for c in candidates
                    if _norm_music_title(str(c["title"] or "")) == norm_title
                ]
                if matched_ids:
                    if ev.source == "listenbrainz":
                        return False
                    placeholders = ",".join("?" for _ in matched_ids)
                    conn.execute(f"DELETE FROM consumption_events WHERE id IN ({placeholders})", tuple(matched_ids))

    cur = conn.execute(
        """
        INSERT INTO consumption_events (
            media_item_id, source, started_at, ended_at,
            duration_seconds, progress_percent, is_completed,
            event_hash, raw_meta_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            media_item_id,
            ev.source,
            ev.started_at,
            ev.ended_at,
            ev.duration_seconds,
            ev.progress_percent,
            1 if ev.is_completed else 0,
            ev.event_hash,
            json.dumps(ev.raw_meta, ensure_ascii=False),
        ),
    )
    return cur.rowcount > 0


def prune_low_progress_vod(conn: sqlite3.Connection, min_progress_percent: float = 25.0) -> int:
    cur = conn.execute(
        """
        DELETE FROM consumption_events
        WHERE id IN (
            SELECT e.id
            FROM consumption_events e
            JOIN media_items m ON m.id = e.media_item_id
            WHERE m.source IN ('ynotv', 'stremio')
              AND m.media_type IN ('movie', 'series')
              AND e.is_completed = 0
              AND (
                  (e.progress_percent IS NOT NULL AND e.progress_percent < ?)
                  OR (e.progress_percent IS NULL AND e.duration_seconds < 600)
              )
        )
        """,
        (min_progress_percent,),
    )
    deleted_events = cur.rowcount or 0
    conn.execute(
        """
        DELETE FROM media_items
        WHERE source IN ('ynotv', 'stremio')
          AND media_type IN ('movie', 'series')
          AND NOT EXISTS (
              SELECT 1 FROM consumption_events e WHERE e.media_item_id = media_items.id
          )
        """
    )
    return deleted_events


def ensure_default_collectors(conn: sqlite3.Connection) -> None:
    for name in ("steam", "ynotv", "spotify", "listenbrainz"):
        conn.execute(
            "INSERT OR IGNORE INTO collector_state (collector_name, status) VALUES (?, 'idle')",
            (name,),
        )


def get_collector_cursor(conn: sqlite3.Connection, collector_name: str) -> dict[str, Any]:
    row = conn.execute(
        "SELECT cursor_json FROM collector_state WHERE collector_name = ?",
        (collector_name,),
    ).fetchone()
    if not row or not row["cursor_json"]:
        return {}
    try:
        data = json.loads(row["cursor_json"])
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def set_collector_cursor(conn: sqlite3.Connection, collector_name: str, cursor: dict[str, Any]) -> None:
    raw = json.dumps(cursor, ensure_ascii=False)
    conn.execute(
        """
        INSERT INTO collector_state (collector_name, cursor_json, status)
        VALUES (?, ?, 'idle')
        ON CONFLICT(collector_name) DO UPDATE SET cursor_json = excluded.cursor_json
        """,
        (collector_name, raw),
    )


def set_collector_state(
    conn: sqlite3.Connection,
    collector_name: str,
    status: str,
    last_error: str | None = None,
    mark_success: bool = False,
) -> None:
    now = utc_now_iso()
    existing = conn.execute(
        "SELECT collector_name, last_success_at FROM collector_state WHERE collector_name = ?",
        (collector_name,),
    ).fetchone()
    last_success = now if mark_success else (existing["last_success_at"] if existing else None)

    conn.execute(
        """
        INSERT INTO collector_state (collector_name, last_run_at, last_success_at, status, last_error)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(collector_name) DO UPDATE SET
            last_run_at = excluded.last_run_at,
            last_success_at = COALESCE(excluded.last_success_at, collector_state.last_success_at),
            status = excluded.status,
            last_error = excluded.last_error
        """,
        (collector_name, now, last_success, status, last_error),
    )


def list_collectors(conn: sqlite3.Connection) -> list[CollectorStatus]:
    rows = conn.execute(
        "SELECT collector_name, status, last_run_at, last_success_at, last_error FROM collector_state ORDER BY collector_name"
    ).fetchall()
    return [CollectorStatus(**dict(r)) for r in rows]


def _calculate_streak(conn: sqlite3.Connection, media_type: str | None = None) -> int:
    today = datetime.now(timezone.utc).date()
    cutoff = (today - timedelta(days=365)).strftime("%Y-%m-%d")
    if media_type:
        rows = conn.execute(
            """
            SELECT DISTINCT substr(e.started_at, 1, 10) AS day
            FROM consumption_events e
            JOIN media_items m ON m.id = e.media_item_id
            WHERE substr(e.started_at, 1, 10) >= ? AND m.media_type = ?
            ORDER BY day DESC
            """,
            (cutoff, media_type),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT DISTINCT substr(started_at, 1, 10) AS day
            FROM consumption_events
            WHERE substr(started_at, 1, 10) >= ?
            ORDER BY day DESC
            """,
            (cutoff,),
        ).fetchall()

    active_days = {r["day"] for r in rows}
    if not active_days:
        return 0

    cursor = today
    if cursor.strftime("%Y-%m-%d") not in active_days:
        cursor = today - timedelta(days=1)
        if cursor.strftime("%Y-%m-%d") not in active_days:
            return 0

    streak = 0
    while cursor.strftime("%Y-%m-%d") in active_days:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def get_overview_stats(
    conn: sqlite3.Connection,
    days: int = 30,
    live_now: LiveNowInfo | None = None,
    media_type: str | None = None,
    search: str | None = None,
    limit: int = 25,
) -> OverviewResponse:
    now_utc = datetime.now(timezone.utc)
    base_conditions: list[str] = []
    base_params: list[Any] = []

    if media_type:
        base_conditions.append("m.media_type = ?")
        base_params.append(media_type)

    q_clean = (search or "").strip().lower()
    if q_clean:
        escaped = q_clean.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like_pat = f"%{escaped}%"
        base_conditions.append(
            "(LOWER(m.title) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(m.creator, '')) LIKE ? ESCAPE '\\')"
        )
        base_params.extend([like_pat, like_pat])

    conditions = list(base_conditions)
    params = list(base_params)
    cutoff_iso: str | None = None

    if days > 0:
        cutoff_iso = (now_utc - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")
        conditions.append("e.started_at >= ?")
        params.append(cutoff_iso)

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    rows = conn.execute(
        f"""
        SELECT
            e.id AS event_id,
            e.started_at,
            e.duration_seconds,
            e.progress_percent,
            m.id AS item_id,
            m.media_type,
            m.source,
            m.title,
            m.creator,
            m.cover_url,
            m.genres_json,
            m.tags_json,
            m.metadata_json,
            m.include_in_dna
        FROM consumption_events e
        JOIN media_items m ON m.id = e.media_item_id
        {where_clause}
        ORDER BY e.started_at DESC
        """,
        tuple(params),
    ).fetchall()

    all_time_rows = conn.execute(
        "SELECT media_item_id, SUM(duration_seconds) AS total_sec FROM consumption_events GROUP BY media_item_id"
    ).fetchall()
    all_time_sec_by_item = {int(r["media_item_id"]): int(r["total_sec"] or 0) for r in all_time_rows}

    total_seconds = 0
    active_dates: set[str] = set()
    unique_item_ids: set[int] = set()
    type_seconds: dict[str, int] = defaultdict(int)
    type_items: dict[str, set[int]] = defaultdict(set)
    daily_map: dict[str, dict[str, float]] = defaultdict(lambda: {t: 0.0 for t in ALL_MEDIA_TYPES})
    item_agg: dict[int, dict[str, Any]] = {}
    tag_weights: dict[str, float] = defaultdict(float)
    tag_sources: dict[str, set[str]] = defaultdict(set)

    # 24x7 Heatmap (lokale Zeit)
    hm_sec: dict[tuple[int, int], int] = defaultdict(int)
    hm_events: dict[tuple[int, int], int] = defaultdict(int)
    hm_type_sec: dict[tuple[int, int], dict[str, int]] = defaultdict(lambda: defaultdict(int))

    for r in rows:
        sec = int(r["duration_seconds"] or 0)
        hours = sec / 3600.0
        mtype = r["media_type"]
        item_id = int(r["item_id"])
        day_str = str(r["started_at"])[:10]

        total_seconds += sec
        active_dates.add(day_str)
        unique_item_ids.add(item_id)
        type_seconds[mtype] += sec
        type_items[mtype].add(item_id)
        daily_map[day_str][mtype] = daily_map[day_str].get(mtype, 0.0) + hours

        dt_local = _parse_local_dt(str(r["started_at"]))
        if dt_local:
            cell_key = (dt_local.weekday(), dt_local.hour)
            hm_sec[cell_key] += sec
            hm_events[cell_key] += 1
            hm_type_sec[cell_key][mtype] += max(sec, 60)

        if item_id not in item_agg:
            genres = json.loads(r["genres_json"] or "[]")
            tags = json.loads(r["tags_json"] or "[]")
            meta = json.loads(r["metadata_json"] or "{}")
            combined_tags = list(dict.fromkeys([*tags, *genres]))
            item_agg[item_id] = {
                "id": item_id,
                "media_type": mtype,
                "source": r["source"],
                "title": r["title"],
                "creator": r["creator"],
                "cover_url": r["cover_url"],
                "last_consumed_at": r["started_at"],
                "sec_in_range": 0,
                "event_count": 0,
                "progress_percent": r["progress_percent"] if r["progress_percent"] is not None else meta.get("achievement_percent"),
                "tags": combined_tags,
                "meta": meta,
                "include_in_dna": bool(r["include_in_dna"]),
            }

        agg = item_agg[item_id]
        agg["sec_in_range"] += sec
        agg["event_count"] += 1
        if r["started_at"] > agg["last_consumed_at"]:
            agg["last_consumed_at"] = r["started_at"]

    # Perioden-Deltas vs. direkt vorherige Periode [now - 2*days, now - days)
    total_hours_delta_pct: float | None = None
    active_days_delta: int | None = None
    unique_titles_delta_pct: float | None = None
    total_events_delta_pct: float | None = None

    if days > 0 and cutoff_iso is not None:
        prev_cutoff_iso = (now_utc - timedelta(days=days * 2)).strftime("%Y-%m-%dT%H:%M:%SZ")
        prev_conds = [*base_conditions, "e.started_at >= ?", "e.started_at < ?"]
        prev_params = [*base_params, prev_cutoff_iso, cutoff_iso]
        prev_row = conn.execute(
            f"""
            SELECT
                COALESCE(SUM(e.duration_seconds), 0) AS total_sec,
                COUNT(*) AS total_events,
                COUNT(DISTINCT m.id) AS unique_titles,
                COUNT(DISTINCT substr(e.started_at, 1, 10)) AS active_days
            FROM consumption_events e
            JOIN media_items m ON m.id = e.media_item_id
            WHERE {' AND '.join(prev_conds)}
            """,
            tuple(prev_params),
        ).fetchone()
        if prev_row and int(prev_row["total_events"] or 0) > 0:
            prev_sec = int(prev_row["total_sec"] or 0)
            prev_events = int(prev_row["total_events"] or 0)
            prev_titles = int(prev_row["unique_titles"] or 0)
            prev_days = int(prev_row["active_days"] or 0)
            total_hours_delta_pct = _pct_delta(total_seconds / 3600.0, prev_sec / 3600.0)
            active_days_delta = len(active_dates) - prev_days
            unique_titles_delta_pct = _pct_delta(float(len(unique_item_ids)), float(prev_titles))
            total_events_delta_pct = _pct_delta(float(len(rows)), float(prev_events))

    for agg in item_agg.values():
        if not agg["include_in_dna"] and media_type != "youtube_short":
            continue
        weight = max(agg["sec_in_range"] / 3600.0, agg["event_count"] * 0.25)
        for t in agg["tags"]:
            if not t:
                continue
            tag_weights[t] += weight
            tag_sources[t].add(agg["source"])

    total_hours = round(total_seconds / 3600.0, 1)

    by_media_type: list[MediaTypeBreakdown] = []
    for mtype, item_set in type_items.items():
        hrs = round(type_seconds[mtype] / 3600.0, 4)
        share = round((type_seconds[mtype] / total_seconds) * 100.0, 1) if total_seconds > 0 else 0.0
        by_media_type.append(
            MediaTypeBreakdown(
                media_type=mtype,  # type: ignore[arg-type]
                hours=hrs,
                share_percent=share,
                titles_count=len(item_set),
            )
        )
    by_media_type.sort(key=lambda x: (x.hours, x.titles_count), reverse=True)

    daily_activity: list[DailyActivityPoint] = []
    if days > 0:
        start_day = (now_utc - timedelta(days=days - 1)).date()
        for offset in range(days):
            d_str = (start_day + timedelta(days=offset)).strftime("%Y-%m-%d")
            bd = {k: round(v, 3) for k, v in daily_map.get(d_str, {t: 0.0 for t in ALL_MEDIA_TYPES}).items()}
            daily_activity.append(
                DailyActivityPoint(
                    date=d_str,
                    total_hours=round(sum(bd.values()), 3),
                    breakdown=bd,
                )
            )
    else:
        for d_str in sorted(daily_map.keys())[-180:]:
            bd = {k: round(v, 3) for k, v in daily_map[d_str].items()}
            daily_activity.append(
                DailyActivityPoint(
                    date=d_str,
                    total_hours=round(sum(bd.values()), 3),
                    breakdown=bd,
                )
            )

    hourly_heatmap: list[HeatmapCell] = []
    for (wd, hr), ev_count in sorted(hm_events.items()):
        type_map = hm_type_sec[(wd, hr)]
        top_mtype = max(type_map.items(), key=lambda kv: kv[1])[0] if type_map else None
        hourly_heatmap.append(
            HeatmapCell(
                weekday=wd,
                hour=hr,
                hours=round(hm_sec[(wd, hr)] / 3600.0, 3),
                events=ev_count,
                top_media_type=top_mtype,  # type: ignore[arg-type]
            )
        )

    top_tags = [
        TagStat(tag=tag, weight=round(w, 1), sources=sorted(tag_sources[tag]))
        for tag, w in sorted(tag_weights.items(), key=lambda kv: kv[1], reverse=True)[:18]
    ]

    recent_sorted = sorted(item_agg.values(), key=lambda x: x["last_consumed_at"], reverse=True)
    if limit > 0:
        recent_sorted = recent_sorted[:limit]

    recent_items: list[RecentItemStat] = []
    for agg in recent_sorted:
        meta_playtime_hrs = float(agg["meta"].get("playtime_forever_min", 0)) / 60.0
        event_all_time_hrs = all_time_sec_by_item.get(agg["id"], 0) / 3600.0
        recent_items.append(
            RecentItemStat(
                id=agg["id"],
                media_type=agg["media_type"],
                source=agg["source"],
                title=agg["title"],
                creator=agg["creator"],
                cover_url=agg["cover_url"],
                last_consumed_at=agg["last_consumed_at"],
                duration_hours_in_range=round(agg["sec_in_range"] / 3600.0, 4),
                total_hours_all_time=round(max(meta_playtime_hrs, event_all_time_hrs), 4),
                progress_percent=agg["progress_percent"],
                tags=agg["tags"][:6],
                include_in_dna=agg["include_in_dna"],
            )
        )

    return OverviewResponse(
        range_days=days,
        kpis=OverviewKpis(
            total_hours=total_hours,
            active_days=len(active_dates),
            current_streak_days=_calculate_streak(conn, media_type=media_type),
            unique_titles=len(unique_item_ids),
            total_events=len(rows),
            total_hours_delta_pct=total_hours_delta_pct,
            active_days_delta=active_days_delta,
            unique_titles_delta_pct=unique_titles_delta_pct,
            total_events_delta_pct=total_events_delta_pct,
        ),
        live_now=live_now,
        by_media_type=by_media_type,
        daily_activity=daily_activity,
        hourly_heatmap=hourly_heatmap,
        top_tags=top_tags,
        recent_items=recent_items,
    )