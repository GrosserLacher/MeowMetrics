"""
analytics.py – FastAPI-Router für Verhaltens- & Akzeptanz-Analytics (Block 2).
Ablage: app/analytics.py

Endpunkt:
  GET /api/analytics/behavior
"""
import os
import sqlite3
from typing import Optional

from fastapi import APIRouter, HTTPException

try:
    from app.analytics_behavior import compute_behavior_analytics
except ImportError:  # Start ohne Paketstruktur (z. B. "uvicorn main:app")
    from analytics_behavior import compute_behavior_analytics

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
router = APIRouter(prefix="/api/analytics")


def _db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


@router.get("/behavior")
def get_behavior_analytics(
    kind: str = "food",
    animal_id: Optional[int] = None,
    days: Optional[str] = None,
    hide_deleted: bool = False,
    overdue_days: int = 14,
    tz: Optional[str] = None,
):
    """Zentrale Berechnung aller 6 Verhaltens- & Akzeptanz-Analytics-Module."""
    conn = _db()
    try:
        return compute_behavior_analytics(
            conn,
            kind=kind,
            animal_id=animal_id,
            days=days,
            hide_deleted=hide_deleted,
            overdue_days=overdue_days,
            tz=tz,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()
