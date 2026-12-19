from __future__ import annotations

import asyncio
import json
import sqlite3
from typing import Any
from urllib.parse import quote_plus

import httpx

from app.config import get_settings
from app.db.database import db_session
from app.db.repository import utc_now_iso
from app.services.dna_engine import get_latest_dna_snapshot

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
TMDB_BASE = "https://api.themoviedb.org/3"
STEAM_SEARCH_URL = "https://store.steampowered.com/api/storesearch/"
DEEZER_SEARCH_URL = "https://api.deezer.com/search"
YT_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"

DISCOVERY_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "intro": {"type": "STRING"},
        "recommendations": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "media_type": {"type": "STRING"},
                    "title": {"type": "STRING"},
                    "creator": {"type": "STRING"},
                    "year": {"type": "STRING"},
                    "match_score": {"type": "INTEGER"},
                    "reason": {"type": "STRING"},
                    "based_on": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "tags": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "vibe": {"type": "STRING"},
                },
                "required": ["media_type", "title", "creator", "match_score", "reason", "based_on", "tags", "vibe"],
            },
        },
    },
    "required": ["intro", "recommendations"],
}


def ensure_discovery_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS discovery_batches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL,
            model TEXT NOT NULL,
            mode TEXT NOT NULL,
            media_filter TEXT NOT NULL,
            intro TEXT NOT NULL,
            items_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS discovery_feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            media_type TEXT NOT NULL,
            title TEXT NOT NULL,
            creator TEXT,
            status TEXT NOT NULL,
            item_json TEXT,
            updated_at TEXT NOT NULL,
            UNIQUE(media_type, title)
        );
        """
    )


def _gather_context(conn: sqlite3.Connection) -> dict[str, Any]:
    ensure_discovery_tables(conn)
    dna = get_latest_dna_snapshot()

    # Bereits konsumierte Top-Titel (damit Gemini nichts Doppelt vorschlaegt)
    known_rows = conn.execute(
        """
        SELECT m.media_type, m.title, m.creator, SUM(e.duration_seconds) AS sec, COUNT(e.id) AS evs
        FROM media_items m
        LEFT JOIN consumption_events e ON e.media_item_id = m.id
        WHERE m.include_in_dna = 1
        GROUP BY m.id
        ORDER BY sec DESC, evs DESC
        LIMIT 140
        """
    ).fetchall()

    known_by_type: dict[str, list[str]] = {"game": [], "movie": [], "series": [], "music": [], "youtube": []}
    for r in known_rows:
        mt = str(r["media_type"])
        if mt in known_by_type and len(known_by_type[mt]) < 30:
            label = f"{r['title']} ({r['creator']})" if r["creator"] and mt in {"music", "youtube"} else str(r["title"])
            known_by_type[mt].append(label)

    fb_rows = conn.execute(
        "SELECT media_type, title, status FROM discovery_feedback ORDER BY updated_at DESC LIMIT 80"
    ).fetchall()
    dismissed = [f"{r['media_type']}: {r['title']}" for r in fb_rows if r["status"] in {"dismissed", "consumed"}]
    saved = [f"{r['media_type']}: {r['title']}" for r in fb_rows if r["status"] == "saved"]

    return {
        "dna_profile": dna["profile"] if dna else None,
        "already_consumed": known_by_type,
        "dismissed_or_seen": dismissed,
        "already_saved": saved,
    }


async def _enrich_item(client: httpx.AsyncClient, rec: dict[str, Any], tmdb_token: str, yt_key: str) -> dict[str, Any]:
    mt = str(rec.get("media_type") or "").lower().strip()
    title = str(rec.get("title") or "").strip()
    creator = str(rec.get("creator") or "").strip()
    cover_url: str | None = None
    external_url: str | None = None
    rating: float | None = None

    try:
        if mt == "game":
            r = await client.get(STEAM_SEARCH_URL, params={"term": title, "l": "german", "cc": "AT"})
            if r.status_code == 200:
                hits = r.json().get("items") or []
                if hits:
                    app_id = hits[0].get("id")
                    cover_url = f"https://cdn.akamai.steamstatic.com/steam/apps/{app_id}/header.jpg"
                    external_url = f"https://store.steampowered.com/app/{app_id}/"
            if not external_url:
                external_url = f"https://store.steampowered.com/search/?term={quote_plus(title)}"

        elif mt in {"movie", "series"} and tmdb_token:
            ep = "movie" if mt == "movie" else "tv"
            r = await client.get(
                f"{TMDB_BASE}/search/{ep}",
                params={"query": title, "language": "de-DE"},
                headers={"Authorization": f"Bearer {tmdb_token}", "Accept": "application/json"},
            )
            if r.status_code == 200:
                results = r.json().get("results") or []
                if results:
                    hit = results[0]
                    if hit.get("poster_path"):
                        cover_url = f"https://image.tmdb.org/t/p/w342{hit['poster_path']}"
                    if hit.get("vote_average"):
                        rating = round(float(hit["vote_average"]), 1)
                    external_url = f"https://www.themoviedb.org/{ep}/{hit['id']}"
            if not external_url:
                external_url = f"https://www.themoviedb.org/search?query={quote_plus(title)}"

        elif mt == "music":
            q = f"{creator} {title}".strip() if creator else title
            r = await client.get(DEEZER_SEARCH_URL, params={"q": q, "limit": 1})
            if r.status_code == 200:
                hits = r.json().get("data") or []
                if hits:
                    hit = hits[0]
                    cover_url = (hit.get("album") or {}).get("cover_medium") or (hit.get("artist") or {}).get("picture_medium")
            external_url = f"https://open.spotify.com/search/{quote_plus(q)}"

        elif mt == "youtube":
            q = creator or title
            if yt_key:
                r = await client.get(
                    YT_SEARCH_URL,
                    params={"part": "snippet", "type": "channel", "maxResults": 1, "q": q, "key": yt_key},
                )
                if r.status_code == 200:
                    hits = r.json().get("items") or []
                    if hits:
                        sn = hits[0].get("snippet") or {}
                        cid = (hits[0].get("id") or {}).get("channelId")
                        cover_url = ((sn.get("thumbnails") or {}).get("medium") or {}).get("url")
                        if cid:
                            external_url = f"https://www.youtube.com/channel/{cid}"
            if not external_url:
                external_url = f"https://www.youtube.com/results?search_query={quote_plus(q)}"
    except Exception:
        pass

    return {
        **rec,
        "media_type": mt if mt in {"game", "movie", "series", "music", "youtube"} else "movie",
        "cover_url": cover_url,
        "external_url": external_url,
        "rating": rating,
    }


async def generate_discovery(mode: str = "dna_match", media_filter: str = "all") -> dict[str, Any]:
    settings = get_settings()
    api_key = settings.gemini_api_key.strip()
    model = settings.gemini_model.strip() or "gemini-3.5-flash-lite"
    if not api_key:
        raise ValueError("GEMINI_API_KEY muss in .env gesetzt sein.")

    with db_session() as conn:
        ctx = _gather_context(conn)

    mode_desc = (
        "DNA-MATCH: Schlage Titel vor, die präzise zu den Kern-Säulen, Cross-Media-Brücken und der aktuellen Phase passen – keine offensichtlichen Mainstream-Klischees, sondern echte Treffer."
        if mode == "dna_match"
        else "BLINDE FLECKEN: Nutze gezielt die 'blind_spots' und angrenzende Genres, um spannende, zugängliche Einstiege außerhalb der gewohnten Komfortzone vorzuschlagen, die den Nutzer trotzdem abholen."
    )

    filter_desc = (
        "Mische ausgewogen über alle 5 Medienarten: 2x 'game', 2x 'movie', 2x 'series', 2x 'music' (Alben oder Songs), 2x 'youtube' (Kanäle/Video-Essays) – insgesamt 10 Empfehlungen."
        if media_filter == "all"
        else f"Erstelle genau 8 hochkarätige Empfehlungen ausschließlich für media_type = '{media_filter}'."
    )

    system_prompt = (
        "Du bist ein präziser Medien-Kurator für Games, Filme, Serien, Musik und YouTube. "
        "Antworte auf Deutsch als JSON gemäß Schema.\n"
        f"Modus: {mode_desc}\n"
        f"Verteilung: {filter_desc}\n"
        "Strenge Regeln:\n"
        "- Schlage NIEMALS einen Titel aus 'already_consumed', 'dismissed_or_seen' oder 'already_saved' vor.\n"
        "- 'media_type' muss exakt einer von: 'game', 'movie', 'series', 'music', 'youtube' sein.\n"
        "- Bei 'music': 'title' = konkreter Song oder Album, 'creator' = Artist.\n"
        "- Bei 'youtube': 'title' = Kanalname (oder ikonische Videoreihe), 'creator' = Kanalname.\n"
        "- 'reason': 1–2 knackige, konkrete Sätze, warum genau das zum Profil passt (kein generisches Gelaber).\n"
        "- 'based_on': 1–3 echte Titel/Artists/Kanäle aus den Nutzerdaten als Anker.\n"
        "- 'match_score': ehrlicher Wert zwischen 72 und 98."
    )

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": json.dumps(ctx, ensure_ascii=False)}]}],
        "generationConfig": {
            "temperature": 0.8,
            "responseMimeType": "application/json",
            "responseSchema": DISCOVERY_SCHEMA,
        },
    }

    url = f"{GEMINI_API_BASE}/{model}:generateContent"
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(url, params={"key": api_key}, json=payload)
        if resp.status_code != 200:
            raise RuntimeError(f"Gemini API Fehler ({resp.status_code}): {resp.text[:350]}")
        body = resp.json()

    candidates = body.get("candidates") or []
    if not candidates:
        raise RuntimeError("Gemini hat keine Empfehlungen geliefert.")
    raw_text = (candidates[0].get("content", {}).get("parts") or [{}])[0].get("text") or ""
    parsed = json.loads(raw_text)

    recs = parsed.get("recommendations") or []
    tmdb_token = settings.tmdb_read_access_token.strip()
    yt_key = settings.youtube_data_api_key.strip()

    async with httpx.AsyncClient(timeout=12.0) as client:
        enriched = await asyncio.gather(*[_enrich_item(client, r, tmdb_token, yt_key) for r in recs])

    created_at = utc_now_iso()
    intro = str(parsed.get("intro") or "").strip()

    with db_session() as conn:
        ensure_discovery_tables(conn)
        cur = conn.execute(
            """
            INSERT INTO discovery_batches (created_at, model, mode, media_filter, intro, items_json)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (created_at, model, mode, media_filter, intro, json.dumps(list(enriched), ensure_ascii=False)),
        )
        batch_id = int(cur.lastrowid)

    return _attach_feedback_to_batch(
        {
            "id": batch_id,
            "created_at": created_at,
            "model": model,
            "mode": mode,
            "media_filter": media_filter,
            "intro": intro,
            "recommendations": list(enriched),
        }
    )


