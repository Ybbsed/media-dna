from __future__ import annotations

import asyncio
import json
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from app.collectors.base import BaseCollector, make_event_hash
from app.config import get_settings
from app.db.database import db_session
from app.db.repository import get_media_item, utc_now_iso
from app.schemas.models import NormalizedEvent, NormalizedMediaItem

STEAM_API_BASE = "https://api.steampowered.com"
STEAM_STORE_APPDETAILS = "https://store.steampowered.com/api/appdetails"
MAX_ENRICH_PER_SYNC = 20


def _unix_to_iso(ts: int | None) -> str:
    if not ts or ts <= 0:
        return utc_now_iso()
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class SteamCollector(BaseCollector):
    name = "steam"

    async def _fetch_store_details(self, client: httpx.AsyncClient, appid: int) -> dict[str, Any]:
        try:
            resp = await client.get(STEAM_STORE_APPDETAILS, params={"appids": appid, "l": "english"})
            if resp.status_code != 200:
                return {}
            entry = resp.json().get(str(appid), {})
            if not entry.get("success"):
                return {}
            data = entry.get("data", {})
            genres = [g["description"] for g in data.get("genres", []) if g.get("description")]
            categories = [
                c["description"]
                for c in data.get("categories", [])
                if c.get("description") in {
                    "Single-player",
                    "Multi-player",
                    "Co-op",
                    "Online Co-op",
                    "Steam Achievements",
                    "Full controller support",
                }
            ]
            developers = data.get("developers") or []
            return {
                "creator": ", ".join(developers[:2]) if developers else None,
                "release_date": (data.get("release_date") or {}).get("date"),
                "genres": genres,
                "tags": categories,
                "cover_url": data.get("header_image"),
            }
        except Exception:
            return {}

    async def _fetch_achievements(
        self, client: httpx.AsyncClient, api_key: str, steam_id: str, appid: int
    ) -> tuple[int, int, float] | None:
        try:
            resp = await client.get(
                f"{STEAM_API_BASE}/ISteamUserStats/GetPlayerAchievements/v0001/",
                params={"appid": appid, "key": api_key, "steamid": steam_id},
            )
            if resp.status_code != 200:
                return None
            stats = resp.json().get("playerstats", {})
            if not stats.get("success"):
                return None
            achievements = stats.get("achievements") or []
            if not achievements:
                return None
            total = len(achievements)
            unlocked = sum(1 for a in achievements if a.get("achieved") == 1)
            pct = round((unlocked / total) * 100.0, 1)
            return unlocked, total, pct
        except Exception:
            return None

    async def fetch(self) -> tuple[list[NormalizedMediaItem], list[NormalizedEvent]]:
        settings = get_settings()
        if not settings.steam_api_key or not settings.steam_id_64:
            raise ValueError("STEAM_API_KEY und STEAM_ID_64 muessen in .env gesetzt sein.")

        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                f"{STEAM_API_BASE}/IPlayerService/GetOwnedGames/v0001/",
                params={
                    "key": settings.steam_api_key,
                    "steamid": settings.steam_id_64,
                    "include_appinfo": 1,
                    "include_played_free_games": 1,
                    "format": "json",
                },
            )
            resp.raise_for_status()
            games = resp.json().get("response", {}).get("games", [])

            # Vorherigen Stand aus DB lesen fuer Delta-Berechnung & selektives Enrichment
            existing_by_appid: dict[str, dict[str, Any]] = {}
            with db_session() as conn:
                for g in games:
                    ext_id = str(g["appid"])
                    row = get_media_item(conn, "steam", ext_id)
                    if row:
                        existing_by_appid[ext_id] = row

            # Kandidaten fuers Store-/Achievement-Enrichment priorisieren (kuerzlich gespielt -> meiste Spielzeit)
            enrich_candidates = sorted(
                [g for g in games if (g.get("playtime_forever") or 0) > 0],
                key=lambda g: (
                    1 if (g.get("playtime_2weeks") or 0) > 0 else 0,
                    g.get("rtime_last_played") or 0,
                    g.get("playtime_forever") or 0,
                ),
                reverse=True,
            )

            enrich_map: dict[int, dict[str, Any]] = {}
            enriched_count = 0
            now_utc = datetime.now(timezone.utc)

            for g in enrich_candidates:
                if enriched_count >= MAX_ENRICH_PER_SYNC:
                    break
                appid = int(g["appid"])
                existing = existing_by_appid.get(str(appid))
                old_meta = json.loads(existing["metadata_json"]) if existing else {}
                already_enriched = bool(old_meta.get("store_enriched_at"))
                recently_played = (g.get("playtime_2weeks") or 0) > 0

                if already_enriched and not recently_played:
                    continue

                store_info = {} if already_enriched else await self._fetch_store_details(client, appid)
                ach_info = await self._fetch_achievements(
                    client, settings.steam_api_key, settings.steam_id_64, appid
                )
                enrich_map[appid] = {"store": store_info, "ach": ach_info}
                enriched_count += 1
                await asyncio.sleep(0.35)

        items: list[NormalizedMediaItem] = []
        events: list[NormalizedEvent] = []
        baseline_iso = (now_utc - timedelta(days=366)).strftime("%Y-%m-%dT%H:%M:%SZ")

        for g in games:
            appid = int(g["appid"])
            ext_id = str(appid)
            title = g.get("name") or f"Steam App {appid}"
            p_forever = int(g.get("playtime_forever") or 0)
            p_2w = int(g.get("playtime_2weeks") or 0)
            rtime = int(g.get("rtime_last_played") or 0)

            existing = existing_by_appid.get(ext_id)
            old_meta = json.loads(existing["metadata_json"]) if existing else {}
            prev_forever = old_meta.get("playtime_forever_min")

            enriched = enrich_map.get(appid, {})
            store_info = enriched.get("store") or {}
            ach_info = enriched.get("ach")

            meta: dict[str, Any] = {
                "appid": appid,
                "playtime_forever_min": p_forever,
                "playtime_2weeks_min": p_2w,
                "rtime_last_played": rtime,
            }
            if store_info:
                meta["store_enriched_at"] = utc_now_iso()

            ach_pct: float | None = old_meta.get("achievement_percent")
            if ach_info:
                unlocked, total, ach_pct = ach_info
                meta["achievements_unlocked"] = unlocked
                meta["achievements_total"] = total
                meta["achievement_percent"] = ach_pct

            cover_url = store_info.get("cover_url") or f"https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/header.jpg"

            items.append(
                NormalizedMediaItem(
                    media_type="game",
                    source="steam",
                    external_id=ext_id,
                    title=title,
                    creator=store_info.get("creator"),
                    release_date=store_info.get("release_date"),
                    genres=store_info.get("genres", []),
                    tags=store_info.get("tags", []),
                    metadata=meta,
                    cover_url=cover_url,
                )
            )

            if p_forever <= 0:
                continue

            # Fall A: Erst-Sync fuer dieses Spiel
            if prev_forever is None:
                if p_2w > 0:
                    recent_ts = _unix_to_iso(rtime)
                    events.append(
                        NormalizedEvent(
                            source="steam",
                            external_id=ext_id,
                            started_at=recent_ts,
                            duration_seconds=p_2w * 60,
                            progress_percent=ach_pct,
                            is_completed=(ach_pct == 100.0),
                            event_hash=make_event_hash("steam", "init_2w", appid, rtime, p_2w),
                            raw_meta={"kind": "steam_recent_2w"},
                        )
                    )
                historical_min = max(0, p_forever - p_2w)
                if historical_min > 0:
                    events.append(
                        NormalizedEvent(
                            source="steam",
                            external_id=ext_id,
                            started_at=baseline_iso,
                            duration_seconds=historical_min * 60,
                            progress_percent=ach_pct,
                            is_completed=(ach_pct == 100.0),
                            event_hash=make_event_hash("steam", "baseline", appid),
                            raw_meta={"kind": "steam_baseline", "rtime_last_played": rtime},
                        )
                    )
            # Fall B: Laufendes Delta-Tracking bei Folge-Syncs
            elif p_forever > int(prev_forever):
                delta_min = p_forever - int(prev_forever)
                session_ts = _unix_to_iso(rtime) if rtime > 0 else utc_now_iso()
                events.append(
                    NormalizedEvent(
                        source="steam",
                        external_id=ext_id,
                        started_at=session_ts,
                        duration_seconds=delta_min * 60,
                        progress_percent=ach_pct,
                        is_completed=(ach_pct == 100.0),
                        event_hash=make_event_hash("steam", "delta", appid, prev_forever, p_forever),
                        raw_meta={"kind": "steam_delta", "delta_min": delta_min},
                    )
                )

        return items, events