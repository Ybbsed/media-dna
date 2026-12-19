from __future__ import annotations

import json
import re
from pathlib import Path

from app.collectors.base import make_event_hash
from app.config import get_settings
from app.db.database import db_session, init_db
from app.db.repository import insert_event, set_collector_state, upsert_media_item
from app.schemas.models import NormalizedEvent, NormalizedMediaItem, TakeoutImportResponse

VIDEO_ID_RE = re.compile(r"(?:v=|youtu\.be/|shorts/)([A-Za-z0-9_-]{11})")
AD_MARKERS = {"From Google Ads", "Aus Google Ads", "Von Google Anzeigen"}


def _clean_title(raw_title: str) -> str:
    t = (raw_title or "").strip()
    for prefix in ("Watched ", "Angesehen: ", "Du hast dir ", "Du hast "):
        if t.startswith(prefix):
            t = t[len(prefix) :]
    for suffix in (" angesehen", " gesehen"):
        if t.endswith(suffix):
            t = t[: -len(suffix)]
    return t.strip() or raw_title


def _normalize_iso(ts: str) -> str:
    s = ts.strip()
    if "." in s and s.endswith("Z"):
        return s.split(".", 1)[0] + "Z"
    return s


def import_youtube_takeout(
    file_path: Path | None = None,
    assumed_duration_seconds: int = 0,
    verbose: bool = False,
) -> TakeoutImportResponse:
    settings = get_settings()
    target = file_path or (settings.data_dir / "watch-history.json")
    if not target.exists():
        raise FileNotFoundError(f"Takeout-Datei nicht gefunden: {target}")

    raw_entries = json.loads(target.read_text(encoding="utf-8"))
    if not isinstance(raw_entries, list):
        raise ValueError("watch-history.json hat kein gueltiges Listen-Format.")

    scanned = 0
    skipped = 0
    items_upserted = 0
    events_inserted = 0
    normal_videos = 0
    shorts_count = 0
    oldest_ts: str | None = None
    newest_ts: str | None = None

    with db_session() as conn:
        set_collector_state(conn, "youtube_takeout", status="running")
        item_cache: dict[str, int] = {}

        try:
            for entry in raw_entries:
                scanned += 1
                url = entry.get("titleUrl") or ""
                details = entry.get("details") or []
                if any(d.get("name") in AD_MARKERS for d in details if isinstance(d, dict)):
                    skipped += 1
                    continue

                match = VIDEO_ID_RE.search(url)
                raw_time = entry.get("time")
                if not match or not raw_time:
                    skipped += 1
                    continue

                video_id = match.group(1)
                title = _clean_title(entry.get("title") or video_id)
                subtitles = entry.get("subtitles") or []
                channel = (
                    subtitles[0].get("name")
                    if subtitles and isinstance(subtitles[0], dict) and subtitles[0].get("name")
                    else "Unknown Channel"
                )

                # Geloeschte/private Videos ohne echten Titel ueberspringen
                if title.startswith(("http://", "https://")) and channel == "Unknown Channel":
                    skipped += 1
                    continue

                watched_at = _normalize_iso(str(raw_time))
                is_short = "/shorts/" in url

                if oldest_ts is None or watched_at < oldest_ts:
                    oldest_ts = watched_at
                if newest_ts is None or watched_at > newest_ts:
                    newest_ts = watched_at

                if video_id not in item_cache:
                    item = NormalizedMediaItem(
                        media_type="youtube_short" if is_short else "youtube",
                        source="youtube",
                        external_id=video_id,
                        title=title,
                        creator=channel,
                        genres=[],
                        tags=[],
                        metadata={"url": url, "from_takeout": True, "is_short": is_short},
                        cover_url=f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
                        include_in_dna=not is_short,
                    )
                    item_cache[video_id] = upsert_media_item(conn, item)
                    items_upserted += 1
                    if is_short:
                        shorts_count += 1
                    else:
                        normal_videos += 1

                ev = NormalizedEvent(
                    source="youtube",
                    external_id=video_id,
                    started_at=watched_at,
                    duration_seconds=assumed_duration_seconds,
                    event_hash=make_event_hash("youtube", "takeout", video_id, watched_at),
                    raw_meta={"kind": "google_takeout", "duration_known": False, "is_short": is_short},
                )
                if insert_event(conn, item_cache[video_id], ev):
                    events_inserted += 1

            set_collector_state(conn, "youtube_takeout", status="ok", last_error=None, mark_success=True)
        except Exception as exc:
            set_collector_state(conn, "youtube_takeout", status="error", last_error=str(exc))
            raise

    if verbose:
        print("\n=== YouTube Takeout Import abgeschlossen ===")
        print(f"Gescannte Eintraege : {scanned:,}")
        print(f"Einzigartige Videos : {normal_videos:,} normale Videos + {shorts_count:,} Shorts")
        print(f"Neue Views gesamt   : {events_inserted:,}")
        print(f"Uebersprungen (Ads) : {skipped:,}")
        if oldest_ts and newest_ts:
            print(f"Zeitraum im Archiv  : {oldest_ts[:10]} bis {newest_ts[:10]}")

    return TakeoutImportResponse(
        status="ok",
        file_path=str(target),
        entries_scanned=scanned,
        items_upserted=items_upserted,
        events_inserted=events_inserted,
        skipped=skipped,
    )


if __name__ == "__main__":
    init_db()
    import_youtube_takeout(verbose=True)