from __future__ import annotations

import csv
import io
import json
import re
import sqlite3
import zipfile
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from app.db.database import db_session
from app.db.repository import utc_now_iso

WEEKDAY_LABELS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]
WEEKDAY_FULL = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]

CHANNEL_JSON_RE = re.compile(r"(?:^|/)messages/c?(\d+)/channel\.json$", re.IGNORECASE)
MESSAGES_FILE_RE = re.compile(r"(?:^|/)messages/c?(\d+)/messages\.(json|csv)$", re.IGNORECASE)
ANALYTICS_FILE_RE = re.compile(r"(?:^|/)activity/analytics/events-[^/]+\.json$", re.IGNORECASE)

CUSTOM_EMOJI_RE = re.compile(r"<(a?):([A-Za-z0-9_~]+):(\d+)>")
UNICODE_EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\U00002600-\U000027BF]")
URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
MENTION_RE = re.compile(r"<[@#][!&]?\d+>")
WORD_RE = re.compile(r"[a-zA-ZäöüÄÖÜß]{3,28}")

STOPWORDS = {
    # Deutsch
    "und", "oder", "aber", "dass", "das", "der", "die", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer",
    "ich", "mir", "mich", "dir", "dich", "wir", "uns", "ihr", "euch", "sie", "ihm", "ihn", "sein", "seine", "mein", "meine",
    "dein", "deine", "ist", "sind", "war", "waren", "bin", "bist", "hat", "hast", "haben", "hab", "habe", "hatte", "wird",
    "werden", "wurde", "kann", "kannst", "können", "muss", "musst", "müssen", "will", "willst", "wollen", "soll", "sollte",
    "nicht", "kein", "keine", "keinen", "mit", "von", "vom", "auf", "aus", "bei", "für", "fuer", "über", "ueber", "unter",
    "vor", "nach", "seit", "bis", "zum", "zur", "wie", "was", "wer", "wen", "wem", "wo", "wann", "warum", "wenn", "weil",
    "dann", "denn", "doch", "auch", "noch", "schon", "nur", "mal", "jetzt", "hier", "dort", "immer", "nie", "wieder",
    "sehr", "mehr", "viel", "viele", "alles", "alle", "etwas", "nichts", "man", "sich", "als", "wie", "halt", "einfach",
    "echt", "voll", "ganz", "also", "eben", "gerade", "heute", "morgen", "gestern", "gibt", "geht", "mach", "machen", "macht",
    # Englisch
    "the", "and", "that", "this", "with", "from", "your", "you", "are", "was", "were", "for", "not", "but", "what", "when",
    "where", "who", "how", "why", "have", "has", "had", "will", "would", "could", "should", "can", "just", "like", "about",
    "there", "their", "they", "them", "then", "than", "into", "out", "all", "one", "two", "get", "got", "its", "dont", "cant",
    "thats", "didnt", "doesnt", "really", "very", "much", "more", "some", "any", "only", "been", "being", "here", "too",
    "https", "http", "www", "com", "org", "net", "tenor", "giphy", "gif", "png", "jpg", "mp4", "cdn", "discordapp",
}

INTERESTING_ANALYTICS = {
    "join_voice_channel",
    "leave_voice_channel",
    "add_reaction",
    "launch_game",
    "game_opened",
    "app_opened",
}


