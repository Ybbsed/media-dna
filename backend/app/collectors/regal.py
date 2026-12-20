from __future__ import annotations

import ipaddress
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlsplit

import httpx

from app.collectors.base import BaseCollector, make_event_hash
from app.config import get_settings
from app.db.repository import utc_now_iso
from app.schemas.models import NormalizedEvent, NormalizedMediaItem

_LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}


def _validate_regal_url(raw: str) -> str:
    url = raw.strip().rstrip("/")
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError(f"Ungueltige REGAL_URL: {url!r}")
    host = parts.hostname.lower()
    if host not in _LOCAL_HOSTS:
        try:
            ip = ipaddress.ip_address(host)
        except ValueError as exc:
            raise ValueError(
                f"REGAL_URL muss auf localhost oder eine private LAN-IP zeigen: {url!r}"
            ) from exc
        if not (ip.is_loopback or (ip.is_private and not ip.is_link_local)):
            raise ValueError(
                f"REGAL_URL muss auf localhost oder eine private LAN-IP zeigen: {url!r}"
            )
    return url


def _ms_to_iso(raw: Any) -> str:
    if raw is None:
        return utc_now_iso()
    try:
        val = float(raw)
        if val > 1e11:
            val /= 1000.0
        return datetime.fromtimestamp(val, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        return utc_now_iso()


def _detect_regal_media_type(book: dict[str, Any]) -> str:
    if book.get("manga"):
        return "manga"
    kind = str(book.get("kind") or book.get("type") or "").lower()
    if kind in {"audio", "audiobook"}:
        return "audiobook"
    if float(book.get("totalDur") or book.get("dur") or book.get("duration") or 0) > 0:
        return "audiobook"
    return "ebook"


class RegalCollector(BaseCollector):
    name = "regal"

    async def fetch(self) -> tuple[list[NormalizedMediaItem], list[NormalizedEvent]]:
        raw_url = get_settings().regal_url.strip()
        if not raw_url:
            return [], []
        base_url = _validate_regal_url(raw_url)

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as client:
            resp = await client.get(f"{base_url}/api/state")
            resp.raise_for_status()
            data = resp.json()

        books = data.get("books") or []
        pos_map = data.get("pos") or {}
        if not pos_map:
            return [], []

        books_by_id: dict[str, dict[str, Any]] = {
            str(b.get("id")): b for b in books if b.get("id") is not None
        }

        items: list[NormalizedMediaItem] = []
        events: list[NormalizedEvent] = []

        for book_id, pos in pos_map.items():
            book = books_by_id.get(str(book_id))
            if not book or not isinstance(pos, dict):
                continue

            media_type = _detect_regal_media_type(book)
            title = str(book.get("title") or f"Regal {book_id}").strip()
            author = str(book.get("author") or "").strip() or None
            series = str(book.get("series") or "").strip()
            has_cover = bool(book.get("hasCover"))
            cover_url = f"{base_url}/cover/{book_id}" if has_cover else None

            raw_p = float(pos.get("p") or 0.0)
            is_comp = bool(pos.get("finished")) or raw_p >= 0.95
            pct = 100.0 if is_comp else round(min(100.0, max(0.0, raw_p * 100.0)), 1)

            total_dur = float(book.get("totalDur") or book.get("dur") or book.get("duration") or 0.0)
            dur_estimated = False
            if media_type == "audiobook":
                if total_dur > 0:
                    dur_sec = int(round(total_dur * (1.0 if is_comp else min(1.0, max(0.0, raw_p)))))
                else:
                    dur_sec = int(round(float(pos.get("time") or 0.0)))
                dur_sec = max(dur_sec, 60)
            else:
                # Konservative Schaetzung fuer E-Books/Manga ohne exakte Lesezeit
                dur_estimated = True
                dur_sec = max(300, int(round(pct * 180.0)))

            ext_id = f"regal:{book_id}"
            items.append(
                NormalizedMediaItem(
                    media_type=media_type,
                    source="regal",
                    external_id=ext_id,
                    title=title,
                    creator=author,
                    release_date=None,
                    genres=[],
                    tags=[series] if series else [],
                    metadata={
                        "regal_id": str(book_id),
                        "series": series or None,
                        "series_index": book.get("seriesIndex"),
                        "total_duration": total_dur or None,
                    },
                    cover_url=cover_url,
                )
            )

            events.append(
                NormalizedEvent(
                    source="regal",
                    external_id=ext_id,
                    started_at=_ms_to_iso(pos.get("at")),
                    duration_seconds=dur_sec,
                    progress_percent=pct,
                    is_completed=is_comp,
                    event_hash=make_event_hash("regal", str(book_id)),
                    raw_meta={
                        "kind": f"regal_{media_type}",
                        "pos_source": pos.get("source") or "Regal",
                        "track": pos.get("track"),
                        "duration_estimated": dur_estimated,
                    },
                )
            )

        return items, events
