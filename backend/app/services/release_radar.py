from __future__ import annotations

import asyncio
import json
import logging
import sqlite3
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote

import httpx

from app.config import get_settings
from app.db.database import db_session
from app.db.repository import utc_now_iso

logger = logging.getLogger("media_dna.radar")

TMDB_BASE = "https://api.themoviedb.org/3"
LB_BASE = "https://api.listenbrainz.org/1"
STEAM_WISHLIST_API = "https://api.steampowered.com/IWishlistService/GetWishlist/v1/"
STEAM_APPDETAILS = "https://store.steampowered.com/api/appdetails"
STEAM_FEATURED = "https://store.steampowered.com/api/featuredcategories"


def ensure_radar_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS radar_cache (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
        )
        """
    )


async def _fetch_series_radar(client: httpx.AsyncClient, tmdb_token: str, series_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not tmdb_token or not series_rows:
        return []
    headers = {"Authorization": f"Bearer {tmdb_token}", "Accept": "application/json"}
    out: list[dict[str, Any]] = []
    seen_ids: set[int] = set()

    for row in series_rows[:18]:
        meta = json.loads(row["metadata_json"] or "{}")
        tmdb_id = meta.get("tmdb_id")
        if not tmdb_id:
            try:
                sr = await client.get(
                    f"{TMDB_BASE}/search/tv",
                    params={"query": row["title"], "language": "de-DE"},
                    headers=headers,
                )
                if sr.status_code == 200:
                    hits = sr.json().get("results") or []
                    if hits:
                        tmdb_id = hits[0].get("id")
            except Exception:
                continue

        if not tmdb_id or int(tmdb_id) in seen_ids:
            continue
        seen_ids.add(int(tmdb_id))

        try:
            dr = await client.get(f"{TMDB_BASE}/tv/{tmdb_id}", params={"language": "de-DE"}, headers=headers)
            if dr.status_code != 200:
                continue
            tv = dr.json()
        except Exception:
            continue

        nxt = tv.get("next_episode_to_air")
        status = str(tv.get("status") or "")
        poster = f"https://image.tmdb.org/t/p/w342{tv['poster_path']}" if tv.get("poster_path") else row.get("cover_url")

        if nxt and nxt.get("air_date"):
            s_num = nxt.get("season_number")
            e_num = nxt.get("episode_number")
            ep_code = f"S{int(s_num):02d}E{int(e_num):02d}" if s_num is not None and e_num is not None else "Neue Folge"
            ep_name = (nxt.get("name") or "").strip()
            out.append(
                {
                    "media_type": "series",
                    "title": tv.get("name") or row["title"],
                    "subtitle": f"{ep_code}{f' · {ep_name}' if ep_name else ''}",
                    "release_date": nxt["air_date"],
                    "status": "upcoming",
                    "source_label": "TMDB · Verfolgte Serie",
                    "cover_url": poster,
                    "url": f"https://www.themoviedb.org/tv/{tmdb_id}",
                }
            )
        elif status == "Returning Series":
            out.append(
                {
                    "media_type": "series",
                    "title": tv.get("name") or row["title"],
                    "subtitle": f"Neue Staffel bestätigt ({tv.get('number_of_seasons') or '?'} Staffeln bisher)",
                    "release_date": None,
                    "status": "tba",
                    "source_label": "TMDB · Verfolgte Serie",
                    "cover_url": poster,
                    "url": f"https://www.themoviedb.org/tv/{tmdb_id}",
                }
            )
        await asyncio.sleep(0.05)

    return out


async def _fetch_movie_radar(client: httpx.AsyncClient, tmdb_token: str, top_movie_genres: list[str]) -> list[dict[str, Any]]:
    if not tmdb_token:
        return []
    headers = {"Authorization": f"Bearer {tmdb_token}", "Accept": "application/json"}
    try:
        g_resp = await client.get(f"{TMDB_BASE}/genre/movie/list", params={"language": "de-DE"}, headers=headers)
        genre_map = {int(g["id"]): g["name"] for g in (g_resp.json().get("genres") or [])} if g_resp.status_code == 200 else {}

        u_resp = await client.get(
            f"{TMDB_BASE}/movie/upcoming",
            params={"language": "de-DE", "region": "AT", "page": 1},
            headers=headers,
        )
        if u_resp.status_code != 200:
            return []
        movies = u_resp.json().get("results") or []
    except Exception:
        return []

    fav_lower = {g.lower() for g in top_movie_genres}
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    scored: list[tuple[int, float, dict[str, Any]]] = []

    for m in movies:
        rdate = str(m.get("release_date") or "")
        if not rdate or rdate < (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d"):
            continue
        g_names = [genre_map.get(int(gid), "") for gid in (m.get("genre_ids") or []) if int(gid) in genre_map]
        overlap = sum(1 for g in g_names if g.lower() in fav_lower)
        pop = float(m.get("popularity") or 0.0)
        scored.append(
            (
                overlap,
                pop,
                {
                    "media_type": "movie",
                    "title": m.get("title") or m.get("original_title") or "Unbekannter Film",
                    "subtitle": " · ".join(g_names[:3]) if g_names else "Kommender Kinostart (AT)",
                    "release_date": rdate,
                    "status": "upcoming" if rdate >= today else "recent",
                    "source_label": "TMDB · Kino & Releases (AT)",
                    "cover_url": f"https://image.tmdb.org/t/p/w342{m['poster_path']}" if m.get("poster_path") else None,
                    "url": f"https://www.themoviedb.org/movie/{m['id']}",
                    "genre_match": overlap > 0,
                },
            )
        )

    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return [x[2] for x in scored[:12]]


async def _fetch_music_radar(client: httpx.AsyncClient, lb_user: str, lb_token: str) -> list[dict[str, Any]]:
    if not lb_user:
        return []
    headers = {"User-Agent": "MediaDNA/0.5.0"}
    if lb_token:
        headers["Authorization"] = f"Token {lb_token}"

    try:
        r = await client.get(
            f"{LB_BASE}/user/{quote(lb_user)}/fresh_releases",
            params={"days": 45, "future": "true", "past": "true", "sort": "release_date"},
            headers=headers,
        )
        if r.status_code != 200:
            return []
        releases = (r.json().get("payload") or {}).get("releases") or []
    except Exception:
        return []

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    out: list[dict[str, Any]] = []
    seen: set[str] = set()

    for rel in releases:
        title = str(rel.get("release_name") or "").strip()
        artist = str(rel.get("artist_credit_name") or "").strip()
        rdate = str(rel.get("release_date") or "").strip()
        if not title or not artist:
            continue
        key = f"{artist.lower()}|{title.lower()}"
        if key in seen:
            continue
        seen.add(key)

        caa_mbid = rel.get("caa_release_mbid")
        caa_id = rel.get("caa_id")
        cover = f"https://coverartarchive.org/release/{caa_mbid}/front-250" if caa_mbid and caa_id else None
        rel_type = rel.get("release_group_primary_type") or "Release"
        mbid = rel.get("release_mbid") or rel.get("release_group_mbid")

        out.append(
            {
                "media_type": "music",
                "title": f"{artist} – {title}",
                "subtitle": str(rel_type),
                "release_date": rdate or None,
                "status": "upcoming" if rdate and rdate >= today else "recent",
                "source_label": "ListenBrainz · Deine Artists",
                "cover_url": cover,
                "url": f"https://musicbrainz.org/release/{mbid}" if mbid else None,
            }
        )
        if len(out) >= 20:
            break

    return out


async def _fetch_game_radar(client: httpx.AsyncClient, steam_key: str, steam_id: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen_appids: set[int] = set()

    # 1. Steam Wunschliste (falls oeffentlich) nach kommenden Spielen durchsuchen
    if steam_key and steam_id:
        try:
            wr = await client.get(STEAM_WISHLIST_API, params={"key": steam_key, "steamid": steam_id})
            if wr.status_code == 200:
                wl_items = (wr.json().get("response") or {}).get("items") or []
                wl_items.sort(key=lambda x: int(x.get("date_added") or 0), reverse=True)
                for w in wl_items[:12]:
                    appid = int(w.get("appid") or 0)
                    if not appid or appid in seen_appids:
                        continue
                    dr = await client.get(STEAM_APPDETAILS, params={"appids": appid, "cc": "at", "l": "german"})
                    if dr.status_code != 200:
                        continue
                    entry = (dr.json().get(str(appid)) or {})
                    if not entry.get("success"):
                        continue
                    d = entry.get("data") or {}
                    rinfo = d.get("release_date") or {}
                    if rinfo.get("coming_soon"):
                        seen_appids.add(appid)
                        out.append(
                            {
                                "media_type": "game",
                                "title": d.get("name") or f"App {appid}",
                                "subtitle": f"Wunschliste · {rinfo.get('date') or 'Bald verfügbar'}",
                                "release_date": None,
                                "display_date": rinfo.get("date") or "TBA",
                                "status": "upcoming",
                                "source_label": "Steam · Wunschliste",
                                "cover_url": d.get("header_image") or f"https://cdn.akamai.steamstatic.com/steam/apps/{appid}/header.jpg",
                                "url": f"https://store.steampowered.com/app/{appid}/",
                            }
                        )
                    await asyncio.sleep(0.08)
        except Exception:
            pass

    # 2. Steam Coming Soon Highlights (AT)
    try:
        fr = await client.get(STEAM_FEATURED, params={"cc": "at", "l": "german"})
        if fr.status_code == 200:
            coming = (fr.json().get("coming_soon") or {}).get("items") or []
            for item in coming[:10]:
                appid = int(item.get("id") or 0)
                if not appid or appid in seen_appids:
                    continue
                seen_appids.add(appid)
                out.append(
                    {
                        "media_type": "game",
                        "title": item.get("name") or f"App {appid}",
                        "subtitle": "Demnächst auf Steam",
                        "release_date": None,
                        "display_date": "Demnächst",
                        "status": "upcoming",
                        "source_label": "Steam · Coming Soon",
                        "cover_url": item.get("large_capsule_image") or item.get("header_image") or f"https://cdn.akamai.steamstatic.com/steam/apps/{appid}/header.jpg",
                        "url": f"https://store.steampowered.com/app/{appid}/",
                    }
                )
    except Exception:
        pass

    return out


async def build_release_radar(force_refresh: bool = False) -> dict[str, Any]:
    with db_session() as conn:
        ensure_radar_table(conn)
        if not force_refresh:
            cached = conn.execute("SELECT updated_at, payload_json FROM radar_cache WHERE id = 1").fetchone()
            if cached:
                try:
                    ts = datetime.fromisoformat(cached["updated_at"].replace("Z", "+00:00"))
                    if (datetime.now(timezone.utc) - ts) < timedelta(hours=12):
                        return json.loads(cached["payload_json"])
                except Exception:
                    pass

        series_rows = [
            dict(r)
            for r in conn.execute(
                """
                SELECT m.id, m.title, m.cover_url, m.metadata_json, MAX(e.started_at) AS last_at
                FROM media_items m
                JOIN consumption_events e ON e.media_item_id = m.id
                WHERE m.media_type = 'series'
                GROUP BY m.id
                ORDER BY last_at DESC
                LIMIT 20
                """
            ).fetchall()
        ]

        movie_genre_rows = conn.execute(
            "SELECT genres_json FROM media_items WHERE media_type IN ('movie', 'series')"
        ).fetchall()
        genre_counter: Counter[str] = Counter()
        for r in movie_genre_rows:
            for g in json.loads(r["genres_json"] or "[]"):
                if g:
                    genre_counter[str(g)] += 1
        top_movie_genres = [g for g, _ in genre_counter.most_common(6)]

    settings = get_settings()
    tmdb_token = settings.tmdb_read_access_token.strip()
    lb_user = settings.listenbrainz_username.strip()
    lb_token = settings.listenbrainz_token.strip()
    steam_key = settings.steam_api_key.strip()
    steam_id = settings.steam_id_64.strip()

    async with httpx.AsyncClient(timeout=15.0) as client:
        series_items, movie_items, music_items, game_items = await asyncio.gather(
            _fetch_series_radar(client, tmdb_token, series_rows),
            _fetch_movie_radar(client, tmdb_token, top_movie_genres),
            _fetch_music_radar(client, lb_user, lb_token),
            _fetch_game_radar(client, steam_key, steam_id),
        )

    all_items = [*series_items, *music_items, *movie_items, *game_items]
    # Sortierung: kommende mit festem Datum zuerst (aufsteigend), dann kuerzlich erschienene, dann TBA
    upcoming_dated = sorted(
        [x for x in all_items if x.get("status") == "upcoming" and x.get("release_date")],
        key=lambda x: str(x["release_date"]),
    )
    recent_dated = sorted(
        [x for x in all_items if x.get("status") == "recent" and x.get("release_date")],
        key=lambda x: str(x["release_date"]),
        reverse=True,
    )
    tba_items = [x for x in all_items if not x.get("release_date")]

    updated_at = utc_now_iso()
    payload = {
        "updated_at": updated_at,
        "counts": {
            "total": len(all_items),
            "series": len(series_items),
            "movie": len(movie_items),
            "music": len(music_items),
            "game": len(game_items),
        },
        "items": [*upcoming_dated, *recent_dated, *tba_items],
    }

    with db_session() as conn:
        ensure_radar_table(conn)
        conn.execute(
            "INSERT OR REPLACE INTO radar_cache (id, updated_at, payload_json) VALUES (1, ?, ?)",
            (updated_at, json.dumps(payload, ensure_ascii=False)),
        )

    return payload