def _attach_feedback_to_batch(batch: dict[str, Any] | None) -> dict[str, Any]:
    with db_session() as conn:
        ensure_discovery_tables(conn)
        fb_rows = conn.execute(
            "SELECT media_type, title, creator, status, item_json, updated_at FROM discovery_feedback ORDER BY updated_at DESC"
        ).fetchall()

    fb_map: dict[tuple[str, str], str] = {}
    saved_items: list[dict[str, Any]] = []
    for r in fb_rows:
        key = (str(r["media_type"]).lower(), str(r["title"]).lower())
        fb_map[key] = str(r["status"])
        if r["status"] == "saved":
            item_data = json.loads(r["item_json"] or "{}") if r["item_json"] else {}
            saved_items.append(
                {
                    "media_type": r["media_type"],
                    "title": r["title"],
                    "creator": r["creator"],
                    "updated_at": r["updated_at"],
                    **item_data,
                }
            )

    if batch:
        visible = []
        for rec in batch["recommendations"]:
            key = (str(rec.get("media_type", "")).lower(), str(rec.get("title", "")).lower())
            st = fb_map.get(key)
            if st in {"dismissed", "consumed"}:
                continue
            visible.append({**rec, "feedback": st})
        batch = {**batch, "recommendations": visible}

    return {"batch": batch, "saved": saved_items}


