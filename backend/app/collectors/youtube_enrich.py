from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any

import httpx

from app.config import get_settings
from app.db.database import db_session
from app.db.repository import set_collector_state, utc_now_iso
from app.schemas.models import SyncResponse

logger = logging.getLogger("media_dna.youtube_enrich")

YT_VIDEOS_API = "https://www.googleapis.com/youtube/v3/videos"
BATCH_SIZE = 50
TAKEOUT_WATCH_RATIO = 0.80
TAKEOUT_MAX_VIDEO_SECONDS = 7200  # 2h Deckel fuer lange Video-Essays/Podcasts (Streams werden entfernt)

ISO_DURATION_RE = re.compile(
    r"^P(?:(?P<days>\d+)D)?T?(?:(?P<hours>\d+)H)?(?:(?P<minutes>\d+)M)?(?:(?P<seconds>\d+)S)?$"
)

YT_CATEGORIES: dict[str, str] = {
    "1": "Film & Animation",
    "2": "Autos & Vehicles",
    "10": "Music",
    "15": "Pets & Animals",
    "17": "Sports",
    "18": "Short Movies",
    "19": "Travel & Events",
    "20": "Gaming",
    "22": "People & Blogs",
    "23": "Comedy",
    "24": "Entertainment",
    "25": "News & Politics",
    "26": "Howto & Style",
    "27": "Education",
    "28": "Science & Technology",
    "29": "Nonprofits & Activism",
}


def parse_iso_duration(raw: str | None) -> int:
    if not raw:
        return 0
    m = ISO_DURATION_RE.match(raw.strip())
    if not m:
        return 0
    days = int(m.group("days") or 0)
    hours = int(m.group("hours") or 0)
    minutes = int(m.group("minutes") or 0)
    seconds = int(m.group("seconds") or 0)
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


def detect_is_stream(api_data: dict[str, Any], duration_sec: int) -> bool:
    """Erkennt aktive Livestreams und Stream-VODs (ab 40 Min. mit liveStreamingDetails), laesst kurze Premieren in Ruhe."""
    snippet = api_data.get("snippet") or {}
    live_state = str(snippet.get("liveBroadcastContent") or "none").lower()
    if live_state in {"live", "upcoming"}:
        return True

    live_details = api_data.get("liveStreamingDetails")
    if live_details:
        if duration_sec == 0 or duration_sec >= 2400:
            return True
    return False


def detect_is_short(
    existing_type: str,
    duration_sec: int,
    title: str,
    tags: list[str],
    existing_meta: dict[str, Any],
) -> bool:
    if existing_type == "youtube_short" or existing_meta.get("is_short") is True:
        return True
    if 0 < duration_sec <= 61:
        return True
    t_low = (title or "").lower()
    if "#shorts" in t_low or "#short" in t_low:
        return True
    if any(tag.strip().lower() in {"shorts", "#shorts", "youtube shorts"} for tag in tags):
        return True
    return False


