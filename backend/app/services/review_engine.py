from __future__ import annotations

import json
import math
import re
import sqlite3
import unicodedata
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

WEEKDAY_LABELS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]

GENERIC_TWITCH_CATEGORIES = {
    "", "just chatting", "irl", "special events", "music", "art",
    "talk shows & podcasts", "sports", "games + demos", "retro", "variety",
    "always on", "pools hot tubs and beaches", "software and game development",
}

KNOWN_ALIASES: dict[str, list[str]] = {
    "counter strike 2": ["counter strike 2", "counter strike", "cs2", "csgo", "cs go"],
    "counter strike": ["counter strike", "counter strike 2", "cs2", "csgo"],
    "overwatch 2": ["overwatch 2", "overwatch", "ow2"],
    "overwatch": ["overwatch", "overwatch 2", "ow2"],
    "grand theft auto v": ["grand theft auto", "gta v", "gta 5", "gta online", "gtav"],
    "grand theft auto iv": ["grand theft auto iv", "gta iv", "gta 4"],
    "grand theft auto": ["grand theft auto", "gta"],
    "the binding of isaac": ["binding of isaac", "tboi", "repentance"],
    "dark souls": ["dark souls"],
    "elden ring": ["elden ring"],
    "the elder scrolls v skyrim": ["skyrim", "elder scrolls"],
    "half life 2": ["half life 2", "half life", "hl2"],
    "portal 2": ["portal 2"],
    "phoenix wright ace attorney trilogy": ["ace attorney", "phoenix wright"],
    "realm of the mad god": ["rotmg", "realm of the mad god"],
    "minecraft": ["minecraft"],
    "fortnite": ["fortnite"],
    "valorant": ["valorant"],
    "dota 2": ["dota 2", "dota"],
    "rocket league": ["rocket league"],
    "path of exile": ["path of exile", "poe2", "poe 2"],
    "cyberpunk 2077": ["cyberpunk 2077"],
    "baldur s gate 3": ["baldurs gate 3", "baldur s gate 3", "bg3"],
    "world of warcraft": ["world of warcraft", "wow classic"],
    "pokemon": ["pokemon"],
}

SHORT_ALLOWED_TERMS = {"cs2", "ow2", "gta", "hl2", "bg3"}


def _norm_text(raw: str) -> str:
    s = unicodedata.normalize("NFKD", raw or "").encode("ascii", "ignore").decode("ascii").lower()
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return re.sub(r"\s+", " ", s)


def _extract_stem(title: str) -> str:
    clean = re.sub(r"[™®©]", "", title or "").strip()
    for sep in (": ", " - ", " – "):
        if sep in clean:
            head = clean.split(sep, 1)[0].strip()
            if len(_norm_text(head)) >= 6:
                return head
    return clean


def _parse_local_dt(iso_str: str) -> datetime | None:
    try:
        s = iso_str.strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone()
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