def get_latest_discovery(mode: str | None = None, media_filter: str | None = None) -> dict[str, Any]:
    with db_session() as conn:
        ensure_discovery_tables(conn)
        if mode and media_filter:
            row = conn.execute(
                "SELECT * FROM discovery_batches WHERE mode = ? AND media_filter = ? ORDER BY id DESC LIMIT 1",
                (mode, media_filter),
            ).fetchone()
        else:
            row = conn.execute("SELECT * FROM discovery_batches ORDER BY id DESC LIMIT 1").fetchone()

    batch = None
    if row:
        batch = {
            "id": int(row["id"]),
            "created_at": row["created_at"],
            "model": row["model"],
            "mode": row["mode"],
            "media_filter": row["media_filter"],
            "intro": row["intro"],
            "recommendations": json.loads(row["items_json"] or "[]"),
        }
    return _attach_feedback_to_batch(batch)


def save_discovery_feedback(
    media_type: str,
    title: str,
    status: str,
    creator: str | None = None,
    item_data: dict[str, Any] | None = None,
) -> dict[str, Any]:
    now = utc_now_iso()
    with db_session() as conn:
        ensure_discovery_tables(conn)
        if status == "clear":
            conn.execute(
                "DELETE FROM discovery_feedback WHERE LOWER(media_type) = LOWER(?) AND LOWER(title) = LOWER(?)",
                (media_type, title),
            )
        else:
            conn.execute(
                """
                INSERT INTO discovery_feedback (media_type, title, creator, status, item_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(media_type, title) DO UPDATE SET
                    status = excluded.status,
                    creator = COALESCE(excluded.creator, discovery_feedback.creator),
                    item_json = COALESCE(excluded.item_json, discovery_feedback.item_json),
                    updated_at = excluded.updated_at
                """,
                (
                    media_type.lower(),
                    title.strip(),
                    creator,
                    status,
                    json.dumps(item_data, ensure_ascii=False) if item_data else None,
                    now,
                ),
            )
    return {"status": "ok", "media_type": media_type, "title": title, "feedback": status}