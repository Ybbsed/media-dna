from __future__ import annotations

import asyncio
import hashlib
import logging
import threading
import time
from collections import Counter
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

import httpx

from app.collectors.base import BaseCollector, make_event_hash
from app.config import get_settings
from app.db.database import db_session
from app.db.repository import get_collector_cursor, set_collector_cursor
from app.schemas.models import LiveNowInfo, NormalizedEvent, NormalizedMediaItem

logger = logging.getLogger("media_dna.listenbrainz")

LB_API_BASE = "https://api.listenbrainz.org/1"
MB_API_BASE = "https://musicbrainz.org/ws/2"
DEEZER_SEARCH_API = "https://api.deezer.com/search"
USER_AGENT = "MediaDNA/0.3.0 (local-windows-dashboard)"

DEFAULT_TRACK_DURATION_SEC = 210
PAGE_SIZE = 1000
MAX_CATCHUP_PAGES = 5
MAX_BACKFILL_PAGES = 10
MAX_LB_META_BATCHES = 3
MAX_DEEZER_COVERS_PER_SYNC = 15
MAX_MB_ARTISTS_PER_SYNC = 6

NOISY_TAGS = {
    "seen live",
    "favorites",
    "favourite",
    "favorite",
    "my favorites",
    "under 2000 listeners",
    "spotify",
    "albums i own",
    "american",
    "british",
    "german",
    "austrian",
    "male vocalists",
    "female vocalists",
    "singer-songwriter",
    "fixme",
}


def _unix_to_iso(ts: int) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _track_external_id(artist: str, track: str) -> str:
    norm = f"{artist.strip().lower()}|{track.strip().lower()}"
    return f"track:{hashlib.sha1(norm.encode('utf-8')).hexdigest()[:20]}"


def _clean_tags(raw_tags: list[str], limit: int = 5) -> list[str]:
    cleaned: list[str] = []
    seen: set[str] = set()
    for t in raw_tags:
        s = (t or "").strip()
        if not s or len(s) > 32:
            continue
        low = s.lower()
        if low in NOISY_TAGS or low in seen or low.isdigit():
            continue
        seen.add(low)
        # Saubere Schreibweise fuer UI & DNA (z. B. "hip-hop" -> "Hip-Hop", "r&b" -> "R&B")
        if low in {"r&b", "edm", "dnb", "idm", "ost"}:
            pretty = low.upper()
        elif low == "hip hop" or low == "hip-hop":
            pretty = "Hip-Hop"
        elif low == "lo-fi":
            pretty = "Lo-Fi"
        else:
            pretty = s.title()
        cleaned.append(pretty)
        if len(cleaned) >= limit:
            break
    return cleaned


def _extract_duration_sec(additional_info: dict[str, Any]) -> tuple[int, bool]:
    dur_ms = additional_info.get("duration_ms")
    if isinstance(dur_ms, (int, float)) and dur_ms > 0:
        sec = int(round(dur_ms / 1000.0))
        if 20 <= sec <= 3600:
            return sec, False
    dur_s = additional_info.get("duration")
    if isinstance(dur_s, (int, float)) and dur_s > 0:
        sec = int(round(dur_s))
        if 20 <= sec <= 3600:
            return sec, False
    return DEFAULT_TRACK_DURATION_SEC, True


