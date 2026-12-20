from __future__ import annotations

import asyncio
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from app.collectors.base import BaseCollector, make_event_hash
from app.config import get_settings
from app.db.database import db_session, get_readonly_connection
from app.db.repository import get_media_item, prune_low_progress_vod, utc_now_iso
from app.schemas.models import NormalizedEvent, NormalizedMediaItem, SyncResponse

TMDB_API_BASE = "https://api.themoviedb.org/3"
TMDB_IMG_BASE = "https://image.tmdb.org/t/p/w342"
MAX_TMDB_ENRICH_PER_SYNC = 40

YEAR_RE = re.compile(r"\s*[\(\[]?((?:19|20)\d{2})[\)\]]?\s*$")
IPTV_PREFIX_RE = re.compile(
    r"^(?:"
    r"\[[^\]]+\]\s*|"
    r"\([^\)]+\)\s*|"
    r"(?:4K|8K|UHD|FHD|HD|SD|DE|EN|AT|CH|US|UK|FR|ES|IT|TR|PL|NL|GER|ENG|MULTI|DUAL|TOP|NEW|VIP|VOD|NF|AMZ|PRIME|DISNEY|APPLE|HDR|DV)"
    r"(?:[-_/ ]+(?:4K|8K|UHD|FHD|HD|SD|DE|EN|AT|CH|US|UK|GER|ENG|MULTI|TOP|NEW|VIP|VOD|HDR|DV|HEVC|10BIT|202\d))*"
    r"\s*[-:|/]\s*"
    r")+",
    re.IGNORECASE,
)
TRAILING_TAG_RE = re.compile(
    r"\s*(?:\[|\()?(?:4K|8K|UHD|FHD|HD|SD|HDR|DV|HEVC|MULTI|DUAL|GERMAN|ENGLISH|DE|EN|US|UK|AT|CH|FR|ES|IT)(?:\]|\))?\s*$",
    re.IGNORECASE,
)
IMDB_RE = re.compile(r"(tt\d{6,10})")


def clean_vod_title(raw: str) -> tuple[str, str | None]:
    t = (raw or "").strip()
    t = IPTV_PREFIX_RE.sub("", t).strip()
    year: str | None = None

    for _ in range(4):
        changed = False
        m_tag = TRAILING_TAG_RE.search(t)
        if m_tag and m_tag.start() > 0:
            t = t[: m_tag.start()].strip()
            changed = True
        m_year = YEAR_RE.search(t)
        if m_year and m_year.start() > 0:
            if not year:
                year = m_year.group(1)
            t = t[: m_year.start()].strip()
            changed = True
        if not changed:
            break

    return t or raw.strip(), year


