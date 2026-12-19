from __future__ import annotations

import hashlib
from abc import ABC, abstractmethod

from app.db.database import db_session
from app.db.repository import insert_event, set_collector_state, upsert_media_item
from app.schemas.models import NormalizedEvent, NormalizedMediaItem, SyncResponse


def make_event_hash(*parts: str | int | float) -> str:
    raw = "|".join(str(p) for p in parts)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


class BaseCollector(ABC):
    name: str = "base"

    @abstractmethod
    async def fetch(self) -> tuple[list[NormalizedMediaItem], list[NormalizedEvent]]:
        """Laedt und normalisiert Items sowie ConsumptionEvents der Quelle."""

    async def run_sync(self) -> SyncResponse:
        with db_session() as conn:
            set_collector_state(conn, self.name, status="running")

        try:
            items, events = await self.fetch()
            items_upserted = 0
            events_inserted = 0

            with db_session() as conn:
                id_map: dict[tuple[str, str], int] = {}
                for item in items:
                    item_id = upsert_media_item(conn, item)
                    id_map[(item.source, item.external_id)] = item_id
                    items_upserted += 1

                for ev in events:
                    item_id = id_map.get((ev.source, ev.external_id))
                    if item_id is None:
                        continue
                    if insert_event(conn, item_id, ev):
                        events_inserted += 1

                set_collector_state(conn, self.name, status="ok", last_error=None, mark_success=True)

            return SyncResponse(
                collector_name=self.name,
                status="ok",
                items_upserted=items_upserted,
                events_inserted=events_inserted,
            )
        except Exception as exc:
            with db_session() as conn:
                set_collector_state(conn, self.name, status="error", last_error=str(exc))
            raise