class ListenBrainzCollector(BaseCollector):
    name = "listenbrainz"

    async def _fetch_listens_page(
        self,
        client: httpx.AsyncClient,
        username: str,
        max_ts: int | None = None,
    ) -> list[dict[str, Any]]:
        url = f"{LB_API_BASE}/user/{quote(username)}/listens"
        params: dict[str, Any] = {"count": PAGE_SIZE}
        if max_ts is not None:
            params["max_ts"] = max_ts

        resp = await client.get(url, params=params)
        if resp.status_code == 404:
            raise ValueError(f"ListenBrainz-Benutzer '{username}' nicht gefunden.")
        if resp.status_code == 401:
            raise ValueError("ListenBrainz-Token ungueltig (401 Unauthorized).")
        resp.raise_for_status()
        return resp.json().get("payload", {}).get("listens") or []

    async def _batch_fetch_lb_metadata(
        self,
        client: httpx.AsyncClient,
        mbids: list[str],
    ) -> dict[str, dict[str, Any]]:
        """Holt Genres/Tags, Laengen & Cover Art Archive IDs gebuendelt (25 MBIDs pro Request)."""
        result: dict[str, dict[str, Any]] = {}
        unique_mbids = list(dict.fromkeys(m for m in mbids if m))

        for batch_idx in range(min(MAX_LB_META_BATCHES, (len(unique_mbids) + 24) // 25)):
            chunk = unique_mbids[batch_idx * 25 : (batch_idx + 1) * 25]
            if not chunk:
                break
            try:
                resp = await client.get(
                    f"{LB_API_BASE}/metadata/recording/",
                    params={"recording_mbids": ",".join(chunk), "inc": "artist tag release"},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict):
                        result.update(data)
            except Exception as exc:
                logger.debug("ListenBrainz Metadata-Batch fehlgeschlagen: %s", exc)
            await asyncio.sleep(0.15)

        return result

    async def _fetch_deezer_track_info(
        self,
        client: httpx.AsyncClient,
        artist: str,
        track: str,
    ) -> dict[str, Any]:
        try:
            q = f'artist:"{artist}" track:"{track}"'
            resp = await client.get(DEEZER_SEARCH_API, params={"q": q, "limit": 1})
            if resp.status_code != 200:
                return {}
            hits = resp.json().get("data") or []
            if not hits:
                return {}
            hit = hits[0]
            cover = (hit.get("album") or {}).get("cover_medium") or (hit.get("album") or {}).get("cover")
            dur = hit.get("duration")
            return {
                "cover_url": cover,
                "duration_sec": int(dur) if isinstance(dur, (int, float)) and 20 <= dur <= 3600 else None,
            }
        except Exception:
            return {}

    async def _fetch_mb_artist_tags(
        self,
        client: httpx.AsyncClient,
        artist_name: str,
        artist_mbid: str | None = None,
    ) -> list[str]:
        try:
            if artist_mbid:
                resp = await client.get(
                    f"{MB_API_BASE}/artist/{artist_mbid}",
                    params={"inc": "genres+tags", "fmt": "json"},
                )
                if resp.status_code == 200:
                    d = resp.json()
                    raw = [g.get("name", "") for g in (d.get("genres") or [])] + [
                        t.get("name", "")
                        for t in sorted(d.get("tags") or [], key=lambda x: x.get("count", 0), reverse=True)
                    ]
                    return _clean_tags(raw, limit=5)

            resp = await client.get(
                f"{MB_API_BASE}/artist/",
                params={"query": f'artist:"{artist_name}"', "limit": 1, "fmt": "json"},
            )
            if resp.status_code == 200:
                artists = resp.json().get("artists") or []
                if artists:
                    raw = [
                        t.get("name", "")
                        for t in sorted(artists[0].get("tags") or [], key=lambda x: x.get("count", 0), reverse=True)
                    ]
                    return _clean_tags(raw, limit=5)
        except Exception:
            return []
        return []

    async def fetch(self) -> tuple[list[NormalizedMediaItem], list[NormalizedEvent]]:
        settings = get_settings()
        username = settings.listenbrainz_username.strip()
        token = settings.listenbrainz_token.strip()
        if not username:
            raise ValueError("LISTENBRAINZ_USERNAME muss in .env gesetzt sein.")

        with db_session() as conn:
            cursor = get_collector_cursor(conn, self.name)

        known_newest_ts: int | None = cursor.get("newest_ts")
        known_oldest_ts: int | None = cursor.get("oldest_ts")
        backfill_done: bool = bool(cursor.get("backfill_done", False))
        artist_tags_cache: dict[str, list[str]] = dict(cursor.get("artist_tags_cache") or {})

        headers = {"User-Agent": USER_AGENT}
        if token:
            headers["Authorization"] = f"Token {token}"

        raw_listens: list[dict[str, Any]] = []

        async with httpx.AsyncClient(timeout=20.0, headers=headers) as client:
            # 1. Neue Listens seit letztem Sync abholen (rueckwaerts von jetzt bis known_newest_ts)
            max_ts: int | None = None
            reached_known = False
            for _ in range(MAX_CATCHUP_PAGES):
                page = await self._fetch_listens_page(client, username, max_ts=max_ts)
                if not page:
                    backfill_done = True
                    break

                min_in_page: int | None = None
                for entry in page:
                    ts = int(entry.get("listened_at") or 0)
                    if ts <= 0:
                        continue
                    if min_in_page is None or ts < min_in_page:
                        min_in_page = ts
                    if known_newest_ts is not None and ts <= known_newest_ts:
                        reached_known = True
                        continue
                    raw_listens.append(entry)

                if len(page) < PAGE_SIZE:
                    if known_newest_ts is None:
                        backfill_done = True
                    break
                if reached_known or min_in_page is None:
                    break
                max_ts = min_in_page
                await asyncio.sleep(0.25)

            # 2. Historie rueckwaerts nachladen (bis zu 10.000 aeltere Scrobbles pro Sync)
            if not backfill_done:
                if known_oldest_ts is not None:
                    bf_max_ts: int | None = known_oldest_ts
                elif raw_listens:
                    bf_max_ts = min(int(e["listened_at"]) for e in raw_listens if e.get("listened_at"))
                else:
                    bf_max_ts = None

                if bf_max_ts is not None:
                    for _ in range(MAX_BACKFILL_PAGES):
                        page = await self._fetch_listens_page(client, username, max_ts=bf_max_ts)
                        if not page:
                            backfill_done = True
                            break

                        min_in_page = None
                        for entry in page:
                            ts = int(entry.get("listened_at") or 0)
                            if ts <= 0:
                                continue
                            if min_in_page is None or ts < min_in_page:
                                min_in_page = ts
                            raw_listens.append(entry)

                        if len(page) < PAGE_SIZE or min_in_page is None or min_in_page >= bf_max_ts:
                            backfill_done = True
                            break
                        bf_max_ts = min_in_page
                        await asyncio.sleep(0.25)

            if not raw_listens:
                cursor["backfill_done"] = backfill_done
                with db_session() as conn:
                    set_collector_cursor(conn, self.name, cursor)
                return [], []

            # Cursor-Zeitstempel aktualisieren
            all_ts = [int(e["listened_at"]) for e in raw_listens if e.get("listened_at")]
            if all_ts:
                newest_ts = max(all_ts)
                oldest_ts = min(all_ts)
                cursor["newest_ts"] = max(known_newest_ts, newest_ts) if known_newest_ts else newest_ts
                cursor["oldest_ts"] = min(known_oldest_ts, oldest_ts) if known_oldest_ts else oldest_ts
            cursor["backfill_done"] = backfill_done

            # 3. Normalisieren & MBIDs fuer schnelles Batch-Enrichment einsammeln
            items_by_ext: dict[str, NormalizedMediaItem] = {}
            events: list[NormalizedEvent] = []
            artist_play_counts: Counter[str] = Counter()
            artist_mbid_map: dict[str, str] = {}
            recent_mbids_for_meta: list[str] = []
            recent_ext_order: list[str] = []

            raw_listens.sort(key=lambda e: int(e.get("listened_at") or 0), reverse=True)

            for entry in raw_listens:
                ts = int(entry.get("listened_at") or 0)
                if ts <= 0:
                    continue
                meta = entry.get("track_metadata") or {}
                artist = (meta.get("artist_name") or "").strip() or "Unknown Artist"
                track = (meta.get("track_name") or "").strip()
                if not track:
                    continue

                release_name = (meta.get("release_name") or "").strip() or None
                add_info = meta.get("additional_info") or {}
                mbid_map = meta.get("mbid_mapping") or {}

                ext_id = _track_external_id(artist, track)
                rec_mbid = mbid_map.get("recording_mbid") or add_info.get("recording_mbid")
                caa_release_mbid = mbid_map.get("caa_release_mbid")
                caa_id = mbid_map.get("caa_id")
                artist_mbids = mbid_map.get("artist_mbids") or add_info.get("artist_mbids") or []
                first_artist_mbid = artist_mbids[0] if isinstance(artist_mbids, list) and artist_mbids else None

                artist_key = artist.lower()
                artist_play_counts[artist] += 1
                if first_artist_mbid and artist_key not in artist_mbid_map:
                    artist_mbid_map[artist_key] = str(first_artist_mbid)

                cover_url: str | None = None
                if caa_release_mbid and caa_id:
                    cover_url = f"https://coverartarchive.org/release/{caa_release_mbid}/front-250"

                dur_sec, dur_est = _extract_duration_sec(add_info)

                if ext_id not in items_by_ext:
                    recent_ext_order.append(ext_id)
                    if rec_mbid and len(recent_mbids_for_meta) < MAX_LB_META_BATCHES * 25:
                        recent_mbids_for_meta.append(str(rec_mbid))

                    cached_tags = artist_tags_cache.get(artist_key, [])
                    items_by_ext[ext_id] = NormalizedMediaItem(
                        media_type="music",
                        source="listenbrainz",
                        external_id=ext_id,
                        title=track,
                        creator=artist,
                        genres=list(cached_tags),
                        tags=[],
                        metadata={
                            "album": release_name,
                            "recording_mbid": rec_mbid,
                            "artist_mbid": first_artist_mbid,
                            "duration_seconds": dur_sec if not dur_est else None,
                        },
                        cover_url=cover_url,
                        include_in_dna=True,
                    )

                events.append(
                    NormalizedEvent(
                        source="listenbrainz",
                        external_id=ext_id,
                        started_at=_unix_to_iso(ts),
                        duration_seconds=dur_sec,
                        progress_percent=100.0,
                        is_completed=True,
                        event_hash=make_event_hash("listenbrainz", ts, ext_id),
                        raw_meta={"kind": "listenbrainz_scrobble", "duration_estimated": dur_est},
                    )
                )

            # 4. ListenBrainz Batch-Metadaten (Tags + CAA-Cover + echte Track-Laengen)
            lb_meta = await self._batch_fetch_lb_metadata(client, recent_mbids_for_meta)
            duration_upgrades: dict[str, int] = {}

            for ext_id, item in items_by_ext.items():
                rec_mbid = item.metadata.get("recording_mbid")
                if not rec_mbid or rec_mbid not in lb_meta:
                    continue
                md = lb_meta[rec_mbid]
                tag_block = md.get("tag") or {}
                raw_tags = [t.get("tag", "") for t in (tag_block.get("artist") or [])] + [
                    t.get("tag", "") for t in (tag_block.get("recording") or [])
                ]
                cleaned = _clean_tags(raw_tags, limit=5)
                if cleaned:
                    item.genres = cleaned
                    if item.creator:
                        artist_tags_cache[item.creator.lower()] = cleaned

                rel_block = md.get("release") or {}
                if not item.cover_url and rel_block.get("caa_release_mbid") and rel_block.get("caa_id"):
                    item.cover_url = f"https://coverartarchive.org/release/{rel_block['caa_release_mbid']}/front-250"

                rec_len = (md.get("recording") or {}).get("length")
                if isinstance(rec_len, (int, float)) and rec_len > 0:
                    sec = int(round(rec_len / 1000.0))
                    if 20 <= sec <= 3600:
                        item.metadata["duration_seconds"] = sec
                        duration_upgrades[ext_id] = sec

            # 5. MusicBrainz Artist-Tags fuer Top-Artists ohne Cache (schonend, max 6 pro Sync)
            mb_fetched = 0
            for artist_name, _ in artist_play_counts.most_common():
                if mb_fetched >= MAX_MB_ARTISTS_PER_SYNC:
                    break
                a_key = artist_name.lower()
                if a_key in artist_tags_cache:
                    continue
                tags = await self._fetch_mb_artist_tags(client, artist_name, artist_mbid_map.get(a_key))
                artist_tags_cache[a_key] = tags
                mb_fetched += 1
                await asyncio.sleep(1.05)

            # Gecachte Artist-Tags auf alle Items dieses Syncs uebertragen
            for item in items_by_ext.values():
                if not item.genres and item.creator:
                    cached = artist_tags_cache.get(item.creator.lower())
                    if cached:
                        item.genres = list(cached)

            # 6. Deezer-Cover-Fallback fuer die 15 neuesten Tracks ohne Cover (schnell & ohne API-Key)
            deezer_fetched = 0
            for ext_id in recent_ext_order:
                if deezer_fetched >= MAX_DEEZER_COVERS_PER_SYNC:
                    break
                item = items_by_ext[ext_id]
                if item.cover_url:
                    continue
                dz = await self._fetch_deezer_track_info(client, item.creator or "", item.title)
                if dz.get("cover_url"):
                    item.cover_url = dz["cover_url"]
                if dz.get("duration_sec") and not item.metadata.get("duration_seconds"):
                    item.metadata["duration_seconds"] = dz["duration_sec"]
                    duration_upgrades[ext_id] = dz["duration_sec"]
                deezer_fetched += 1
                await asyncio.sleep(0.08)

            # Geschaetzte Event-Laengen mit echten Laengen nachschaerfen
            if duration_upgrades:
                for ev in events:
                    if ev.raw_meta.get("duration_estimated") and ev.external_id in duration_upgrades:
                        ev.duration_seconds = duration_upgrades[ev.external_id]
                        ev.raw_meta["duration_estimated"] = False

        # Cache-Groesse begrenzen & Cursor sichern
        if len(artist_tags_cache) > 1500:
            artist_tags_cache = dict(list(artist_tags_cache.items())[-1200:])
        cursor["artist_tags_cache"] = artist_tags_cache
        with db_session() as conn:
            set_collector_cursor(conn, self.name, cursor)

        return list(items_by_ext.values()), events


class ListenBrainzLiveWorker:
    """Prueft alle 25s den ListenBrainz playing-now Endpunkt fuer die Live-Anzeige im Header."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._live_now: LiveNowInfo | None = None
        self._current_key: str | None = None
        self._started_mono: float = 0.0

    def start(self) -> None:
        if not get_settings().listenbrainz_username.strip():
            return
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, name="listenbrainz-live-worker", daemon=True)
        self._thread.start()
        logger.info("ListenBrainz Live-Now-Worker gestartet.")

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

    def get_live_now(self) -> LiveNowInfo | None:
        with self._lock:
            return self._live_now

    def _set_live_now(self, info: LiveNowInfo | None) -> None:
        with self._lock:
            self._live_now = info

    def _run_loop(self) -> None:
        settings = get_settings()
        username = settings.listenbrainz_username.strip()
        token = settings.listenbrainz_token.strip()
        headers = {"User-Agent": USER_AGENT}
        if token:
            headers["Authorization"] = f"Token {token}"
        url = f"{LB_API_BASE}/user/{quote(username)}/playing-now"

        with httpx.Client(timeout=10.0, headers=headers) as client:
            while not self._stop_event.is_set():
                try:
                    resp = client.get(url)
                    if resp.status_code == 200:
                        payload = resp.json().get("payload") or {}
                        listens = payload.get("listens") or []
                        if payload.get("playing_now") and listens:
                            meta = listens[0].get("track_metadata") or {}
                            artist = (meta.get("artist_name") or "").strip()
                            track = (meta.get("track_name") or "").strip()
                            if track:
                                key = f"{artist}|{track}"
                                if key != self._current_key:
                                    self._current_key = key
                                    self._started_mono = time.monotonic()
                                dur, est = _extract_duration_sec(meta.get("additional_info") or {})
                                dur_out = 0 if est else dur
                                pos = int(time.monotonic() - self._started_mono)
                                if dur_out > 0:
                                    pos = min(pos, dur_out)
                                title = f"{artist} – {track}" if artist else track
                                self._set_live_now(
                                    LiveNowInfo(
                                        source="listenbrainz",
                                        media_type="music",
                                        title=title,
                                        state="playing",
                                        position_seconds=max(0, pos),
                                        duration_seconds=dur_out,
                                    )
                                )
                            else:
                                self._current_key = None
                                self._set_live_now(None)
                        else:
                            self._current_key = None
                            self._set_live_now(None)
                except Exception:
                    pass

                self._stop_event.wait(25.0)


listenbrainz_live_worker = ListenBrainzLiveWorker()