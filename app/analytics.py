"""
analytics.py – FastAPI-Router für Verhaltens- & Akzeptanz-Analytics (Block 2) sowie
Spuck- & Unverträglichkeits-Analytics (Block 1).
Ablage: app/analytics.py

Endpunkte:
  GET /api/analytics/behavior
  GET /api/analytics/intolerance
"""
import os
import sqlite3
from typing import Optional

from fastapi import APIRouter, HTTPException, Request

try:
    from app.features import get_features
except ImportError:
    from features import get_features

try:
    from app.analytics_behavior import compute_behavior_analytics
    from app.analytics_intolerance import (
        DEFAULT_CORRELATION_WINDOW_HOURS,
        DEFAULT_FASTING_THRESHOLD_HOURS,
        DEFAULT_MIN_SAMPLES,
        compute_intolerance_analytics,
    )
    from app.analytics_quality import (
        DEFAULT_BLOOD_FOREIGN_DAYS,
        DEFAULT_REFUSAL_HOURS,
        DEFAULT_STOOL_HOURS,
        DEFAULT_VOMIT_24H_THRESHOLD,
        compute_health_signals,
    )
except ImportError:  # Start ohne Paketstruktur (z. B. "uvicorn main:app")
    from analytics_behavior import compute_behavior_analytics
    from analytics_intolerance import (
        DEFAULT_CORRELATION_WINDOW_HOURS,
        DEFAULT_FASTING_THRESHOLD_HOURS,
        DEFAULT_MIN_SAMPLES,
        compute_intolerance_analytics,
    )
    from analytics_quality import (
        DEFAULT_BLOOD_FOREIGN_DAYS,
        DEFAULT_REFUSAL_HOURS,
        DEFAULT_STOOL_HOURS,
        DEFAULT_VOMIT_24H_THRESHOLD,
        compute_health_signals,
    )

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


@router.get("/health-signals")
def get_health_signals(
    request: Request,
    animal_id: Optional[int] = None,
    days: Optional[str] = "30",
    vomit_24h_threshold: int = DEFAULT_VOMIT_24H_THRESHOLD,
    refusal_hours: float = DEFAULT_REFUSAL_HOURS,
    dry_food_always: Optional[bool] = None,
    stool_hours: float = DEFAULT_STOOL_HOURS,
    blood_days: int = DEFAULT_BLOOD_FOREIGN_DAYS,
    include_health_events: bool = True,
    tz: Optional[str] = None,
):
    """Red-Flags, hours_since_last_stool, Datenqualitäts-Flags und Event-Overlays."""
    if dry_food_always is None:
        uid = getattr(getattr(request, "state", None), "user", None)
        uid = uid["id"] if isinstance(uid, dict) and "id" in uid else None
        dry_food_always = bool(get_features(uid).get("dry_food_always", False)) if uid is not None else False
    conn = _db()
    try:
        return compute_health_signals(
            conn,
            animal_id=animal_id,
            days=days,
            vomit_24h_threshold=vomit_24h_threshold,
            refusal_hours=refusal_hours,
            dry_food_always=dry_food_always,
            stool_hours=stool_hours,
            blood_days=blood_days,
            include_health_events=include_health_events,
            tz=tz,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()


@router.get("/intolerance")
def get_intolerance_analytics(
    kind: str = "food",
    animal_id: Optional[int] = None,
    cat_name: Optional[str] = None,
    days: Optional[str] = None,
    hide_deleted: bool = False,
    include_non_relevant: bool = False,
    include_unknown: bool = False,
    min_samples: int = DEFAULT_MIN_SAMPLES,
    fasting_threshold_hours: float = DEFAULT_FASTING_THRESHOLD_HOURS,
    correlation_window_hours: float = DEFAULT_CORRELATION_WINDOW_HOURS,
    tz: Optional[str] = None,
):
    """Zentrale Berechnung aller 5 Spuck- & Unverträglichkeits-Analytics-Module (Block 1)."""
    conn = _db()
    try:
        return compute_intolerance_analytics(
            conn,
            kind=kind,
            animal_id=animal_id,
            cat_name=cat_name,
            days=days,
            hide_deleted=hide_deleted,
            include_non_relevant=include_non_relevant,
            include_unknown=include_unknown,
            min_samples=min_samples,
            fasting_threshold_hours=fasting_threshold_hours,
            correlation_window_hours=correlation_window_hours,
            tz=tz,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()


@router.get("/health-signals")
def get_health_signals(
    request: Request,
    animal_id: Optional[int] = None,
    days: Optional[str] = "30",
    vomit_24h_threshold: int = DEFAULT_VOMIT_24H_THRESHOLD,
    refusal_hours: float = DEFAULT_REFUSAL_HOURS,
    dry_food_always: Optional[bool] = None,
    stool_hours: float = DEFAULT_STOOL_HOURS,
    blood_days: int = DEFAULT_BLOOD_FOREIGN_DAYS,
    include_health_events: bool = True,
    tz: Optional[str] = None,
):
    """Red-Flags, hours_since_last_stool, Datenqualitäts-Flags und Event-Overlays."""
    if dry_food_always is None:
        uid = getattr(getattr(request, "state", None), "user", None)
        uid = uid["id"] if isinstance(uid, dict) and "id" in uid else None
        dry_food_always = bool(get_features(uid).get("dry_food_always", False)) if uid is not None else False
    conn = _db()
    try:
        return compute_health_signals(
            conn,
            animal_id=animal_id,
            days=days,
            vomit_24h_threshold=vomit_24h_threshold,
            refusal_hours=refusal_hours,
            dry_food_always=dry_food_always,
            stool_hours=stool_hours,
            blood_days=blood_days,
            include_health_events=include_health_events,
            tz=tz,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()