def _compute_cross_media_obsessions(
    items: dict[int, dict[str, Any]],
    is_all_time: bool,
) -> list[dict[str, Any]]:
    # 1) Kanonische Themen aus Spielen, Twitch-Kategorien, Filmen/Serien & Top-Artists aufbauen
    subjects: dict[str, dict[str, Any]] = {}
    term_to_key: dict[str, str] = {}

    def register_subject(display_name: str, cover_url: str | None = None, extra_terms: list[str] | None = None) -> str:
        norm_full = _norm_text(display_name)
        norm_stem = _norm_text(_extract_stem(display_name))
        if not norm_full:
            return ""

        # Pruefen, ob Thema ueber Alias/Stem bereits existiert (z. B. Overwatch 2 & Overwatch)
        candidates = [norm_full, norm_stem]
        for alias_key, alias_list in KNOWN_ALIASES.items():
            if norm_full == alias_key or norm_stem == alias_key or norm_full in alias_list:
                candidates.extend([alias_key, *alias_list])

        existing_key = None
        for c in candidates:
            if c and c in term_to_key:
                existing_key = term_to_key[c]
                break

        key = existing_key or norm_full
        if key not in subjects:
            subjects[key] = {
                "subject": display_name.strip(),
                "cover_url": cover_url,
                "terms": set(),
                "media_sec": defaultdict(int),
                "media_events": defaultdict(int),
            }
        elif cover_url and not subjects[key]["cover_url"]:
            subjects[key]["cover_url"] = cover_url

        terms_to_add = set()
        for t in [norm_full, norm_stem, *(extra_terms or [])]:
            nt = _norm_text(t)
            if nt and (len(nt) >= 5 or nt in SHORT_ALLOWED_TERMS):
                terms_to_add.add(nt)
        for alias_key, alias_list in KNOWN_ALIASES.items():
            if norm_full == alias_key or norm_stem == alias_key or norm_full in alias_list:
                for a in [alias_key, *alias_list]:
                    if len(a) >= 4 or a in SHORT_ALLOWED_TERMS:
                        terms_to_add.add(a)

        for t in terms_to_add:
            subjects[key]["terms"].add(t)
            term_to_key.setdefault(t, key)

        return key

    item_direct_key: dict[int, str] = {}

    # Zuerst Spiele & Twitch-Kategorien registrieren (hoechste Prioritaet fuer Namensgebung)
    for it in items.values():
        if not it["include_in_dna"] and it["media_type"] != "twitch":
            continue
        mtype = it["media_type"]
        if mtype == "game":
            k = register_subject(it["title"], it["cover_url"])
            if k:
                item_direct_key[it["id"]] = k
        elif mtype == "twitch":
            cat = (it.get("category") or "").strip()
            if cat and _norm_text(cat) not in GENERIC_TWITCH_CATEGORIES:
                k = register_subject(cat)
                if k:
                    item_direct_key[it["id"]] = k

    # Danach Serien, Filme & haeufig gehoerte Artists
    artist_counts: Counter[str] = Counter()
    artist_covers: dict[str, str | None] = {}
    for it in items.values():
        mtype = it["media_type"]
        if mtype in ("series", "movie") and len(_norm_text(it["title"])) >= 6:
            k = register_subject(it["title"], it["cover_url"])
            if k:
                item_direct_key[it["id"]] = k
        elif mtype == "music" and it["creator"]:
            artist_counts[it["creator"]] += it["events"]
            if it["cover_url"] and it["creator"] not in artist_covers:
                artist_covers[it["creator"]] = it["cover_url"]

    artist_keys: dict[str, str] = {}
    for artist, cnt in artist_counts.items():
        if cnt >= 3 and len(_norm_text(artist)) >= 5:
            k = register_subject(artist, artist_covers.get(artist))
            if k:
                artist_keys[artist] = k

    if not subjects:
        return []

    # Regex-Matcher fuer alle Suchbegriffe vorbereiten
    compiled_subjects: list[tuple[str, re.Pattern[str]]] = []
    for key, sdata in subjects.items():
        terms = sorted(sdata["terms"], key=len, reverse=True)
        if not terms:
            continue
        pat = re.compile(r"\b(?:" + "|".join(re.escape(t) for t in terms) + r")\b")
        compiled_subjects.append((key, pat))

    # 2) Konsumzeit & Events ueber alle Medienarten zuordnen
    for it in items.values():
        mtype = it["media_type"]
        sec = it["sec"]
        if mtype == "game" and is_all_time:
            sec = max(sec, it["playtime_forever_min"] * 60)
        events = it["events"]

        if mtype in ("game", "movie", "series"):
            k = item_direct_key.get(it["id"])
            if k:
                subjects[k]["media_sec"][mtype] += sec
                subjects[k]["media_events"][mtype] += events
        elif mtype == "music":
            k = artist_keys.get(it["creator"] or "")
            if k:
                subjects[k]["media_sec"]["music"] += sec
                subjects[k]["media_events"]["music"] += events
        elif mtype == "twitch":
            k = item_direct_key.get(it["id"])
            if k:
                subjects[k]["media_sec"]["twitch"] += sec
                subjects[k]["media_events"]["twitch"] += events
            else:
                haystack = _norm_text(f"{it['title']} {it.get('category') or ''}")
                for skey, pat in compiled_subjects:
                    if pat.search(haystack):
                        subjects[skey]["media_sec"]["twitch"] += sec
                        subjects[skey]["media_events"]["twitch"] += events
                        break
        elif mtype in ("youtube", "youtube_short"):
            bucket = "youtube"
            haystack = _norm_text(f"{it['title']} {it['creator'] or ''} {' '.join(it['tags'])}")
            if not haystack:
                continue
            for skey, pat in compiled_subjects:
                if pat.search(haystack):
                    subjects[skey]["media_sec"][bucket] += sec
                    subjects[skey]["media_events"][bucket] += events

    # 3) Nur echte Cross-Media-Ueberschneidungen (>= 2 verschiedene Medienarten) bewerten
    results: list[dict[str, Any]] = []
    for sdata in subjects.values():
        media_keys = [m for m, evs in sdata["media_events"].items() if evs > 0]
        if len(media_keys) < 2:
            continue

        breakdown = []
        total_sec = 0
        total_events = 0
        for m in media_keys:
            m_sec = int(sdata["media_sec"][m])
            m_ev = int(sdata["media_events"][m])
            total_sec += m_sec
            total_events += m_ev
            breakdown.append(
                {
                    "media_type": m,
                    "hours": round(m_sec / 3600.0, 2),
                    "events": m_ev,
                }
            )
        breakdown.sort(key=lambda x: (x["hours"], x["events"]), reverse=True)

        total_hours = total_sec / 3600.0
        secondary_hours = sum(b["hours"] for b in breakdown[1:])
        raw_score = (
            (len(media_keys) - 1) * 18.0
            + math.log1p(total_hours) * 15.0
            + math.log1p(secondary_hours) * 12.0
            + math.log1p(total_events) * 4.5
        )
        score = int(min(99, max(18, round(raw_score))))

        results.append(
            {
                "subject": sdata["subject"],
                "cover_url": sdata["cover_url"],
                "score": score,
                "total_hours": round(total_hours, 2),
                "total_events": total_events,
                "media_count": len(media_keys),
                "breakdown": breakdown,
            }
        )

    results.sort(key=lambda x: (x["score"], x["media_count"], x["total_hours"]), reverse=True)
    return results[:8]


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
            e.raw_meta_json,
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

    # 24x7 Heatmap (lokale Zeit)
    hm_sec: dict[tuple[int, int], int] = defaultdict(int)
    hm_events: dict[tuple[int, int], int] = defaultdict(int)
    hm_type_sec: dict[tuple[int, int], dict[str, int]] = defaultdict(lambda: defaultdict(int))

    # Twitch Recap Tracking
    twitch_total_sec = 0
    twitch_total_sessions = 0
    twitch_streamers: dict[str, dict[str, Any]] = {}
    twitch_categories: dict[str, dict[str, Any]] = {}
    twitch_longest_session: dict[str, Any] | None = None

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
            cell_key = (dt_local.weekday(), dt_local.hour)
            hm_sec[cell_key] += sec
            hm_events[cell_key] += 1
            hm_type_sec[cell_key][mtype] += max(sec, 60)

        if item_id not in items:
            genres = json.loads(r["genres_json"] or "[]")
            tags = json.loads(r["tags_json"] or "[]")
            meta = json.loads(r["metadata_json"] or "{}")
            category = str(meta.get("category") or (genres[0] if genres else (tags[0] if tags else ""))).strip()
            items[item_id] = {
                "id": item_id,
                "media_type": mtype,
                "title": r["title"],
                "creator": (r["creator"] or "").strip() or None,
                "cover_url": r["cover_url"],
                "category": category,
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

        if mtype == "twitch":
            twitch_total_sec += sec
            twitch_total_sessions += 1
            streamer = it["creator"] or "Twitch"
            raw_cat = ""
            try:
                raw_meta = json.loads(r["raw_meta_json"] or "{}")
                raw_cat = str(raw_meta.get("category") or "").strip()
            except ValueError:
                pass
            cat = raw_cat or it["category"]

            if streamer not in twitch_streamers:
                twitch_streamers[streamer] = {
                    "streamer": streamer,
                    "sec": 0,
                    "sessions": 0,
                    "cover_url": it["cover_url"],
                    "categories": Counter(),
                }
            st_entry = twitch_streamers[streamer]
            st_entry["sec"] += sec
            st_entry["sessions"] += 1
            if not st_entry["cover_url"] and it["cover_url"]:
                st_entry["cover_url"] = it["cover_url"]
            if cat:
                st_entry["categories"][cat] += max(sec, 1)

            if cat:
                if cat not in twitch_categories:
                    twitch_categories[cat] = {
                        "category": cat,
                        "sec": 0,
                        "sessions": 0,
                        "streamers": set(),
                    }
                twitch_categories[cat]["sec"] += sec
                twitch_categories[cat]["sessions"] += 1
                twitch_categories[cat]["streamers"].add(streamer)

            if twitch_longest_session is None or sec > twitch_longest_session["sec"]:
                twitch_longest_session = {
                    "streamer": streamer,
                    "title": it["title"],
                    "category": cat or None,
                    "sec": sec,
                    "hours": round(sec / 3600.0, 2),
                    "date": day_str,
                }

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

    twitch_recap = {
        "total_hours": round(twitch_total_sec / 3600.0, 2),
        "total_sessions": twitch_total_sessions,
        "unique_streamers": len(twitch_streamers),
        "unique_categories": len(twitch_categories),
        "longest_session": (
            {
                "streamer": twitch_longest_session["streamer"],
                "title": twitch_longest_session["title"],
                "category": twitch_longest_session["category"],
                "hours": twitch_longest_session["hours"],
                "date": twitch_longest_session["date"],
            }
            if twitch_longest_session
            else None
        ),
        "top_streamers": [
            {
                "streamer": s["streamer"],
                "hours": round(s["sec"] / 3600.0, 2),
                "sessions": s["sessions"],
                "cover_url": s["cover_url"],
                "top_category": s["categories"].most_common(1)[0][0] if s["categories"] else None,
            }
            for s in sorted(twitch_streamers.values(), key=lambda x: (x["sec"], x["sessions"]), reverse=True)[:8]
        ],
        "top_categories": [
            {
                "category": c["category"],
                "hours": round(c["sec"] / 3600.0, 2),
                "sessions": c["sessions"],
                "streamers_count": len(c["streamers"]),
            }
            for c in sorted(twitch_categories.values(), key=lambda x: (x["sec"], x["sessions"]), reverse=True)[:8]
        ],
    }

    hourly_heatmap = [
        {
            "weekday": wd,
            "hour": hr,
            "hours": round(hm_sec[(wd, hr)] / 3600.0, 3),
            "events": ev_count,
            "top_media_type": max(hm_type_sec[(wd, hr)].items(), key=lambda kv: kv[1])[0]
            if hm_type_sec[(wd, hr)]
            else None,
        }
        for (wd, hr), ev_count in sorted(hm_events.items())
    ]

    cross_media_obsessions = _compute_cross_media_obsessions(items, is_all_time=is_all_time)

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
            "label": f"{best_hr:02d}:00\u2013{(best_hr + 1) % 24:02d}:00",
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
        "hourly_heatmap": hourly_heatmap,
        "twitch_recap": twitch_recap,
        "cross_media_obsessions": cross_media_obsessions,
        "top_songs": top_songs,
        "top_artists": top_artists,
        "top_games": top_games,
        "top_movies": top_movies,
        "top_series": top_series,
        "top_youtube_channels": top_yt_channels,
        "top_genres": [{"tag": t, "weight": round(w, 1)} for t, w in genre_weights.most_common(12)],
    }