from __future__ import annotations

import json
import re
import sqlite3
from datetime import datetime
from typing import Any

import httpx

from app.config import get_settings
from app.db.database import db_session
from app.services.dna_engine import get_latest_dna_snapshot

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

FORBIDDEN_SQL_RE = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|PRAGMA|ATTACH|DETACH|VACUUM|REINDEX|TRIGGER)\b",
    re.IGNORECASE,
)

DB_SCHEMA_HINT = """
Verfügbare SQLite-Tabellen (nur lesend mit SELECT abfragbar):
1. media_items(id, media_type, source, external_id, title, creator, release_date, genres_json, tags_json, metadata_json, include_in_dna)
  - media_type: 'game', 'movie', 'series', 'music', 'youtube', 'youtube_short', 'live_tv', 'twitch'
  - source: 'steam', 'ynotv', 'stremio', 'spotify', 'listenbrainz', 'youtube', 'twitch'
  - Hinweis Steam: Die gesamte All-Time-Spielzeit (in Minuten) steht zusätzlich in json_extract(metadata_json, '$.playtime_forever_min').
  - Hinweis Twitch: Der Streamer-Name steht in creator, die gespielte Kategorie/Spiel in json_extract(metadata_json, '$.category').
2. consumption_events(id, media_item_id, source, started_at, ended_at, duration_seconds, progress_percent, is_completed)
  - started_at ist ISO-8601 UTC ('YYYY-MM-DDTHH:MM:SSZ'). Stunden = ROUND(SUM(duration_seconds) / 3600.0, 2).
3. discord_channels(channel_id, channel_name, channel_type, guild_id, guild_name, is_dm)
4. discord_messages(message_id, channel_id, sent_at, word_count, char_count, attachment_count, has_link, preview)
5. dna_snapshots(id, created_at, model, window_days, profile_json)
""".strip()

CHAT_TOOLS: list[dict[str, Any]] = [
    {
        "functionDeclarations": [
            {
                "name": "query_database",
                "description": (
                    "Führt eine schreibgeschützte SQLite-SELECT-Abfrage auf der lokalen Medien-Datenbank aus "
                    "(Games, Filme, Serien, Musik, YouTube, Twitch, Discord). Nutze dieses Tool für alle Zahlen, Stunden, "
                    "Rankings, Zeiträume, Verläufe oder Fragen nach bestimmten Titeln/Artists/Kanälen/Streamern."
                ),
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "sql": {
                            "type": "STRING",
                            "description": "Gültige SQLite SELECT- oder WITH-Abfrage (max. 50 Zeilen).",
                        },
                        "purpose": {
                            "type": "STRING",
                            "description": "Kurze deutsche Beschreibung, was abgefragt wird (z. B. 'Top Artists der letzten 30 Tage').",
                        },
                    },
                    "required": ["sql"],
                },
            },
            {
                "name": "get_taste_profile",
                "description": (
                    "Lädt die aktuellste Media DNA (Archetyp, Säulen, aktuelle Phase, Cross-Media-Brücken, Blinde Flecken) "
                    "und die Top-Favoriten der letzten 30 Tage für persönliche Empfehlungen."
                ),
                "parameters": {"type": "OBJECT", "properties": {}},
            },
        ]
    }
]


_BLOCKED_TABLES = {"collector_state"}  # enthält OAuth-Tokens (Spotify) – nie an die KI geben
_ALLOWED_ACTIONS = {
    sqlite3.SQLITE_SELECT,
    sqlite3.SQLITE_READ,
    sqlite3.SQLITE_FUNCTION,
    sqlite3.SQLITE_RECURSIVE,
}


def _sql_authorizer(action: int, arg1: str | None, arg2: str | None, db: str | None, source: str | None) -> int:
    if action not in _ALLOWED_ACTIONS:
        return sqlite3.SQLITE_DENY
    if action == sqlite3.SQLITE_READ and (arg1 or "").lower() in _BLOCKED_TABLES:
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK


def _run_readonly_sql(sql: str) -> dict[str, Any]:
    cleaned = (sql or "").strip().rstrip(";").strip()
    if not cleaned:
        return {"error": "Leere SQL-Abfrage."}
    if ";" in cleaned:
        return {"error": "Nur eine einzelne SELECT-Abfrage pro Aufruf erlaubt."}
    upper = cleaned.upper()
    if not (upper.startswith("SELECT ") or upper.startswith("WITH ")):
        return {"error": "Nur SELECT- oder WITH-Abfragen sind erlaubt."}
    if FORBIDDEN_SQL_RE.search(cleaned):
        return {"error": "Schreibende oder administrative SQL-Befehle sind gesperrt."}

    db_uri = get_settings().resolved_db_path.resolve().as_uri() + "?mode=ro"
    conn = sqlite3.connect(db_uri, uri=True, timeout=5.0)
    conn.row_factory = sqlite3.Row
    conn.set_authorizer(_sql_authorizer)
    try:
        cur = conn.execute(cleaned)
        rows = cur.fetchmany(51)
        truncated = len(rows) > 50
        data = [dict(r) for r in rows[:50]]
        return {"row_count": len(data), "truncated": truncated, "rows": data}
    except Exception as exc:
        return {"error": f"SQLite-Fehler: {exc}"}
    finally:
        conn.close()


