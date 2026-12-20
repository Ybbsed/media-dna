from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

MediaType = Literal["game", "movie", "series", "music", "youtube", "youtube_short", "live_tv", "twitch", "audiobook", "ebook", "manga"]


# --- Interne Collector DTOs ---

class NormalizedMediaItem(BaseModel):
    media_type: MediaType
    source: str
    external_id: str
    title: str
    creator: str | None = None
    release_date: str | None = None
    genres: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)
    cover_url: str | None = None
    include_in_dna: bool = True


class NormalizedEvent(BaseModel):
    source: str
    external_id: str
    started_at: str
    ended_at: str | None = None
    duration_seconds: int = 0
    progress_percent: float | None = None
    is_completed: bool = False
    event_hash: str
    raw_meta: dict[str, Any] = Field(default_factory=dict)


# --- Health & Collectors ---

class HealthResponse(BaseModel):
    status: str
    db_connected: bool
    version: str = "0.1.0"


class CollectorStatus(BaseModel):
    collector_name: str
    status: str
    last_run_at: str | None = None
    last_success_at: str | None = None
    last_error: str | None = None


class CollectorsListResponse(BaseModel):
    collectors: list[CollectorStatus]


class SyncResponse(BaseModel):
    collector_name: str
    status: str
    items_upserted: int = 0
    events_inserted: int = 0


# --- Dashboard Overview Stats ---

class OverviewKpis(BaseModel):
    total_hours: float
    active_days: int
    current_streak_days: int
    unique_titles: int
    total_events: int
    total_hours_delta_pct: float | None = None
    active_days_delta: int | None = None
    unique_titles_delta_pct: float | None = None
    total_events_delta_pct: float | None = None


class LiveNowInfo(BaseModel):
    source: str
    media_type: MediaType
    title: str
    state: Literal["playing", "paused"]
    position_seconds: int = 0
    duration_seconds: int = 0
    also_playing: list[dict] = Field(default_factory=list)


class MediaTypeBreakdown(BaseModel):
    media_type: MediaType
    hours: float
    share_percent: float
    titles_count: int


class DailyActivityPoint(BaseModel):
    date: str
    total_hours: float
    breakdown: dict[str, float]


class TagStat(BaseModel):
    tag: str
    weight: float
    sources: list[str]


class RecentItemStat(BaseModel):
    id: int
    media_type: MediaType
    source: str
    title: str
    creator: str | None = None
    cover_url: str | None = None
    last_consumed_at: str
    duration_hours_in_range: float
    total_hours_all_time: float
    progress_percent: float | None = None
    tags: list[str] = Field(default_factory=list)
    include_in_dna: bool = True


class HeatmapCell(BaseModel):
    weekday: int
    hour: int
    hours: float
    events: int
    top_media_type: MediaType | None = None


class OverviewResponse(BaseModel):
    range_days: int
    kpis: OverviewKpis
    live_now: LiveNowInfo | None = None
    by_media_type: list[MediaTypeBreakdown]
    daily_activity: list[DailyActivityPoint]
    top_tags: list[TagStat]
    recent_items: list[RecentItemStat]
    hourly_heatmap: list[HeatmapCell] = Field(default_factory=list)


# --- Ingest Payloads ---

class YouTubeIngestPayload(BaseModel):
    video_id: str = Field(min_length=5, max_length=32)
    title: str = Field(min_length=1, max_length=500)
    channel: str = Field(default="Unknown Channel", max_length=250)
    watched_seconds: int = Field(ge=0, le=86400)
    duration_seconds: int = Field(default=0, ge=0, le=86400)
    is_short: bool = False
    started_at: str
    ended_at: str | None = None


class YouTubeIngestResponse(BaseModel):
    status: str
    media_item_id: int
    event_inserted: bool


class TakeoutImportResponse(BaseModel):
    status: str
    file_path: str
    entries_scanned: int
    items_upserted: int
    events_inserted: int
    skipped: int