class YouTubeEnrichCollector:
    name = "youtube_enrich"

    async def run_sync(self) -> SyncResponse:
        settings = get_settings()
        api_key = settings.youtube_data_api_key.strip()
        if not api_key:
            raise ValueError("YOUTUBE_DATA_API_KEY muss in .env gesetzt sein.")

        with db_session() as conn:
            set_collector_state(conn, self.name, status="running")
            rows = conn.execute(
                """
                SELECT id, external_id, media_type, title, creator, release_date,
                       genres_json, metadata_json, cover_url
                FROM media_items
                WHERE source = 'youtube'
                  AND metadata_json NOT LIKE '%"yt_api_v2": true%'
                ORDER BY id DESC
                """
            ).fetchall()

        if not rows:
            with db_session() as conn:
                set_collector_state(conn, self.name, status="ok", last_error=None, mark_success=True)
            return SyncResponse(collector_name=self.name, status="ok", items_upserted=0, events_inserted=0)

        items_updated = 0
        events_updated = 0
        shorts_found = 0
        streams_removed = 0
        missing_count = 0

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                for start in range(0, len(rows), BATCH_SIZE):
                    batch = rows[start : start + BATCH_SIZE]
                    vid_ids = [str(r["external_id"]) for r in batch]

                    resp = await client.get(
                        YT_VIDEOS_API,
                        params={
                            "part": "snippet,contentDetails,liveStreamingDetails",
                            "id": ",".join(vid_ids),
                            "key": api_key,
                        },
                    )
                    if resp.status_code in {400, 403}:
                        raise RuntimeError(f"YouTube API Fehler ({resp.status_code}): {resp.text[:300]}")
                    resp.raise_for_status()

                    api_items = {
                        item["id"]: item
                        for item in (resp.json().get("items") or [])
                        if item.get("id")
                    }

                    now_iso = utc_now_iso()
                    with db_session() as conn:
                        for r in batch:
                            item_id = int(r["id"])
                            vid_id = str(r["external_id"])
                            meta = json.loads(r["metadata_json"] or "{}")
                            api_data = api_items.get(vid_id)

                            if not api_data:
                                meta["yt_api_enriched"] = True
                                meta["yt_api_v2"] = True
                                meta["yt_api_missing"] = True
                                meta["yt_api_enriched_at"] = now_iso
                                conn.execute(
                                    "UPDATE media_items SET metadata_json = ?, updated_at = ? WHERE id = ?",
                                    (json.dumps(meta, ensure_ascii=False), now_iso, item_id),
                                )
                                missing_count += 1
                                continue

                            snippet = api_data.get("snippet") or {}
                            details = api_data.get("contentDetails") or {}
                            duration_sec = parse_iso_duration(details.get("duration"))

                            # Livestreams / Stream-VODs komplett aus der DB entfernen
                            if detect_is_stream(api_data, duration_sec):
                                conn.execute("DELETE FROM media_items WHERE id = ?", (item_id,))
                                streams_removed += 1
                                continue

                            api_title = (snippet.get("title") or "").strip() or str(r["title"])
                            api_channel = (snippet.get("channelTitle") or "").strip()
                            published_at = (snippet.get("publishedAt") or "")[:10] or None
                            cat_id = str(snippet.get("categoryId") or "")
                            cat_name = YT_CATEGORIES.get(cat_id)
                            raw_tags = [str(t).strip() for t in (snippet.get("tags") or []) if str(t).strip()]

                            is_short = detect_is_short(
                                existing_type=str(r["media_type"]),
                                duration_sec=duration_sec,
                                title=api_title,
                                tags=raw_tags,
                                existing_meta=meta,
                            )
                            new_media_type = "youtube_short" if is_short else "youtube"
                            include_in_dna = 0 if is_short else 1
                            if is_short:
                                shorts_found += 1

                            genres = [cat_name] if cat_name else json.loads(r["genres_json"] or "[]")
                            creator = r["creator"]
                            if (not creator or creator == "Unknown Channel") and api_channel:
                                creator = api_channel

                            thumbs = snippet.get("thumbnails") or {}
                            best_thumb = (
                                (thumbs.get("medium") or {}).get("url")
                                or (thumbs.get("high") or {}).get("url")
                                or r["cover_url"]
                            )

                            meta["duration_seconds"] = duration_sec
                            meta["category_id"] = cat_id or None
                            meta["category_name"] = cat_name
                            meta["is_short"] = is_short
                            meta["yt_tags"] = raw_tags[:12]
                            meta["yt_api_enriched"] = True
                            meta["yt_api_v2"] = True
                            meta["yt_api_enriched_at"] = now_iso

                            conn.execute(
                                """
                                UPDATE media_items
                                SET media_type = ?,
                                    title = ?,
                                    creator = ?,
                                    release_date = COALESCE(?, release_date),
                                    genres_json = ?,
                                    metadata_json = ?,
                                    cover_url = COALESCE(?, cover_url),
                                    include_in_dna = ?,
                                    updated_at = ?
                                WHERE id = ?
                                """,
                                (
                                    new_media_type,
                                    api_title,
                                    creator,
                                    published_at,
                                    json.dumps(genres, ensure_ascii=False),
                                    json.dumps(meta, ensure_ascii=False),
                                    best_thumb,
                                    include_in_dna,
                                    now_iso,
                                    item_id,
                                ),
                            )
                            items_updated += 1

                            # Alle Takeout-Events sauber auf 80% aktualisieren (Extension-Events bleiben unberuehrt)
                            if duration_sec > 0:
                                if is_short:
                                    est_sec = min(duration_sec, 60)
                                else:
                                    est_sec = min(
                                        max(15, int(round(duration_sec * TAKEOUT_WATCH_RATIO))),
                                        TAKEOUT_MAX_VIDEO_SECONDS,
                                    )
                                cur = conn.execute(
                                    """
                                    UPDATE consumption_events
                                    SET duration_seconds = ?
                                    WHERE media_item_id = ?
                                      AND raw_meta_json LIKE '%"google_takeout"%'
                                    """,
                                    (est_sec, item_id),
                                )
                                events_updated += cur.rowcount or 0

                    await asyncio.sleep(0.05)

            with db_session() as conn:
                set_collector_state(conn, self.name, status="ok", last_error=None, mark_success=True)

            logger.info(
                "YouTube Enrichment v2 OK: %s Videos/Shorts (%s Shorts), %s Streams geloescht, %s nicht mehr verfuegbar, %s Takeout-Views auf 80%% gesetzt.",
                items_updated,
                shorts_found,
                streams_removed,
                missing_count,
                events_updated,
            )
            return SyncResponse(
                collector_name=self.name,
                status="ok",
                items_upserted=items_updated,
                events_inserted=events_updated,
            )
        except Exception as exc:
            with db_session() as conn:
                set_collector_state(conn, self.name, status="error", last_error=str(exc))
            raise