def _ts_to_iso(raw: Any) -> str:
    if raw is None:
        return utc_now_iso()
    if isinstance(raw, str):
        raw_s = raw.strip()
        if raw_s.isdigit():
            raw = int(raw_s)
        elif "T" in raw_s or "-" in raw_s:
            return raw_s if raw_s.endswith("Z") else f"{raw_s}Z"
    try:
        val = float(raw)
        if val > 1e11:
            val /= 1000.0
        return datetime.fromtimestamp(val, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        return utc_now_iso()


def _parse_genres(raw: str | None) -> list[str]:
    if not raw:
        return []
    text = raw.strip()
    if not text:
        return []
    if text.startswith("["):
        try:
            arr = json.loads(text)
            if isinstance(arr, list):
                return [str(x).strip() for x in arr if str(x).strip()]
        except Exception:
            pass
    parts = re.split(r"[,/|&]+", text)
    return list(dict.fromkeys(p.strip() for p in parts if p.strip() and p.strip().lower() not in {"n/a", "null"}))


def _detect_source(source_id: str | None, media_id: str | None = None) -> str:
    s = (source_id or "").lower()
    m = (media_id or "").lower()
    if "stremio" in s or m.startswith("tt"):
        return "stremio"
    return "ynotv"


def _compute_progress(
    progress_sec: int | None,
    total_sec: int | None,
    completed_flag: int = 0,
) -> tuple[int, float | None, bool]:
    prog = max(0, int(progress_sec or 0))
    total = max(0, int(total_sec or 0))
    is_comp = bool(completed_flag)

    if is_comp and prog == 0 and total > 0:
        prog = total

    pct: float | None = None
    if total > 0 and prog > 0:
        pct = round(min(100.0, (prog / total) * 100.0), 1)
        if pct >= 85.0:
            is_comp = True
    elif is_comp:
        pct = 100.0

    return prog, pct, is_comp


def _passes_min_threshold(dur_sec: int, prog_pct: float | None, is_comp: bool, min_pct: float) -> bool:
    if is_comp:
        return True
    if prog_pct is not None:
        return prog_pct >= min_pct
    return dur_sec >= 600



BULK_IMPORT_MIN_EVENTS = 6
BULK_IMPORT_MAX_GAP_SECONDS = 30


def _parse_iso_utc(raw: str) -> datetime | None:
    try:
        s = (raw or "").strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def neutralize_bulk_import_bursts(events: list[NormalizedEvent]) -> int:
    """Erkennt Bulk-Import-Bursts (>= 6 VOD-Events in <= 30s) und verschiebt sie auf eine historische Baseline."""
    parsed: list[tuple[datetime, NormalizedEvent]] = []
    for ev in events:
        dt = _parse_iso_utc(ev.started_at)
        if dt is not None:
            parsed.append((dt, ev))
    if len(parsed) < BULK_IMPORT_MIN_EVENTS:
        return 0

    parsed.sort(key=lambda pair: pair[0])
    clusters: list[list[tuple[datetime, NormalizedEvent]]] = []
    cur: list[tuple[datetime, NormalizedEvent]] = [parsed[0]]

    for dt, ev in parsed[1:]:
        if (dt - cur[-1][0]).total_seconds() <= BULK_IMPORT_MAX_GAP_SECONDS:
            cur.append((dt, ev))
        else:
            clusters.append(cur)
            cur = [(dt, ev)]
    clusters.append(cur)

    neutralized = 0
    for cluster in clusters:
        if len(cluster) < BULK_IMPORT_MIN_EVENTS:
            continue
        import_dt = cluster[0][0]
        baseline_iso = (import_dt - timedelta(days=366)).strftime("%Y-%m-%dT%H:%M:%SZ")
        for _, ev in cluster:
            ev.raw_meta = {**ev.raw_meta, "bulk_import": True, "imported_at": ev.started_at}
            ev.started_at = baseline_iso
            neutralized += 1
    return neutralized


class YnoTVCollector(BaseCollector):
    name = "ynotv"

    async def run_sync(self) -> SyncResponse:
        res = await super().run_sync()
        min_pct = get_settings().vod_min_progress_percent
        with db_session() as conn:
            prune_low_progress_vod(conn, min_progress_percent=min_pct)
        return res

    async def _enrich_with_tmdb(
        self,
        client: httpx.AsyncClient,
        media_type: str,
        title: str,
        year: str | None,
        tmdb_id: int | None,
        imdb_id: str | None,
    ) -> dict[str, Any]:
        endpoint_type = "movie" if media_type == "movie" else "tv"

        try:
            resolved_id = tmdb_id

            if not resolved_id and imdb_id:
                m = IMDB_RE.search(imdb_id)
                if m:
                    r = await client.get(
                        f"{TMDB_API_BASE}/find/{m.group(1)}",
                        params={"external_source": "imdb_id"},
                    )
                    if r.status_code == 200:
                        data = r.json()
                        bucket = data.get("movie_results" if endpoint_type == "movie" else "tv_results") or []
                        if bucket:
                            resolved_id = bucket[0].get("id")

            if not resolved_id and title and not title.startswith("Series "):
                clean_t, extracted_year = clean_vod_title(title)
                params: dict[str, Any] = {"query": clean_t, "language": "en-US"}
                if year or extracted_year:
                    params["year" if endpoint_type == "movie" else "first_air_date_year"] = year or extracted_year
                r = await client.get(f"{TMDB_API_BASE}/search/{endpoint_type}", params=params)
                if r.status_code == 200:
                    results = r.json().get("results") or []
                    if results:
                        resolved_id = results[0].get("id")

            if not resolved_id:
                return {}

            r = await client.get(
                f"{TMDB_API_BASE}/{endpoint_type}/{resolved_id}",
                params={"language": "en-US", "append_to_response": "credits"},
            )
            if r.status_code != 200:
                return {}
            d = r.json()

            genres = [g["name"] for g in d.get("genres", []) if g.get("name")]
            poster_path = d.get("poster_path")
            cover_url = f"{TMDB_IMG_BASE}{poster_path}" if poster_path else None
            release_date = d.get("release_date") or d.get("first_air_date")
            official_title = d.get("title") or d.get("name")

            creator: str | None = None
            if endpoint_type == "tv":
                creators = [c.get("name") for c in (d.get("created_by") or []) if c.get("name")]
                if creators:
                    creator = ", ".join(creators[:2])
            else:
                crew = (d.get("credits") or {}).get("crew") or []
                directors = [c.get("name") for c in crew if c.get("job") == "Director" and c.get("name")]
                if directors:
                    creator = ", ".join(directors[:2])

            return {
                "tmdb_id": resolved_id,
                "title": official_title,
                "genres": genres,
                "cover_url": cover_url,
                "release_date": release_date,
                "creator": creator,
                "tmdb_rating": d.get("vote_average"),
            }
        except Exception:
            return {}

    async def fetch(self) -> tuple[list[NormalizedMediaItem], list[NormalizedEvent]]:
        settings = get_settings()
        db_path = settings.resolved_ynotv_db_path
        min_pct = settings.vod_min_progress_percent
        if not db_path.exists():
            raise FileNotFoundError(f"ynoTV-Datenbank nicht gefunden: {db_path}")

        yno_conn = get_readonly_connection(db_path)
        try:
            ep_rows = yno_conn.execute(
                """
                SELECT
                    eh.episode_id,
                    eh.series_id,
                    eh.source_id,
                    eh.season_num,
                    eh.episode_num,
                    eh.title AS ep_title,
                    eh.watched_at,
                    eh.progress_seconds,
                    eh.total_duration,
                    eh.completed,
                    s.name AS series_name,
                    s.title AS series_title,
                    s.tmdb_id,
                    s.imdb_id,
                    s.director,
                    s.year,
                    s.genre,
                    s.releaseDate,
                    s.cover,
                    s.stream_icon,
                    s.rating,
                    ve.duration AS ep_catalog_duration
                FROM episode_history eh
                LEFT JOIN vodSeries s ON s.series_id = eh.series_id
                LEFT JOIN vodEpisodes ve ON ve.id = eh.episode_id
                ORDER BY eh.watched_at DESC
                """
            ).fetchall()

            vod_rows = yno_conn.execute(
                """
                SELECT
                    vh.id,
                    vh.media_id,
                    vh.media_type,
                    vh.source_id,
                    vh.title AS hist_title,
                    vh.watched_at,
                    vh.progress_seconds,
                    vh.total_duration,
                    vh.poster_url,
                    vh.season_num,
                    vh.episode_num,
                    vh.episode_title,
                    m.name AS movie_name,
                    m.title AS movie_title,
                    m.tmdb_id AS movie_tmdb_id,
                    m.imdb_id AS movie_imdb_id,
                    m.director AS movie_director,
                    m.year AS movie_year,
                    m.genre AS movie_genre,
                    m.duration_secs AS movie_duration_secs,
                    m.stream_icon AS movie_icon,
                    m.release_date AS movie_release_date,
                    m.rating AS movie_rating,
                    s.name AS series_name,
                    s.title AS series_title,
                    s.tmdb_id AS series_tmdb_id,
                    s.imdb_id AS series_imdb_id,
                    s.director AS series_director,
                    s.year AS series_year,
                    s.genre AS series_genre,
                    s.releaseDate AS series_release_date,
                    s.cover AS series_cover,
                    s.stream_icon AS series_icon,
                    s.rating AS series_rating
                FROM vod_history vh
                LEFT JOIN vodMovies m ON vh.media_type = 'movie' AND m.stream_id = vh.media_id
                LEFT JOIN vodSeries s ON vh.media_type = 'series' AND s.series_id = vh.media_id
                ORDER BY vh.watched_at DESC
                """
            ).fetchall()
        finally:
            yno_conn.close()

        items_by_key: dict[tuple[str, str], NormalizedMediaItem] = {}
        events: list[NormalizedEvent] = []
        covered_episodes: set[tuple[str, int, int]] = set()

        for r in ep_rows:
            total_dur = r["total_duration"] or r["ep_catalog_duration"] or 0
            dur_sec, prog_pct, is_comp = _compute_progress(
                r["progress_seconds"], total_dur, int(r["completed"] or 0)
            )
            series_id = str(r["series_id"])
            season_num = int(r["season_num"] or 0)
            episode_num = int(r["episode_num"] or 0)
            covered_episodes.add((series_id, season_num, episode_num))

            if not _passes_min_threshold(dur_sec, prog_pct, is_comp, min_pct):
                continue

            source = _detect_source(r["source_id"], series_id)
            ext_id = f"series:{series_id}"
            raw_title = r["series_title"] or r["series_name"] or f"Series {series_id}"
            clean_title, year = clean_vod_title(raw_title)
            year = r["year"] or year

            key = (source, ext_id)
            if key not in items_by_key:
                items_by_key[key] = NormalizedMediaItem(
                    media_type="series",
                    source=source,
                    external_id=ext_id,
                    title=clean_title,
                    creator=r["director"] or None,
                    release_date=r["releaseDate"] or year,
                    genres=_parse_genres(r["genre"]),
                    tags=[],
                    metadata={
                        "ynotv_series_id": series_id,
                        "tmdb_id": r["tmdb_id"],
                        "imdb_id": r["imdb_id"] or (series_id if series_id.startswith("tt") else None),
                        "rating": r["rating"],
                        "year": year,
                    },
                    cover_url=r["cover"] or r["stream_icon"] or None,
                )

            events.append(
                NormalizedEvent(
                    source=source,
                    external_id=ext_id,
                    started_at=_ts_to_iso(r["watched_at"]),
                    duration_seconds=dur_sec,
                    progress_percent=prog_pct,
                    is_completed=is_comp,
                    event_hash=make_event_hash(source, "episode", r["episode_id"]),
                    raw_meta={
                        "kind": "ynotv_episode",
                        "episode_id": r["episode_id"],
                        "season": season_num,
                        "episode": episode_num,
                        "episode_title": r["ep_title"],
                    },
                )
            )

        for r in vod_rows:
            media_type = r["media_type"]
            media_id = str(r["media_id"])
            source = _detect_source(r["source_id"], media_id)
            ext_id = f"{media_type}:{media_id}"

            if media_type == "movie":
                total_dur = r["total_duration"] or r["movie_duration_secs"] or 0
            else:
                total_dur = r["total_duration"] or 0

            dur_sec, prog_pct, is_comp = _compute_progress(r["progress_seconds"], total_dur, 0)

            # Bestehendes Series-Item ggf. mit besserem Titel/Poster anreichern (auch wenn diese Episode schon abgedeckt ist)
            key = (source, ext_id)
            if media_type == "series" and key in items_by_key:
                raw_s_title = r["series_title"] or r["series_name"] or r["hist_title"]
                clean_s_title, _ = clean_vod_title(raw_s_title)
                if items_by_key[key].title.startswith("Series ") and clean_s_title:
                    items_by_key[key].title = clean_s_title
                s_cover = r["poster_url"] or r["series_cover"] or r["series_icon"]
                if not items_by_key[key].cover_url and s_cover:
                    items_by_key[key].cover_url = s_cover

            if not _passes_min_threshold(dur_sec, prog_pct, is_comp, min_pct):
                continue

            if media_type == "series":
                s_num = int(r["season_num"] or 0)
                e_num = int(r["episode_num"] or 0)
                if (media_id, s_num, e_num) in covered_episodes:
                    continue
                ev_hash = make_event_hash(source, "vod_series", media_id, s_num, e_num)
                raw_meta: dict[str, Any] = {
                    "kind": "ynotv_vod_series",
                    "season": s_num,
                    "episode": e_num,
                    "episode_title": r["episode_title"],
                }
            else:
                ev_hash = make_event_hash(source, "vod_movie", media_id)
                raw_meta = {"kind": "ynotv_vod_movie"}

            if key not in items_by_key:
                if media_type == "movie":
                    raw_title = r["movie_title"] or r["movie_name"] or r["hist_title"]
                    clean_title, year = clean_vod_title(raw_title)
                    year = r["movie_year"] or year
                    tmdb_id = r["movie_tmdb_id"]
                    imdb_id = r["movie_imdb_id"] or (media_id if media_id.startswith("tt") else None)
                    genres = _parse_genres(r["movie_genre"])
                    creator = r["movie_director"] or None
                    release_date = r["movie_release_date"] or year
                    cover_url = r["poster_url"] or r["movie_icon"] or None
                    rating = r["movie_rating"]
                else:
                    raw_title = r["series_title"] or r["series_name"] or r["hist_title"]
                    clean_title, year = clean_vod_title(raw_title)
                    year = r["series_year"] or year
                    tmdb_id = r["series_tmdb_id"]
                    imdb_id = r["series_imdb_id"] or (media_id if media_id.startswith("tt") else None)
                    genres = _parse_genres(r["series_genre"])
                    creator = r["series_director"] or None
                    release_date = r["series_release_date"] or year
                    cover_url = r["poster_url"] or r["series_cover"] or r["series_icon"] or None
                    rating = r["series_rating"]

                items_by_key[key] = NormalizedMediaItem(
                    media_type=media_type,
                    source=source,
                    external_id=ext_id,
                    title=clean_title,
                    creator=creator,
                    release_date=release_date,
                    genres=genres,
                    tags=[],
                    metadata={
                        "ynotv_media_id": media_id,
                        "tmdb_id": tmdb_id,
                        "imdb_id": imdb_id,
                        "rating": rating,
                        "year": year,
                    },
                    cover_url=cover_url,
                )

            events.append(
                NormalizedEvent(
                    source=source,
                    external_id=ext_id,
                    started_at=_ts_to_iso(r["watched_at"]),
                    duration_seconds=dur_sec,
                    progress_percent=prog_pct,
                    is_completed=is_comp,
                    event_hash=ev_hash,
                    raw_meta=raw_meta,
                )
            )

        if settings.tmdb_read_access_token:
            existing_meta_map: dict[tuple[str, str], dict[str, Any]] = {}
            with db_session() as conn:
                for key in items_by_key:
                    row = get_media_item(conn, key[0], key[1])
                    if row:
                        existing_meta_map[key] = json.loads(row["metadata_json"] or "{}")

            headers = {
                "Authorization": f"Bearer {settings.tmdb_read_access_token}",
                "Accept": "application/json",
            }
            enriched = 0
            async with httpx.AsyncClient(timeout=12.0, headers=headers) as client:
                for key, item in items_by_key.items():
                    if enriched >= MAX_TMDB_ENRICH_PER_SYNC:
                        break
                    old_meta = existing_meta_map.get(key, {})
                    if old_meta.get("tmdb_clean_v2"):
                        continue

                    tmdb_info = await self._enrich_with_tmdb(
                        client=client,
                        media_type=item.media_type,
                        title=item.title,
                        year=item.metadata.get("year"),
                        tmdb_id=item.metadata.get("tmdb_id"),
                        imdb_id=item.metadata.get("imdb_id"),
                    )
                    item.metadata["tmdb_enriched_at"] = utc_now_iso()
                    item.metadata["tmdb_clean_v2"] = True
                    if tmdb_info:
                        if tmdb_info.get("title") and (item.source == "ynotv" or item.title.startswith("Series ")):
                            item.title = tmdb_info["title"]
                        if tmdb_info.get("genres"):
                            item.genres = tmdb_info["genres"]
                        if tmdb_info.get("cover_url") and not item.cover_url:
                            item.cover_url = tmdb_info["cover_url"]
                        if tmdb_info.get("creator") and not item.creator:
                            item.creator = tmdb_info["creator"]
                        if tmdb_info.get("release_date") and not item.release_date:
                            item.release_date = tmdb_info["release_date"]
                        if tmdb_info.get("tmdb_id"):
                            item.metadata["tmdb_id"] = tmdb_info["tmdb_id"]
                        if tmdb_info.get("tmdb_rating"):
                            item.metadata["tmdb_rating"] = tmdb_info["tmdb_rating"]
                    enriched += 1
                    await asyncio.sleep(0.08)

        neutralize_bulk_import_bursts(events)
        return list(items_by_key.values()), events