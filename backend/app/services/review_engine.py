from __future__ import annotations

import json
import sqlite3
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

WEEKDAY_LABELS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]


def _parse_local_dt(iso_str: str) -> datetime | None:
    try:
        s = iso_str.strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        return datetime.fromisoformat(s).astimezone()
    except Exception:
        return None


def _longest_streak(day_strings: set[str]) -> int:
    if not day_strings:
        return 0
    ordered = sorted(day_strings)
    best = 1
    current = 1
    prev = date.fromisoformat(ordered[0])
    for ds in ordered[1:]:
        cur = date.fromisoformat(ds)
        if (cur - prev).days == 1:
            current += 1
            if current > best:
                best = current
        else:
            current = 1
        prev = cur
    return best


def get_review_stats(
    conn: sqlite3.Connection,
    year: int | None = None,
    days: int = 0,
) -> dict[str, Any]:
    year_rows = conn.execute(
        """
        SELECT DISTINCT substr(started_at, 1, 4) AS yr
        FROM consumption_events
        WHERE length(started_at) >= 4
        ORDER BY yr DESC
        """
    ).fetchall()
    available_years = [int(r["yr"]) for r in year_rows if str(r["yr"]).isdigit() and 2000 <= int(r["yr"]) <= 2100]

    conditions: list[str] = []
    params: list[Any] = []
    period_label = "All-Time"

    if year is not None:
        conditions.append("e.started_at >= ? AND e.started_at < ?")
        params.extend([f"{year}-01-01T00:00:00Z", f"{year + 1}-01-01T00:00:00Z"])
        period_label = f"Jahr {year}"
    elif days > 0:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")
        conditions.append("e.started_at >= ?")
        params.append(cutoff)
        period_label = f"Letzte {days} Tage"

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = conn.execute(
        f"""
        SELECT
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

    is_all_time = year is None and days == 0

    total_sec = 0
    total_events = len(rows)
    active_days: set[str] = set()
    day_sec: Counter[str] = Counter()
    day_events: Counter[str] = Counter()
    weekday_sec: Counter[int] = Counter()
    weekday_events: Counter[int] = Counter()
    hour_events: Counter[int] = Counter()
    monthly_sec: Counter[str] = Counter()
    monthly_events: Counter[str] = Counter()
    type_sec: Counter[str] = Counter()
    type_events: Counter[str] = Counter()
    type_items: dict[str, set[int]] = defaultdict(set)

    items: dict[int, dict[str, Any]] = {}

    for r in rows:
        sec = int(r["duration_seconds"] or 0)
        mtype = str(r["media_type"])
        item_id = int(r["item_id"])
        started = str(r["started_at"])
        dt_local = _parse_local_dt(started)
        day_str = dt_local.strftime("%Y-%m-%d") if dt_local else started[:10]
        month_str = day_str[:7]

        total_sec += sec
        active_days.add(day_str)
        day_sec[day_str] += sec
        day_events[day_str] += 1
        monthly_sec[month_str] += sec
        monthly_events[month_str] += 1
        type_sec[mtype] += sec
        type_events[mtype] += 1
        type_items[mtype].add(item_id)

        if dt_local:
            weekday_sec[dt_local.weekday()] += sec
            weekday_events[dt_local.weekday()] += 1
            hour_events[dt_local.hour] += 1

        if item_id not in items:
            genres = json.loads(r["genres_json"] or "[]")
            tags = json.loads(r["tags_json"] or "[]")
            meta = json.loads(r["metadata_json"] or "{}")
            items[item_id] = {
                "id": item_id,
                "media_type": mtype,
                "title": r["title"],
                "creator": (r["creator"] or "").strip() or None,
                "cover_url": r["cover_url"],
                "sec": 0,
                "events": 0,
                "progress_percent": r["progress_percent"] if r["progress_percent"] is not None else meta.get("achievement_percent"),
                "achievement_percent": meta.get("achievement_percent"),
                "playtime_forever_min": int(meta.get("playtime_forever_min") or 0),
                "tags": list(dict.fromkeys([*tags, *genres])),
                "include_in_dna": bool(r["include_in_dna"]),
            }

        it = items[item_id]
        it["sec"] += sec
        it["events"] += 1

    # Musik-Artists & YouTube-Kanaele aggregieren
    artists: dict[str, dict[str, Any]] = {}
    yt_channels: dict[str, dict[str, Any]] = {}
    genre_weights: Counter[str] = Counter()

    top_songs_raw: list[dict[str, Any]] = []
    top_games_raw: list[dict[str, Any]] = []
    top_movies_raw: list[dict[str, Any]] = []
    top_series_raw: list[dict[str, Any]] = []

    for it in items.values():
        mtype = it["media_type"]
        eff_sec = it["sec"]
        if mtype == "game" and is_all_time:
            eff_sec = max(eff_sec, it["playtime_forever_min"] * 60)

        hrs = round(eff_sec / 3600.0, 2)

        if it["include_in_dna"]:
            w = max(hrs, it["events"] * 0.25)
            for t in it["tags"]:
                if t:
                    genre_weights[t] += w

        if mtype == "music":
            top_songs_raw.append(
                {
                    "title": it["title"],
                    "creator": it["creator"] or "Unknown Artist",
                    "cover_url": it["cover_url"],
                    "plays": it["events"],
                    "hours": hrs,
                }
            )
            artist_name = it["creator"] or "Unknown Artist"
            if artist_name not in artists:
                artists[artist_name] = {
                    "artist": artist_name,
                    "plays": 0,
                    "sec": 0,
                    "unique_tracks": 0,
                    "cover_url": it["cover_url"],
                }
            artists[artist_name]["plays"] += it["events"]
            artists[artist_name]["sec"] += it["sec"]
            artists[artist_name]["unique_tracks"] += 1
            if not artists[artist_name]["cover_url"] and it["cover_url"]:
                artists[artist_name]["cover_url"] = it["cover_url"]

        elif mtype == "game":
            top_games_raw.append(
                {
                    "title": it["title"],
                    "cover_url": it["cover_url"],
                    "hours": hrs,
                    "sessions": it["events"],
                    "achievement_percent": it["achievement_percent"],
                }
            )
        elif mtype == "movie":
            top_movies_raw.append(
                {
                    "title": it["title"],
                    "cover_url": it["cover_url"],
                    "hours": hrs,
                    "views": it["events"],
                    "progress_percent": it["progress_percent"],
                }
            )
        elif mtype == "series":
            top_series_raw.append(
                {
                    "title": it["title"],
                    "cover_url": it["cover_url"],
                    "hours": hrs,
                    "views": it["events"],
                    "progress_percent": it["progress_percent"],
                }
            )
        elif mtype == "youtube":
            ch = it["creator"]
            if ch and ch != "Unknown Channel":
                if ch not in yt_channels:
                    yt_channels[ch] = {"channel": ch, "views": 0, "sec": 0, "unique_videos": 0}
                yt_channels[ch]["views"] += it["events"]
                yt_channels[ch]["sec"] += it["sec"]
                yt_channels[ch]["unique_videos"] += 1

    top_songs = sorted(top_songs_raw, key=lambda x: (x["plays"], x["hours"]), reverse=True)[:10]
    top_artists = [
        {
            "artist": a["artist"],
            "plays": a["plays"],
            "hours": round(a["sec"] / 3600.0, 2),
            "unique_tracks": a["unique_tracks"],
            "cover_url": a["cover_url"],
        }
        for a in sorted(artists.values(), key=lambda x: (x["plays"], x["sec"]), reverse=True)[:10]
    ]
    top_games = sorted(top_games_raw, key=lambda x: (x["hours"], x["sessions"]), reverse=True)[:10]
    top_movies = sorted(top_movies_raw, key=lambda x: (x["hours"], x["views"]), reverse=True)[:8]
    top_series = sorted(top_series_raw, key=lambda x: (x["hours"], x["views"]), reverse=True)[:8]
    top_yt_channels = [
        {
            "channel": c["channel"],
            "views": c["views"],
            "hours": round(c["sec"] / 3600.0, 2),
            "unique_videos": c["unique_videos"],
        }
        for c in sorted(yt_channels.values(), key=lambda x: (x["sec"], x["views"]), reverse=True)[:10]
    ]

    busiest_day = None
    if day_sec:
        best_d = max(day_sec.keys(), key=lambda d: (day_sec[d], day_events[d]))
        busiest_day = {
            "date": best_d,
            "hours": round(day_sec[best_d] / 3600.0, 2),
            "events": day_events[best_d],
        }

    peak_weekday = None
    if weekday_sec:
        best_wd = max(weekday_sec.keys(), key=lambda wd: (weekday_sec[wd], weekday_events[wd]))
        peak_weekday = {
            "day_index": best_wd,
            "label": WEEKDAY_LABELS[best_wd],
            "hours": round(weekday_sec[best_wd] / 3600.0, 1),
        }

    peak_hour = None
    if hour_events:
        best_hr = max(hour_events.keys(), key=lambda h: hour_events[h])
        peak_hour = {
            "hour": best_hr,
            "label": f"{best_hr:02d}:00–{(best_hr + 1) % 24:02d}:00",
            "events": hour_events[best_hr],
        }

    by_media_type = []
    for mtype, id_set in type_items.items():
        hrs = round(type_sec[mtype] / 3600.0, 2)
        share = round((type_sec[mtype] / total_sec) * 100.0, 1) if total_sec > 0 else 0.0
        by_media_type.append(
            {
                "media_type": mtype,
                "hours": hrs,
                "share_percent": share,
                "events": type_events[mtype],
                "unique_titles": len(id_set),
            }
        )
    by_media_type.sort(key=lambda x: (x["hours"], x["events"]), reverse=True)

    monthly_activity = [
        {"month": m, "hours": round(monthly_sec[m] / 3600.0, 2), "events": monthly_events[m]}
        for m in sorted(monthly_sec.keys())[-18:]
    ]

    total_hours = round(total_sec / 3600.0, 1)
    avg_daily = round(total_hours / len(active_days), 2) if active_days else 0.0

    return {
        "period_label": period_label,
        "year": year,
        "days": days,
        "available_years": available_years,
        "summary": {
            "total_hours": total_hours,
            "total_events": total_events,
            "unique_titles": len(items),
            "active_days": len(active_days),
            "longest_streak_days": _longest_streak(active_days),
            "avg_hours_per_active_day": avg_daily,
            "busiest_day": busiest_day,
            "peak_weekday": peak_weekday,
            "peak_hour": peak_hour,
        },
        "by_media_type": by_media_type,
        "monthly_activity": monthly_activity,
        "top_songs": top_songs,
        "top_artists": top_artists,
        "top_games": top_games,
        "top_movies": top_movies,
        "top_series": top_series,
        "top_youtube_channels": top_yt_channels,
        "top_genres": [{"tag": t, "weight": round(w, 1)} for t, w in genre_weights.most_common(12)],
    }