def ensure_discord_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS discord_meta (
            key TEXT PRIMARY KEY,
            value TEXT
        );

        CREATE TABLE IF NOT EXISTS discord_channels (
            channel_id TEXT PRIMARY KEY,
            channel_name TEXT NOT NULL,
            channel_type TEXT,
            guild_id TEXT,
            guild_name TEXT,
            is_dm INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS discord_messages (
            message_id TEXT PRIMARY KEY,
            channel_id TEXT NOT NULL,
            sent_at TEXT NOT NULL,
            word_count INTEGER NOT NULL DEFAULT 0,
            char_count INTEGER NOT NULL DEFAULT 0,
            attachment_count INTEGER NOT NULL DEFAULT 0,
            has_link INTEGER NOT NULL DEFAULT 0,
            emojis_json TEXT NOT NULL DEFAULT '[]',
            tokens_json TEXT NOT NULL DEFAULT '[]',
            preview TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_discord_messages_sent_at ON discord_messages(sent_at);
        CREATE INDEX IF NOT EXISTS idx_discord_messages_channel ON discord_messages(channel_id);

        CREATE TABLE IF NOT EXISTS discord_activity_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_type TEXT NOT NULL,
            occurred_at TEXT NOT NULL,
            guild_id TEXT,
            detail TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_discord_activity_at ON discord_activity_events(occurred_at);
        """
    )


def _normalize_discord_ts(raw: str | None) -> str | None:
    if not raw:
        return None
    s = str(raw).strip().strip('"')
    if not s:
        return None
    # Formate: "2026-05-12 21:04:11", "2026-05-12 21:04:11.123000+00:00", "2026-05-12T21:04:11Z"
    s_iso = s.replace(" ", "T", 1)
    if s_iso.endswith("Z"):
        s_iso = s_iso[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s_iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        if len(s) >= 19 and s[4] == "-" and s[7] == "-":
            return s[:10] + "T" + s[11:19] + "Z"
        return None


def _parse_local_dt(iso_str: str) -> datetime | None:
    try:
        s = iso_str[:-1] + "+00:00" if iso_str.endswith("Z") else iso_str
        return datetime.fromisoformat(s).astimezone()
    except Exception:
        return None


def _extract_message_features(contents: str, attachments: str) -> tuple[int, int, int, int, list[dict[str, Any]], list[str], str]:
    text = (contents or "").strip()
    att = (attachments or "").strip()
    att_count = len([x for x in re.split(r"[\s,]+", att) if x.startswith("http")]) if att else 0
    has_link = 1 if URL_RE.search(text) else 0

    emojis: list[dict[str, Any]] = []
    for anim, name, eid in CUSTOM_EMOJI_RE.findall(text):
        emojis.append({"key": f"custom:{eid}", "name": name, "id": eid, "animated": bool(anim), "is_custom": True})

    cleaned = CUSTOM_EMOJI_RE.sub(" ", text)
    cleaned = URL_RE.sub(" ", cleaned)
    cleaned = MENTION_RE.sub(" ", cleaned)

    for uni in UNICODE_EMOJI_RE.findall(cleaned):
        emojis.append({"key": f"uni:{uni}", "name": uni, "id": None, "animated": False, "is_custom": False})

    raw_words = [w for w in cleaned.split() if w]
    word_count = len(raw_words)
    char_count = len(text)

    tokens: list[str] = []
    for w in WORD_RE.findall(cleaned):
        lw = w.lower()
        if lw not in STOPWORDS:
            tokens.append(lw)

    preview = text[:160] if text else ("[Anhang]" if att_count > 0 else "")
    return word_count, char_count, att_count, has_link, emojis[:20], tokens[:30], preview


def _is_dm_channel(ch_type: Any, guild_name: str | None, index_label: str) -> bool:
    if ch_type in {1, 3, "DM", "GROUP_DM", "1", "3"}:
        return True
    if guild_name:
        return False
    low = (index_label or "").lower()
    if low.startswith("direct message") or low.startswith("group dm"):
        return True
    return True if not guild_name else False


def _clean_dm_label(label: str, fallback: str) -> str:
    s = (label or "").strip()
    if not s:
        return fallback
    for prefix in ("Direct Message with ", "Direktnachricht mit "):
        if s.startswith(prefix):
            s = s[len(prefix) :].strip()
    if s.endswith("#0"):
        s = s[:-2]
    return s or fallback


def import_discord_package(zip_path: Path) -> dict[str, Any]:
    if not zip_path.exists():
        raise FileNotFoundError(f"Discord-Paket nicht gefunden: {zip_path}")

    channels_to_save: list[tuple[Any, ...]] = []
    messages_to_save: list[tuple[Any, ...]] = []
    analytics_to_save: list[tuple[Any, ...]] = []
    username = ""
    has_analytics = False

    with zipfile.ZipFile(zip_path, "r") as zf:
        names = zf.namelist()
        lower_map = {n.lower(): n for n in names}

        # 1. Optionale Metadaten: Account, Server-Index, Channel-Index
        for cand in ("account/user.json", "user.json"):
            hit = next((n for lk, n in lower_map.items() if lk.endswith(cand)), None)
            if hit:
                try:
                    u = json.loads(zf.read(hit).decode("utf-8", errors="replace"))
                    username = u.get("global_name") or u.get("username") or ""
                except Exception:
                    pass
                break

        servers_index: dict[str, str] = {}
        srv_hit = next((n for lk, n in lower_map.items() if lk.endswith("servers/index.json")), None)
        if srv_hit:
            try:
                raw_srv = json.loads(zf.read(srv_hit).decode("utf-8", errors="replace"))
                if isinstance(raw_srv, dict):
                    servers_index = {str(k): str(v) for k, v in raw_srv.items() if v}
            except Exception:
                pass

        msg_index: dict[str, str] = {}
        idx_hit = next((n for lk, n in lower_map.items() if lk.endswith("messages/index.json")), None)
        if idx_hit:
            try:
                raw_idx = json.loads(zf.read(idx_hit).decode("utf-8", errors="replace"))
                if isinstance(raw_idx, dict):
                    msg_index = {str(k): str(v) for k, v in raw_idx.items() if v}
            except Exception:
                pass

        # 2. Channels einsammeln
        channel_meta: dict[str, dict[str, Any]] = {}
        for name in names:
            m = CHANNEL_JSON_RE.search(name)
            if not m:
                continue
            cid = m.group(1)
            try:
                data = json.loads(zf.read(name).decode("utf-8", errors="replace"))
            except Exception:
                data = {}
            guild = data.get("guild") if isinstance(data.get("guild"), dict) else {}
            gid = str(guild.get("id") or "") or None
            gname = (guild.get("name") or (servers_index.get(gid) if gid else None) or "").strip() or None
            idx_label = msg_index.get(cid, "")
            is_dm = _is_dm_channel(data.get("type"), gname, idx_label)

            if is_dm:
                cname = _clean_dm_label(idx_label or str(data.get("name") or ""), f"DM #{cid[-4:]}")
            else:
                cname = (data.get("name") or idx_label or f"channel-{cid[-4:]}").strip()

            channel_meta[cid] = {
                "channel_id": cid,
                "channel_name": cname,
                "channel_type": str(data.get("type") or ""),
                "guild_id": gid,
                "guild_name": gname,
                "is_dm": 1 if is_dm else 0,
            }

        # 3. Nachrichten lesen (JSON & CSV)
        for name in names:
            m = MESSAGES_FILE_RE.search(name)
            if not m:
                continue
            cid = m.group(1)
            ext = m.group(2).lower()

            if cid not in channel_meta:
                idx_label = msg_index.get(cid, "")
                is_dm = _is_dm_channel(None, None, idx_label)
                channel_meta[cid] = {
                    "channel_id": cid,
                    "channel_name": _clean_dm_label(idx_label, f"Channel #{cid[-4:]}") if is_dm else (idx_label or f"channel-{cid[-4:]}"),
                    "channel_type": "",
                    "guild_id": None,
                    "guild_name": None,
                    "is_dm": 1 if is_dm else 0,
                }

            try:
                raw_bytes = zf.read(name)
                text_data = raw_bytes.decode("utf-8", errors="replace")
            except Exception:
                continue

            if ext == "json":
                try:
                    entries = json.loads(text_data)
                except Exception:
                    continue
                if not isinstance(entries, list):
                    continue
                for row in entries:
                    if not isinstance(row, dict):
                        continue
                    mid = str(row.get("ID") or row.get("id") or "").strip()
                    ts = _normalize_discord_ts(row.get("Timestamp") or row.get("timestamp"))
                    if not mid or not ts:
                        continue
                    contents = str(row.get("Contents") or row.get("contents") or "")
                    atts = str(row.get("Attachments") or row.get("attachments") or "")
                    wc, cc, ac, hl, em, tok, prev = _extract_message_features(contents, atts)
                    messages_to_save.append(
                        (
                            mid,
                            cid,
                            ts,
                            wc,
                            cc,
                            ac,
                            hl,
                            json.dumps(em, ensure_ascii=False),
                            json.dumps(tok, ensure_ascii=False),
                            prev,
                        )
                    )
            else:
                reader = csv.DictReader(io.StringIO(text_data))
                for row in reader:
                    mid = str(row.get("ID") or "").strip()
                    ts = _normalize_discord_ts(row.get("Timestamp"))
                    if not mid or not ts:
                        continue
                    contents = str(row.get("Contents") or "")
                    atts = str(row.get("Attachments") or "")
                    wc, cc, ac, hl, em, tok, prev = _extract_message_features(contents, atts)
                    messages_to_save.append(
                        (
                            mid,
                            cid,
                            ts,
                            wc,
                            cc,
                            ac,
                            hl,
                            json.dumps(em, ensure_ascii=False),
                            json.dumps(tok, ensure_ascii=False),
                            prev,
                        )
                    )

        for ch in channel_meta.values():
            channels_to_save.append(
                (
                    ch["channel_id"],
                    ch["channel_name"],
                    ch["channel_type"],
                    ch["guild_id"],
                    ch["guild_name"],
                    ch["is_dm"],
                )
            )

        # 4. Optionale Analytics streamen (Zeile fuer Zeile wegen Dateigroesse)
        for name in names:
            if not ANALYTICS_FILE_RE.search(name):
                continue
            has_analytics = True
            with zf.open(name) as fp:
                for raw_line in fp:
                    try:
                        ev = json.loads(raw_line.decode("utf-8", errors="ignore"))
                    except Exception:
                        continue
                    etype = str(ev.get("event_type") or "")
                    if etype not in INTERESTING_ANALYTICS:
                        continue
                    ts = _normalize_discord_ts(ev.get("timestamp"))
                    if not ts:
                        continue
                    gid = str(ev.get("guild_id") or "") or None
                    detail = str(ev.get("game") or ev.get("application_name") or ev.get("emoji_name") or "") or None
                    analytics_to_save.append((etype, ts, gid, detail))

    now_iso = utc_now_iso()
    with db_session() as conn:
        ensure_discord_tables(conn)
        conn.execute("DELETE FROM discord_messages")
        conn.execute("DELETE FROM discord_channels")
        conn.execute("DELETE FROM discord_activity_events")

        conn.executemany(
            """
            INSERT OR REPLACE INTO discord_channels
                (channel_id, channel_name, channel_type, guild_id, guild_name, is_dm)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            channels_to_save,
        )
        conn.executemany(
            """
            INSERT OR REPLACE INTO discord_messages
                (message_id, channel_id, sent_at, word_count, char_count, attachment_count,
                 has_link, emojis_json, tokens_json, preview)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            messages_to_save,
        )
        if analytics_to_save:
            conn.executemany(
                """
                INSERT INTO discord_activity_events (event_type, occurred_at, guild_id, detail)
                VALUES (?, ?, ?, ?)
                """,
                analytics_to_save,
            )

        meta_pairs = [
            ("imported_at", now_iso),
            ("source_file", zip_path.name),
            ("username", username),
            ("has_analytics", "1" if has_analytics else "0"),
            ("total_channels", str(len(channels_to_save))),
            ("total_messages", str(len(messages_to_save))),
        ]
        conn.executemany(
            "INSERT OR REPLACE INTO discord_meta (key, value) VALUES (?, ?)",
            meta_pairs,
        )

    return {
        "status": "ok",
        "username": username,
        "channels_imported": len(channels_to_save),
        "messages_imported": len(messages_to_save),
        "analytics_events": len(analytics_to_save),
        "has_analytics": has_analytics,
    }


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


def get_discord_stats(
    conn: sqlite3.Connection,
    year: int | None = None,
    scope: str = "all",
) -> dict[str, Any]:
    ensure_discord_tables(conn)
    meta_rows = conn.execute("SELECT key, value FROM discord_meta").fetchall()
    meta = {r["key"]: r["value"] for r in meta_rows}
    if not meta.get("imported_at"):
        return {
            "imported": False,
            "meta": None,
            "available_years": [],
            "year": year,
            "scope": scope,
        }

    year_rows = conn.execute(
        "SELECT DISTINCT substr(sent_at, 1, 4) AS yr FROM discord_messages WHERE length(sent_at) >= 4 ORDER BY yr DESC"
    ).fetchall()
    available_years = [int(r["yr"]) for r in year_rows if str(r["yr"]).isdigit() and 2015 <= int(r["yr"]) <= 2100]

    bounds = conn.execute("SELECT MIN(sent_at) AS first_ts, MAX(sent_at) AS last_ts FROM discord_messages").fetchone()

    conditions: list[str] = []
    params: list[Any] = []
    if year is not None:
        conditions.append("m.sent_at >= ? AND m.sent_at < ?")
        params.extend([f"{year}-01-01T00:00:00Z", f"{year + 1}-01-01T00:00:00Z"])
    if scope == "servers":
        conditions.append("c.is_dm = 0")
    elif scope == "dms":
        conditions.append("c.is_dm = 1")

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = conn.execute(
        f"""
        SELECT
            m.sent_at, m.word_count, m.char_count, m.attachment_count, m.has_link,
            m.emojis_json, m.tokens_json, m.preview,
            c.channel_id, c.channel_name, c.guild_name, c.is_dm
        FROM discord_messages m
        JOIN discord_channels c ON c.channel_id = m.channel_id
        {where_clause}
        ORDER BY m.sent_at ASC
        """,
        tuple(params),
    ).fetchall()

    total_messages = len(rows)
    total_words = 0
    total_attachments = 0
    total_links = 0
    night_messages = 0

    active_days: set[str] = set()
    day_counts: Counter[str] = Counter()
    hour_counts: Counter[int] = Counter()
    weekday_counts: Counter[int] = Counter()
    month_counts: Counter[str] = Counter()

    server_stats: dict[str, dict[str, Any]] = {}
    channel_stats: dict[str, dict[str, Any]] = {}
    dm_stats: dict[str, dict[str, Any]] = {}
    emoji_counts: Counter[str] = Counter()
    emoji_meta: dict[str, dict[str, Any]] = {}
    word_counts: Counter[str] = Counter()

    first_message: dict[str, Any] | None = None

    for r in rows:
        sent_at = str(r["sent_at"])
        wc = int(r["word_count"] or 0)
        ac = int(r["attachment_count"] or 0)
        hl = int(r["has_link"] or 0)
        cid = str(r["channel_id"])
        cname = str(r["channel_name"])
        gname = r["guild_name"]
        is_dm = bool(r["is_dm"])

        total_words += wc
        total_attachments += ac
        total_links += hl

        if first_message is None and (r["preview"] or "").strip():
            first_message = {
                "sent_at": sent_at,
                "channel": cname,
                "guild": gname,
                "is_dm": is_dm,
                "preview": r["preview"],
            }

        dt_local = _parse_local_dt(sent_at)
        day_str = dt_local.strftime("%Y-%m-%d") if dt_local else sent_at[:10]
        active_days.add(day_str)
        day_counts[day_str] += 1
        month_counts[day_str[:7]] += 1

        if dt_local:
            hr = dt_local.hour
            hour_counts[hr] += 1
            weekday_counts[dt_local.weekday()] += 1
            if hr >= 22 or hr < 5:
                night_messages += 1

        if not is_dm and gname:
            if gname not in server_stats:
                server_stats[gname] = {"guild_name": gname, "messages": 0, "words": 0}
            server_stats[gname]["messages"] += 1
            server_stats[gname]["words"] += wc

        if cid not in channel_stats:
            channel_stats[cid] = {
                "channel_name": cname,
                "guild_name": gname,
                "is_dm": is_dm,
                "messages": 0,
                "words": 0,
            }
        channel_stats[cid]["messages"] += 1
        channel_stats[cid]["words"] += wc

        if is_dm:
            if cid not in dm_stats:
                dm_stats[cid] = {"channel_name": cname, "messages": 0, "words": 0}
            dm_stats[cid]["messages"] += 1
            dm_stats[cid]["words"] += wc

        for em in json.loads(r["emojis_json"] or "[]"):
            key = em.get("key")
            if not key:
                continue
            emoji_counts[key] += 1
            if key not in emoji_meta:
                emoji_meta[key] = em

        for tok in json.loads(r["tokens_json"] or "[]"):
            word_counts[tok] += 1

    busiest_day = None
    if day_counts:
        bd, bcnt = day_counts.most_common(1)[0]
        busiest_day = {"date": bd, "messages": bcnt}

    peak_hour = None
    if hour_counts:
        bh, hcnt = hour_counts.most_common(1)[0]
        peak_hour = {"hour": bh, "label": f"{bh:02d}:00–{(bh + 1) % 24:02d}:00", "messages": hcnt}

    peak_weekday = None
    if weekday_counts:
        bw, wcnt = weekday_counts.most_common(1)[0]
        peak_weekday = {"day_index": bw, "label": WEEKDAY_FULL[bw], "messages": wcnt}

    top_servers = []
    for s in sorted(server_stats.values(), key=lambda x: x["messages"], reverse=True)[:10]:
        share = round((s["messages"] / total_messages) * 100.0, 1) if total_messages else 0.0
        top_servers.append({**s, "share_percent": share})

    top_channels = sorted(
        [c for c in channel_stats.values() if not c["is_dm"]],
        key=lambda x: x["messages"],
        reverse=True,
    )[:10]
    top_dms = sorted(dm_stats.values(), key=lambda x: x["messages"], reverse=True)[:10]

    top_emojis = []
    for key, cnt in emoji_counts.most_common(16):
        em = emoji_meta[key]
        eid = em.get("id")
        top_emojis.append(
            {
                "name": em.get("name", ""),
                "is_custom": bool(em.get("is_custom")),
                "image_url": f"https://cdn.discordapp.com/emojis/{eid}.webp?size=48" if eid else None,
                "count": cnt,
            }
        )

    # Optionale Analytics auswerten
    has_analytics = meta.get("has_analytics") == "1"
    analytics_summary = None
    if has_analytics:
        a_cond = "WHERE occurred_at >= ? AND occurred_at < ?" if year is not None else ""
        a_params = (f"{year}-01-01T00:00:00Z", f"{year + 1}-01-01T00:00:00Z") if year is not None else ()
        a_rows = conn.execute(
            f"SELECT event_type, detail FROM discord_activity_events {a_cond}",
            a_params,
        ).fetchall()
        a_counts: Counter[str] = Counter()
        game_launches: Counter[str] = Counter()
        for ar in a_rows:
            et = ar["event_type"]
            a_counts[et] += 1
            if et in {"launch_game", "game_opened"} and ar["detail"]:
                game_launches[ar["detail"]] += 1
        analytics_summary = {
            "voice_joins": a_counts.get("join_voice_channel", 0),
            "reactions_added": a_counts.get("add_reaction", 0),
            "app_opens": a_counts.get("app_opened", 0),
            "top_games_launched": [{"game": g, "launches": c} for g, c in game_launches.most_common(8)],
        }

    return {
        "imported": True,
        "year": year,
        "scope": scope,
        "available_years": available_years,
        "meta": {
            "imported_at": meta.get("imported_at"),
            "source_file": meta.get("source_file"),
            "username": meta.get("username") or None,
            "has_analytics": has_analytics,
            "first_message_at": bounds["first_ts"] if bounds else None,
            "last_message_at": bounds["last_ts"] if bounds else None,
        },
        "kpis": {
            "total_messages": total_messages,
            "total_words": total_words,
            "avg_words_per_message": round(total_words / total_messages, 1) if total_messages else 0.0,
            "total_attachments": total_attachments,
            "total_links": total_links,
            "active_days": len(active_days),
            "longest_streak_days": _longest_streak(active_days),
            "unique_channels": len(channel_stats),
            "unique_servers": len(server_stats),
            "night_owl_percent": round((night_messages / total_messages) * 100.0, 1) if total_messages else 0.0,
        },
        "highlights": {
            "busiest_day": busiest_day,
            "peak_hour": peak_hour,
            "peak_weekday": peak_weekday,
            "first_message": first_message,
        },
        "top_servers": top_servers,
        "top_channels": top_channels,
        "top_dms": top_dms,
        "top_emojis": top_emojis,
        "top_words": [{"word": w, "count": c} for w, c in word_counts.most_common(15)],
        "hourly_activity": [{"hour": h, "messages": hour_counts.get(h, 0)} for h in range(24)],
        "weekday_activity": [
            {"day_index": i, "label": WEEKDAY_LABELS[i], "messages": weekday_counts.get(i, 0)}
            for i in range(7)
        ],
        "monthly_activity": [{"month": m, "messages": month_counts[m]} for m in sorted(month_counts.keys())[-18:]],
        "analytics": analytics_summary,
    }