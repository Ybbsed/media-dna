from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services.dna_engine import (
    generate_dna_snapshot,
    get_latest_dna_snapshot,
    list_dna_snapshots,
)

router = APIRouter(prefix="/api/dna", tags=["dna"])


@router.get("/latest")
def dna_latest() -> dict:
    snap = get_latest_dna_snapshot()
    return {"status": "ok" if snap else "empty", "snapshot": snap}


@router.post("/generate")
async def dna_generate(days: int = Query(default=30, ge=7, le=90)) -> dict:
    try:
        snap = await generate_dna_snapshot(phase_days=days)
        return {"status": "ok", "snapshot": snap}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Media-DNA-Generierung fehlgeschlagen: {exc}") from exc


@router.get("/history")
def dna_history(limit: int = Query(default=10, ge=1, le=50)) -> dict:
    return {"snapshots": list_dna_snapshots(limit=limit)}