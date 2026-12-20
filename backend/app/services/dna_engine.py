from __future__ import annotations

import json
import sqlite3
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from app.config import get_settings
from app.db.database import db_session
from app.db.repository import utc_now_iso

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

DNA_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "archetype": {
            "type": "OBJECT",
            "properties": {
                "title": {"type": "STRING"},
                "tagline": {"type": "STRING"},
                "summary": {"type": "STRING"},
            },
            "required": ["title", "tagline", "summary"],
        },
        "core_pillars": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "name": {"type": "STRING"},
                    "weight": {"type": "INTEGER"},
                    "description": {"type": "STRING"},
                    "evidence": {"type": "ARRAY", "items": {"type": "STRING"}},
                },
                "required": ["name", "weight", "description", "evidence"],
            },
        },
        "current_phase": {
            "type": "OBJECT",
            "properties": {
                "window_days": {"type": "INTEGER"},
                "title": {"type": "STRING"},
                "summary": {"type": "STRING"},
                "rising_themes": {"type": "ARRAY", "items": {"type": "STRING"}},
                "fading_themes": {"type": "ARRAY", "items": {"type": "STRING"}},
            },
            "required": ["window_days", "title", "summary", "rising_themes", "fading_themes"],
        },
        "cross_media_bridges": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "theme": {"type": "STRING"},
                    "explanation": {"type": "STRING"},
                    "connections": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "media_type": {"type": "STRING"},
                                "title": {"type": "STRING"},
                            },
                            "required": ["media_type", "title"],
                        },
                    },
                },
                "required": ["theme", "explanation", "connections"],
            },
        },
        "behavioral_patterns": {
            "type": "OBJECT",
            "properties": {
                "completion_style": {"type": "STRING"},
                "binge_vs_graze": {"type": "STRING"},
                "blind_spots": {"type": "ARRAY", "items": {"type": "STRING"}},
            },
            "required": ["completion_style", "binge_vs_graze", "blind_spots"],
        },
        "taste_keywords": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
    "required": [
        "archetype",
        "core_pillars",
        "current_phase",
        "cross_media_bridges",
        "behavioral_patterns",
        "taste_keywords",
    ],
}


