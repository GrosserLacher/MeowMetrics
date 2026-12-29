"""
events.py – Kontext-Ereignisse (Event-Overlays im Zeitstrahl & TA-Anamnesebogen).
Ablage: app/events.py

Tabelle "context_events" (additiv, idempotent):
  id, animal_id (nullable für Haushalts-Events), event_type, title, notes, timestamp, created_at
  (+ created_by / created_by_name über audit.migrate() und uid / fts über sync.migrate_sync())

Endpunkte:
  GET    /api/events          Filter: animal_id, event_type, days, date_from, date_to, include_household, include_health, limit
  POST   /api/events          Neues Kontext-Ereignis anlegen
  PUT    /api/events/{eid}    Kontext-Ereignis bearbeiten
  DELETE /api/events/{eid}    Kontext-Ereignis löschen
"""
import os
import sqlite3
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

try:
    from app import audit
except ImportError:  # Start ohne Paketstruktur
    import audit

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
router = APIRouter(prefix="/api/events")

EVENT_TYPES = (
    "medication",
    "deworming",
    "vaccination",
    "food_change",
    "stress",
    "environment",
    "travel",
    "vet_visit",
    "other",
)

EVENT_TYPE_LABELS_DE = {
    "medication": "Medikament",
    "deworming": "Wurmkur",
    "vaccination": "Impfung",
    "food_change": "Futterwechsel",
    "stress": "Stress-Event",
    "environment": "Umgebung / Alltag",
    "travel": "Reise / Betreuung",
    "vet_visit": "Tierarztbesuch",
    "other": "Sonstiges",
}

EVENT_TYPE_LABELS_EN = {
    "medication": "Medication",
    "deworming": "Deworming",
    "vaccination": "Vaccination",
    "food_change": "Food change",
    "stress": "Stress event",
    "environment": "Environment / daily life",
    "travel": "Travel / pet sitting",
    "vet_visit": "Vet visit",
    "other": "Other",
}