def _get_taste_profile() -> dict[str, Any]:
    snap = get_latest_dna_snapshot()
    with db_session() as conn:
        recent_rows = conn.execute(
            """
            SELECT m.media_type, m.title, m.creator, COUNT(e.id) AS plays,
                   ROUND(SUM(e.duration_seconds)/3600.0, 2) AS hours
            FROM consumption_events e
            JOIN media_items m ON m.id = e.media_item_id
            WHERE e.started_at >= datetime('now', '-30 days')
              AND m.include_in_dna = 1
            GROUP BY m.id
            ORDER BY hours DESC, plays DESC
            LIMIT 25
            """
        ).fetchall()
    return {
        "media_dna": snap["profile"] if snap else None,
        "recent_30d_highlights": [dict(r) for r in recent_rows],
    }


def _execute_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "query_database":
        return _run_readonly_sql(str(args.get("sql") or ""))
    if name == "get_taste_profile":
        return _get_taste_profile()
    return {"error": f"Unbekanntes Tool: {name}"}


async def ask_media_ai(message: str, history: list[dict[str, str]] | None = None) -> dict[str, Any]:
    settings = get_settings()
    api_key = settings.gemini_api_key.strip()
    model = settings.gemini_model.strip() or "gemini-3.5-flash-lite"
    if not api_key:
        raise ValueError("GEMINI_API_KEY muss in .env gesetzt sein.")

    now_local = datetime.now().astimezone().strftime("%Y-%m-%d %H:%M (%A)")
    system_prompt = (
        "Du bist der persönliche KI-Assistent direkt in der lokalen 'Media DNA'-App des Nutzers. "
        f"Aktuelles Datum/Uhrzeit: {now_local}.\n"
        "Du kannst Fragen zu allen gespeicherten Medien-, Twitch- & Discord-Daten exakt beantworten und passende Empfehlungen geben.\n"
        "Regeln:\n"
        "- Rate NIEMALS Zahlen, Stunden, Daten oder Rankings – nutze immer 'query_database', um die echten Fakten aus SQLite zu holen.\n"
        "- Bei Musik/Songs: beachte, dass Daten sowohl aus 'listenbrainz' als auch aus 'spotify' kommen können (media_type = 'music').\n"
        "- Bei Empfehlungen: nutze 'get_taste_profile' (und optional 'query_database' für kürzliche Favoriten) und schlage konkrete, treffsichere Titel vor, die der Nutzer noch nicht konsumiert hat.\n"
        "- Antworte locker, direkt, klar strukturiert und auf Deutsch – kein aufgeblähtes KI-Geschwafel.\n\n"
        + DB_SCHEMA_HINT
    )

    contents: list[dict[str, Any]] = []
    for turn in (history or [])[-10:]:
        role = "model" if turn.get("role") == "model" else "user"
        txt = (turn.get("text") or "").strip()
        if txt:
            contents.append({"role": role, "parts": [{"text": txt}]})
    contents.append({"role": "user", "parts": [{"text": message.strip()}]})

    url = f"{GEMINI_API_BASE}/{model}:generateContent"
    tools_used: list[dict[str, Any]] = []

    async with httpx.AsyncClient(timeout=60.0) as client:
        for _ in range(5):
            payload = {
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": contents,
                "tools": CHAT_TOOLS,
                "generationConfig": {"temperature": 0.4},
            }
            resp = await client.post(url, params={"key": api_key}, json=payload)
            if resp.status_code != 200:
                raise RuntimeError(f"Gemini Chat Fehler ({resp.status_code}): {resp.text[:350]}")
            body = resp.json()

            candidates = body.get("candidates") or []
            if not candidates:
                raise RuntimeError("Gemini hat keine Antwort geliefert.")

            model_content = candidates[0].get("content") or {}
            parts = model_content.get("parts") or []
            fn_calls = [p["functionCall"] for p in parts if isinstance(p, dict) and "functionCall" in p]

            if not fn_calls:
                text_parts = [str(p.get("text") or "") for p in parts if isinstance(p, dict) and p.get("text")]
                answer = "\n".join(text_parts).strip() or "Ich konnte leider keine Antwort formulieren."
                return {"answer": answer, "model": model, "tools_used": tools_used}

            contents.append(model_content)

            response_parts: list[dict[str, Any]] = []
            for fc in fn_calls:
                fn_name = str(fc.get("name") or "")
                fn_args = fc.get("args") if isinstance(fc.get("args"), dict) else {}
                result = _execute_tool(fn_name, fn_args)
                tools_used.append(
                    {
                        "tool": fn_name,
                        "purpose": fn_args.get("purpose") or ("Media DNA & Favoriten geladen" if fn_name == "get_taste_profile" else "Datenbank-Abfrage"),
                        "sql": fn_args.get("sql") if fn_name == "query_database" else None,
                        "row_count": result.get("row_count") if isinstance(result, dict) else None,
                        "error": result.get("error") if isinstance(result, dict) else None,
                    }
                )
                response_parts.append(
                    {
                        "functionResponse": {
                            "name": fn_name,
                            "response": {"result": result},
                        }
                    }
                )

            contents.append({"role": "user", "parts": response_parts})

    return {
        "answer": "Die Anfrage brauchte zu viele Zwischenschritte – formulier sie gern etwas konkreter.",
        "model": model,
        "tools_used": tools_used,
    }