def ensure_dna_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS dna_snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL,
            model TEXT NOT NULL,
            window_days INTEGER NOT NULL,
            profile_json TEXT NOT NULL,
            stats_summary_json TEXT NOT NULL
        )
        """
    )


def _build_digest(conn: sqlite3.Connection, phase_days: int = 30) -> dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    cutoff_iso = (now_utc - timedelta(days=phase_days)).strftime("%Y-%m-%dT%H:%M:%SZ")

    def _query_window(since_iso: str | None) -> dict[str, Any]:
        where = "WHERE m.include_in_dna = 1"
        params: tuple[Any, ...] = ()
        if since_iso:
            where += " AND e.started_at >= ?"
            params = (since_iso,)

        rows = conn.execute(
            f"""
            SELECT
                m.id, m.media_type, m.source, m.title, m.creator,
                m.genres_json, m.tags_json, m.metadata_json,
                COUNT(e.id) AS events,
                SUM(e.duration_seconds) AS total_sec,
                MAX(e.progress_percent) AS max_progress,
                MAX(e.is_completed) AS completed
            FROM consumption_events e
            JOIN media_items m ON m.id = e.media_item_id
            {where}
            GROUP BY m.id
            """,
            params,
        ).fetchall()

        hours_by_type: Counter[str] = Counter()
        genre_weights: Counter[str] = Counter()
        music_artists: Counter[str] = Counter()
        yt_channels: Counter[str] = Counter()
        twitch_streamers: Counter[str] = Counter()
        twitch_categories: Counter[str] = Counter()
        buckets: dict[str, list[dict[str, Any]]] = {
            "game": [],
            "movie": [],
            "series": [],
            "music": [],
            "youtube": [],
            "live_tv": [],
            "twitch": [],
        }

        for r in rows:
            mtype = str(r["media_type"])
            sec = int(r["total_sec"] or 0)
            meta = json.loads(r["metadata_json"] or "{}")
            if mtype == "game" and since_iso is None:
                forever_sec = int(meta.get("playtime_forever_min") or 0) * 60
                sec = max(sec, forever_sec)

            hrs = round(sec / 3600.0, 2)
            hours_by_type[mtype] += hrs

            genres = json.loads(r["genres_json"] or "[]")
            tags = json.loads(r["tags_json"] or "[]")
            combined_tags = list(dict.fromkeys([*tags, *genres]))[:6]
            weight = max(hrs, int(r["events"] or 1) * 0.25)
            for t in combined_tags:
                if t:
                    genre_weights[t] += weight

            creator = (r["creator"] or "").strip()
            if mtype == "music" and creator:
                music_artists[creator] += hrs
            elif mtype == "youtube" and creator and creator != "Unknown Channel":
                yt_channels[creator] += max(hrs, int(r["events"] or 1) * 0.2)
            elif mtype == "twitch":
                if creator:
                    twitch_streamers[creator] += hrs
                cat = str(meta.get("category") or (genres[0] if genres else "")).strip()
                if cat:
                    twitch_categories[cat] += hrs

            if mtype in buckets:
                entry: dict[str, Any] = {
                    "title": r["title"],
                    "hours": hrs,
                    "events": int(r["events"] or 0),
                    "tags": combined_tags[:4],
                }
                if creator:
                    entry["creator"] = creator
                if r["max_progress"] is not None:
                    entry["progress_pct"] = round(float(r["max_progress"]), 1)
                if mtype == "game" and meta.get("achievement_percent") is not None:
                    entry["achievement_pct"] = meta.get("achievement_percent")
                if mtype == "twitch" and meta.get("category"):
                    entry["category"] = meta.get("category")
                buckets[mtype].append(entry)

        top_items = {
            "games": sorted(buckets["game"], key=lambda x: x["hours"], reverse=True)[:15],
            "movies": sorted(buckets["movie"], key=lambda x: (x["hours"], x["events"]), reverse=True)[:15],
            "series": sorted(buckets["series"], key=lambda x: (x["hours"], x["events"]), reverse=True)[:15],
            "top_tracks": sorted(buckets["music"], key=lambda x: (x["hours"], x["events"]), reverse=True)[:12],
            "top_artists": [{"artist": a, "hours": round(h, 2)} for a, h in music_artists.most_common(15)],
            "top_youtube_channels": [{"channel": c, "score": round(s, 2)} for c, s in yt_channels.most_common(12)],
            "top_youtube_videos": sorted(buckets["youtube"], key=lambda x: (x["hours"], x["events"]), reverse=True)[:12],
            "top_twitch_streamers": [{"streamer": s, "hours": round(h, 2)} for s, h in twitch_streamers.most_common(12)],
            "top_twitch_categories": [{"category": c, "hours": round(h, 2)} for c, h in twitch_categories.most_common(10)],
        }

        return {
            "hours_by_type": {k: round(v, 1) for k, v in hours_by_type.items()},
            "top_tags": [{"tag": t, "weight": round(w, 1)} for t, w in genre_weights.most_common(20)],
            "top_items": top_items,
            "total_unique_items": len(rows),
        }

    return {
        "generated_at": utc_now_iso(),
        "phase_window_days": phase_days,
        "all_time": _query_window(None),
        "current_phase": _query_window(cutoff_iso),
    }


async def generate_dna_snapshot(phase_days: int = 30) -> dict[str, Any]:
    settings = get_settings()
    api_key = settings.gemini_api_key.strip()
    model = settings.gemini_model.strip() or "gemini-3.5-flash-lite"
    if not api_key:
        raise ValueError("GEMINI_API_KEY muss in .env gesetzt sein.")

    with db_session() as conn:
        ensure_dna_table(conn)
        digest = _build_digest(conn, phase_days=phase_days)

    system_prompt = (
        "Du bist ein scharfsinniger Kultur- und Medienanalyst. "
        "Analysiere die realen Konsumdaten (Games, Filme, Serien, Musik, YouTube, Twitch) einer einzelnen Person "
        "und erstelle eine präzise, ehrliche 'Media DNA' auf Deutsch.\n"
        "Regeln:\n"
        "- Kein generisches Horoskop-Blabla, sondern konkrete Muster, die direkt aus den Titeln, Streamern und Genres folgen.\n"
        "- Nenne in 'evidence' und 'connections' ausschließlich echte Titel/Artists/Kanäle/Streamer aus den gelieferten Daten.\n"
        "- 'core_pillars': 4 bis 5 Säulen, 'weight' als Prozentzahl (Summe ca. 100).\n"
        "- 'cross_media_bridges': 3 bis 4 echte Querverbindungen über mindestens 2 verschiedene Medienarten hinweg.\n"
        "- Ton: direkt, intelligent, mit feiner Beobachtungsgabe – wie ein guter Freund, der deinen Geschmack durchschaut."
    )

    user_prompt = (
        f"Hier ist der verdichtete Medienkonsum (All-Time vs. letzte {phase_days} Tage):\n\n"
        + json.dumps(digest, ensure_ascii=False)
    )

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": 0.7,
            "responseMimeType": "application/json",
            "responseSchema": DNA_RESPONSE_SCHEMA,
        },
    }

    url = f"{GEMINI_API_BASE}/{model}:generateContent"
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(url, params={"key": api_key}, json=payload)
        if resp.status_code != 200:
            raise RuntimeError(f"Gemini API Fehler ({resp.status_code}): {resp.text[:400]}")
        body = resp.json()

    candidates = body.get("candidates") or []
    if not candidates:
        raise RuntimeError("Gemini hat keine Antwort geliefert.")
    raw_text = (candidates[0].get("content", {}).get("parts") or [{}])[0].get("text") or ""
    profile = json.loads(raw_text)

    created_at = utc_now_iso()
    stats_summary = {
        "all_time_hours": digest["all_time"]["hours_by_type"],
        "phase_hours": digest["current_phase"]["hours_by_type"],
        "all_time_items": digest["all_time"]["total_unique_items"],
        "phase_items": digest["current_phase"]["total_unique_items"],
    }

    with db_session() as conn:
        ensure_dna_table(conn)
        cur = conn.execute(
            """
            INSERT INTO dna_snapshots (created_at, model, window_days, profile_json, stats_summary_json)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                created_at,
                model,
                phase_days,
                json.dumps(profile, ensure_ascii=False),
                json.dumps(stats_summary, ensure_ascii=False),
            ),
        )
        snap_id = int(cur.lastrowid)

    return {
        "id": snap_id,
        "created_at": created_at,
        "model": model,
        "window_days": phase_days,
        "profile": profile,
        "stats_summary": stats_summary,
    }


def get_latest_dna_snapshot() -> dict[str, Any] | None:
    with db_session() as conn:
        ensure_dna_table(conn)
        row = conn.execute(
            "SELECT id, created_at, model, window_days, profile_json, stats_summary_json FROM dna_snapshots ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if not row:
            return None
        return {
            "id": int(row["id"]),
            "created_at": row["created_at"],
            "model": row["model"],
            "window_days": int(row["window_days"]),
            "profile": json.loads(row["profile_json"]),
            "stats_summary": json.loads(row["stats_summary_json"]),
        }


def list_dna_snapshots(limit: int = 10) -> list[dict[str, Any]]:
    with db_session() as conn:
        ensure_dna_table(conn)
        rows = conn.execute(
            "SELECT id, created_at, model, window_days, profile_json FROM dna_snapshots ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
        out = []
        for r in rows:
            prof = json.loads(r["profile_json"])
            out.append(
                {
                    "id": int(r["id"]),
                    "created_at": r["created_at"],
                    "model": r["model"],
                    "window_days": int(r["window_days"]),
                    "archetype_title": (prof.get("archetype") or {}).get("title", "Media DNA"),
                }
            )
        return out