def _db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def migrate_events():
    """Idempotent: legt context_events und Indizes an."""
    conn = _db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS context_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            animal_id INTEGER,
            event_type TEXT NOT NULL,
            title TEXT NOT NULL,
            notes TEXT DEFAULT '',
            timestamp TEXT NOT NULL,
            created_at TEXT NOT NULL,
            is_all_day INTEGER DEFAULT 0,
            sync_to_calendar INTEGER DEFAULT 0,
            duration_minutes INTEGER
        )
    """)
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(context_events)").fetchall()}
    if "is_all_day" not in cols:
        conn.execute("ALTER TABLE context_events ADD COLUMN is_all_day INTEGER DEFAULT 0")
        conn.execute("UPDATE context_events SET is_all_day = 1 WHERE substr(timestamp, 12, 5) IN ('00:00', '12:00')")
    if "sync_to_calendar" not in cols:
        conn.execute("ALTER TABLE context_events ADD COLUMN sync_to_calendar INTEGER DEFAULT 0")
        conn.execute("UPDATE context_events SET sync_to_calendar = 1 WHERE event_type = 'vet_visit'")
    if "duration_minutes" not in cols:
        conn.execute("ALTER TABLE context_events ADD COLUMN duration_minutes INTEGER")
    conn.execute("CREATE INDEX IF NOT EXISTS ix_context_events_ts ON context_events (timestamp)")
    conn.execute("CREATE INDEX IF NOT EXISTS ix_context_events_animal ON context_events (animal_id, timestamp)")
    conn.commit()
    conn.close()


def _now_ts() -> str:
    return datetime.now().strftime("%Y-%m-%dT%H:%M")


def _clean_ts(raw: Optional[str], label: str = "Zeitpunkt") -> str:
    v = (raw or "").strip()[:16] or _now_ts()
    if len(v) == 10:
        v = v + "T12:00"
    try:
        datetime.fromisoformat(v)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"{label} ungültig")
    return v


def _clean_event_type(raw: Optional[str]) -> str:
    et = (raw or "").strip().lower()
    if et not in EVENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Ungültiger Ereignistyp (erlaubt: {', '.join(EVENT_TYPES)})",
        )
    return et


def _sent_fields(data: BaseModel) -> dict:
    return data.model_dump(exclude_unset=True) if hasattr(data, "model_dump") else data.dict(exclude_unset=True)


def _clean_duration(raw: Optional[int]) -> Optional[int]:
    if raw is None:
        return None
    v = int(raw)
    if v < 5 or v > 1440:
        raise HTTPException(status_code=400, detail="Dauer muss zwischen 5 und 1440 Minuten liegen")
    return v


class ContextEventCreate(BaseModel):
    animal_id: Optional[int] = None
    event_type: str
    title: str
    notes: Optional[str] = ""
    timestamp: Optional[str] = None
    is_all_day: Optional[bool] = None
    sync_to_calendar: Optional[bool] = None
    duration_minutes: Optional[int] = None


class ContextEventUpdate(BaseModel):
    animal_id: Optional[int] = None
    event_type: Optional[str] = None
    title: Optional[str] = None
    notes: Optional[str] = None
    timestamp: Optional[str] = None
    is_all_day: Optional[bool] = None
    sync_to_calendar: Optional[bool] = None
    duration_minutes: Optional[int] = None


def query_overlay_events(
    conn: sqlite3.Connection,
    *,
    animal_id: Optional[int] = None,
    event_type: Optional[str] = None,
    start_ts: Optional[str] = None,
    end_ts: Optional[str] = None,
    include_household: bool = True,
    include_health: bool = False,
    limit: int = 2000,
) -> List[Dict[str, Any]]:
    """Lädt context_events sowie optional read-only Overlays aus vaccinations & treatments."""
    cats_map = {int(r["id"]): r["name"] for r in conn.execute("SELECT id, name FROM cats").fetchall()}

    where: List[str] = []
    params: List[Any] = []
    if animal_id is not None:
        if include_household:
            where.append("(animal_id = ? OR animal_id IS NULL)")
            params.append(animal_id)
        else:
            where.append("animal_id = ?")
            params.append(animal_id)
    if event_type:
        et = _clean_event_type(event_type)
        where.append("event_type = ?")
        params.append(et)
    if start_ts:
        where.append("timestamp >= ?")
        params.append(start_ts)
    if end_ts:
        where.append("timestamp <= ?")
        params.append(end_ts)

    q = "SELECT * FROM context_events"
    if where:
        q += " WHERE " + " AND ".join(where)
    q += " ORDER BY timestamp DESC, id DESC LIMIT ?"
    params.append(max(1, min(int(limit), 10000)))

    rows = conn.execute(q, tuple(params)).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        aid = r["animal_id"]
        keys = r.keys()
        out.append({
            "id": int(r["id"]),
            "uid": r["uid"] if "uid" in keys else None,
            "animal_id": int(aid) if aid is not None else None,
            "animal_name": cats_map.get(int(aid)) if aid is not None else None,
            "is_household": aid is None,
            "event_type": r["event_type"],
            "title": r["title"],
            "notes": r["notes"] or "",
            "timestamp": r["timestamp"],
            "created_at": r["created_at"],
            "is_all_day": bool(r["is_all_day"]) if "is_all_day" in keys else False,
            "sync_to_calendar": bool(r["sync_to_calendar"]) if "sync_to_calendar" in keys else False,
            "duration_minutes": r["duration_minutes"] if "duration_minutes" in keys else None,
            "created_by_name": r["created_by_name"] if "created_by_name" in keys else None,
            "source": "context_event",
            "readonly": False,
        })

    if include_health:
        # Read-only Overlays aus Impfungen (sofern Impfdatum gesetzt)
        if not event_type or event_type == "vaccination":
            vq = "SELECT id, cat_id, vaccine_name, date_given, valid_until FROM vaccinations WHERE date_given IS NOT NULL AND date_given != ''"
            vparams: List[Any] = []
            if animal_id is not None:
                vq += " AND cat_id = ?"
                vparams.append(animal_id)
            for v in conn.execute(vq, tuple(vparams)).fetchall():
                vts = f"{v['date_given']}T09:00"
                if start_ts and vts < start_ts:
                    continue
                if end_ts and vts > end_ts:
                    continue
                cid = int(v["cat_id"])
                out.append({
                    "id": f"vac:{v['id']}",
                    "animal_id": cid,
                    "animal_name": cats_map.get(cid),
                    "is_household": False,
                    "event_type": "vaccination",
                    "title": f"Impfung: {v['vaccine_name']}",
                    "notes": f"Gültig bis {v['valid_until']}" if v["valid_until"] else "",
                    "timestamp": vts,
                    "created_at": vts,
                    "created_by_name": None,
                    "source": "vaccination",
                    "readonly": True,
                })

        # Read-only Overlays aus Behandlungen (Startzeitpunkt)
        if not event_type or event_type == "medication":
            tq = "SELECT id, cat_id, title, start_timestamp, end_timestamp, notes, is_active FROM treatments"
            tparams: List[Any] = []
            if animal_id is not None:
                tq += " WHERE cat_id = ?"
                tparams.append(animal_id)
            for tr in conn.execute(tq, tuple(tparams)).fetchall():
                tts = tr["start_timestamp"]
                if start_ts and tts < start_ts:
                    continue
                if end_ts and tts > end_ts:
                    continue
                cid = int(tr["cat_id"])
                out.append({
                    "id": f"treat:{tr['id']}",
                    "animal_id": cid,
                    "animal_name": cats_map.get(cid),
                    "is_household": False,
                    "event_type": "medication",
                    "title": f"Behandlung: {tr['title']}",
                    "notes": tr["notes"] or "",
                    "timestamp": tts,
                    "created_at": tts,
                    "created_by_name": None,
                    "source": "treatment",
                    "readonly": True,
                })

        out.sort(key=lambda x: x["timestamp"], reverse=True)
        out = out[:max(1, min(int(limit), 10000))]

    return out


def _resolve_range(
    days: Optional[str],
    date_from: Optional[str],
    date_to: Optional[str],
):
    start_ts, end_ts = None, None
    if date_from or date_to:
        try:
            if date_from:
                d0 = date.fromisoformat(date_from.strip()[:10])
                start_ts = f"{d0.isoformat()}T00:00"
            if date_to:
                d1 = date.fromisoformat(date_to.strip()[:10])
                end_ts = f"{d1.isoformat()}T23:59"
        except ValueError:
            raise HTTPException(status_code=400, detail="Ungültiger Datumsbereich")
        return start_ts, end_ts
    if days and str(days).strip().lower() != "all":
        try:
            d_int = int(days)
            if d_int < 1 or d_int > 3650:
                raise ValueError
        except ValueError:
            raise HTTPException(status_code=400, detail="days muss zwischen 1 und 3650 liegen oder 'all' sein")
        start_ts = (datetime.now() - timedelta(days=d_int)).strftime("%Y-%m-%dT%H:%M")
    return start_ts, end_ts


@router.get("")
def list_events(
    animal_id: Optional[int] = None,
    event_type: Optional[str] = None,
    days: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    include_household: bool = True,
    include_health: bool = False,
    limit: int = 2000,
):
    start_ts, end_ts = _resolve_range(days, date_from, date_to)
    conn = _db()
    try:
        return query_overlay_events(
            conn,
            animal_id=animal_id,
            event_type=event_type,
            start_ts=start_ts,
            end_ts=end_ts,
            include_household=include_household,
            include_health=include_health,
            limit=limit,
        )
    finally:
        conn.close()


@router.post("")
def create_event(data: ContextEventCreate):
    et = _clean_event_type(data.event_type)
    title = (data.title or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="Titel darf nicht leer sein")
    raw_ts = (data.timestamp or "").strip()
    date_only = len(raw_ts) == 10
    ts = _clean_ts(raw_ts)
    is_all_day = int(bool(data.is_all_day)) if data.is_all_day is not None else (1 if date_only else 0)
    sync_to_cal = int(bool(data.sync_to_calendar)) if data.sync_to_calendar is not None else (1 if et == "vet_visit" else 0)
    duration = None if is_all_day else _clean_duration(data.duration_minutes)
    created_at = _now_ts()
    conn = _db()
    try:
        if data.animal_id is not None:
            if not conn.execute("SELECT 1 FROM cats WHERE id = ?", (data.animal_id,)).fetchone():
                raise HTTPException(status_code=400, detail="Tier nicht gefunden")
        uid, uname = audit.who()
        cur = conn.execute(
            "INSERT INTO context_events (animal_id, event_type, title, notes, timestamp, created_at, is_all_day, sync_to_calendar, duration_minutes, created_by, created_by_name) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (data.animal_id, et, title[:120], (data.notes or "").strip()[:1000], ts, created_at, is_all_day, sync_to_cal, duration, uid, uname),
        )
        conn.commit()
        new_id = cur.lastrowid
    finally:
        conn.close()
    return {"id": new_id, "status": "ok"}


@router.put("/{eid}")
def update_event(eid: int, data: ContextEventUpdate):
    sent = _sent_fields(data)
    conn = _db()
    try:
        row = conn.execute("SELECT * FROM context_events WHERE id = ?", (eid,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Ereignis nicht gefunden")
        upd: Dict[str, Any] = {}
        if "animal_id" in sent:
            aid = sent["animal_id"]
            if aid is not None and not conn.execute("SELECT 1 FROM cats WHERE id = ?", (aid,)).fetchone():
                raise HTTPException(status_code=400, detail="Tier nicht gefunden")
            upd["animal_id"] = aid
        if "event_type" in sent:
            upd["event_type"] = _clean_event_type(sent["event_type"])
        if "title" in sent:
            t = (sent["title"] or "").strip()
            if not t:
                raise HTTPException(status_code=400, detail="Titel darf nicht leer sein")
            upd["title"] = t[:120]
        if "notes" in sent:
            upd["notes"] = (sent["notes"] or "").strip()[:1000]
        if "timestamp" in sent:
            raw_ts = (sent["timestamp"] or "").strip()
            upd["timestamp"] = _clean_ts(raw_ts)
            if len(raw_ts) == 10 and "is_all_day" not in sent:
                upd["is_all_day"] = 1
        if "is_all_day" in sent:
            upd["is_all_day"] = int(bool(sent["is_all_day"]))
            if upd["is_all_day"]:
                upd["duration_minutes"] = None
        if "sync_to_calendar" in sent:
            upd["sync_to_calendar"] = int(bool(sent["sync_to_calendar"]))
        if "duration_minutes" in sent:
            effective_all_day = upd.get("is_all_day", row["is_all_day"] if "is_all_day" in row.keys() else 0)
            upd["duration_minutes"] = None if effective_all_day else _clean_duration(sent["duration_minutes"])
        if upd:
            cols = ", ".join(f"{k} = ?" for k in upd)
            conn.execute(f"UPDATE context_events SET {cols} WHERE id = ?", (*upd.values(), eid))
            conn.commit()
    finally:
        conn.close()
    return {"status": "ok"}


@router.delete("/{eid}")
def delete_event(eid: int):
    conn = _db()
    try:
        cur = conn.execute("DELETE FROM context_events WHERE id = ?", (eid,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Ereignis nicht gefunden")
    finally:
        conn.close()
    return {"status": "deleted"}
