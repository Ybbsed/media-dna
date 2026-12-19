from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.db.database import db_session
from app.services.review_engine import get_review_stats

router = APIRouter(prefix="/api", tags=["review"])


@router.get("/review")
def review_stats(
    year: int | None = Query(default=None, ge=2000, le=2100),
    days: int = Query(default=0),
) -> dict:
    if year is None and days not in {0, 7, 14, 30, 90, 365}:
        raise HTTPException(status_code=400, detail="days muss einer von 0, 7, 14, 30, 90, 365 sein.")
    with db_session() as conn:
        return get_review_stats(conn, year=year, days=days)