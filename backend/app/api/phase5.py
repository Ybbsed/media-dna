from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field
from fastapi import APIRouter, HTTPException, Query

from app.services.chat_engine import ask_media_ai
from app.services.discovery_engine import (
    generate_discovery,
    get_latest_discovery,
    save_discovery_feedback,
)
from app.services.release_radar import build_release_radar

router = APIRouter(prefix="/api", tags=["phase5"])


class DiscoveryFeedbackRequest(BaseModel):
    media_type: str
    title: str
    status: str = Field(pattern="^(saved|dismissed|consumed|clear)$")
    creator: str | None = None
    item_data: dict[str, Any] | None = None


class ChatTurn(BaseModel):
    role: str
    text: str


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatTurn] = Field(default_factory=list)


@router.get("/discovery/latest")
def discovery_latest(
    mode: str | None = Query(default=None),
    media_filter: str | None = Query(default=None),
) -> dict:
    return get_latest_discovery(mode=mode, media_filter=media_filter)


@router.post("/discovery/generate")
async def discovery_generate(
    mode: str = Query(default="dna_match"),
    media_filter: str = Query(default="all"),
) -> dict:
    if mode not in {"dna_match", "blind_spot"}:
        raise HTTPException(status_code=400, detail="mode muss 'dna_match' oder 'blind_spot' sein.")
    if media_filter not in {"all", "game", "movie", "series", "music", "youtube"}:
        raise HTTPException(status_code=400, detail="Ungueltiger media_filter.")
    try:
        return await generate_discovery(mode=mode, media_filter=media_filter)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Discovery fehlgeschlagen: {exc}") from exc


@router.post("/discovery/feedback")
def discovery_feedback(payload: DiscoveryFeedbackRequest) -> dict:
    return save_discovery_feedback(
        media_type=payload.media_type,
        title=payload.title,
        status=payload.status,
        creator=payload.creator,
        item_data=payload.item_data,
    )


@router.get("/radar")
async def get_radar(refresh: bool = Query(default=False)) -> dict:
    try:
        return await build_release_radar(force_refresh=refresh)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Release Radar fehlgeschlagen: {exc}") from exc


@router.post("/chat")
async def post_chat(payload: ChatRequest) -> dict:
    try:
        hist = [{"role": t.role, "text": t.text} for t in payload.history]
        return await ask_media_ai(payload.message, history=hist)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"KI-Chat fehlgeschlagen: {exc}") from exc